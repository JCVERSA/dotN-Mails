import { useEffect, useState } from 'react';
import { MotionPreference } from '../types';
import type { EffectiveMotionMode } from './tokens';

const REDUCED_QUERY = '(prefers-reduced-motion: reduce)';

export function useEffectiveMotion(preference: MotionPreference): EffectiveMotionMode {
  const [osPrefersReduced, setOsPrefersReduced] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia(REDUCED_QUERY).matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mql = window.matchMedia(REDUCED_QUERY);
    const update = (e: MediaQueryListEvent) => {
      setOsPrefersReduced(e.matches);
    };
    setOsPrefersReduced(mql.matches);
    mql.addEventListener('change', update);
    return () => mql.removeEventListener('change', update);
  }, []);

  const effectiveMode: EffectiveMotionMode =
    preference === 'system'
      ? osPrefersReduced
        ? 'reduced'
        : 'full'
      : preference;

  useEffect(() => {
    document.documentElement.setAttribute('data-motion', effectiveMode);
  }, [effectiveMode]);

  return effectiveMode;
}
