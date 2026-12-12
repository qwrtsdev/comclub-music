import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, Expand, Pause, Play, SkipForward, LogOut } from 'lucide-react';
import type { QueueItem, QueueState } from '../../../server/types';
import { useAdmin } from '../lib/admin';
import { call, useQueue, useServerEvent, type AdminSocket } from '../lib/socket';
import { titleOf } from '../lib/util';
import { cn } from '@/lib/utils';
import { AnimatePresence, motion } from 'motion/react';
import { Button, Equalizer, Header, IconButton, JoinQr, LoginCard, PixelLoader, ProgressBar, Section, SongRow, SongTitle } from '../components/ui';
import { DitherBackdrop } from '../components/DitherBackdrop';
import { EASE_OUT, ENTER, EXIT, MOVE, RollNumber, SwapIcon } from '../components/motion';

// YouTube player error codes
const YT_ERRORS: Record<number, string> = {
  2: 'ลิงก์วิดีโอไม่ถูกต้อง',
  5: 'เบราว์เซอร์เล่นวิดีโอนี้ไม่ได้',
  100: 'วิดีโอถูกลบหรือเป็นส่วนตัว',
  101: 'เจ้าของวิดีโอไม่อนุญาตให้เล่นนอก YouTube',
  150: 'เจ้าของวิดีโอไม่อนุญาตให้เล่นนอก YouTube',
};
const WATCHDOG_MS = 45_000; // skip a video that never starts
const PROGRESS_EVERY_MS = 3_000;

