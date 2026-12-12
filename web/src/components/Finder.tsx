import { useEffect, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Command as CommandPrimitive } from 'cmdk';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ClipboardPaste, ListPlus, Plus, Search, X } from 'lucide-react';
import type { AckResult, FindResult, FoundVideo } from '../../../server/types';
import { CommandItem, CommandList } from '@/components/shadcn/command';
import { Button, IconButton, PixelLoader, SongTitle, Thumb, fmtTime, inputClass } from './ui';
import { EASE_OUT, ENTER, STAGGER, SwapIcon } from './motion';
import { cn } from '@/lib/utils';
import { middleTruncate } from '../lib/util';

const looksLikeLink = (t: string) => /^(https?:\/\/|www\.)|youtu\.?be|\.com\//i.test(t);
const isPlaylistLink = (t: string) => /[?&]list=/.test(t) && !/[?&]v=/.test(t);

/** Empty states elsewhere send people straight to the search box (cmdk owns its id, so find it by attribute). */
export function focusSearch() {
  const el = document.querySelector<HTMLInputElement>('[data-song-search]');
  el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  el?.focus({ preventScroll: true });
}

/**
 * One box for everything (a combobox). Typing a song name searches YouTube as
 * you type and the results drop down from the box; a video link is added on
 * Enter; a playlist link lists its songs in the same dropdown.
 */
