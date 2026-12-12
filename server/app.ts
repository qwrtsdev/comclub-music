import { createServer, type Server as HttpServer } from 'node:http';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request } from 'express';
import { Server as IOServer, type Namespace, type Socket } from 'socket.io';
import { z } from 'zod';
import { Queue, type SavedQueue } from './queue.js';
import { fetchTitle as defaultFetchTitle, findSongs as defaultFindSongs, parseVideoId, VIDEO_ID_RE, type FindResult } from './youtube.js';
import type {
  Ack,
  AdminToServerEvents,
  GuestToServerEvents,
  Progress,
  QueueState,
  ServerToClientEvents,
  Stats,
} from './types.js';

export interface AppOptions {
  adminPassword: string;
  /** Folder for queue.json and sessions.json so a restart keeps everything. null = memory only. */
  dataDir?: string | null;
  /** Built web app to serve (dist/web). null = API only (dev uses Vite). */
  webDir?: string | null;
  maxQueue?: number;
  /** Songs one guest may have waiting at once. 0 = no limit. */
  maxPerGuest?: number;
  allowDuplicates?: boolean;
  /** Seconds a guest waits between adds. 0 = none. */
  addCooldownSeconds?: number;
  /** Starting value; the admin can change it live. 0 = no limit. */
  maxDurationMinutes?: number;
  /** Fixed public link (e.g. on Render). The tunnel sets this by itself. */
  publicUrl?: string | null;
  /** Set when running behind a reverse proxy so login limits see the real IP. */
  trustProxy?: boolean;
  fetchTitle?: (videoId: string) => Promise<string | null>;
  /** Search / playlist lookup (tests swap in a fake). */
  findSongs?: (query: string) => Promise<FindResult>;
  log?: (msg: string) => void;
}

type GuestNs = Namespace<GuestToServerEvents, ServerToClientEvents>;
type AdminNs = Namespace<AdminToServerEvents, ServerToClientEvents>;
type AdminSocket = Socket<AdminToServerEvents, ServerToClientEvents>;

const TOKEN_TTL_MS = 3 * 24 * 60 * 60 * 1000; // 3 days: covers a whole event
const LOGIN_LOCK_AFTER = 5;
const LOGIN_LOCK_MS = 60_000;
const FIND_PER_MINUTE = 60;

