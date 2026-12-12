import { useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Music2, WifiOff } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import type { Progress, QueueItem, QueueState } from '../../../server/types';
import { langOf, thumbUrl, titleOf } from '../lib/util';
import { cn } from '@/lib/utils';
import { Logo } from './Logo';
import { EASE_OUT, ENTER, MOVE } from './motion';
import { buttonVariants } from '@/components/shadcn/button';
import { Switch } from '@/components/shadcn/switch';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/shadcn/tooltip';

// ---------------------------------------------------------------- chrome

export function Header({ subtitle, online, right, className }: { subtitle?: string; online?: boolean; right?: ReactNode; className?: string }) {
  return (
    <header className={cn('flex min-h-14 flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2', className)}>
      <a href="/" className="flex items-center gap-2.5 text-white">
        <Logo className="size-7 shrink-0" />
        {/* name and page share one baseline */}
        <span className="flex items-baseline gap-2">
          <span className="text-lg font-bold tracking-tight">ComClub Music</span>
          {subtitle && <span className="text-sm text-ink-400">{subtitle}</span>}
        </span>
      </a>
      <div className="flex items-center gap-1.5">
        {right}
        {online !== undefined && <ConnectionBadge online={online} />}
      </div>
    </header>
  );
}

export function ConnectionBadge({ online }: { online: boolean }) {
  return (
    <AnimatePresence mode="popLayout" initial={false}>
      {online ? (
        <motion.span
          key="on"
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 4 }}
          transition={ENTER}
          className="ml-1.5 inline-flex items-center gap-1.5 text-xs text-ink-400"
        >
          <span className="size-1.5 rounded-full bg-success" aria-hidden /> ออนไลน์
        </motion.span>
      ) : (
        <motion.span
          key="off"
          role="status"
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 4 }}
          transition={ENTER}
          className="ml-1.5 inline-flex items-center gap-1.5 rounded-full bg-warning/15 px-2.5 py-1 text-xs font-medium text-warning"
        >
          <WifiOff className="size-3.5" /> กำลังเชื่อมต่อใหม่…
        </motion.span>
      )}
    </AnimatePresence>
  );
}

/**
 * A titled part of the page. Only `region` draws a surface around it: use it
 * when the contents really belong together (law of common region), not by default.
 */
