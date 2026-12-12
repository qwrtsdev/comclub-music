import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { AnimatePresence, motion } from 'motion/react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { restrictToVerticalAxis } from '@dnd-kit/modifiers';
import { CSS } from '@dnd-kit/utilities';
import {
  AlertTriangle,
  ArrowUpToLine,
  Check,
  ChevronDown,
  Copy,
  GripVertical,
  ListPlus,
  LogOut,
  MonitorPlay,
  Pause,
  Play,
  SkipForward,
  Trash2,
} from 'lucide-react';
import type { PlayedItem, QueueItem, QueueState } from '../../../server/types';
import { useAdmin } from '../lib/admin';
import { call, useQueue, useServerEvent, type AdminSocket } from '../lib/socket';
import { middleTruncate } from '../lib/util';
import { Finder, focusSearch } from '../components/Finder';
import { Slider } from '@/components/shadcn/slider';
import { Button, ConfirmButton, Header, IconButton, JoinQr, LoginCard, NowPlaying, Section, SongRow, Toggle, inputClass } from '../components/ui';
import { ENTER, EXIT, MOVE, RollNumber, STAGGER, SwapIcon } from '../components/motion';
import { cn } from '@/lib/utils';

export default function AdminPage() {
  const { status, socket, login, logout } = useAdmin('admin');
  const { state, online } = useQueue(socket);
  const progress = useServerEvent(socket, 'progress', null);
  const stats = useServerEvent(socket, 'stats', null);
  const history = useServerEvent(socket, 'history', []);

  if (status !== 'logged-in' || !socket) {
    return (
      <div className="mx-auto max-w-xl px-5">
        <Header subtitle="แอดมิน" />
        <div className="mt-[12dvh]">
          {status === 'checking' ? (
            <div className="grid place-items-center text-ink-400">
              <span className="pixel-skeleton h-56 w-full max-w-sm rounded-region" />
            </div>
          ) : (
            <LoginCard title="เข้าสู่ระบบแอดมิน" hint="จัดคิว ข้ามเพลง และตั้งค่าห้อง" onLogin={login} />
          )}
        </div>
      </div>
    );
  }

  const run = async (event: string, payload: object = {}, okMessage?: string) => {
    const res = await call(socket, event, payload);
    if (!res.ok) toast.error(res.message);
    else if (okMessage) toast.success(okMessage);
    return res.ok;
  };

  return (
    <div className="mx-auto max-w-6xl px-5 pb-[calc(4rem+env(safe-area-inset-bottom))]">
      <Header
        subtitle="แอดมิน"
        online={online}
        right={
          <>
            {stats && (
              <span className="mr-2 hidden items-baseline gap-1 text-sm text-ink-400 sm:inline-flex" title="คนที่เปิดหน้าขอเพลงอยู่">
                <RollNumber value={stats.guests} className="text-white" /> คนเปิดหน้าขอเพลง
              </span>
            )}
            <a
              href="/player"
              target="_blank"
              rel="noopener"
              className="hit inline-flex h-10 items-center gap-1.5 rounded-control px-3 text-sm text-ink-200 hover:bg-ink-800 hover:text-white"
            >
              <MonitorPlay className="size-4" /> เปิดจอเล่นเพลง
            </a>
            <IconButton label="ออกจากระบบ" className="hover:bg-destructive/12 hover:text-destructive" onClick={logout}>
              <LogOut className="size-4" />
            </IconButton>
          </>
        }
      />

      <div className="mt-4 grid gap-2 empty:hidden">
        {stats && stats.players === 0 && <Banner>ยังไม่มีจอเล่นเพลงเปิดอยู่ เปิด /player บนเครื่องที่ต่อลำโพง แล้วกด “เริ่มเล่น”</Banner>}
        {stats && stats.players > 1 && <Banner>เปิดจอเล่นเพลงอยู่ {stats.players} จอ เพลงจะดังซ้อนกัน ปิด /player ที่ไม่ได้ใช้</Banner>}
        {state && !state.accepting && <Banner tone="info">ปิดรับเพลงอยู่ แขกจะขอเพลงไม่ได้จนกว่าจะเปิด</Banner>}
      </div>

      {!state ? (
        <div className="pixel-skeleton mt-6 h-56 rounded-region" />
      ) : (
        <div className="mt-6 grid gap-x-8 gap-y-10 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="grid min-w-0 content-start gap-10">
            <NowPlaying
              state={state}
              progress={progress}
              empty={
                <div className="grid justify-items-center gap-3">
                  <p className="text-ink-200">ยังไม่มีเพลงเล่นอยู่</p>
                  <Button onClick={focusSearch}>เพิ่มเพลงแรก</Button>
                </div>
              }
            >
              {state.nowPlaying && (
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button variant="ink" onClick={() => run('admin:pause', { paused: !state.paused })}>
                    <SwapIcon id={state.paused ? 'play' : 'pause'}>{state.paused ? <Play className="size-4" /> : <Pause className="size-4" />}</SwapIcon>
                    {state.paused ? 'เล่นต่อ' : 'หยุดชั่วคราว'}
                  </Button>
                  <ConfirmButton
                    variant="ink"
                    label="ข้ามเพลง"
                    confirmLabel="ข้ามเพลงนี้"
                    className="h-11 px-4 text-[15px]"
                    reserve
                    onConfirm={() => run('admin:skip', { id: state.nowPlaying!.id })}
                  >
                    <SkipForward className="size-4" /> ข้ามเพลง
                  </ConfirmButton>
                </div>
              )}
            </NowPlaying>

            <Section title="เพิ่มเพลงหรือเพลย์ลิสต์">
              <Finder
                onAdd={(v) => call(socket, 'admin:requeue', { videoId: v.videoId, title: v.title || null })}
                onAddAll={async (videos) => {
                  const items = videos.map((v) => ({ videoId: v.videoId, title: v.title || null }));
                  const res = await call<{ added: number }>(socket, 'admin:addMany', { items });
                  if (!res.ok) return toast.error(res.message), false;
                  const skipped = videos.length - res.data.added;
                  toast.success(`ใส่ ${res.data.added} เพลงเข้าคิวแล้ว`, {
                    description: skipped ? `ข้าม ${skipped} เพลงที่มีอยู่แล้วหรือคิวเต็ม` : undefined,
                  });
                  return true;
                }}
              />
            </Section>

            <UpNext socket={socket} state={state} run={run} />
            <PlayedList socket={socket} history={history} />
          </div>

          <aside className="grid content-start gap-8">
            <SettingsCard state={state} run={run} />
          </aside>
        </div>
      )}
    </div>
  );
}

