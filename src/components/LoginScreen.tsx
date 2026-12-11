import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Clock, Lock } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { getLogoVariant } from '../data/logoVariants';
import type { EffectiveMotionMode } from '../motion/tokens';
import { getMotionTransition, getPanelContentVariants } from '../motion/tokens';
import { AppIcon } from './AppIcon';
import { BrandLogo, useLogoVariant } from './BrandLogo';
import { BrandWordmark } from './MonogramLogo';
import { AnimatedGeometricBackdrop } from './uiverse/AnimatedGeometricBackdrop';
import { EarthLoader } from './uiverse/EarthLoader';

type AuthPhase = 'idle' | 'connecting' | 'success';

interface LoginScreenProps {
  onConfirmOAuthSession: () => boolean;
  onEnterPortal: () => void;
  onStartOAuthRedirect?: () => boolean;
  autoCompleteOAuth?: boolean;
  initialAuthError?: string | null;
  isPortalExiting?: boolean;
  lockReason?: string | null;
  motionMode?: EffectiveMotionMode;
}

export function LoginScreen({
  onConfirmOAuthSession,
  onEnterPortal,
  onStartOAuthRedirect,
  autoCompleteOAuth = false,
  initialAuthError = null,
  isPortalExiting = false,
  lockReason,
  motionMode = 'full',
}: LoginScreenProps) {
  const [buttonClicked, setButtonClicked] = useState(false);
  const [authPhase, setAuthPhase] = useState<AuthPhase>('idle');
  const [connectStage, setConnectStage] = useState('Connecting to Google...');
  const [authError, setAuthError] = useState<string | null>(initialAuthError);
  const stageTimersRef = useRef<number[]>([]);
  const portalLaunchedRef = useRef(false);
  const activeVariantId = useLogoVariant();
  const activeLogo = getLogoVariant(activeVariantId);

  useEffect(() => {
    setAuthError(initialAuthError);
  }, [initialAuthError]);

  useEffect(() => {
    return () => {
      stageTimersRef.current.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const clearTimers = () => {
    stageTimersRef.current.forEach((id) => window.clearTimeout(id));
    stageTimersRef.current = [];
  };

  const handleConnect = () => {
    if (buttonClicked || authPhase !== 'idle' || portalLaunchedRef.current) return;
    setAuthError(null);
    setButtonClicked(true);

    const t0 = window.setTimeout(() => {
      setAuthPhase('connecting');
      setConnectStage('Connecting to Google...');
    }, motionMode === 'off' ? 30 : 210);

    const t1 = window.setTimeout(() => {
      setConnectStage('Authenticating...');
      if (!autoCompleteOAuth && onStartOAuthRedirect?.()) {
        clearTimers();
      }
    }, motionMode === 'off' ? 180 : 480);

    const t2 = window.setTimeout(() => {
      const sessionValid = onConfirmOAuthSession();
      if (!sessionValid) {
        clearTimers();
        setButtonClicked(false);
        setAuthPhase('idle');
        setAuthError('Google authentication could not be confirmed. Please try again.');
        return;
      }

      // Stage 1: Brief authenticated confirmation with checkmark animation
      setAuthPhase('success');

      const t3 = window.setTimeout(() => {
        if (portalLaunchedRef.current) return;
        portalLaunchedRef.current = true;
        onEnterPortal();
      }, motionMode === 'off' ? 40 : motionMode === 'reduced' ? 140 : 185);

      stageTimersRef.current.push(t3);
    }, motionMode === 'off' ? 340 : 760);

    stageTimersRef.current = [t0, t1, t2];
  };

  useEffect(() => {
    if (autoCompleteOAuth && !buttonClicked && authPhase === 'idle') {
      handleConnect();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoCompleteOAuth]);

  const cardTransition = getMotionTransition(motionMode, 'page');
  const authVariants = getPanelContentVariants(motionMode);

  return (
    <main className="relative min-h-screen w-full flex items-center justify-center p-gutter-lg overflow-hidden bg-background">
      {/* Layer 1: Full-screen Uiverse animated isometric cube background */}
      <AnimatedGeometricBackdrop paused={isPortalExiting || authPhase === 'success'} />

      {/* Layer 2: Subtle Midnight Purple atmospheric lighting & contrast overlay */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_rgba(139,92,246,0.16),_transparent_55%),radial-gradient(ellipse_at_bottom_left,_rgba(109,40,217,0.18),_transparent_60%)] pointer-events-none"
      />

      {/* Unified atmospheric vignette with rising Apple-style ambient light */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,_rgba(11,9,18,0.52)_0%,_rgba(11,9,18,0.84)_64%,_rgba(11,9,18,0.96)_100%)] overflow-hidden pointer-events-none"
      >
        <motion.div
          initial={
            motionMode === 'full'
              ? { opacity: 0, y: 56, scale: 0.9 }
              : { opacity: 0.85, y: 0, scale: 1 }
          }
          animate={
            isPortalExiting
              ? { opacity: 0, y: 0, scale: 1.08 }
              : motionMode === 'full'
                ? {
                    opacity: [0.75, 1, 0.75],
                    y: 0,
                    scale: [1, 1.04, 1],
                  }
                : { opacity: 0.85, y: 0, scale: 1 }
          }
          transition={
            isPortalExiting
              ? { duration: 0.36, ease: [0.16, 1, 0.3, 1] }
              : motionMode === 'full'
                ? {
                    y: { duration: 1.5, ease: [0.16, 1, 0.3, 1] },
                    opacity: { duration: 8, repeat: Infinity, ease: 'easeInOut' },
                    scale: { duration: 8, repeat: Infinity, ease: 'easeInOut' },
                  }
                : { duration: 0.01 }
          }
          style={{
            background: `radial-gradient(ellipse 520px 320px at 50% 42%, ${activeLogo.accentHex}29 0%, rgba(139, 92, 246, 0.12) 45%, transparent 74%)`,
          }}
          className="absolute inset-0 will-change-transform"
        />
      </div>

      {/* Layer 3: Fused Borderless Login Centerpiece (scales down & fades smoothly during Stage 2 Violet Portal) */}
      <motion.section
        aria-labelledby="login-heading"
        initial={
          motionMode === 'off'
            ? false
            : motionMode === 'reduced'
              ? { opacity: 0 }
              : { opacity: 0, y: 12, scale: 0.985 }
        }
        animate={
          isPortalExiting
            ? motionMode === 'off'
              ? { opacity: 0 }
              : motionMode === 'reduced'
                ? { opacity: 0 }
                : { opacity: 0, y: -6, scale: 0.94 }
            : { opacity: 1, y: 0, scale: 1 }
        }
        transition={
          isPortalExiting
            ? { duration: motionMode === 'off' ? 0 : 0.38, ease: [0.4, 0, 1, 1] }
            : cardTransition
        }
        className="relative z-10 w-full max-w-[420px] rounded-3xl overflow-hidden bg-surface-container-lowest/60 backdrop-blur-2xl px-7 py-9 sm:px-9 sm:py-10 shadow-2xl shadow-shadow/55 flex flex-col items-center text-center gap-7"
      >
        {/* Subtle Apple-style top specular edge light */}
        <motion.div
          aria-hidden="true"
          initial={
            motionMode === 'full'
              ? { opacity: 0, scaleX: 0.2 }
              : { opacity: 0.75, scaleX: 1 }
          }
          animate={{ opacity: 0.75, scaleX: 1 }}
          transition={
            motionMode === 'full'
              ? { duration: 1.35, delay: 0.12, ease: [0.16, 1, 0.3, 1] }
              : { duration: 0.01 }
          }
          style={{
            background: `linear-gradient(90deg, transparent 5%, ${activeLogo.accentHex}99 50%, transparent 95%)`,
          }}
          className="pointer-events-none absolute top-0 inset-x-8 h-px"
        />

        {/* Rising emblem aura fused directly into the centerpiece surface */}
        <motion.div
          aria-hidden="true"
          initial={
            motionMode === 'full'
              ? { opacity: 0.1, y: 40, scale: 0.92 }
              : { opacity: 1, y: 0, scale: 1 }
          }
          animate={
            motionMode === 'full' && !isPortalExiting
              ? {
                  opacity: [0.85, 1, 0.85],
                  y: 0,
                  scale: [1, 1.03, 1],
                }
              : { opacity: 1, y: 0, scale: 1 }
          }
          transition={
            motionMode === 'full' && !isPortalExiting
              ? {
                  y: { duration: 1.35, ease: [0.16, 1, 0.3, 1] },
                  opacity: { duration: 7, repeat: Infinity, ease: 'easeInOut' },
                  scale: { duration: 7, repeat: Infinity, ease: 'easeInOut' },
                }
              : { duration: 0.01 }
          }
          style={{
            background: `radial-gradient(310px 190px at 50% 17%, ${activeLogo.accentHex}2c, transparent 74%)`,
          }}
          className="pointer-events-none absolute inset-0 will-change-transform"
        />

        {/* Fused Emblem + dotV Mails Wordmark */}
        <div className="relative z-10 flex flex-col items-center gap-3.5">
          <motion.div
            initial={
              motionMode === 'off' || motionMode === 'reduced'
                ? { opacity: 1 }
                : { opacity: 0, scale: 0.94 }
            }
            animate={{ opacity: 1, scale: 1 }}
            transition={getMotionTransition(motionMode, 'medium')}
            className="flex items-center justify-center"
          >
            <BrandLogo
              width={116}
              height={56}
              className="relative"
            />
          </motion.div>

          <div className="flex flex-col gap-2 items-center">
            <h1 id="login-heading" className="text-balance">
              <BrandWordmark size="lg" />
            </h1>
            <p className="font-body text-body-md text-on-surface-variant text-pretty max-w-xs">
              Fast, private Gmail reading for verification codes and essential messages.
            </p>
          </div>
        </div>

        <AnimatePresence>
          {(authError || lockReason) && (
            <motion.div
              key={authError ? 'auth-error' : 'lock-reason'}
              role="status"
              variants={authVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              className={`relative z-10 w-full px-gutter-md py-gutter-sm rounded-xl font-body text-body-sm flex items-center justify-center gap-gutter-xs ${
                authError
                  ? 'bg-error-container/75 text-on-error-container'
                  : 'bg-surface-container-high/85 text-on-surface-variant'
              }`}
            >
              <AppIcon
                icon={authError ? AlertCircle : Clock}
                size="inline"
                className={authError ? 'text-error shrink-0' : 'text-primary shrink-0'}
              />
              <span>{authError ?? lockReason}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Single Google OAuth Action / Earth Handshake / Stage 1 Success Checkmark */}
        <div className="relative z-10 w-full flex flex-col gap-4">
          <AnimatePresence mode="wait">
            {authPhase === 'success' ? (
              <motion.div
                key="auth-success"
                role="status"
                aria-live="polite"
                initial={motionMode === 'off' ? false : { opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={motionMode === 'off' ? undefined : { opacity: 0, scale: 0.96 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="w-full min-h-[48px] inline-flex items-center justify-center gap-2.5 px-gutter-xl py-gutter-md rounded-xl bg-success-container/85 text-on-success-container font-body font-medium"
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  aria-hidden="true"
                  className="text-success shrink-0"
                >
                  <motion.path
                    d="M5 13l4 4L19 7"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    initial={motionMode === 'off' ? { pathLength: 1 } : { pathLength: 0 }}
                    animate={{ pathLength: 1 }}
                    transition={{ duration: motionMode === 'off' ? 0 : 0.17, ease: [0.16, 1, 0.3, 1] }}
                  />
                </svg>
                <span className="text-label-lg">Authenticated</span>
              </motion.div>
            ) : authPhase === 'connecting' ? (
              <motion.div
                key="earth-handshake"
                variants={authVariants}
                initial="initial"
                animate="animate"
                exit="exit"
                className="py-2 flex flex-col items-center justify-center"
              >
                <EarthLoader statusText={connectStage} />
              </motion.div>
            ) : (
              <motion.div
                key="google-cta"
                initial={
                  motionMode === 'off'
                    ? false
                    : motionMode === 'reduced'
                      ? { opacity: 0 }
                      : { opacity: 0, y: 12, scale: 0.97 }
                }
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={
                  motionMode === 'off'
                    ? undefined
                    : motionMode === 'reduced'
                      ? { opacity: 0 }
                      : { opacity: 0, scale: 0.96, y: -4 }
                }
                transition={
                  motionMode === 'full'
                    ? { duration: 0.65, delay: 0.16, ease: [0.16, 1, 0.3, 1] }
                    : getMotionTransition(motionMode, 'fast')
                }
              >
                <motion.button
                  type="button"
                  onClick={handleConnect}
                  disabled={buttonClicked}
                  whileHover={
                    motionMode === 'full' && !buttonClicked
                      ? { y: -1.5, scale: 1.012 }
                      : undefined
                  }
                  whileTap={
                    motionMode === 'full'
                      ? { scale: 0.975, y: 0 }
                      : undefined
                  }
                  transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                  style={{
                    boxShadow:
                      buttonClicked || motionMode === 'off'
                        ? undefined
                        : `0 10px 28px -10px ${activeLogo.accentHex}55`,
                  }}
                  className="group/cta relative overflow-hidden w-full min-h-[48px] inline-flex items-center justify-center gap-gutter-md px-gutter-xl py-gutter-md rounded-xl bg-primary-container text-on-primary-container font-body font-medium hover:bg-primary hover:text-on-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background shadow-sm shadow-shadow/30 cursor-pointer whitespace-nowrap transition-colors duration-200 disabled:cursor-wait"
                >
                  {/* Entrance & hover specular light sweep */}
                  {motionMode === 'full' && (
                    <motion.span
                      aria-hidden="true"
                      initial={{ x: '-130%', opacity: 0 }}
                      animate={{ x: '230%', opacity: [0, 0.45, 0] }}
                      transition={{ duration: 1.25, delay: 0.38, ease: [0.16, 1, 0.3, 1] }}
                      className="pointer-events-none absolute inset-y-0 left-0 w-1/2 skew-x-[-20deg] bg-gradient-to-r from-transparent via-white/25 to-transparent"
                    />
                  )}
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 left-0 w-1/2 -translate-x-[150%] skew-x-[-20deg] bg-gradient-to-r from-transparent via-white/20 to-transparent transition-transform duration-700 ease-out group-hover/cta:translate-x-[260%] motion-reduce:hidden"
                  />

                  {/* Click burst feedback ring */}
                  {buttonClicked && motionMode !== 'off' && (
                    <motion.span
                      aria-hidden="true"
                      initial={{ scale: 0.35, opacity: 0.65 }}
                      animate={{ scale: 2.3, opacity: 0 }}
                      transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
                      className="pointer-events-none absolute w-24 h-24 rounded-full bg-white/30"
                    />
                  )}

                  <motion.span
                    animate={
                      buttonClicked && motionMode === 'full'
                        ? { rotate: 360, scale: 1.1 }
                        : { rotate: 0, scale: 1 }
                    }
                    transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                    className="relative z-10 inline-flex items-center justify-center"
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                      <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                    </svg>
                  </motion.span>
                  <span className="relative z-10 text-label-lg">
                    {buttonClicked ? 'Opening Google sign-in...' : 'Continue with Google'}
                  </span>
                </motion.button>
              </motion.div>
            )}
          </AnimatePresence>

          <div className="flex items-center justify-center gap-gutter-xs text-outline">
            <AppIcon icon={Lock} size={14} className="text-primary" />
            <span className="font-body text-body-sm text-on-surface-variant">
              Read-only private session via Google OAuth
            </span>
          </div>
        </div>
      </motion.section>
    </main>
  );
}