export function Section({ title, action, children, className, region = false, id }: {
  title?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  region?: boolean;
  id?: string;
}) {
  return (
    <section id={id} className={cn(region && 'rounded-region bg-ink-900 p-2 ring-1 ring-white/[0.06] ring-inset', className)}>
      {(title || action) && (
        <div className={cn('mb-2 flex min-h-10 items-center justify-between gap-3', region && 'pr-0.5 pl-2')}>
          {title && <h2 className="flex items-center gap-2 text-base font-semibold">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

// ---------------------------------------------------------------- buttons

/** primary = lit (paper), the one main action; soft = everyday; ink = on the paper slab. */
type Variant = 'primary' | 'ghost' | 'danger' | 'soft' | 'ink';
const VARIANT: Record<Variant, string> = {
  primary: 'bg-paper text-ink hover:bg-ink-200',
  soft: 'bg-ink-800 text-ink-200 ring-1 ring-white/10 ring-inset hover:bg-ink-700 hover:text-white',
  ghost: 'text-ink-400 hover:bg-ink-800 hover:text-white',
  danger: 'text-destructive hover:bg-destructive/12',
  ink: 'bg-ink text-paper hover:bg-ink-700',
};
/** press: scale to .97 for pointer presses only (keyboard actions are not animated) */
const PRESS = 'transition-[scale,background-color,color,box-shadow] duration-150 ease-(--ease-out) active:not-focus-visible:scale-[0.97]';

export function Button({ variant = 'soft', className, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      {...props}
      className={cn(
        buttonVariants({ variant: null, size: null }), // base only: colours come from VARIANT
        // ~44px tall: text fills about half the height; more padding on the sides than top/bottom
        'h-11 gap-2 rounded-control px-4 text-[15px] font-medium',
        PRESS,
        VARIANT[variant],
        className,
      )}
    />
  );
}

/**
 * For things that are hard to undo (remove, skip, cancel). The first tap arms
 * it: red sweeps in from the left and a bar counts down 3 s. A second tap does it.
 * Stops one stray tap on a phone from deleting a song.
 */
export function ConfirmButton({ onConfirm, confirmLabel, label, children, className, variant = 'danger', reserve = false }: {
  onConfirm: () => void;
  /** what the second tap does, e.g. "ลบเพลงนี้" */
  confirmLabel: string;
  /** accessible name while not armed */
  label: string;
  children: ReactNode;
  className?: string;
  variant?: Variant;
  /** keep the button as wide as its widest label (text buttons); icon buttons may grow */
  reserve?: boolean;
}) {
  const [armed, setArmed] = useState(false);
  return (
    <Button
      type="button"
      variant={variant}
      aria-label={armed ? confirmLabel : label}
      title={label}
      className={cn('relative isolate h-9 overflow-hidden px-3 text-sm', armed && 'text-destructive-ink hover:bg-transparent', className)}
      onClick={() => {
        if (!armed) return setArmed(true);
        setArmed(false);
        onConfirm();
      }}
    >
      <AnimatePresence>
        {armed && (
          <motion.span
            aria-hidden
            className="absolute inset-0 -z-10 bg-destructive"
            initial={{ clipPath: 'inset(0 100% 0 0)' }}
            animate={{ clipPath: 'inset(0 0% 0 0)' }}
            exit={{ opacity: 0 }}
            transition={ENTER}
          >
            <motion.span
              className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-destructive-ink/40"
              initial={{ scaleX: 1 }}
              animate={{ scaleX: 0 }}
              transition={{ duration: 3, ease: 'linear' }}
              onAnimationComplete={() => setArmed(false)}
            />
          </motion.span>
        )}
      </AnimatePresence>
      {reserve ? (
        <span className="grid">
          <span className={cn('inline-flex items-center justify-center gap-1.5 whitespace-nowrap [grid-area:1/1]', armed && 'invisible')}>{children}</span>
          <span aria-hidden={!armed} className={cn('inline-flex items-center justify-center whitespace-nowrap [grid-area:1/1]', !armed && 'invisible')}>{confirmLabel}</span>
        </span>
      ) : (
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">{armed ? confirmLabel : children}</span>
      )}
    </Button>
  );
}

/** Icon-only button: 40px with an invisible 52px hit area and a tooltip (desktop). */
export function IconButton({ label, className, shortcut, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; shortcut?: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          {...props}
          aria-label={label}
          aria-keyshortcuts={shortcut}
          className={cn(
            'hit grid size-10 shrink-0 place-items-center rounded-control text-ink-400 hover:bg-ink-800 hover:text-white disabled:pointer-events-none disabled:opacity-35',
            'focus-visible:outline-2 focus-visible:outline-ink-400',
            PRESS,
            className,
          )}
        />
      </TooltipTrigger>
      <TooltipContent side="bottom" sideOffset={6}>
        {label}
        {shortcut && <kbd className="ml-2 rounded bg-ink/10 px-1 font-sans text-[11px]">{shortcut}</kbd>}
      </TooltipContent>
    </Tooltip>
  );
}

export const inputClass =
  'h-12 w-full rounded-control bg-ink px-4 text-base text-white ring-1 ring-input ring-inset placeholder:text-ink-400 outline-none transition-[box-shadow] duration-150 focus:ring-paper';

// ---------------------------------------------------------------- songs

/** A song title in its own language, so English titles can hyphenate. */
export function SongTitle({ text, className }: { text: string; className?: string }) {
  return (
    <span lang={langOf(text)} className={cn('hyphens-auto', className)} title={text}>
      {text}
    </span>
  );
}

/**
 * Video thumbnail. While the image loads a dithered sweep holds its place.
 * `layoutId` lets the same picture fly between the queue and "now playing".
 */
export function Thumb({ videoId, className, light = false, layoutId, radius = 6 }: {
  videoId: string;
  className?: string;
  /** sits on the paper slab */
  light?: boolean;
  layoutId?: string;
  radius?: number;
}) {
  return (
    <motion.div
      layoutId={layoutId}
      transition={MOVE}
      style={{ borderRadius: radius }}
      className={cn('relative aspect-video shrink-0 overflow-hidden', className)}
    >
      <ThumbLayers key={videoId} videoId={videoId} light={light} />
    </motion.div>
  );
}

function ThumbLayers({ videoId, light }: { videoId: string; light: boolean }) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div className="grid size-full place-items-center bg-ink-700">
        <Music2 className="size-5 text-ink-400" />
      </div>
    );
  }
  return (
    <>
      {!loaded && <div className={cn('absolute inset-0', light ? 'pixel-skeleton-ink' : 'pixel-skeleton')} />}
      <img
        src={thumbUrl(videoId)}
        alt=""
        loading="lazy"
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
        className={cn('absolute inset-0 size-full object-cover transition-opacity duration-200 ease-(--ease-out)', loaded ? 'opacity-100' : 'opacity-0')}
      />
      {/* alpha border: reads on any picture without adding a grey line */}
      <span className={cn('pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-inset', light ? 'ring-ink/10' : 'ring-white/10')} />
    </>
  );
}

export function SongRow({ item, index, right, highlight, note, handle, className, shared = true }: {
  item: QueueItem;
  index?: number;
  right?: ReactNode;
  highlight?: boolean;
  note?: ReactNode;
  handle?: ReactNode;
  className?: string;
  /** picture flies to "now playing" (shared layoutId). Off for draggable rows: there it must move with the row, not trail it. */
  shared?: boolean;
}) {
  return (
    <div
      className={cn(
        'group/row flex items-center gap-3 rounded-row bg-ink-800/70 p-1.5 pr-2 ring-1 ring-inset transition-colors duration-150 hover:bg-ink-800',
        highlight ? 'ring-paper/60' : 'ring-white/[0.05]',
        className,
      )}
    >
      {handle}
      {index !== undefined && <span className="tnum w-6 shrink-0 text-right text-sm text-ink-400">{index}</span>}
      <Thumb videoId={item.videoId} layoutId={shared ? `art-${item.id}` : undefined} className="w-24" />
      <div className="min-w-0 flex-1">
        <SongTitle text={titleOf(item)} className="line-clamp-1 font-medium text-white" />
        <div className="flex min-w-0 items-center gap-2 text-[13px] text-ink-400">
          <span className="truncate">{item.addedBy ? `ขอโดย ${item.addedBy}` : 'ไม่ระบุชื่อ'}</span>
          {note}
        </div>
      </div>
      {right && <div className="flex shrink-0 items-center gap-1">{right}</div>}
    </div>
  );
}

/** Small tag inside a row, e.g. "เพลงของคุณ". */
export function Tag({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn('trim shrink-0 rounded-full bg-paper px-2 py-[5px] text-[11px] font-medium whitespace-nowrap text-ink', className)}>{children}</span>;
}

export function Equalizer({ paused }: { paused?: boolean }) {
  return (
    <span className={cn('eq inline-flex h-3.5 items-end gap-[3px]', paused && 'paused')} aria-hidden>
      <i /> <i /> <i />
    </span>
  );
}

/** Seconds -> m:ss */
export function fmtTime(sec: number) {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Live position of the playing song, estimated between the player's reports. */
export function useLivePosition(progress: Progress | null, paused: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);
  if (!progress) return null;
  const elapsed = progress.playing && !paused ? (now - progress.at) / 1000 : 0;
  const position = Math.min(progress.duration || Infinity, progress.position + Math.max(0, elapsed));
  return { position, duration: progress.duration };
}

/** Progress as a transform (scaleX), never width: smooth and no layout work. Holds its space while unknown. */
export function ProgressBar({ progress, paused, itemId, light }: { progress: Progress | null; paused: boolean; itemId?: string; light?: boolean }) {
  const live = useLivePosition(progress && progress.id === itemId ? progress : null, paused);
  const known = !!live?.duration;
  const pct = known ? Math.min(1, live!.position / live!.duration) : 0;
  return (
    <div className="mt-3" aria-hidden={!known}>
      <div className={cn('relative h-1 overflow-hidden rounded-full', known ? 'bg-current/15' : light ? 'pixel-skeleton-ink' : 'pixel-skeleton')}>
        {known && (
          <div
            className="absolute inset-0 origin-left rounded-full bg-current transition-transform duration-500 ease-linear motion-reduce:transition-none"
            style={{ transform: `scaleX(${pct})` }}
          />
        )}
      </div>
      <div className="tnum mt-1.5 flex h-4 justify-between text-xs leading-4 opacity-70">
        <span>{known ? fmtTime(live!.position) : ''}</span>
        <span>{known ? fmtTime(live!.duration) : ''}</span>
      </div>
    </div>
  );
}

/**
 * The song playing now: the only lit (paper) surface and the only full-colour
 * picture on the page. When it changes, the new title is revealed with a mask
 * and the details settle one after another.
 */
export function NowPlaying({ state, progress, children, mine, empty }: {
  state: QueueState;
  progress: Progress | null;
  children?: ReactNode;
  /** true when the person looking at it asked for this song */
  mine?: boolean;
  /** what to show (with an action) when nothing plays */
  empty?: ReactNode;
}) {
  const cur = state.nowPlaying;
  if (!cur) {
    return (
      <div className="pixel-skeleton grid min-h-40 place-items-center rounded-region px-6 py-8 text-center [animation:none]">
        {empty ?? <p className="text-ink-400">ยังไม่มีเพลงเล่นอยู่</p>}
      </div>
    );
  }
  const detail = (i: number) => ({
    initial: { opacity: 0, y: 6 },
    animate: { opacity: 1, y: 0 },
    transition: { ...ENTER, delay: 0.06 + i * 0.05 },
  });
  return (
    <section aria-label="กำลังเล่น" className="rounded-region bg-paper p-3 text-ink shadow-raise sm:p-4">
      <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-[208px_1fr]">
        <Thumb videoId={cur.videoId} light layoutId={`art-${cur.id}`} radius={8} className="w-full" />
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div key={cur.id} className="min-w-0" exit={{ opacity: 0, y: -6, transition: { duration: 0.14, ease: EASE_OUT } }}>
            <motion.div {...detail(0)} className="mb-1.5 flex items-center gap-2 text-sm">
              <Equalizer paused={state.paused} /> {state.paused ? 'หยุดชั่วคราว' : 'กำลังเล่น'}
            </motion.div>
            <motion.h2
              initial={{ clipPath: 'inset(0 100% 0 0)' }}
              animate={{ clipPath: 'inset(0 0% 0 0)' }}
              transition={{ duration: 0.45, ease: EASE_OUT }}
              className="line-clamp-2 text-[clamp(1.375rem,1rem+1.6vw,2rem)] leading-[1.15] font-bold tracking-[-0.02em] text-ink"
            >
              <SongTitle text={titleOf(cur)} />
            </motion.h2>
            <motion.div {...detail(2)} className="mt-1 flex items-center gap-2 text-sm text-ink-600">
              {cur.addedBy ? `ขอโดย ${cur.addedBy}` : 'ไม่ระบุชื่อ'}
              {mine && <Tag className="bg-ink text-paper">เพลงของคุณ</Tag>}
            </motion.div>
          </motion.div>
        </AnimatePresence>
      </div>
      <ProgressBar progress={progress} paused={state.paused} itemId={cur.id} light />
      {children}
    </section>
  );
}

export function JoinQr({ url, size = 160, className }: { url: string; size?: number; className?: string }) {
  return (
    <div className={cn('inline-block rounded-[14px] bg-paper p-3', className)}>
      <QRCodeSVG value={url} size={size} level="M" marginSize={0} fgColor="#0a0a0a" bgColor="#fafafa" />
    </div>
  );
}

/** Pixel loader: 3x3 dots stepping round, for small "working…" spots. */
export function PixelLoader({ className, label = 'กำลังโหลด' }: { className?: string; label?: string }) {
  // snake order so the light walks around the square
  const order = [0, 1, 2, 5, 8, 7, 6, 3, 4];
  return (
    <span className={cn('pixel-loader', className)} role="status" aria-label={label}>
      {Array.from({ length: 9 }, (_, i) => (
        <i key={i} style={{ animationDelay: `${(order.indexOf(i) / 9) * 0.9}s` }} />
      ))}
    </span>
  );
}

export function LoginCard({ onLogin, title, hint }: { onLogin: (pw: string) => Promise<string | null>; title: string; hint?: string }) {
  const [pw, setPw] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <motion.form
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={ENTER}
      className="mx-auto w-full max-w-sm rounded-region bg-ink-900 p-5 ring-1 ring-white/[0.06] ring-inset"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError('');
        const err = await onLogin(pw);
        setBusy(false);
        if (err) setError(err);
        else setPw('');
      }}
    >
      <h1 className="text-xl font-bold">{title}</h1>
      {hint && <p className="mt-1 text-sm text-ink-400">{hint}</p>}
      <input
        className={cn(inputClass, 'mt-5')}
        type="password"
        autoComplete="current-password"
        placeholder="รหัสผ่านแอดมิน"
        aria-label="รหัสผ่านแอดมิน"
        value={pw}
        onChange={(e) => setPw(e.target.value)}
        required
        autoFocus
      />
      <div className="min-h-7 pt-1.5 text-sm text-destructive" role="alert">
        {error}
      </div>
      <Button variant="primary" className="w-full" disabled={busy || !pw}>
        {busy ? <PixelLoader /> : 'เข้าสู่ระบบ'}
      </Button>
    </motion.form>
  );
}

export function Toggle({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  return (
    <label className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-4">
      <span>
        <span className="block text-ink-200">{label}</span>
        {hint && <span className="block text-[13px] text-ink-400">{hint}</span>}
      </span>
      <Switch checked={checked} onCheckedChange={onChange} disabled={disabled} className="data-[state=checked]:bg-success" />
    </label>
  );
}