function Banner({ children, tone = 'warn' }: { children: React.ReactNode; tone?: 'warn' | 'info' }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={ENTER}
      className={cn('flex items-start gap-3 rounded-row px-4 py-3 text-sm', tone === 'warn' ? 'bg-warning/12 text-warning' : 'bg-ink-900 text-ink-200')}
    >
      <AlertTriangle className="mt-0.5 size-4 shrink-0" /> <p>{children}</p>
    </motion.div>
  );
}

type Run = (event: string, payload?: object, okMessage?: string) => Promise<boolean>;

// ---------------- up next: drag to reorder ----------------

function UpNext({ socket, state, run }: { socket: AdminSocket; state: QueueState; run: Run }) {
  // Show moves and removals right away; the server's next state replaces them.
  const [order, setOrder] = useState<QueueItem[] | null>(null);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  useEffect(() => {
    setOrder(null);
    setHidden(new Set());
  }, [state.version]);
  const items = (order ?? state.upNext).filter((i) => !hidden.has(i.id));
  const first = useRef(true);
  useEffect(() => {
    first.current = false;
  }, []);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  async function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const from = items.findIndex((i) => i.id === active.id);
    const to = items.findIndex((i) => i.id === over.id);
    if (from < 0 || to < 0) return;
    const next = arrayMove(items, from, to);
    setOrder(next);
    // tell the server "put it before X" (by id), so it still makes sense if the queue changed meanwhile
    const beforeId = next[to + 1]?.id ?? null;
    const ok = await call(socket, 'admin:move', { id: String(active.id), beforeId });
    if (!ok.ok) {
      toast.error(ok.message);
      setOrder(null);
    }
  }

  async function remove(id: string) {
    setHidden((h) => new Set(h).add(id));
    if (!(await run('admin:remove', { id }))) {
      setHidden((h) => {
        const n = new Set(h);
        n.delete(id);
        return n;
      });
    }
  }

  function playNext(id: string) {
    const i = items.findIndex((x) => x.id === id);
    if (i > 0) setOrder(arrayMove(items, i, 0));
    void run('admin:playNext', { id });
  }

  return (
    <Section
      region
      title={
        <>
          คิวถัดไป
          {items.length > 0 && <RollNumber value={items.length} className="font-normal text-ink-400" />}
        </>
      }
      action={
        items.length > 0 && (
          <Button
            variant="danger"
            className="h-9 px-3 text-sm"
            onClick={() => {
              if (confirm(`ลบเพลงที่รออยู่ทั้งหมด ${items.length} เพลง? (เพลงที่กำลังเล่นไม่ถูกลบ)`)) void run('admin:clear', {}, 'ล้างคิวแล้ว');
            }}
          >
            <Trash2 className="size-4" /> ล้างคิว
          </Button>
        )
      }
    >
      {items.length === 0 ? (
        <div className="grid justify-items-start gap-3 px-2 pb-2">
          <p className="text-ink-400">ยังไม่มีเพลงรอ</p>
          <Button onClick={focusSearch}>เพิ่มเพลง</Button>
        </div>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToVerticalAxis]} onDragEnd={onDragEnd}>
          <SortableContext items={items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
            <ol className="grid grid-cols-1 gap-1.5">
              <AnimatePresence initial={true}>
                {items.map((it, i) => (
                  <SortableRow
                    key={it.id}
                    item={it}
                    index={i + 1}
                    delay={first.current ? Math.min(i, 12) * STAGGER : 0}
                    onRemove={() => remove(it.id)}
                    onPlayNext={() => playNext(it.id)}
                  />
                ))}
              </AnimatePresence>
            </ol>
          </SortableContext>
        </DndContext>
      )}
    </Section>
  );
}

