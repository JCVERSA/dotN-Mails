import type { Transition, Variants } from 'motion/react';

export type EffectiveMotionMode = 'full' | 'reduced' | 'off';

export const MOTION_DURATION = {
  fast: 0.14,
  standard: 0.18,
  medium: 0.22,
  page: 0.24,
} as const;

export const MOTION_EASE = {
  enter: [0.16, 1, 0.3, 1] as const,
  exit: [0.4, 0, 1, 1] as const,
  standard: [0.22, 1, 0.36, 1] as const,
};

export function getMotionTransition(
  mode: EffectiveMotionMode,
  preset: keyof typeof MOTION_DURATION = 'standard'
): Transition {
  if (mode === 'off') {
    return { duration: 0 };
  }
  if (mode === 'reduced') {
    return {
      duration: 0.12,
      ease: MOTION_EASE.standard,
    };
  }
  return {
    duration: MOTION_DURATION[preset],
    ease: MOTION_EASE.enter,
  };
}

export function getNavIndicatorTransition(mode: EffectiveMotionMode): Transition {
  if (mode === 'off') {
    return { duration: 0 };
  }
  if (mode === 'reduced') {
    return { duration: 0.12, ease: MOTION_EASE.standard };
  }
  return {
    type: 'tween',
    duration: MOTION_DURATION.medium,
    ease: MOTION_EASE.standard,
  };
}

export function getPageVariants(mode: EffectiveMotionMode): Variants {
  if (mode === 'off') {
    return {
      initial: { opacity: 1 },
      animate: { opacity: 1, transition: { duration: 0 } },
      exit: { opacity: 1, transition: { duration: 0 } },
    };
  }

  if (mode === 'reduced') {
    return {
      initial: { opacity: 0 },
      animate: {
        opacity: 1,
        transition: { duration: 0.14, ease: MOTION_EASE.enter },
      },
      exit: {
        opacity: 0,
        transition: { duration: 0.1, ease: MOTION_EASE.exit },
      },
    };
  }

  return {
    initial: { opacity: 0, y: 6 },
    animate: {
      opacity: 1,
      y: 0,
      transition: { duration: MOTION_DURATION.page, ease: MOTION_EASE.enter },
    },
    exit: {
      opacity: 0,
      y: -4,
      transition: { duration: MOTION_DURATION.fast, ease: MOTION_EASE.exit },
    },
  };
}

export function getPanelContentVariants(mode: EffectiveMotionMode): Variants {
  if (mode === 'off') {
    return {
      initial: { opacity: 1 },
      animate: { opacity: 1, transition: { duration: 0 } },
      exit: { opacity: 1, transition: { duration: 0 } },
    };
  }

  if (mode === 'reduced') {
    return {
      initial: { opacity: 0 },
      animate: {
        opacity: 1,
        transition: { duration: 0.12, ease: MOTION_EASE.enter },
      },
      exit: {
        opacity: 0,
        transition: { duration: 0.08, ease: MOTION_EASE.exit },
      },
    };
  }

  return {
    initial: { opacity: 0, y: 5 },
    animate: {
      opacity: 1,
      y: 0,
      transition: { duration: MOTION_DURATION.standard, ease: MOTION_EASE.enter },
    },
    exit: {
      opacity: 0,
      y: -3,
      transition: { duration: 0.1, ease: MOTION_EASE.exit },
    },
  };
}

export function getModalBackdropVariants(mode: EffectiveMotionMode): Variants {
  if (mode === 'off') {
    return {
      initial: { opacity: 1 },
      animate: { opacity: 1, transition: { duration: 0 } },
      exit: { opacity: 1, transition: { duration: 0 } },
    };
  }

  return {
    initial: { opacity: 0 },
    animate: {
      opacity: 1,
      transition: { duration: MOTION_DURATION.standard, ease: MOTION_EASE.enter },
    },
    exit: {
      opacity: 0,
      transition: { duration: MOTION_DURATION.fast, ease: MOTION_EASE.exit },
    },
  };
}

export function getModalCardVariants(mode: EffectiveMotionMode): Variants {
  if (mode === 'off') {
    return {
      initial: { opacity: 1 },
      animate: { opacity: 1, transition: { duration: 0 } },
      exit: { opacity: 1, transition: { duration: 0 } },
    };
  }

  if (mode === 'reduced') {
    return {
      initial: { opacity: 0 },
      animate: {
        opacity: 1,
        transition: { duration: 0.15, ease: MOTION_EASE.enter },
      },
      exit: {
        opacity: 0,
        transition: { duration: 0.11, ease: MOTION_EASE.exit },
      },
    };
  }

  return {
    initial: { opacity: 0, scale: 0.97, y: 8 },
    animate: {
      opacity: 1,
      scale: 1,
      y: 0,
      transition: { duration: MOTION_DURATION.medium, ease: MOTION_EASE.enter },
    },
    exit: {
      opacity: 0,
      scale: 0.98,
      y: 6,
      transition: { duration: MOTION_DURATION.fast, ease: MOTION_EASE.exit },
    },
  };
}

export function getToastVariants(mode: EffectiveMotionMode): Variants {
  if (mode === 'off') {
    return {
      initial: { opacity: 1 },
      animate: { opacity: 1, transition: { duration: 0 } },
      exit: { opacity: 1, transition: { duration: 0 } },
    };
  }

  if (mode === 'reduced') {
    return {
      initial: { opacity: 0 },
      animate: {
        opacity: 1,
        transition: { duration: 0.14, ease: MOTION_EASE.enter },
      },
      exit: {
        opacity: 0,
        transition: { duration: 0.12, ease: MOTION_EASE.exit },
      },
    };
  }

  return {
    initial: { opacity: 0, y: 12, scale: 0.97 },
    animate: {
      opacity: 1,
      y: 0,
      scale: 1,
      transition: { duration: MOTION_DURATION.medium, ease: MOTION_EASE.enter },
    },
    exit: {
      opacity: 0,
      y: 8,
      scale: 0.98,
      transition: { duration: MOTION_DURATION.fast, ease: MOTION_EASE.exit },
    },
  };
}
