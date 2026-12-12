import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { io as connect, type Socket } from 'socket.io-client';
import { createApp, type AppOptions } from '../server/app';
import type { PlayedItem, QueueState, Stats } from '../server/types';

const PASSWORD = 'test-password';
const vid = (n: number) => `video${String(n).padStart(6, '0')}`;
const link = (n: number) => `https://www.youtube.com/watch?v=${vid(n)}`;

type Running = Awaited<ReturnType<typeof start>>;
const running: Running[] = [];
const sockets: Socket[] = [];

async function start(opts: Partial<AppOptions> = {}) {
  const server = createApp({ adminPassword: PASSWORD, fetchTitle: async () => null, ...opts });
  await new Promise<void>((r) => server.httpServer.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(server.httpServer.address() as AddressInfo).port}`;
  const s = { ...server, base };
  running.push(s);
  return s;
}

async function stop(s: Running) {
  s.io.close();
  await new Promise((r) => s.httpServer.close(r));
}

afterEach(async () => {
  sockets.splice(0).forEach((s) => s.disconnect());
  await Promise.all(running.splice(0).map(stop));
});

function guest(base: string) {
  const s = connect(base, { transports: ['websocket'], forceNew: true });
  sockets.push(s);
  return s;
}

async function login(base: string, password = PASSWORD) {
  const res = await fetch(`${base}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  return { status: res.status, body: (await res.json()) as { token?: string; message?: string } };
}

async function admin(base: string, role: 'admin' | 'player' = 'admin') {
  const { body } = await login(base);
  const s = connect(`${base}/admin`, { transports: ['websocket'], forceNew: true, auth: { token: body.token, role } });
  sockets.push(s);
  await new Promise<void>((resolve, reject) => {
    s.once('connect', resolve);
    s.once('connect_error', reject);
  });
  return s;
}

const ask = (s: Socket, event: string, payload: object = {}) =>
  s.timeout(3000).emitWithAck(event, payload) as Promise<{ ok: boolean; error?: string; message?: string; data?: any }>;

