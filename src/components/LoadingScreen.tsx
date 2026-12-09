import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { EffectiveMotionMode } from '../motion/tokens';
import { getMotionTransition } from '../motion/tokens';
import { AppIcon } from './AppIcon';
import { BrandWordmark } from './MonogramLogo';
import { NineBoxesLoader } from './uiverse/NineBoxesLoader';

interface LoadingScreenProps {
  onComplete: () => void;
  motionMode?: EffectiveMotionMode;
}

const SYNC_STEPS = [
  { threshold: 0, label: 'Verifying encrypted Google OAuth session...' },
  { threshold: 40, label: 'Syncing connected Gmail inboxes...' },
  { threshold: 82, label: 'Preparing verification codes and unread count...' },
];

const AMBIENT_MOTES = [
  { left: '16%', top: '64%', delay: '0s', duration: '7.2s', size: 4 },
  { left: '29%', top: '76%', delay: '1.3s', duration: '8.4s', size: 3 },
  { left: '44%', top: '24%', delay: '0.7s', duration: '6.9s', size: 3 },
  { left: '63%', top: '72%', delay: '2.0s', duration: '8.7s', size: 4 },
  { left: '77%', top: '58%', delay: '0.4s', duration: '7.5s', size: 3 },
  { left: '85%', top: '32%', delay: '1.8s', duration: '9.0s', size: 4 },
];

