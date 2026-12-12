import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { AnimatePresence, motion } from 'motion/react';
import { Lock, Undo2 } from 'lucide-react';
import type { FoundVideo, QueueState } from '../../../server/types';
import { call, guestSocket, useQueue, useServerEvent } from '../lib/socket';
import { clientId } from '../lib/util';
import { Button, ConfirmButton, Header, NowPlaying, Section, SongRow, Tag, inputClass } from '../components/ui';
import { Finder, focusSearch } from '../components/Finder';
import { ENTER, EXIT, MOVE, RollNumber, STAGGER } from '../components/motion';

const MINE_KEY = 'ypq_mine';
/** where each of my songs was in line when I added it: the start of its progress bar */
const START_KEY = 'ypq_start';

export default function GuestPage() {
  const socket = guestSocket();
  const { state, online } = useQueue(socket);
  const progress = useServerEvent(socket, 'progress', null);
  const me = useMemo(clientId, []);

  const [name, setName] = useState(() => localStorage.getItem('ypq_name') ?? '');
  const [mine, setMine] = useState<string[]>(() => JSON.parse(localStorage.getItem(MINE_KEY) ?? '[]'));
  const [starts, setStarts] = useState<Record<string, number>>(() => JSON.parse(localStorage.getItem(START_KEY) ?? '{}'));
  /** songs I just cancelled: hidden at once, before the server confirms */
  const [hidden, setHidden] = useState<Set<string>>(new Set());

  useEffect(() => {
    localStorage.setItem(MINE_KEY, JSON.stringify(mine.slice(-50)));
  }, [mine]);
  useEffect(() => {
    localStorage.setItem(START_KEY, JSON.stringify(Object.fromEntries(Object.entries(starts).slice(-50))));
  }, [starts]);

  const myIds = new Set(mine);
  const nowId = state?.nowPlaying?.id;
  const nowIsMine = !!nowId && myIds.has(nowId);

  // the peak moment: your song comes on
  const seenNow = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (nowId && nowId !== seenNow.current && seenNow.current !== undefined && myIds.has(nowId)) {
      toast.success('ถึงเพลงของคุณแล้ว!', { description: 'กำลังเล่นอยู่บนจอตอนนี้' });
    }
    seenNow.current = nowId ?? '';
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nowId]);

  async function addSong(video: FoundVideo) {
    localStorage.setItem('ypq_name', name.trim());
    const res = await call<{ id: string; position: number }>(socket, 'queue:add', { url: video.videoId, name, clientId: me });
    if (res.ok) {
      setMine((m) => [...m, res.data.id]);
      setStarts((s) => ({ ...s, [res.data.id]: res.data.position }));
      toast.success(res.data.position === 0 ? 'เพลงของคุณกำลังจะเล่น' : `ใส่เข้าคิวแล้ว อยู่ลำดับที่ ${res.data.position}`);
    }
    return res;
  }

  async function withdraw(id: string) {
    setHidden((h) => new Set(h).add(id));
    const res = await call(socket, 'queue:withdraw', { id, clientId: me });
    if (res.ok) toast.success('ยกเลิกเพลงแล้ว');
    else {
      setHidden((h) => {
        const n = new Set(h);
        n.delete(id);
        return n;
      });
      toast.error(res.message);
    }
  }

  const upNext = state?.upNext.filter((it) => !hidden.has(it.id)) ?? [];
  const myNext = upNext.findIndex((it) => myIds.has(it.id));

  return (
    <div className="mx-auto max-w-xl px-5 pb-[calc(4rem+env(safe-area-inset-bottom))]">
      <Header online={online} />

      <section className="mt-4" aria-labelledby="ask">
        <h1 id="ask" className="mb-3 text-[clamp(1.5rem,1.2rem+1.5vw,1.875rem)] font-bold">
          ขอเพลง
        </h1>
        {state && !state.accepting ? (
          <div className="flex items-start gap-3 rounded-row bg-warning/12 p-4 text-warning">
            <Lock className="mt-0.5 size-5 shrink-0" />
            <p>ตอนนี้ปิดรับเพลงชั่วคราว เดี๋ยวเปิดอีกครั้งนะ</p>
          </div>
        ) : (
          <Finder onAdd={addSong} disabled={!online}>
            <NameField name={name} onChange={setName} />
          </Finder>
        )}
      </section>

      <AnimatePresence initial={false}>
        {myNext >= 0 && state && (
          <MyTurn key="turn" ahead={myNext} start={starts[upNext[myNext].id] ?? myNext + 1} />
        )}
      </AnimatePresence>

      <div className="mt-8">
        {state ? (
          <NowPlaying
            state={state}
            progress={progress}
            mine={nowIsMine}
            empty={
              <div className="grid justify-items-center gap-3">
                <p className="text-ink-200">ยังไม่มีเพลงเล่นอยู่</p>
                <Button onClick={focusSearch}>ขอเพลงแรก</Button>
              </div>
            }
          />
        ) : (
          <div className="pixel-skeleton h-48 rounded-region" />
        )}
      </div>

      <Section
        className="mt-10"
        title={
          <>
            คิวถัดไป
            {upNext.length > 0 && <RollNumber value={upNext.length} className="text-ink-400" />}
          </>
        }
      >
        {!state ? (
          <div className="grid gap-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className="pixel-skeleton h-[66px] rounded-row" />
            ))}
          </div>
        ) : upNext.length === 0 ? (
          <div className="grid justify-items-start gap-3 py-2">
            <p className="text-ink-400">ยังไม่มีเพลงรอ เพลงที่คุณขอจะได้เล่นต่อทันที</p>
            <Button onClick={focusSearch}>ขอเพลง</Button>
          </div>
        ) : (
          <QueueList items={upNext} myIds={myIds} onWithdraw={withdraw} />
        )}
      </Section>
    </div>
  );
}