export function createApp(opts: AppOptions) {
  if (!opts.adminPassword) throw new Error('adminPassword is required');
  const cfg = {
    dataDir: opts.dataDir ?? null,
    webDir: opts.webDir ?? null,
    maxQueue: opts.maxQueue ?? 200,
    maxPerGuest: opts.maxPerGuest ?? 0,
    allowDuplicates: opts.allowDuplicates ?? false,
    addCooldownMs: (opts.addCooldownSeconds ?? 0) * 1000,
    fetchTitle: opts.fetchTitle ?? defaultFetchTitle,
    findSongs: opts.findSongs ?? defaultFindSongs,
    log: opts.log ?? (() => {}),
  };
  const queueFile = cfg.dataDir && path.join(cfg.dataDir, 'queue.json');
  const sessionsFile = cfg.dataDir && path.join(cfg.dataDir, 'sessions.json');

  // ---------- admin sessions (kept on disk as hashes, so a restart doesn't log the player out) ----------
  const sessions = new Map<string, number>(
    Object.entries(readJson<Record<string, number>>(sessionsFile) ?? {}).filter(([, exp]) => exp > Date.now()),
  );
  const tokenKey = (token: string) => createHash('sha256').update(token).digest('hex');
  const saveSessions = () => writeJson(sessionsFile, Object.fromEntries(sessions), cfg.log);
  const issueToken = () => {
    const token = randomBytes(24).toString('base64url');
    sessions.set(tokenKey(token), Date.now() + TOKEN_TTL_MS);
    saveSessions();
    return token;
  };
  const isValidToken = (token: unknown) => {
    if (typeof token !== 'string' || !token) return false;
    const key = tokenKey(token);
    const exp = sessions.get(key);
    if (!exp) return false;
    if (exp < Date.now()) {
      sessions.delete(key);
      saveSessions();
      return false;
    }
    return true;
  };
  const revokeToken = (token: string) => {
    if (sessions.delete(tokenKey(token))) saveSessions();
  };
  const passwordHash = sha256(opts.adminPassword);
  const bearer = (req: Request) => (req.headers.authorization ?? '').replace(/^Bearer /, '');
  const loginFails = new Map<string, { count: number; until: number }>();

  // ---------- HTTP ----------
  const app = express();
  app.disable('x-powered-by');
  if (opts.trustProxy) app.set('trust proxy', 1);
  app.use(express.json({ limit: '16kb' }));
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, version: queue.version, songs: queue.items.length });
  });

  app.get('/api/state', (_req, res) => {
    res.json(queue.snapshot());
  });

  // Search YouTube or list a playlist's songs. Public, so limited per IP to keep YouTube from blocking us.
  const findHits = new Map<string, { count: number; reset: number }>();
  app.get('/api/find', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!q || q.length > 300) {
      res.status(400).json({ error: 'bad_request', message: 'พิมพ์ชื่อเพลง หรือวางลิงก์ YouTube' });
      return;
    }
    const ip = req.ip ?? '';
    const now = Date.now();
    let hit = findHits.get(ip);
    if (!hit || hit.reset < now) {
      if (findHits.size > 5000) findHits.clear();
      hit = { count: 0, reset: now + 60_000 };
      findHits.set(ip, hit);
    }
    if (++hit.count > FIND_PER_MINUTE) {
      res.status(429).json({ error: 'too_fast', message: 'ค้นหาบ่อยเกินไป รอสักครู่แล้วลองใหม่' });
      return;
    }
    try {
      res.json(await cfg.findSongs(q));
    } catch (err) {
      cfg.log(`find "${q}" failed: ${(err as Error).message}`);
      res.status(502).json({ error: 'find_failed', message: (err as Error).message || 'ค้นหาไม่ได้ตอนนี้ ลองใหม่อีกครั้ง' });
    }
  });

  app.post('/api/login', (req, res) => {
    const ip = req.ip ?? '';
    const fail = loginFails.get(ip);
    if (fail && fail.until > Date.now()) {
      res.status(429).json({ error: 'locked', message: 'ใส่รหัสผิดหลายครั้ง รอ 1 นาทีแล้วลองใหม่' });
      return;
    }
    const given = sha256(String(req.body?.password ?? ''));
    if (!timingSafeEqual(given, passwordHash)) {
      const count = (fail?.count ?? 0) + 1;
      loginFails.set(ip, count >= LOGIN_LOCK_AFTER ? { count: 0, until: Date.now() + LOGIN_LOCK_MS } : { count, until: 0 });
      cfg.log(`wrong admin password from ${ip}`);
      res.status(401).json({ error: 'bad_password', message: 'รหัสผ่านไม่ถูกต้อง' });
      return;
    }
    loginFails.delete(ip);
    res.json({ token: issueToken() });
  });

  app.get('/api/me', (req, res) => {
    if (isValidToken(bearer(req))) res.json({ ok: true });
    else res.status(401).json({ error: 'unauthorized' });
  });

  app.post('/api/logout', (req, res) => {
    revokeToken(bearer(req));
    res.json({ ok: true });
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'not_found' });
  });

  if (cfg.webDir && fs.existsSync(path.join(cfg.webDir, 'index.html'))) {
    const webDir = cfg.webDir;
    // hashed build files can be cached for long; index.html must always be fresh
    app.use('/assets', express.static(path.join(webDir, 'assets'), { immutable: true, maxAge: '30d' }));
    app.use(express.static(webDir, { index: false, maxAge: '1h' }));
    // every other page address opens the app (it picks the page itself), so /admin/ or /Player still work
    app.use((req, res, next) => {
      if (req.method !== 'GET' || !req.accepts('html') || path.extname(req.path)) return next();
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(webDir, 'index.html'));
    });
  } else if (cfg.webDir) {
    app.get('/', (_req, res) => {
      res.type('text').send('The web app is not built yet. Run "npm run build" first (or "npm run dev" while developing).');
    });
  }

  const httpServer: HttpServer = createServer(app);

  // ---------- real time ----------
  const io = new IOServer<GuestToServerEvents, ServerToClientEvents>(httpServer, {
    serveClient: false,
    maxHttpBufferSize: 16 * 1024,
    pingInterval: 20_000,
    pingTimeout: 25_000,
  });
  const guests: GuestNs = io.of('/');
  const admins = io.of('/admin') as unknown as AdminNs;

  let progress: Progress | null = null;

  const queue = new Queue(
    readJson<SavedQueue>(queueFile) ?? {},
    (state: QueueState) => {
      writeJson(queueFile, queue.toJSON(), cfg.log);
      if (progress && progress.id !== state.nowPlaying?.id) {
        progress = null;
        guests.emit('progress', null);
        admins.emit('progress', null);
      }
      guests.emit('state', state);
      admins.emit('state', state);
    },
    {
      maxDurationSec: Math.max(0, (opts.maxDurationMinutes ?? 0) * 60),
      joinUrl: opts.publicUrl ?? null,
    },
  );
  queue.onPlayed = (item) => {
    cfg.log(`${item.result}: ${item.title ?? item.videoId}`);
    // send after the state change has been applied
    queueMicrotask(() => admins.emit('history', queue.history));
  };
  // The guest link is never taken from an old run (an old tunnel link is dead).
  queue.settings.joinUrl = opts.publicUrl ?? null;

  function stats(): Stats {
    let players = 0;
    let adminPages = 0;
    for (const s of admins.sockets.values()) {
      if (s.data.role === 'player') players += 1;
      else adminPages += 1;
    }
    return { guests: guests.sockets.size, admins: adminPages, players };
  }
  // numbers change all the time; send at most twice a second
  let statsTimer: NodeJS.Timeout | null = null;
  const pushStats = () => {
    statsTimer ??= setTimeout(() => {
      statsTimer = null;
      admins.emit('stats', stats());
    }, 500);
  };
  httpServer.on('close', () => statsTimer && clearTimeout(statsTimer));

  // ---------- guests ----------
  const lastAdd = new Map<string, number>();
  const addSchema = z.object({
    url: z.string().max(2000),
    name: z.string().max(100).optional(),
    clientId: z.string().max(64).optional(),
  });

  guests.on('connection', (socket) => {
    socket.emit('state', queue.snapshot());
    socket.emit('progress', progress);
    pushStats();
    socket.on('disconnect', pushStats);

    socket.on('queue:add', (payload, ack) => {
      const reply = safeAck(ack);
      const parsed = addSchema.safeParse(payload);
      if (!parsed.success) return reply(fail('bad_request', 'ข้อมูลไม่ถูกต้อง'));
      const { url, name, clientId: rawClient } = parsed.data;

      if (!queue.settings.accepting) return reply(fail('closed', 'ตอนนี้ปิดรับเพลงชั่วคราว'));
      const videoId = parseVideoId(url);
      if (!videoId) {
        const isPlaylist = /[?&]list=/.test(url);
        return reply(
          fail(
            'invalid_link',
            isPlaylist
              ? 'นี่เป็นลิงก์ playlist ใส่ได้ทีละเพลงนะ เปิดเพลงที่อยากฟังแล้วก๊อปลิงก์เพลงนั้นมาแทน'
              : 'ลิงก์นี้ไม่ใช่ลิงก์วิดีโอ YouTube',
          ),
        );
      }
      const clientId = rawClient || socket.handshake.address;

      if (queue.items.length >= cfg.maxQueue) return reply(fail('queue_full', 'คิวเต็มแล้ว รอสักพักนะ'));
      if (!cfg.allowDuplicates && queue.hasVideo(videoId)) return reply(fail('duplicate', 'เพลงนี้อยู่ในคิวแล้ว'));
      if (cfg.maxPerGuest > 0 && queue.countBy(clientId) >= cfg.maxPerGuest)
        return reply(fail('too_many', `มีเพลงของคุณรอในคิวครบ ${cfg.maxPerGuest} เพลงแล้ว รอให้เล่นก่อนนะ`));
      if (cfg.addCooldownMs > 0) {
        const wait = (lastAdd.get(clientId) ?? 0) + cfg.addCooldownMs - Date.now();
        if (wait > 0) return reply(fail('cooldown', `รออีก ${Math.ceil(wait / 1000)} วินาทีแล้วค่อยเพิ่มใหม่`));
      }
      lastAdd.set(clientId, Date.now());

      // Add right away (its place in line is fixed now), then fill in the title when YouTube answers.
      const item = queue.add({ videoId, addedBy: name, clientId });
      void cfg.fetchTitle(videoId).then((title) => title && queue.setTitle(item.id, title));
      reply({ ok: true, data: { id: item.id, position: queue.indexOf(item.id) } });
    });

    socket.on('queue:withdraw', (payload, ack) => {
      const reply = safeAck(ack);
      const parsed = z.object({ id: z.string().max(100), clientId: z.string().min(1).max(64) }).safeParse(payload);
      if (!parsed.success) return reply(fail('bad_request', 'ข้อมูลไม่ถูกต้อง'));
      reply(
        queue.withdraw(parsed.data.id, parsed.data.clientId)
          ? { ok: true, data: undefined }
          : fail('not_applied', 'ยกเลิกไม่ได้ เพลงอาจกำลังเล่นหรือถูกลบไปแล้ว'),
      );
    });
  });

  // ---------- admin + player screen: must log in first ----------
  admins.use((socket, next) => {
    if (!isValidToken(socket.handshake.auth?.token)) return next(new Error('unauthorized'));
    socket.data.role = socket.handshake.auth?.role === 'player' ? 'player' : 'admin';
    next();
  });

  const idSchema = z.string().min(1).max(100);
  admins.on('connection', (socket: AdminSocket) => {
    socket.emit('state', queue.snapshot());
    socket.emit('progress', progress);
    socket.emit('history', queue.history);
    socket.emit('stats', stats());
    pushStats();
    socket.on('disconnect', pushStats);

    const handle =
      <S extends z.ZodType>(schema: S, run: (p: z.infer<S>) => boolean | string | { data: unknown }) =>
      (payload: unknown, ack?: Ack<any>) => {
        const reply = safeAck(ack);
        // a token can expire or be logged out while the screen stays open
        if (!isValidToken(socket.handshake.auth?.token)) {
          reply(fail('unauthorized', 'ต้องเข้าสู่ระบบใหม่'));
          socket.disconnect(true);
          return;
        }
        const parsed = schema.safeParse(payload ?? {});
        if (!parsed.success) return reply(fail('bad_request', 'ข้อมูลไม่ถูกต้อง'));
        const result = run(parsed.data);
        if (typeof result === 'object') reply({ ok: true, data: result.data });
        else if (result === true) reply({ ok: true, data: undefined });
        else reply(fail('not_applied', typeof result === 'string' ? result : 'คิวเปลี่ยนไปแล้ว ลองใหม่อีกครั้ง'));
      };

    socket.on('admin:move', handle(z.object({ id: idSchema, beforeId: idSchema.nullable() }), (p) => queue.move(p.id, p.beforeId)));
    socket.on('admin:playNext', handle(z.object({ id: idSchema }), (p) => queue.playNext(p.id)));
    socket.on('admin:remove', handle(z.object({ id: idSchema }), (p) => queue.remove(p.id)));
    socket.on(
      'admin:skip',
      handle(z.object({ id: idSchema.optional() }), (p) => {
        const target = p.id ?? queue.items[0]?.id;
        return target ? queue.finish(target, 'skipped') : 'ไม่มีเพลงที่กำลังเล่น';
      }),
    );
    socket.on('admin:clear', handle(z.object({}), () => (queue.clearUpcoming(), true)));
    socket.on('admin:pause', handle(z.object({ paused: z.boolean() }), (p) => (queue.setPaused(p.paused), true)));
    socket.on(
      'admin:accepting',
      handle(z.object({ accepting: z.boolean() }), (p) => (queue.updateSettings({ accepting: p.accepting }), true)),
    );
    socket.on(
      'admin:volume',
      handle(z.object({ volume: z.number().min(0).max(100) }), (p) => (queue.updateSettings({ volume: p.volume }), true)),
    );
    socket.on(
      'admin:maxDuration',
      handle(z.object({ minutes: z.number().min(0).max(600) }), (p) => (queue.updateSettings({ maxDurationSec: p.minutes * 60 }), true)),
    );
    socket.on(
      'admin:joinUrl',
      handle(
        z.object({ url: z.string().max(300).regex(/^https?:\/\/[^\s]+$/i).nullable() }),
        (p) => (queue.updateSettings({ joinUrl: p.url }), true),
      ),
    );
    socket.on(
      'admin:requeue',
      handle(
        z.object({
          videoId: z.string().regex(VIDEO_ID_RE),
          title: z.string().max(200).nullable().optional(),
          addedBy: z.string().max(40).optional(),
          next: z.boolean().optional(),
        }),
        (p) => {
          if (!cfg.allowDuplicates && queue.hasVideo(p.videoId)) return 'เพลงนี้อยู่ในคิวแล้ว';
          const input = { videoId: p.videoId, title: p.title ?? null, addedBy: p.addedBy ?? '' };
          if (p.next) queue.addNext(input);
          else queue.add(input);
          return true;
        },
      ),
    );

    socket.on(
      'admin:addMany',
      handle(
        z.object({
          items: z
            .array(z.object({ videoId: z.string().regex(VIDEO_ID_RE), title: z.string().max(200).nullable().optional() }))
            .min(1)
            .max(200),
        }),
        (p) => {
          const added = queue.addMany(p.items, { max: cfg.maxQueue, allowDuplicates: cfg.allowDuplicates });
          return added > 0 ? { data: { added } } : 'ไม่มีเพลงใหม่ให้เพิ่ม (อยู่ในคิวแล้ว หรือคิวเต็ม)';
        },
      ),
    );

    // reported by the player screen
    socket.on('player:ended', handle(z.object({ id: idSchema }), (p) => (queue.finish(p.id, 'finished'), true)));
    socket.on(
      'player:error',
      handle(
        z.object({ id: idSchema, code: z.union([z.number(), z.string().max(40)]).optional(), videoId: z.string().max(20).optional() }),
        (p) => {
          cfg.log(`video ${p.videoId ?? '?'} could not play (reason: ${p.code ?? '?'}), skipping`);
          queue.finish(p.id, 'failed');
          return true;
        },
      ),
    );
    socket.on(
      'player:title',
      handle(z.object({ id: idSchema, title: z.string().max(300) }), (p) => (queue.setTitle(p.id, p.title), true)),
    );
    socket.on(
      'player:progress',
      handle(
        z.object({ id: idSchema, position: z.number().min(0), duration: z.number().min(0), playing: z.boolean() }),
        (p) => {
          if (queue.items[0]?.id !== p.id) return 'not playing';
          progress = { ...p, at: Date.now() };
          guests.emit('progress', progress);
          admins.emit('progress', progress);
          return true;
        },
      ),
    );
  });

  return {
    app,
    httpServer,
    io,
    queue,
    /** Used by the tunnel helper once Cloudflare hands out the public link. */
    setJoinUrl: (url: string | null) => queue.updateSettings({ joinUrl: url }),
  };
}

// ---------- helpers ----------

function fail(error: string, message: string) {
  return { ok: false as const, error, message };
}

/** Clients may emit without a callback; never crash on that. */
function safeAck<T>(ack: Ack<T> | undefined): Ack<T> {
  return typeof ack === 'function' ? ack : () => {};
}

function sha256(text: string) {
  return createHash('sha256').update(text).digest();
}

function readJson<T>(file: string | null): T | null {
  if (!file) return null;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
  } catch {
    return null;
  }
}

function writeJson(file: string | null, data: unknown, log: (m: string) => void) {
  if (!file) return;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
    fs.renameSync(tmp, file); // atomic swap: a crash never leaves half a file
  } catch (err) {
    log(`could not save ${path.basename(file)}: ${(err as Error).message}`);
  }
}
