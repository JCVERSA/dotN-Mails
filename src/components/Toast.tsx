import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { EffectiveMotionMode } from '../motion/tokens';
import { getToastVariants } from '../motion/tokens';
import { ToastPayload } from '../types';
import { AppIcon } from './AppIcon';

interface ToastProps {
  toast: ToastPayload | null;
  motionMode?: EffectiveMotionMode;
  onDismiss?: () => void;
}

export function Toast({
  toast,
  motionMode = 'full',
  onDismiss,
}: ToastProps) {
  const variants = getToastVariants(motionMode);

  return (
    <div className="fixed bottom-16 md:bottom-6 right-4 md:right-6 z-50 pointer-events-none">
      <AnimatePresence mode="wait">
        {toast && (
          <motion.div
            key={toast.id}
            role={toast.tone === 'error' ? 'alert' : 'status'}
            aria-live={toast.tone === 'error' ? 'assertive' : 'polite'}
            variants={variants}
            initial="initial"
            animate="animate"
            exit="exit"
            className={`pointer-events-auto flex items-center gap-gutter-sm px-gutter-lg py-gutter-md rounded-lg border shadow-lg shadow-shadow/45 max-w-sm ${
              toast.tone === 'error'
                ? 'bg-error-container border-error/40 text-on-error-container'
                : toast.tone === 'info'
                  ? 'bg-surface-container border-outline-variant/35 text-on-surface'
                  : 'bg-surface-container border-accent/35 text-on-surface'
            }`}
          >
            {toast.tone === 'error' ? (
              <AppIcon icon={AlertTriangle} size="action" className="text-error shrink-0" />
            ) : toast.tone === 'info' ? (
              <AppIcon icon={Info} size="action" className="text-primary shrink-0" />
            ) : (
              <AppIcon icon={CheckCircle2} size="action" className="text-success shrink-0" />
            )}
            <span className="font-body text-body-md flex-1">{toast.message}</span>
            {onDismiss && (
              <button
                type="button"
                onClick={onDismiss}
                aria-label="Dismiss notification"
                className="dvm-btn w-6 h-6 rounded flex items-center justify-center opacity-75 hover:opacity-100 hover:bg-surface/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary cursor-pointer shrink-0"
              >
                <AppIcon icon={X} size={14} />
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