/** Asked once, then folded away (progressive disclosure); people rarely change it. */
function NameField({ name, onChange }: { name: string; onChange: (v: string) => void }) {
  const [editing, setEditing] = useState(!name);
  return (
    <AnimatePresence mode="popLayout" initial={false}>
      {editing ? (
        <motion.input
          key="edit"
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, transition: EXIT }}
          transition={ENTER}
          className={inputClass}
          type="text"
          maxLength={40}
          autoComplete="nickname"
          placeholder="ชื่อของคุณ (ไม่ใส่ก็ได้)"
          aria-label="ชื่อของคุณ"
          value={name}
          onChange={(e) => onChange(e.target.value)}
          onBlur={() => {
            localStorage.setItem('ypq_name', name.trim());
            if (name.trim()) setEditing(false);
          }}
        />
      ) : (
        <motion.p
          key="show"
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, transition: EXIT }}
          transition={ENTER}
          className="flex min-h-11 items-center gap-1 text-ink-400"
        >
          ขอในชื่อ <span className="font-medium text-white">{name}</span>
          <button type="button" onClick={() => setEditing(true)} className="hit ml-1 text-ink-200 underline hover:text-white">
            เปลี่ยนชื่อ
          </button>
        </motion.p>
      )}
    </AnimatePresence>
  );
}

/**
 * Goal gradient: a bar that fills as your song gets closer, measured from where
 * it was when you asked for it. The open loop keeps people around (Zeigarnik).
 */
function MyTurn({ ahead, start }: { ahead: number; start: number }) {
  // songs to wait through now vs. when you asked (asking already counts as the first step)
  const pct = Math.min(1, Math.max(0, 1 - (ahead + 1) / (Math.max(start, ahead + 1) + 1)));
  return (
    <motion.section
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={{ opacity: 0, height: 0, transition: EXIT }}
      transition={ENTER}
      className="overflow-hidden"
      aria-live="polite"
    >
      <div className="mt-6 rounded-row bg-ink-900 p-4 ring-1 ring-white/[0.06] ring-inset">
        <p className="flex items-baseline justify-between gap-3">
          <span className="text-white">
            {ahead === 0 ? 'เพลงของคุณเล่นต่อจากเพลงนี้' : (
              <>
                หลังเพลงนี้ อีก <RollNumber value={ahead} className="font-semibold" /> เพลงถึงเพลงของคุณ
              </>
            )}
          </span>
        </p>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
          <motion.div
            className="h-full origin-left rounded-full bg-success"
            initial={false}
            animate={{ scaleX: pct }}
            transition={MOVE}
          />
        </div>
      </div>
    </motion.section>
  );
}

function QueueList({ items, myIds, onWithdraw }: { items: QueueState['upNext']; myIds: Set<string>; onWithdraw: (id: string) => void }) {
  // rows stagger in on the first paint only; later changes animate one row at a time
  const first = useRef(true);
  useEffect(() => {
    first.current = false;
  }, []);
  return (
    <ol className="grid grid-cols-1 gap-2">
      <AnimatePresence initial={true} mode="popLayout">
        {items.map((it, i) => {
          const isMine = myIds.has(it.id);
          return (
            <motion.li
              key={it.id}
              layout="position"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0, transition: { ...ENTER, delay: first.current ? Math.min(i, 12) * STAGGER : 0 } }}
              exit={{ opacity: 0, scale: 0.97, transition: EXIT }}
              transition={MOVE}
            >
              <SongRow
                item={it}
                index={i + 1}
                highlight={isMine}
                note={isMine && <Tag>ของคุณ</Tag>}
                right={
                  isMine && (
                    <ConfirmButton label="ยกเลิกเพลงนี้" confirmLabel="ยกเลิกเพลงนี้" onConfirm={() => onWithdraw(it.id)}>
                      <Undo2 className="size-4" /> ยกเลิก
                    </ConfirmButton>
                  )
                }
              />
            </motion.li>
          );
        })}
      </AnimatePresence>
    </ol>
  );
}