export default function PlayerPage() {
  const { status, socket, login, logout } = useAdmin('player');
  const { state, online } = useQueue(socket);
  const progress = useServerEvent(socket, 'progress', null);
  const stats = useServerEvent(socket, 'stats', null);
  const [started, setStarted] = useState(false);

  if (status !== 'logged-in' || !socket) {
    return (
      <div className="grid h-dvh place-items-center overflow-hidden px-5">
        <div className="w-full max-w-md">
          <Header subtitle="จอเล่นเพลง" />
          <div className="mt-8">
            {status === 'checking' ? (
              <span className="pixel-skeleton block h-56 rounded-region" />
            ) : (
              <LoginCard title="เข้าสู่ระบบจอเล่นเพลง" hint="เปิดหน้านี้บนเครื่องที่ต่อลำโพงเครื่องเดียว" onLogin={login} />
            )}
          </div>
        </div>
      </div>
    );
  }

  const joinUrl = state?.joinUrl || `${window.location.origin}/`;
  const isLocalOnly = !state?.joinUrl && /^(localhost|127\.|\[::1\])/.test(window.location.hostname);
  const cur = state?.nowPlaying;

  return (
    // one screen, never scrolls; header and content form one block centred on it
    <div className="grid h-dvh place-items-center overflow-hidden px-5 py-4">
      <DitherBackdrop videoId={state?.nowPlaying?.videoId} />
      <div
        className={cn(
          'grid w-fit max-w-full grid-cols-1 gap-x-6 gap-y-4',
          // video width: as wide as fits beside the side column and above the title, in 16:9
          '[--vw:min(calc(100vw-2.5rem),calc((100dvh-17rem)*16/9))]',
          'lg:grid-cols-[var(--vw)_360px] lg:[--vw:min(calc(100vw-360px-4rem),calc((100dvh-17rem)*16/9))]',
        )}
      >
        <Header
          className="lg:col-span-2"
          subtitle="จอเล่นเพลง"
          online={online}
          right={
            <IconButton label="ออกจากระบบ" className="hover:bg-destructive/12 hover:text-destructive" onClick={logout}>
              <LogOut className="size-4" />
            </IconButton>
          }
        />

        {stats && stats.players > 1 && (
          <div className="flex items-center gap-3 rounded-row bg-warning/12 px-4 py-3 text-sm text-warning lg:col-span-2">
            <AlertTriangle className="size-4 shrink-0" />
            มีจอเล่นเพลงเปิดอยู่ {stats.players} จอ เพลงอาจดังซ้อนกัน ปิดหน้า /player ที่ไม่ได้ใช้
          </div>
        )}

        <div className="w-(--vw) min-w-0">
          <VideoArea socket={socket} state={state} started={started} onStart={() => setStarted(true)} />
          {/* reserve the title row so the block doesn't jump when a song starts */}
          <div className="mt-4 flex min-h-[4.75rem] items-start justify-between gap-4">
            {cur && state && (
              <>
                <AnimatePresence mode="popLayout" initial={false}>
                  <motion.div key={cur.id} className="min-w-0" exit={{ opacity: 0, y: -6, transition: EXIT }}>
                    <motion.div
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ ...ENTER, delay: 0.06 }}
                      className="mb-0.5 flex items-center gap-2 text-sm text-ink-200"
                    >
                      <Equalizer paused={state.paused} /> {state.paused ? 'หยุดชั่วคราว' : 'กำลังเล่น'}
                      <span className="text-ink-400">{cur.addedBy ? `ขอโดย ${cur.addedBy}` : 'ไม่ระบุชื่อ'}</span>
                    </motion.div>
                    <motion.div
                      initial={{ clipPath: 'inset(0 100% 0 0)' }}
                      animate={{ clipPath: 'inset(0 0% 0 0)' }}
                      transition={{ duration: 0.45, ease: EASE_OUT }}
                      className="line-clamp-1 text-[clamp(1.5rem,0.9rem+1.4vw,2.25rem)] leading-[1.2] font-bold tracking-[-0.02em] text-white"
                    >
                      <SongTitle text={titleOf(cur)} />
                    </motion.div>
                  </motion.div>
                </AnimatePresence>
                <Controls socket={socket} state={state} />
              </>
            )}
          </div>
          <div className="h-6">{cur && state && <ProgressBar progress={progress} paused={state.paused} itemId={cur.id} />}</div>
        </div>

        {/* read from across the room: a notch bigger than the admin/guest pages */}
        <aside className="flex min-h-0 flex-col gap-4 text-base [&_h2]:text-lg [&_.text-\[13px\]]:text-sm">
          {/* the QR is the message: no link to read off a TV, the words just say what to do */}
          <Section region className="shrink-0">
            <div className="flex items-center gap-4">
              <JoinQr url={joinUrl} size={128} />
              <div className="min-w-0">
                <h2 className="text-lg leading-tight font-semibold text-white">สแกนเพื่อขอเพลง</h2>
                <p className="mt-1.5 text-[15px] text-ink-400">เปิดกล้องมือถือ ค้นหาเพลงแล้วส่งเข้าคิวได้เลย</p>
                {isLocalOnly && (
                  <p className="mt-2 text-sm text-warning">
                    ตอนนี้ใช้ได้แค่ในเครื่องนี้ ให้แขกเข้าจากมือถือได้ด้วย <code className="whitespace-nowrap">npm run share</code>
                  </p>
                )}
              </div>
            </div>
          </Section>

          <Section
            region
            className="hidden min-h-0 flex-1 flex-col lg:flex"
            title={
              <>
                ต่อไป
                {state && state.upNext.length > 0 && <RollNumber value={state.upNext.length} className="font-normal text-ink-400" />}
              </>
            }
          >
            {!state ? (
              <div className="grid gap-1.5">
                {[0, 1, 2].map((i) => (
                  <span key={i} className="pixel-skeleton h-[66px] rounded-row" />
                ))}
              </div>
            ) : state.upNext.length === 0 ? (
              <p className="px-2 pb-2 text-ink-400">คิวว่าง สแกน QR ด้านบนเพื่อขอเพลง</p>
            ) : (
              <UpNextFit items={state.upNext} />
            )}
          </Section>
        </aside>
      </div>
    </div>
  );
}

/**
 * Up next, for the big screen. Only rows that fit whole are shown: no row is
 * cut at the bottom. When a song ends the list moves up and the next waiting
 * row fades and slides in where the space opened.
 */