function SortableRow({ item, index, delay, onRemove, onPlayNext }: { item: QueueItem; index: number; delay: number; onRemove: () => void; onPlayNext: () => void }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: item.id });
  return (
    // dnd-kit owns the transform (it follows the finger, never tweened while held); motion only fades rows in/out
    <motion.li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: { ...ENTER, delay } }}
      exit={{ opacity: 0, transition: EXIT }}
      className={cn('relative', isDragging && 'z-10 rounded-row shadow-pop')}
    >
      <SongRow
        item={item}
        index={index}
        shared={false}
        className={cn(isDragging && 'bg-ink-700')}
        handle={
          <button
            ref={setActivatorNodeRef}
            {...attributes}
            {...listeners}
            aria-label="ลากเพื่อเรียงลำดับ"
            className="hit grid h-10 w-6 shrink-0 cursor-grab touch-none place-items-center rounded text-ink-400 hover:text-white active:cursor-grabbing"
          >
            <GripVertical className="size-5" />
          </button>
        }
        right={
          <>
            <IconButton label="เล่นเป็นเพลงถัดไป" disabled={index === 1} onClick={onPlayNext}>
              <ArrowUpToLine className="size-4" />
            </IconButton>
            <ConfirmButton label="ลบออกจากคิว" confirmLabel="ลบเพลงนี้" className="min-w-10 px-2.5" onConfirm={onRemove}>
              <Trash2 className="size-4" />
            </ConfirmButton>
          </>
        }
      />
    </motion.li>
  );
}

// ---------------- history (folded: rarely needed) ----------------