export function LoadingScreen({
  onComplete,
  motionMode = 'full',
}: LoadingScreenProps) {
  const [progress, setProgress] = useState(14);
  const [isExiting, setIsExiting] = useState(false);
  const exitingRef = useRef(false);
  const completeTimerRef = useRef<number | null>(null);
  const exitTimerRef = useRef<number | null>(null);
  const uid = useId().replace(/:/g, '');
  const gridPatternId = `dvm-loading-diamond-${uid}`;

  const triggerExit = useCallback(() => {
    if (exitingRef.current) return;
    exitingRef.current = true;

    if (completeTimerRef.current !== null) {
      window.clearTimeout(completeTimerRef.current);
      completeTimerRef.current = null;
    }

    setProgress(100);

    if (motionMode === 'off') {
      onComplete();
      return;
    }

    setIsExiting(true);
    const delayMs = motionMode === 'reduced' ? 140 : 320;
    exitTimerRef.current = window.setTimeout(() => {
      onComplete();
    }, delayMs);
  }, [motionMode, onComplete]);

  useEffect(() => {
    const start = performance.now();
    const duration = 1250;
    let frameId = 0;

    const tick = (now: number) => {
      if (exitingRef.current) return;
      const elapsed = now - start;
      const ratio = Math.min(1, elapsed / duration);
      // Smooth ease-out curve for natural progressive feedback
      const eased = 1 - Math.pow(1 - ratio, 2.5);
      const nextValue = Math.round(14 + eased * 86);
      setProgress(nextValue);

      if (ratio < 1) {
        frameId = window.requestAnimationFrame(tick);
      }
    };

    frameId = window.requestAnimationFrame(tick);

    completeTimerRef.current = window.setTimeout(() => {
      triggerExit();
    }, 1350);

    return () => {
      window.cancelAnimationFrame(frameId);
      if (completeTimerRef.current !== null) {
        window.clearTimeout(completeTimerRef.current);
      }
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
      }
    };
  }, [triggerExit]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === 'Escape') {
        triggerExit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [triggerExit]);

  const currentStep =
    [...SYNC_STEPS].reverse().find((step) => progress >= step.threshold)?.label ??
    SYNC_STEPS[0].label;

  const isDone = progress >= 100;

  return (
    <main className="relative min-h-screen w-full flex flex-col items-center justify-center p-gutter-xl bg-[#0B0912] overflow-hidden">
      {/* Real animated Midnight Purple background built from the blurred radial glow */}
      <motion.div
        aria-hidden="true"
        animate={
          isExiting
            ? { opacity: 0, scale: 1.06 }
            : { opacity: 1, scale: 1 }
        }
        transition={{ duration: motionMode === 'off' ? 0 : 0.32, ease: [0.16, 1, 0.3, 1] }}
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        {/* Seamless drifting isometric diamond lattice masked softly around the center glow */}
        <div
          className="absolute inset-0 opacity-70"
          style={{
            maskImage:
              'radial-gradient(ellipse 74% 66% at 50% 50%, rgba(0,0,0,0.92) 0%, rgba(0,0,0,0.34) 55%, transparent 86%)',
            WebkitMaskImage:
              'radial-gradient(ellipse 74% 66% at 50% 50%, rgba(0,0,0,0.92) 0%, rgba(0,0,0,0.34) 55%, transparent 86%)',
          }}
        >
          <svg
            className="dvm-loading-grid absolute -inset-24 w-[calc(100%+192px)] h-[calc(100%+192px)]"
            xmlns="http://www.w3.org/2000/svg"
          >
            <defs>
              <pattern
                id={gridPatternId}
                width="48"
                height="48"
                patternUnits="userSpaceOnUse"
              >
                <path
                  d="M24 4 L44 24 L24 44 L4 24 Z"
                  fill="none"
                  stroke="#8B5CF6"
                  strokeOpacity="0.16"
                  strokeWidth="0.75"
                />
                <circle cx="24" cy="24" r="1.2" fill="#A78BFA" fillOpacity="0.24" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill={`url(#${gridPatternId})`} />
          </svg>
        </div>

        {/* Drifting & breathing Midnight Purple aurora glow orbs behind the frosted glass card */}
        <div className="dvm-loading-orb-a absolute top-[20%] left-[22%] w-[500px] h-[360px] rounded-full bg-[#6D28D9]/32 blur-[110px]" />
        <div className="dvm-loading-orb-b absolute bottom-[16%] right-[18%] w-[480px] h-[340px] rounded-full bg-[#8B5CF6]/26 blur-[115px]" />
        <div className="dvm-loading-orb-core absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[560px] h-[360px] rounded-full bg-[radial-gradient(ellipse_at_center,rgba(167,139,250,0.24)_0%,rgba(139,92,246,0.16)_44%,transparent_74%)] blur-[72px]" />

        {/* Subtle rising violet ambient light motes */}
        {motionMode === 'full' &&
          AMBIENT_MOTES.map((mote, index) => (
            <span
              key={index}
              style={{
                left: mote.left,
                top: mote.top,
                width: `${mote.size}px`,
                height: `${mote.size}px`,
                animationDelay: mote.delay,
                animationDuration: mote.duration,
              }}
              className="dvm-loading-mote absolute rounded-full bg-[#A78BFA]/65 blur-[0.5px]"
            />
          ))}

        {/* Radial edge vignette keeping the center card crisp and legible */}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,_transparent_24%,_rgba(11,9,18,0.8)_92%)]" />
      </motion.div>

      {/* Frosted glass loading centerpiece with smooth blur-fade exit before Inbox */}
      <motion.section
        aria-live="polite"
        aria-label="Synchronizing dotV Mails"
        initial={
          motionMode === 'off'
            ? false
            : motionMode === 'reduced'
              ? { opacity: 0 }
              : { opacity: 0, y: 10, scale: 0.985 }
        }
        animate={
          isExiting
            ? motionMode === 'off'
              ? { opacity: 0 }
              : motionMode === 'reduced'
                ? { opacity: 0 }
                : { opacity: 0, y: -6, scale: 0.96, filter: 'blur(10px)' }
            : { opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }
        }
        transition={
          isExiting
            ? {
                duration: motionMode === 'off' ? 0 : motionMode === 'reduced' ? 0.14 : 0.3,
                ease: [0.4, 0, 1, 1],
              }
            : getMotionTransition(motionMode, 'page')
        }
        className="relative z-10 w-full max-w-[400px] rounded-3xl overflow-hidden bg-surface-container-lowest/55 backdrop-blur-2xl border border-white/[0.06] px-7 py-9 sm:px-9 sm:py-10 shadow-2xl shadow-shadow/55 flex flex-col items-center gap-gutter-xl text-center"
      >
        {/* Subtle top specular glass edge */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 inset-x-10 h-px bg-gradient-to-r from-transparent via-accent/60 to-transparent opacity-75"
        />

        {/* Wordmark & Nine-Box Loader */}
        <div className="flex flex-col gap-gutter-md items-center">
          <h1>
            <BrandWordmark size="md" />
          </h1>
          <NineBoxesLoader
            label={isDone ? 'Inbox ready' : currentStep}
            className="my-1"
          />
          <p className="font-body text-body-sm text-on-surface-variant inline-flex items-center justify-center gap-2 min-h-[20px]">
            <AnimatePresence mode="wait">
              {isDone && (
                <motion.span
                  key="done-icon"
                  initial={motionMode === 'off' ? false : { opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={getMotionTransition(motionMode, 'fast')}
                  className="inline-flex items-center"
                >
                  <AppIcon icon={CheckCircle2} size={15} className="text-success shrink-0" />
                </motion.span>
              )}
            </AnimatePresence>
            <span>{isDone ? 'Inbox ready' : currentStep}</span>
          </p>
        </div>

        {/* Determinate Progress Track + Tabular Percentage */}
        <div className="w-full max-w-[260px] flex flex-col gap-gutter-xs">
          <div
            className="w-full h-1.5 rounded-full bg-surface-container/85 overflow-hidden"
            role="progressbar"
            aria-label="Loading dotV Mails"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
          >
            <div
              className="h-full rounded-full bg-accent transition-[width] duration-100 ease-out"
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="flex items-center justify-between font-mono text-mono-sm text-outline tabular-nums">
            <span>Encrypted sync</span>
            <span>{progress}%</span>
          </div>
        </div>

        {/* Accessible Skip / Open Inbox Action */}
        <button
          type="button"
          disabled={isExiting}
          onClick={triggerExit}
          className="dvm-btn inline-flex items-center gap-gutter-xs px-gutter-lg py-gutter-sm rounded-md bg-surface-container/85 text-on-surface hover:bg-surface-container-high font-body text-label-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary cursor-pointer whitespace-nowrap min-h-[40px] disabled:opacity-60 disabled:cursor-wait"
        >
          <span>{isExiting ? 'Opening Inbox...' : 'Open Inbox'}</span>
          <AppIcon icon={ArrowRight} size={15} className="text-primary" />
        </button>
      </motion.section>
    </main>
  );
}