const SHOWN = 30; // never more on screen than this; keeps the hidden part small
const FOOT_PX = 32; // room for the "และอีก N เพลง" line
function UpNextFit({ items }: { items: QueueItem[] }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const [fit, setFit] = useState(0);
  const [footTop, setFootTop] = useState(0);
  const total = useRef(items.length);
  total.current = items.length;

  // count the rows whose bottom edge is inside the box (layout positions: transforms don't count);
  // when some must stay hidden, keep room for the "และอีก N เพลง" line under the last row
  const measure = useCallback(() => {
    const box = boxRef.current, list = listRef.current;
    if (!box || !list) return;
    const lis = Array.from(list.children) as HTMLElement[];
    const count = (limit: number) => {
      let n = 0;
      for (const li of lis) {
        if (li.offsetTop + li.offsetHeight > limit) break;
        n++;
      }
      return n;
    };
    let n = count(box.clientHeight);
    if (n < total.current) n = count(box.clientHeight - FOOT_PX);
    setFit(n);
    const lastRow = lis[n - 1];
    setFootTop(lastRow ? lastRow.offsetTop + lastRow.offsetHeight + 6 : 0);
  }, []);
  useLayoutEffect(measure, [items, measure]);
  useEffect(() => {
    const ro = new ResizeObserver(measure);
    ro.observe(boxRef.current!);
    ro.observe(listRef.current!);
    return () => ro.disconnect();
  }, [measure]);

  return (
    <div ref={boxRef} className="relative min-h-0 flex-1 overflow-hidden">
      <ol ref={listRef} className="absolute inset-x-0 top-0 grid grid-cols-1 content-start gap-1.5">
        <AnimatePresence initial={false}>
          {items.slice(0, SHOWN).map((it, i) => {
            const shown = i < fit;
            return (
              <motion.li
                key={it.id}
                layout="position"
                aria-hidden={!shown}
                initial={{ opacity: 0, y: 16 }}
                animate={shown ? { opacity: 1, y: 0 } : { opacity: 0, y: 16 }}
                exit={{ opacity: 0, transition: EXIT }}
                // the row that comes into view waits for the list to finish moving up
                transition={{ layout: MOVE, default: { ...ENTER, duration: 0.32, delay: shown ? 0.18 : 0 } }}
              >
                <SongRow item={it} index={i + 1} className="[&_.line-clamp-1]:line-clamp-2 [&_.tnum]:text-base" />
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ol>
      <AnimatePresence>
        {items.length > fit && (
          <motion.p
            key="more"
            initial={{ opacity: 0, y: footTop }}
            animate={{ opacity: 1, y: footTop }}
            exit={{ opacity: 0, transition: EXIT }}
            transition={{ y: MOVE, opacity: ENTER }}
            className="absolute inset-x-0 top-0 flex h-8 items-center justify-center gap-1 text-[15px] text-ink-400"
          >
            และอีก <RollNumber value={items.length - fit} className="text-ink-200" /> เพลง
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}

function Controls({ socket, state }: { socket: AdminSocket; state: QueueState }) {
  const run = async (event: string, payload: object) => {
    const res = await call(socket, event, payload);
    if (!res.ok) toast.error(res.message);
  };
  return (
    <div className="flex shrink-0 gap-1">
      <IconButton label={state.paused ? 'เล่นต่อ' : 'หยุดชั่วคราว'} shortcut="Space" onClick={() => run('admin:pause', { paused: !state.paused })}>
        <SwapIcon id={state.paused ? 'play' : 'pause'}>{state.paused ? <Play className="size-5 translate-x-px" /* optical centre: the triangle is heavier on the left */ /> : <Pause className="size-5" />}</SwapIcon>
      </IconButton>
      <IconButton label="ข้ามเพลง" shortcut="N" onClick={() => run('admin:skip', { id: state.nowPlaying?.id })}>
        <SkipForward className="size-5" />
      </IconButton>
      <IconButton label="เต็มจอ" shortcut="F" onClick={() => document.querySelector('#video-area')?.requestFullscreen?.().catch(() => {})}>
        <Expand className="size-5" />
      </IconButton>
    </div>
  );
}

/**
 * The YouTube player. It never decides what to play: it plays whatever the
 * server says is "now playing", and reports back when a song ends or fails.
 */
function VideoArea({ socket, state, started, onStart }: { socket: AdminSocket; state: QueueState | null; started: boolean; onStart: () => void }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YT.Player | null>(null);
  const [ready, setReady] = useState(false);
  /** between asking YouTube for a song and it actually showing: draw a skeleton, not a black blink */
  const [loading, setLoading] = useState(false);
  // never cover the video for long: ads or "click to play" prompts must stay visible and clickable
  useEffect(() => {
    if (!loading) return;
    const t = window.setTimeout(() => setLoading(false), 2500);
    return () => window.clearTimeout(t);
  }, [loading]);
  const stateRef = useRef(state);
  stateRef.current = state;
  const loadedId = useRef<string | null>(null);
  const reported = useRef<string | null>(null); // item id already reported as ended/failed
  const titleSent = useRef<string | null>(null);
  const watchdog = useRef<number | undefined>(undefined);

  const report = useCallback(
    (event: 'player:ended' | 'player:error', extra: object = {}) => {
      window.clearTimeout(watchdog.current);
      const id = loadedId.current;
      if (!id || reported.current === id) return;
      reported.current = id;
      void call(socket, event, { id, ...extra });
    },
    [socket],
  );

  // 1. create the YouTube player after the "start" click (browsers need a click before sound)
  useEffect(() => {
    if (!started || playerRef.current || !hostRef.current) return;
    let cancelled = false;
    void loadYouTubeApi().then(() => {
      if (cancelled || !hostRef.current) return;
      const el = document.createElement('div');
      hostRef.current.replaceChildren(el);
      playerRef.current = new YT.Player(el, {
        width: '100%',
        height: '100%',
        playerVars: { autoplay: 1, controls: 1, rel: 0, playsinline: 1, iv_load_policy: 3 },
        events: {
          onReady: () => setReady(true),
          onStateChange: (e) => onStateChange(e.data),
          onError: (e) => {
            const code = Number(e.data);
            const cur = stateRef.current?.nowPlaying;
            toast.error(`เล่นเพลงนี้ไม่ได้: ${YT_ERRORS[code] ?? `YouTube error ${code}`} ข้ามไปเพลงถัดไป`);
            setLoading(false);
            report('player:error', { code, videoId: cur?.videoId });
          },
        },
      });
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started]);

  function onStateChange(ps: number) {
    const player = playerRef.current;
    const s = stateRef.current;
    if (!player || !s) return;
    const cur = s.nowPlaying;
    const isCurrent = cur && cur.id === loadedId.current;
    // any sign of life from YouTube (buffering included) hands the screen back to the iframe
    if (isCurrent && ps !== YT.PlayerState.UNSTARTED) setLoading(false);

    if (ps === YT.PlayerState.PLAYING && isCurrent) {
      window.clearTimeout(watchdog.current);
      // fill in the title if the server couldn't look it up
      if (!cur.title && titleSent.current !== cur.id) {
        const t = (player as unknown as { getVideoData?: () => { title?: string } }).getVideoData?.().title;
        if (t) {
          titleSent.current = cur.id;
          void call(socket, 'player:title', { id: cur.id, title: t });
        }
      }
      // too long? (live streams report 0 and are let through)
      const duration = player.getDuration();
      if (s.maxDurationSec > 0 && duration > s.maxDurationSec + 5) {
        toast.message(`เพลงนี้ยาว ${Math.round(duration / 60)} นาที เกินที่ตั้งไว้ ${Math.round(s.maxDurationSec / 60)} นาที ข้ามให้แล้ว`);
        report('player:error', { code: 'too_long', videoId: cur.videoId });
        return;
      }
      sendProgress();
    }

    // someone used YouTube's own play/pause on this screen: tell everyone
    if (isCurrent) {
      const nearEnd = player.getDuration() - player.getCurrentTime() < 1.5; // YouTube may pause right before "ended"
      if (ps === YT.PlayerState.PAUSED && !s.paused && !nearEnd) void call(socket, 'admin:pause', { paused: true });
      if (ps === YT.PlayerState.PLAYING && s.paused) void call(socket, 'admin:pause', { paused: false });
      if (ps === YT.PlayerState.PAUSED) sendProgress();
    }

    if (ps === YT.PlayerState.ENDED) report('player:ended');
  }

  function sendProgress() {
    const player = playerRef.current;
    const id = loadedId.current;
    if (!player || !id || stateRef.current?.nowPlaying?.id !== id) return;
    const duration = player.getDuration() || 0;
    if (!duration) return;
    socket.emit('player:progress', {
      id,
      position: player.getCurrentTime() || 0,
      duration,
      playing: player.getPlayerState() === YT.PlayerState.PLAYING,
    });
  }

  // 2. make the player match the queue whenever the queue changes
  useEffect(() => {
    const player = playerRef.current;
    if (!ready || !player || !state) return;
    const cur = state.nowPlaying;
    player.setVolume(state.volume);

    if (!cur) {
      if (loadedId.current) player.stopVideo();
      loadedId.current = null;
      setLoading(false);
      return;
    }
    if (cur.id !== loadedId.current) {
      loadedId.current = cur.id;
      setLoading(true);
      if (state.paused) player.cueVideoById(cur.videoId);
      else player.loadVideoById(cur.videoId);
      // a video that never starts (blocked, region-locked, bad network) is skipped
      window.clearTimeout(watchdog.current);
      const id = cur.id;
      watchdog.current = window.setTimeout(() => {
        const s = stateRef.current;
        if (loadedId.current !== id || s?.paused) return;
        const ps = player.getPlayerState();
        if (ps !== YT.PlayerState.PLAYING && ps !== YT.PlayerState.PAUSED) {
          toast.error('เพลงนี้โหลดไม่ขึ้น ข้ามไปเพลงถัดไป');
          report('player:error', { code: 'timeout', videoId: cur.videoId });
        }
      }, WATCHDOG_MS);
      return;
    }
    const ps = player.getPlayerState();
    if (state.paused && ps === YT.PlayerState.PLAYING) player.pauseVideo();
    if (!state.paused && ![YT.PlayerState.PLAYING, YT.PlayerState.BUFFERING, YT.PlayerState.ENDED].includes(ps)) player.playVideo();
  }, [ready, state, report]);

  // 3. tell guests where the song is, every few seconds
  useEffect(() => {
    if (!ready) return;
    const t = window.setInterval(sendProgress, PROGRESS_EVERY_MS);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  // 4. keep the screen awake while the player is open
  useWakeLock(started);

  // 5. keyboard: Space pause/play, N skip, F fullscreen
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
      const s = stateRef.current;
      if (!s) return;
      if (e.code === 'Space') {
        e.preventDefault();
        void call(socket, 'admin:pause', { paused: !s.paused });
      } else if (e.key.toLowerCase() === 'n' && s.nowPlaying) {
        void call(socket, 'admin:skip', { id: s.nowPlaying.id });
      } else if (e.key.toLowerCase() === 'f') {
        void document.querySelector('#video-area')?.requestFullscreen?.().catch(() => {});
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [socket]);

  const empty = started && state && !state.nowPlaying;
  return (
    <div id="video-area" className="relative aspect-video overflow-hidden rounded-region bg-ink-900 shadow-raise ring-1 ring-white/[0.06]">
      <div ref={hostRef} className="absolute inset-0 [&>iframe]:size-full" />
      {started && (loading || !ready) && state?.nowPlaying && (
        <div className="pixel-skeleton pointer-events-none absolute inset-0 grid place-items-center" role="status">
          <div className="grid max-w-[70%] justify-items-center gap-3 rounded-row bg-ink-950/80 px-5 py-4 text-center">
            <PixelLoader />
            <p className="line-clamp-1 text-sm text-ink-200">กำลังโหลด “{titleOf(state.nowPlaying)}”</p>
          </div>
        </div>
      )}
      {!started && (
        <div className="absolute inset-0 grid place-items-center bg-ink-950 p-6 text-center">
          <div>
            <h2 className="mb-2 text-2xl font-bold text-white">พร้อมเปิดเพลง</h2>
            <p className="mx-auto mb-6 max-w-[38ch] text-sm text-ink-400">เบราว์เซอร์ต้องให้กดหนึ่งครั้งก่อน ถึงจะเล่นเสียงต่อเนื่องเองได้</p>
            <Button variant="primary" className="h-12 px-7 text-base" onClick={onStart}>
              <Play className="size-5" /> เริ่มเล่นเพลง
            </Button>
          </div>
        </div>
      )}
      {empty && (
        <div className="absolute inset-0 grid place-items-center pixel-skeleton [animation:none] p-6 text-center">
          <div>
            <h2 className="mb-1 text-2xl font-bold text-white">ยังไม่มีเพลงในคิว</h2>
            <p className="text-ink-400">สแกน <span className="acronym">QR</span> ด้านข้างเพื่อขอเพลงแรก</p>
          </div>
        </div>
      )}
    </div>
  );
}

let ytApi: Promise<void> | null = null;
function loadYouTubeApi(): Promise<void> {
  if (window.YT?.Player) return Promise.resolve();
  ytApi ??= new Promise((resolve, reject) => {
    const w = window as unknown as { onYouTubeIframeAPIReady?: () => void };
    const prev = w.onYouTubeIframeAPIReady;
    w.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve();
    };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => {
      ytApi = null;
      toast.error('โหลดตัวเล่น YouTube ไม่ได้ เช็กอินเทอร์เน็ตแล้วรีเฟรชหน้า');
      reject(new Error('youtube api failed'));
    };
    document.head.append(s);
  });
  return ytApi;
}

/** Stop the laptop's screen from sleeping (which would also stop the music on some systems). */
function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    const request = () => {
      navigator.wakeLock.request('screen').then((l) => (lock = l)).catch(() => {});
    };
    request();
    // the lock is dropped when the tab is hidden; take it again when it comes back
    const onVisible = () => document.visibilityState === 'visible' && request();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      void lock?.release();
    };
  }, [active]);
}