const RESULT_LABEL: Record<PlayedItem['result'], string> = { finished: 'เล่นจบ', skipped: 'ข้าม', failed: 'เล่นไม่ได้' };

function PlayedList({ socket, history }: { socket: AdminSocket; history: PlayedItem[] }) {
  const [open, setOpen] = useState(false);
  if (history.length === 0) return null;
  const requeue = async (it: PlayedItem, next: boolean) => {
    const res = await call(socket, 'admin:requeue', { videoId: it.videoId, title: it.title, addedBy: it.addedBy, next });
    if (res.ok) toast.success(next ? 'ใส่เป็นเพลงถัดไปแล้ว' : 'ใส่ท้ายคิวแล้ว');
    else toast.error(res.message);
  };
  return (
    <section>
      <Disclosure open={open} onToggle={() => setOpen(!open)}>
        เล่นไปแล้ว <RollNumber value={history.length} className="font-normal text-ink-400" />
      </Disclosure>
      <AnimatePresence initial={false}>
        {open && (
          <motion.ol
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0, transition: EXIT }}
            transition={ENTER}
            className="grid grid-cols-1 gap-1.5 overflow-hidden"
          >
            {history.map((it) => (
              <li key={`${it.id}-${it.playedAt}`} className="first:mt-2">
                <SongRow
                  item={it}
                  note={
                    <span className={cn('tnum shrink-0', it.result === 'failed' ? 'text-destructive' : it.result === 'skipped' ? 'text-warning' : '')}>
                      {RESULT_LABEL[it.result]} {new Date(it.playedAt).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  }
                  right={
                    <>
                      <IconButton label="ใส่เป็นเพลงถัดไป" onClick={() => requeue(it, true)}>
                        <ArrowUpToLine className="size-4" />
                      </IconButton>
                      <IconButton label="ใส่ท้ายคิว" onClick={() => requeue(it, false)}>
                        <ListPlus className="size-4" />
                      </IconButton>
                    </>
                  }
                />
              </li>
            ))}
          </motion.ol>
        )}
      </AnimatePresence>
    </section>
  );
}

function Disclosure({ open, onToggle, children }: { open: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onToggle}
      className="group flex min-h-11 w-full items-center justify-between gap-3 rounded-control text-left text-base font-semibold text-white"
    >
      <span className="flex items-baseline gap-2">{children}</span>
      {/* hovering the row moves its chevron too */}
      <motion.span animate={{ rotate: open ? 180 : 0 }} transition={MOVE} className="grid size-9 place-items-center rounded-full text-ink-400 group-hover:bg-ink-800 group-hover:text-white">
        <ChevronDown className="size-4" />
      </motion.span>
    </button>
  );
}

// ---------------- settings ----------------