export function Finder({ onAdd, onAddAll, disabled, children }: {
  /** Add one song; returns the server's answer (the Finder shows errors). */
  onAdd: (video: FoundVideo) => Promise<AckResult<unknown>>;
  /** Shown as "add all" on playlists (admin only). */
  onAddAll?: (videos: FoundVideo[]) => Promise<boolean>;
  disabled?: boolean;
  /** Extra fields under the box (e.g. the guest's name). The dropdown covers them. */
  children?: ReactNode;
}) {
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<FindResult | null>(null);
  const [open, setOpen] = useState(false);
  const [added, setAdded] = useState<Set<string>>(new Set());
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const reqRef = useRef<AbortController | null>(null);
  /** true once the user picked a result with the arrow keys; only then does Enter add it */
  const navigated = useRef(false);

  async function find(q: string, { quiet = false } = {}): Promise<FindResult | null> {
    reqRef.current?.abort();
    const ctrl = new AbortController();
    reqRef.current = ctrl;
    setLoading(true);
    try {
      const res = await fetch(`/api/find?q=${encodeURIComponent(q)}`, { signal: ctrl.signal });
      const data = (await res.json()) as FindResult & { message?: string };
      if (!res.ok) {
        if (!quiet) toast.error(data.message ?? 'ค้นหาไม่ได้ตอนนี้');
        return null;
      }
      return data;
    } catch (err) {
      if ((err as Error).name !== 'AbortError' && !quiet) toast.error('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ลองใหม่อีกครั้ง');
      return null;
    } finally {
      if (reqRef.current === ctrl) setLoading(false);
    }
  }

  function show(data: FindResult) {
    navigated.current = false;
    setAdded(new Set());
    setResult(data);
    setOpen(true);
  }

  // search as you type (song names and playlist links; a single video link waits for Enter)
  useEffect(() => {
    const q = text.trim();
    if (q.length < 2 || (looksLikeLink(q) && !isPlaylistLink(q))) return;
    const t = setTimeout(async () => {
      const data = await find(q, { quiet: true });
      if (data && data.kind !== 'video') show(data);
    }, 400);
    return () => clearTimeout(t);
  }, [text]);

  // close the dropdown when tapping anywhere else. That tap only closes it:
  // it must not also press the button that was hidden under the list.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (boxRef.current?.contains(e.target as Node)) return;
      setOpen(false);
      const swallow = (ev: Event) => {
        ev.preventDefault();
        ev.stopPropagation();
      };
      document.addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => document.removeEventListener('click', swallow, { capture: true }), 600);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  const unmark = (ids: string[]) =>
    setAdded((s) => {
      const n = new Set(s);
      for (const id of ids) n.delete(id);
      return n;
    });
  /** The green tick is a flash of confirmation: it goes back to "+" after a moment. */
  const settle = (ids: string[]) => window.setTimeout(() => unmark(ids), 1200);

  /** Optimistic: the tick shows at once, and is taken back if the server says no. */
  async function add(video: FoundVideo) {
    setAdded((s) => new Set(s).add(video.videoId));
    const res = await onAdd(video);
    if (!res.ok) {
      unmark([video.videoId]);
      toast.error(res.message);
      return false;
    }
    settle([video.videoId]);
    return true;
  }

  async function submit() {
    const q = text.trim();
    if (!q) return;
    const data = await find(q);
    if (!data) return;
    if (data.kind === 'video') {
      if (await add(data.items[0])) {
        setText('');
        setOpen(false);
      }
    } else if (!data.items.length) {
      toast.message('ไม่เจอเพลงนี้ ลองพิมพ์ชื่อศิลปินด้วย');
    } else {
      show(data);
    }
  }

  async function paste() {
    try {
      const clip = (await navigator.clipboard.readText()).trim();
      if (clip) setText(clip);
      inputRef.current?.focus();
    } catch {
      toast.message('กดค้างที่ช่องแล้วเลือก “วาง” ได้เลย');
    }
  }

  async function addAll() {
    if (!result || !onAddAll) return;
    const rest = result.items.filter((v) => !added.has(v.videoId));
    if (rest.length && (await onAddAll(rest))) {
      const ids = result.items.map((v) => v.videoId);
      setAdded(new Set(ids));
      settle(ids);
    }
  }

  const linkMode = looksLikeLink(text) && !isPlaylistLink(text);
  // a single-video link in the box means "add this", so old results step aside
  const showList = open && !linkMode && !!result && result.items.length > 0;
  const canPaste = 'clipboard' in navigator && 'readText' in navigator.clipboard;

  return (
    <div className="grid gap-3">
      <div ref={boxRef} className="relative">
        <CommandPrimitive shouldFilter={false} loop label="ค้นหาเพลง">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-ink-400" />
            <CommandPrimitive.Input
              data-song-search=""
              ref={inputRef}
              value={text}
              onValueChange={setText}
              onFocus={() => result && setOpen(true)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setOpen(false);
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') navigated.current = true;
                if (e.key !== 'Enter') return;
                if (!showList) {
                  e.preventDefault(); // add the link / search now
                  void submit();
                } else if (!navigated.current) {
                  // the phone keyboard's search key: never add the first result by accident,
                  // just hide the keyboard so the results can be seen and tapped
                  e.preventDefault();
                  inputRef.current?.blur();
                }
              }}
              disabled={disabled}
              enterKeyHint="search"
              autoComplete="off"
              placeholder="ชื่อเพลง ศิลปิน หรือลิงก์"
              className={cn(inputClass, 'pl-12', canPaste ? 'pr-22' : 'pr-12', 'disabled:opacity-50')}
            />
            <div className="absolute top-1/2 right-1 flex -translate-y-1/2 items-center">
              <SwapIcon id={loading ? 'load' : text ? 'clear' : 'none'}>
                {loading ? (
                  <span className="grid size-10 place-items-center text-ink-400">
                    <PixelLoader label="กำลังค้นหา" />
                  </span>
                ) : text ? (
                  <IconButton
                    label="ล้างช่องค้นหา"
                    type="button"
                    onClick={() => {
                      setText('');
                      setOpen(false);
                      inputRef.current?.focus();
                    }}
                  >
                    <X className="size-4" />
                  </IconButton>
                ) : (
                  <span className="size-0" />
                )}
              </SwapIcon>
              {canPaste && (
                <IconButton label="วางลิงก์จากคลิปบอร์ด" type="button" onClick={paste}>
                  <ClipboardPaste className="size-5" />
                </IconButton>
              )}
            </div>
          </div>

          <AnimatePresence>
            {showList && (
              <motion.div
                key="list"
                // grows out of the search box (its trigger), not from the middle; goes back into it on close
                style={{ transformOrigin: 'top center' }}
                initial={{ opacity: 0, scale: 0.95, y: -6, clipPath: 'inset(0 0 0% 0 round 18px)' }}
                animate={{ opacity: 1, scale: 1, y: 0, clipPath: 'inset(0 0 0% 0 round 18px)', transition: { duration: 0.18, ease: EASE_OUT } }}
                exit={{ clipPath: 'inset(0 0 100% 0 round 18px)', scale: 0.95, transition: { duration: 0.14, ease: EASE_OUT } }}
                className="absolute inset-x-0 top-full z-50 mt-2 overflow-hidden rounded-[18px] bg-ink-800 shadow-pop"
              >
                {result.kind === 'playlist' && (
                  <div className="flex items-center gap-3 border-b py-2 pr-2 pl-4">
                    <span className="min-w-0 flex-1 truncate text-sm text-ink-200">
                      <span className="font-medium text-white">{middleTruncate(result.title || 'เพลย์ลิสต์', 40)}</span>{' '}
                      <span className="tnum text-ink-400">{result.items.length} เพลง</span>
                    </span>
                    {onAddAll && (
                      <Button className="h-9 px-3 text-sm" onClick={addAll}>
                        <ListPlus className="size-4" /> ใส่ทั้งหมด
                      </Button>
                    )}
                  </div>
                )}
                <CommandList className="mask-fade-y max-h-[min(28rem,62dvh)] overscroll-contain p-1.5">
                  {result.items.map((v, i) => {
                    const done = added.has(v.videoId);
                    return (
                      <CommandItem
                        key={v.videoId}
                        value={v.videoId}
                        disabled={disabled}
                        onSelect={() => !done && void add(v)}
                        // highlight follows the keyboard instantly: no transition on selection
                        className="group/row gap-3 rounded-[12px] p-1.5 pr-2 transition-none data-[selected=true]:bg-ink-700"
                      >
                        <motion.div
                          className="flex min-w-0 flex-1 items-center gap-3"
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ ...ENTER, delay: Math.min(i, 10) * STAGGER }}
                        >
                          <Thumb videoId={v.videoId} className="w-24" />
                          <div className="min-w-0 flex-1">
                            <SongTitle text={v.title} className="line-clamp-2 text-sm leading-snug font-medium text-white" />
                            <div className="flex gap-2 truncate text-[13px] text-ink-400">
                              <span className="truncate">{v.author}</span>
                              {v.durationSec && <span className="tnum shrink-0">{fmtTime(v.durationSec)}</span>}
                            </div>
                          </div>
                          <motion.span
                            // pulse once to confirm
                            animate={done ? { scale: [1, 1.2, 1] } : { scale: 1 }}
                            transition={{ duration: 0.3, ease: EASE_OUT }}
                            className={cn(
                              'grid size-9 shrink-0 place-items-center rounded-full transition-colors duration-200',
                              done ? 'bg-success text-success-ink' : 'text-ink-200 ring-1 ring-white/15 ring-inset group-hover/row:bg-paper group-hover/row:text-ink',
                            )}
                            aria-label={done ? 'อยู่ในคิวแล้ว' : 'ใส่เข้าคิว'}
                          >
                            <SwapIcon id={done ? 'done' : 'add'}>{done ? <Check className="size-4" /> : <Plus className="size-4" />}</SwapIcon>
                          </motion.span>
                        </motion.div>
                      </CommandItem>
                    );
                  })}
                </CommandList>
              </motion.div>
            )}
          </AnimatePresence>
        </CommandPrimitive>
      </div>

      {children}
      <Button variant="primary" className="w-full" disabled={loading || disabled || !text.trim()} onClick={submit}>
        <SwapIcon id={linkMode ? 'add' : 'search'}>{linkMode ? <Plus className="size-5" /> : <Search className="size-5" />}</SwapIcon>
        {linkMode ? 'ใส่เพลงนี้เข้าคิว' : 'ค้นหาเพลง'}
      </Button>
    </div>
  );
}