/** Waits until a state event satisfies `check`. */
function waitState(s: Socket, check: (st: QueueState) => boolean) {
  return new Promise<QueueState>((resolve) => {
    const on = (st: QueueState) => {
      if (check(st)) {
        s.off('state', on);
        resolve(st);
      }
    };
    s.on('state', on);
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('HTTP', () => {
  it('health and state are public', async () => {
    const s = await start();
    expect((await fetch(`${s.base}/api/health`)).status).toBe(200);
    const st = (await (await fetch(`${s.base}/api/state`)).json()) as QueueState;
    expect(st.nowPlaying).toBeNull();
  });

  it('wrong password is refused and locks after 5 tries', async () => {
    const s = await start();
    for (let i = 0; i < 5; i++) expect((await login(s.base, 'nope')).status).toBe(401);
    const locked = await login(s.base, PASSWORD);
    expect(locked.status).toBe(429);
  });

  it('right password gives a token that /api/me accepts, and logout revokes it', async () => {
    const s = await start();
    const { body } = await login(s.base);
    const auth = { authorization: `Bearer ${body.token}` };
    expect((await fetch(`${s.base}/api/me`, { headers: auth })).status).toBe(200);
    await fetch(`${s.base}/api/logout`, { method: 'POST', headers: auth });
    expect((await fetch(`${s.base}/api/me`, { headers: auth })).status).toBe(401);
  });
});

describe('guests', () => {
  it('a guest can add a song and every guest sees it live', async () => {
    const s = await start();
    const a = guest(s.base);
    const b = guest(s.base);
    const seen = waitState(b, (st) => st.nowPlaying?.videoId === vid(1));
    const res = await ask(a, 'queue:add', { url: link(1), name: 'Ploy' });
    expect(res.ok).toBe(true);
    const st = await seen;
    expect(st.nowPlaying).toMatchObject({ videoId: vid(1), addedBy: 'Ploy' });
  });

  it('accepts short, mobile, shorts and music links', async () => {
    const s = await start();
    const g = guest(s.base);
    for (const url of [
      `https://youtu.be/${vid(1)}?si=abc`,
      `https://m.youtube.com/watch?v=${vid(2)}&t=30s`,
      `https://www.youtube.com/shorts/${vid(3)}`,
      `https://music.youtube.com/watch?v=${vid(4)}&list=RDAMVM`,
    ]) {
      expect((await ask(g, 'queue:add', { url })).ok, url).toBe(true);
    }
    expect(s.queue.items).toHaveLength(4);
  });

  it('rejects non-YouTube links, playlist-only links, and duplicates with clear messages', async () => {
    const s = await start();
    const g = guest(s.base);
    expect(await ask(g, 'queue:add', { url: 'https://example.com' })).toMatchObject({ ok: false, error: 'invalid_link' });
    const pl = await ask(g, 'queue:add', { url: 'https://www.youtube.com/playlist?list=PL123' });
    expect(pl.error).toBe('invalid_link');
    expect(pl.message).toContain('playlist');
    await ask(g, 'queue:add', { url: link(1) });
    expect(await ask(g, 'queue:add', { url: `https://youtu.be/${vid(1)}` })).toMatchObject({ ok: false, error: 'duplicate' });
    expect(await ask(g, 'queue:add', { nonsense: 1 })).toMatchObject({ ok: false, error: 'bad_request' });
  });

  it('50 guests adding at the same moment: every song lands once, no conflicts', async () => {
    const s = await start();
    const guests = Array.from({ length: 50 }, () => guest(s.base));
    await Promise.all(guests.map((g) => new Promise((r) => (g.connected ? r(null) : g.once('connect', () => r(null))))));
    const results = await Promise.all(guests.map((g, i) => ask(g, 'queue:add', { url: link(i + 1), clientId: `c${i}` })));
    expect(results.every((r) => r.ok)).toBe(true);
    const videos = s.queue.items.map((i) => i.videoId);
    expect(new Set(videos).size).toBe(50);
    const positions = results.map((r) => r.data.position).sort((x, y) => x - y);
    expect(positions).toEqual(Array.from({ length: 50 }, (_, i) => i)); // each got its own place in line
    // and a late joiner gets the same full list
    const late = guest(s.base);
    const st = await waitState(late, () => true);
    expect(1 + st.upNext.length).toBe(50);
  });

  it('the same song pasted by 10 guests at once is only added once', async () => {
    const s = await start();
    const guests = Array.from({ length: 10 }, () => guest(s.base));
    const results = await Promise.all(guests.map((g) => ask(g, 'queue:add', { url: link(7) })));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(s.queue.items).toHaveLength(1);
  });

  it('respects the per-guest limit, cooldown and "closed" switch', async () => {
    const s = await start({ maxPerGuest: 2 });
    const g = guest(s.base);
    expect((await ask(g, 'queue:add', { url: link(1), clientId: 'me' })).ok).toBe(true);
    expect((await ask(g, 'queue:add', { url: link(2), clientId: 'me' })).ok).toBe(true);
    expect((await ask(g, 'queue:add', { url: link(3), clientId: 'me' })).ok).toBe(true); // first one is playing, so 2 waiting
    expect(await ask(g, 'queue:add', { url: link(4), clientId: 'me' })).toMatchObject({ ok: false, error: 'too_many' });

    s.queue.updateSettings({ accepting: false });
    expect(await ask(g, 'queue:add', { url: link(5), clientId: 'other' })).toMatchObject({ ok: false, error: 'closed' });

    const s2 = await start({ addCooldownSeconds: 30 });
    const g2 = guest(s2.base);
    expect((await ask(g2, 'queue:add', { url: link(1), clientId: 'x' })).ok).toBe(true);
    expect(await ask(g2, 'queue:add', { url: link(2), clientId: 'x' })).toMatchObject({ ok: false, error: 'cooldown' });
  });

  it('a guest can cancel only their own waiting song', async () => {
    const s = await start();
    const g = guest(s.base);
    await ask(g, 'queue:add', { url: link(1), clientId: 'me' });
    const mine = await ask(g, 'queue:add', { url: link(2), clientId: 'me' });
    const theirs = await ask(g, 'queue:add', { url: link(3), clientId: 'them' });
    expect((await ask(g, 'queue:withdraw', { id: theirs.data.id, clientId: 'me' })).ok).toBe(false);
    expect((await ask(g, 'queue:withdraw', { id: mine.data.id, clientId: 'me' })).ok).toBe(true);
    expect(s.queue.items.map((i) => i.videoId)).toEqual([vid(1), vid(3)]);
  });

  it('guests cannot use admin actions', async () => {
    const s = await start();
    const g = guest(s.base);
    await ask(g, 'queue:add', { url: link(1) });
    g.emit('admin:remove', { id: s.queue.items[0].id });
    g.emit('player:ended', { id: s.queue.items[0].id });
    await sleep(200);
    expect(s.queue.items).toHaveLength(1);
  });
});

describe('admin', () => {
  it('cannot connect without a valid token', async () => {
    const s = await start();
    const bad = connect(`${s.base}/admin`, { transports: ['websocket'], forceNew: true, auth: { token: 'forged' } });
    sockets.push(bad);
    const err = await new Promise<Error>((r) => bad.once('connect_error', r));
    expect(err.message).toBe('unauthorized');
  });

  it('reorders, plays next, deletes and clears; guests see every change', async () => {
    const s = await start();
    const g = guest(s.base);
    for (let i = 1; i <= 5; i++) await ask(g, 'queue:add', { url: link(i) });
    const a = await admin(s.base);
    const id = (n: number) => s.queue.items.find((i) => i.videoId === vid(n))!.id;

    // drag song 5 to just before song 2
    let seen = waitState(g, (st) => st.upNext[0]?.videoId === vid(5));
    expect((await ask(a, 'admin:move', { id: id(5), beforeId: id(2) })).ok).toBe(true);
    await seen;
    // drag song 2 to the end
    expect((await ask(a, 'admin:move', { id: id(2), beforeId: null })).ok).toBe(true);
    expect(s.queue.items.map((i) => i.videoId)).toEqual([vid(1), vid(5), vid(3), vid(4), vid(2)]);
    // play song 4 next
    expect((await ask(a, 'admin:playNext', { id: id(4) })).ok).toBe(true);
    expect(s.queue.items.map((i) => i.videoId)).toEqual([vid(1), vid(4), vid(5), vid(3), vid(2)]);
    // delete song 3
    seen = waitState(g, (st) => !st.upNext.some((i) => i.videoId === vid(3)));
    expect((await ask(a, 'admin:remove', { id: id(3) })).ok).toBe(true);
    await seen;
    // trying to move the playing song is refused with a message
    const refused = await ask(a, 'admin:move', { id: id(1), beforeId: null });
    expect(refused.ok).toBe(false);
    expect(refused.message).toBeTruthy();
    // clear the rest
    expect((await ask(a, 'admin:clear')).ok).toBe(true);
    expect(s.queue.items.map((i) => i.videoId)).toEqual([vid(1)]);
  });

  it('rejects bad input', async () => {
    const s = await start();
    const a = await admin(s.base);
    expect(await ask(a, 'admin:volume', { volume: 'loud' })).toMatchObject({ ok: false });
    expect(await ask(a, 'admin:joinUrl', { url: 'javascript:alert(1)' })).toMatchObject({ ok: false });
    expect(await ask(a, 'admin:requeue', { videoId: 'not a video' })).toMatchObject({ ok: false });
  });

  it('settings change live: pause, volume, max length, accepting, guest link', async () => {
    const s = await start();
    const a = await admin(s.base);
    const g = guest(s.base);
    const seen = waitState(g, (st) => st.paused && st.volume === 40 && st.maxDurationSec === 420 && !st.accepting);
    await ask(a, 'admin:pause', { paused: true });
    await ask(a, 'admin:volume', { volume: 40 });
    await ask(a, 'admin:maxDuration', { minutes: 7 });
    await ask(a, 'admin:accepting', { accepting: false });
    await seen;
    expect((await ask(a, 'admin:joinUrl', { url: 'https://party.example.com' })).ok).toBe(true);
    expect(s.queue.snapshot().joinUrl).toBe('https://party.example.com');
  });

  it('history: played songs can be put back in the queue', async () => {
    const s = await start();
    const g = guest(s.base);
    await ask(g, 'queue:add', { url: link(1) });
    await ask(g, 'queue:add', { url: link(2) });
    const a = await admin(s.base);
    const history = new Promise<PlayedItem[]>((r) => a.on('history', (h: PlayedItem[]) => h.length && r(h)));
    await ask(a, 'admin:skip', { id: s.queue.items[0].id });
    const h = await history;
    expect(h[0]).toMatchObject({ videoId: vid(1), result: 'skipped' });
    expect((await ask(a, 'admin:requeue', { videoId: vid(1), next: true })).ok).toBe(true);
    expect(s.queue.items.map((i) => i.videoId)).toEqual([vid(2), vid(1)]);
    expect(await ask(a, 'admin:requeue', { videoId: vid(1) })).toMatchObject({ ok: false }); // already queued
  });
});

describe('player screen', () => {
  it('auto-advances on "ended" exactly once, even if reported twice', async () => {
    const s = await start();
    const g = guest(s.base);
    for (let i = 1; i <= 3; i++) await ask(g, 'queue:add', { url: link(i) });
    const p = await admin(s.base, 'player');
    const first = s.queue.items[0].id;
    // e.g. two player tabs, or YouTube firing "ended" twice
    await Promise.all([ask(p, 'player:ended', { id: first }), ask(p, 'player:ended', { id: first })]);
    expect(s.queue.items.map((i) => i.videoId)).toEqual([vid(2), vid(3)]);
  });

  it('a video that cannot play is skipped and marked failed', async () => {
    const s = await start();
    const g = guest(s.base);
    await ask(g, 'queue:add', { url: link(1) });
    await ask(g, 'queue:add', { url: link(2) });
    const p = await admin(s.base, 'player');
    await ask(p, 'player:error', { id: s.queue.items[0].id, code: 150, videoId: vid(1) });
    expect(s.queue.items.map((i) => i.videoId)).toEqual([vid(2)]);
    expect(s.queue.history[0].result).toBe('failed');
  });

  it('fills in the title and shares play progress with guests', async () => {
    const s = await start();
    const g = guest(s.base);
    await ask(g, 'queue:add', { url: link(1) });
    const p = await admin(s.base, 'player');
    const id = s.queue.items[0].id;
    const titled = waitState(g, (st) => st.nowPlaying?.title === 'Song title');
    await ask(p, 'player:title', { id, title: 'Song title' });
    await titled;
    const progress = new Promise<any>((r) => g.on('progress', (pr) => pr && r(pr)));
    p.emit('player:progress', { id, position: 42, duration: 200, playing: true });
    expect(await progress).toMatchObject({ id, position: 42, duration: 200 });
  });

  it('admins see how many guests and player screens are online', async () => {
    const s = await start();
    guest(s.base);
    guest(s.base);
    const a = await admin(s.base);
    await admin(s.base, 'player');
    const stats = await new Promise<Stats>((r) => a.on('stats', (st: Stats) => st.players === 1 && st.guests === 2 && r(st)));
    expect(stats).toMatchObject({ guests: 2, players: 1 });
  });
});

describe('restart', () => {
  it('keeps the queue, history and admin login after a restart, but not an old guest link', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ypq-test-'));
    try {
      const s1 = await start({ dataDir, publicUrl: 'https://old-tunnel.trycloudflare.com' });
      const g = guest(s1.base);
      for (let i = 1; i <= 3; i++) await ask(g, 'queue:add', { url: link(i) });
      const { body } = await login(s1.base);
      s1.queue.finish(s1.queue.items[0].id);
      await stop(s1);
      running.splice(running.indexOf(s1), 1);

      const s2 = await start({ dataDir });
      expect(s2.queue.items.map((i) => i.videoId)).toEqual([vid(2), vid(3)]);
      expect(s2.queue.history[0].videoId).toBe(vid(1));
      expect(s2.queue.snapshot().joinUrl).toBeNull();
      const me = await fetch(`${s2.base}/api/me`, { headers: { authorization: `Bearer ${body.token}` } });
      expect(me.status).toBe(200);
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it('a broken save file does not stop the server', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ypq-test-'));
    try {
      fs.writeFileSync(path.join(dataDir, 'queue.json'), '{not json');
      const s = await start({ dataDir });
      expect(s.queue.items).toEqual([]);
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });
});

describe('search and playlists', () => {
  const fakeFind = async (q: string) => {
    if (q === 'boom') throw new Error('เปิด playlist นี้ไม่ได้');
    return { kind: 'search' as const, items: [{ videoId: vid(1), title: `hit for ${q}`, author: 'x', durationSec: 200 }] };
  };

  it('/api/find answers, reports errors in Thai, and limits each IP', async () => {
    const s = await start({ findSongs: fakeFind });
    const r = await fetch(`${s.base}/api/find?q=love`);
    expect(await r.json()).toMatchObject({ kind: 'search', items: [{ videoId: vid(1), title: 'hit for love' }] });
    expect((await fetch(`${s.base}/api/find?q=`)).status).toBe(400);
    const bad = await fetch(`${s.base}/api/find?q=boom`);
    expect(bad.status).toBe(502);
    expect((await bad.json()).message).toContain('playlist');
    const statuses = await Promise.all(Array.from({ length: 65 }, () => fetch(`${s.base}/api/find?q=a`).then((x) => x.status)));
    expect(statuses).toContain(429);
  });

  it('admin can add a whole playlist at once, skipping songs already queued; guests cannot', async () => {
    const s = await start();
    const g = guest(s.base);
    await ask(g, 'queue:add', { url: link(1) });
    g.emit('admin:addMany', { items: [{ videoId: vid(9) }] });
    await sleep(100);
    expect(s.queue.hasVideo(vid(9))).toBe(false);
    const a = await admin(s.base);
    const items = [1, 2, 3, 2].map((n) => ({ videoId: vid(n), title: `song ${n}` }));
    expect(await ask(a, 'admin:addMany', { items })).toMatchObject({ ok: true, data: { added: 2 } });
    expect(s.queue.items.map((it) => it.videoId)).toEqual([vid(1), vid(2), vid(3)]);
    expect(s.queue.items[1].title).toBe('song 2');
    expect(await ask(a, 'admin:addMany', { items })).toMatchObject({ ok: false });
    expect(await ask(a, 'admin:addMany', { items: [{ videoId: 'nope' }] })).toMatchObject({ ok: false, error: 'bad_request' });
  });

  it('parses playlist links', async () => {
    const { parsePlaylistId, findSongs } = await import('../server/youtube');
    expect(parsePlaylistId('https://www.youtube.com/playlist?list=PLabcdefghijk')).toBe('PLabcdefghijk');
    expect(parsePlaylistId('music.youtube.com/playlist?list=OLAK5uy_abc')).toBe('OLAK5uy_abc');
    expect(parsePlaylistId('https://example.com/?list=PLabcdefghijk')).toBeNull();
    expect(parsePlaylistId('hello world')).toBeNull();
    // video links and foreign links never reach YouTube
    expect(await findSongs(link(1))).toMatchObject({ kind: 'video', items: [{ videoId: vid(1) }] });
    await expect(findSongs('https://vimeo.com/123')).rejects.toThrow('ไม่ใช่ลิงก์ YouTube');
  });
});