function SettingsCard({ state, run }: { state: QueueState; run: Run }) {
  const [volume, setVolume] = useState(state.volume);
  const [minutes, setMinutes] = useState(String(state.maxDurationSec / 60 || ''));
  const [link, setLink] = useState(state.joinUrl ?? '');
  const [more, setMore] = useState(false);
  const [copied, setCopied] = useState(false);

  // follow changes made from another admin screen
  useEffect(() => setVolume(state.volume), [state.volume]);
  useEffect(() => setMinutes(String(state.maxDurationSec / 60 || '')), [state.maxDurationSec]);
  useEffect(() => setLink(state.joinUrl ?? ''), [state.joinUrl]);

  // send volume while dragging, at most every 150 ms
  useEffect(() => {
    if (volume === state.volume) return;
    const t = setTimeout(() => void run('admin:volume', { volume }), 150);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [volume]);

  const joinUrl = state.joinUrl || `${window.location.origin}/`;
  const shownUrl = joinUrl.replace(/^https?:\/\//, '').replace(/\/$/, '');

  async function copy() {
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      toast.error('คัดลอกไม่ได้ กดค้างที่ลิงก์แทน');
    }
  }

  return (
    <>
      <Section region title="ห้องเพลง">
        <div className="grid gap-1 px-2 pb-2">
          <Toggle
            label="เปิดรับเพลงจากแขก"
            hint={state.accepting ? 'แขกขอเพลงได้' : 'แขกขอเพลงไม่ได้ตอนนี้'}
            checked={state.accepting}
            onChange={(v) => run('admin:accepting', { accepting: v })}
          />

          <div className="grid gap-3 py-2">
            <div className="flex items-baseline justify-between">
              <span>ระดับเสียง</span>
              {/* plain digits: no rolling while the thumb is being dragged */}
              <span className="tnum w-8 text-right text-ink-400">{volume}</span>
            </div>
            <Slider min={0} max={100} step={1} value={[volume]} onValueChange={([v]) => setVolume(v)} aria-label="ระดับเสียง" />
          </div>

          <div className="mt-2 border-t pt-1">
            <Disclosure open={more} onToggle={() => setMore(!more)}>
              <span className="text-[15px] font-medium text-ink-200">ตั้งค่าเพิ่มเติม</span>
            </Disclosure>
          </div>
          <AnimatePresence initial={false}>
            {more && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0, transition: EXIT }}
                transition={ENTER}
                className="overflow-hidden"
              >
                <form
                  className="grid gap-2 pt-1 pb-4"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const m = Number(minutes || 0);
                    if (!Number.isFinite(m) || m < 0) return toast.error('ใส่เป็นจำนวนนาที');
                    void run('admin:maxDuration', { minutes: m }, m ? `เพลงที่ยาวเกิน ${m} นาทีจะถูกข้าม` : 'ไม่จำกัดความยาวเพลงแล้ว');
                  }}
                >
                  <label htmlFor="max-min">ข้ามเพลงที่ยาวเกิน (นาที)</label>
                  <div className="flex gap-2">
                    <input id="max-min" className={cn(inputClass, 'tnum h-11')} type="number" inputMode="numeric" min={0} max={600} placeholder="ไม่จำกัด" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
                    <Button>บันทึก</Button>
                  </div>
                  <p className="text-[13px] text-ink-400">กันคลิปยาวอย่าง mix 1 ชั่วโมง เว้นว่างไว้ = ไม่จำกัด</p>
                </form>
                <form
                  className="grid gap-2 pb-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const v = link.trim();
                    if (v && !/^https?:\/\/\S+$/i.test(v)) return toast.error('ลิงก์ต้องขึ้นต้นด้วย http:// หรือ https://');
                    void run('admin:joinUrl', { url: v || null }, 'เปลี่ยนลิงก์ของแขกแล้ว');
                  }}
                >
                  <label htmlFor="join-link">ลิงก์ที่ให้แขกเปิด</label>
                  <input id="join-link" className={cn(inputClass, 'h-11 text-sm')} placeholder="เว้นว่าง = ใช้ลิงก์อัตโนมัติ" value={link} onChange={(e) => setLink(e.target.value)} />
                  <Button>ใช้ลิงก์นี้</Button>
                </form>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </Section>

      <Section region title="ให้แขกสแกน">
        <div className="grid justify-items-center gap-3 px-2 pb-2">
          <JoinQr url={joinUrl} size={168} />
          <div className="flex w-full items-center justify-center gap-1">
            <a href={joinUrl} target="_blank" rel="noopener" className="tnum truncate text-sm font-medium text-white underline" title={joinUrl}>
              {middleTruncate(shownUrl, 30)}
            </a>
            <IconButton label={copied ? 'คัดลอกแล้ว' : 'คัดลอกลิงก์'} onClick={copy}>
              <SwapIcon id={copied ? 'ok' : 'copy'}>{copied ? <Check className="size-4 text-success" /> : <Copy className="size-4" />}</SwapIcon>
            </IconButton>
          </div>
          <p className="text-center text-[13px] text-ink-400">รันด้วย npm run share แล้วลิงก์สาธารณะจะขึ้นที่นี่เอง</p>
        </div>
      </Section>
    </>
  );
}

export type { QueueItem };
