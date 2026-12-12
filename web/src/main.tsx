import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { MotionConfig } from 'motion/react';
import { Toaster } from 'sonner';
import './index.css';
import { installDitherPatterns } from './lib/dither';
import { TooltipProvider } from '@/components/shadcn/tooltip';
import GuestPage from './pages/Guest';
import PlayerPage from './pages/Player';
import AdminPage from './pages/Admin';

installDitherPatterns();

const path = window.location.pathname.replace(/\/+$/, '').toLowerCase() || '/';
const Page = path === '/player' ? PlayerPage : path === '/admin' ? AdminPage : GuestPage;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* reducedMotion="user": people who turned animations off in their OS get none */}
    <MotionConfig reducedMotion="user">
      {/* after one tooltip has shown, the next one opens at once (skip delay) */}
      <TooltipProvider delayDuration={500} skipDelayDuration={400}>
        <Page />
      </TooltipProvider>
    </MotionConfig>
    <Toaster
      theme="dark"
      position="bottom-center"
      richColors
      closeButton
      duration={5000}
      toastOptions={{
        style: { fontFamily: 'inherit', borderRadius: 14 },
        classNames: {
          toast: '!pr-11 cursor-pointer',
          // tap anywhere on a toast to close it: the close button covers the whole toast, its × stays on the right.
          // (on phones a tap counts as "hover" and pauses the timer, so a toast could otherwise stay up)
          closeButton:
            '!inset-0 !size-auto ![transform:none] !justify-end !rounded-[14px] !border-0 !bg-transparent !pr-4 !text-current opacity-60 hover:!bg-transparent hover:opacity-100',
        },
      }}
    />
  </StrictMode>,
);
