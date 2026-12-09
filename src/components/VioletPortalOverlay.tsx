import { AnimatePresence, motion } from 'motion/react';
import { getLogoVariant } from '../data/logoVariants';
import type { EffectiveMotionMode } from '../motion/tokens';
import { BrandLogo, useLogoVariant } from './BrandLogo';

export type PortalPhase = 'idle' | 'portal' | 'revealing';

interface VioletPortalOverlayProps {
  phase: PortalPhase;
  motionMode: EffectiveMotionMode;
}

export function VioletPortalOverlay({ phase, motionMode }: VioletPortalOverlayProps) {
  const activeVariantId = useLogoVariant();
  const activeLogo = getLogoVariant(activeVariantId);

  const isVisible = phase === 'portal' || phase === 'revealing';
  const isPortal = phase === 'portal';
  const isRevealing = phase === 'revealing';

  if (motionMode === 'off') {
    return null;
  }

  if (motionMode === 'reduced') {
    return (
      <AnimatePresence>
        {isPortal && (
          <motion.div
            key="violet-portal-reduced"
            aria-hidden="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 0.92 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="fixed inset-0 z-50 pointer-events-none flex items-center justify-center bg-[#0B0912]"
          >
            <BrandLogo width={108} height={52} decorative />
          </motion.div>
        )}
      </AnimatePresence>
    );
  }

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          key="violet-portal-overlay"
          aria-hidden="true"
          initial={{ opacity: 0 }}
          animate={{ opacity: isRevealing ? 0 : 1 }}
          exit={{ opacity: 0 }}
          transition={{
            duration: isRevealing ? 0.34 : 0.24,
            ease: [0.16, 1, 0.3, 1],
          }}
          className="fixed inset-0 z-50 pointer-events-none flex items-center justify-center overflow-hidden"
        >
          {/* Deep Midnight Purple base dimming into the portal */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: isRevealing ? 0 : 0.94 }}
            transition={{
              duration: isRevealing ? 0.32 : 0.32,
              ease: [0.16, 1, 0.3, 1],
            }}
            className="absolute inset-0 bg-[#0B0912]"
          />

          {/* Stage 2: Expanding soft violet radial portal (GPU transform + opacity only) */}
          <motion.div
            initial={{ scale: 0.2, opacity: 0 }}
            animate={
              isPortal
                ? { scale: 1.45, opacity: [0, 0.95, 0.72] }
                : { scale: 1.75, opacity: 0 }
            }
            transition={{
              duration: isPortal ? 0.44 : 0.3,
              ease: [0.16, 1, 0.3, 1],
            }}
            style={{
              background: `radial-gradient(circle at center, ${activeLogo.accentHex}38 0%, rgba(139, 92, 246, 0.22) 26%, rgba(109, 40, 217, 0.1) 48%, transparent 72%)`,
            }}
            className="absolute w-[120vmax] h-[120vmax] rounded-full will-change-transform"
          />

          {/* Secondary subtle expanding portal ring */}
          <motion.div
            initial={{ scale: 0.35, opacity: 0 }}
            animate={
              isPortal
                ? { scale: 1.65, opacity: [0, 0.45, 0] }
                : { scale: 1.85, opacity: 0 }
            }
            transition={{
              duration: 0.48,
              ease: [0.16, 1, 0.3, 1],
            }}
            className="absolute w-[420px] h-[420px] rounded-full border border-[#A78BFA]/30 will-change-transform"
          />

          {/* Stage 3: DvM Brand Reveal using existing SVG logo */}
          <motion.div
            initial={{ opacity: 0, scale: 0.88 }}
            animate={
              isPortal
                ? { opacity: [0, 1, 1], scale: [0.88, 1, 1.03] }
                : { opacity: 0, scale: 1.06 }
            }
            transition={{
              duration: isPortal ? 0.38 : 0.22,
              delay: isPortal ? 0.24 : 0,
              ease: [0.16, 1, 0.3, 1],
            }}
            className="relative z-10 flex items-center justify-center will-change-transform"
          >
            {/* Restrained violet glow behind the SVG emblem */}
            <div
              style={{
                background: `radial-gradient(circle at center, ${activeLogo.accentHex}36 0%, transparent 70%)`,
              }}
              className="absolute w-44 h-24 rounded-full pointer-events-none"
            />
            <BrandLogo width={116} height={56} decorative className="relative" />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
