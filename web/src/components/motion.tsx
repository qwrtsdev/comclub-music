import { useEffect, useRef, type ReactNode } from 'react';
import { AnimatePresence, motion, type Transition } from 'motion/react';
import { cn } from '@/lib/utils';

// One vocabulary for movement across the app.
export const EASE_OUT = [0.23, 1, 0.32, 1] as const; // entrances
export const EASE_IN_OUT = [0.77, 0, 0.175, 1] as const; // things moving while on screen
export const ENTER = { duration: 0.2, ease: EASE_OUT } satisfies Transition;
export const EXIT = { duration: 0.16, ease: EASE_OUT } satisfies Transition; // exits are 20% faster
/** layout moves: a spring keeps the velocity when interrupted, no bounce for everyday UI */
export const MOVE = { type: 'spring', visualDuration: 0.32, bounce: 0 } satisfies Transition;
export const STAGGER = 0.03;

/** A number that rolls digit by digit instead of swapping. */
export function RollNumber({ value, className }: { value: number; className?: string }) {
  const prev = useRef(value);
  const dir = value >= prev.current ? 1 : -1;
  useEffect(() => {
    prev.current = value;
  }, [value]);
  const digits = String(value).split('');
  return (
    <span className={cn('tnum relative inline-flex overflow-hidden', className)} aria-label={String(value)} role="text">
      {digits.map((d, i) => (
        // keyed from the right, so the units digit keeps its slot when 9 becomes 10
        <span key={digits.length - i} className="relative inline-block" aria-hidden>
          <AnimatePresence initial={false} mode="popLayout" custom={dir}>
            <motion.span
              key={d}
              custom={dir}
              className="inline-block"
              initial={{ y: `${dir * 100}%`, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: `${dir * -100}%`, opacity: 0 }}
              transition={ENTER}
            >
              {d}
            </motion.span>
          </AnimatePresence>
        </span>
      ))}
    </span>
  );
}

/** Crossfades two icons with a little blur and scale (no hard swap). */
export function SwapIcon({ id, children, className }: { id: string; children: ReactNode; className?: string }) {
  return (
    <span className={cn('relative inline-grid place-items-center', className)}>
      <AnimatePresence initial={false} mode="popLayout">
        <motion.span
          key={id}
          className="inline-grid place-items-center"
          initial={{ opacity: 0, scale: 0.6, filter: 'blur(4px)' }}
          animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
          exit={{ opacity: 0, scale: 0.6, filter: 'blur(4px)' }}
          transition={{ duration: 0.18, ease: EASE_OUT }}
        >
          {children}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
