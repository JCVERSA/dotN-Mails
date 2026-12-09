/* 
 * From Uiverse.io by chase2k25 - https://uiverse.io/chase2k25/rare-bear-68
 * MIT License, Copyright (c) chase2k25 (chandu.exe)
 */

import { useId } from 'react';

interface AnimatedGeometricBackdropProps {
  paused?: boolean;
}

export function AnimatedGeometricBackdrop({ paused = false }: AnimatedGeometricBackdropProps) {
  const uid = useId().replace(/:/g, '');
  const darkFaceId = `dvm-cube-dark-${uid}`;
  const surfaceFaceId = `dvm-cube-surface-${uid}`;
  const shadowFaceId = `dvm-cube-shadow-${uid}`;
  const violetFaceId = `dvm-cube-violet-${uid}`;
  const lavenderFaceId = `dvm-cube-lavender-${uid}`;
  const patternId = `dvm-cube-pattern-${uid}`;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden bg-[#0B0912]"
    >
      <div className="absolute -inset-[10%] w-[120%] h-[120%]">
        <svg
          className={`dvm-cube-svg w-full h-full block opacity-75 ${paused ? 'dvm-cube-paused' : ''}`}
          width="100%"
          height="100%"
          preserveAspectRatio="xMidYMid slice"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            {/* Midnight Purple isometric cube gradients */}
            <linearGradient id={darkFaceId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#100D18" />
              <stop offset="100%" stopColor="#1C1728" />
            </linearGradient>
            <linearGradient id={surfaceFaceId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#1C1728" />
              <stop offset="100%" stopColor="#15111F" />
            </linearGradient>
            <linearGradient id={shadowFaceId} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#15111F" />
              <stop offset="100%" stopColor="#0B0912" />
            </linearGradient>
            <linearGradient id={violetFaceId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#6D28D9" stopOpacity="0.46" />
              <stop offset="100%" stopColor="#8B5CF6" stopOpacity="0.28" />
            </linearGradient>
            <linearGradient id={lavenderFaceId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#A78BFA" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#8B5CF6" stopOpacity="0.18" />
            </linearGradient>

            {/* Seamless 120x104 isometric cube tessellation */}
            <pattern
              id={patternId}
              width="120"
              height="104"
              patternUnits="userSpaceOnUse"
            >
              <rect width="120" height="104" fill="#0B0912" />

              {/* Row 0 wrapped top cubes: (0,0), (60,0), (120,0) */}
              <polygon
                points="0,0 30,-17.33 30,17.33 0,34.67"
                fill={`url(#${shadowFaceId})`}
                stroke="#8B5CF6"
                strokeOpacity="0.14"
                strokeWidth="0.6"
              />
              <polygon
                points="30,-17.33 60,0 60,34.67 30,17.33"
                fill={`url(#${darkFaceId})`}
                stroke="#8B5CF6"
                strokeOpacity="0.14"
                strokeWidth="0.6"
              />
              <polygon
                points="60,0 90,-17.33 90,17.33 60,34.67"
                fill={`url(#${shadowFaceId})`}
                stroke="#8B5CF6"
                strokeOpacity="0.14"
                strokeWidth="0.6"
              />
              <polygon
                points="90,-17.33 120,0 120,34.67 90,17.33"
                fill={`url(#${darkFaceId})`}
                stroke="#8B5CF6"
                strokeOpacity="0.14"
                strokeWidth="0.6"
              />

              {/* Staggered Row 1 left cube (30, 52) — Electric Violet & Lavender accent */}
              <polygon
                points="30,17.33 60,34.67 30,52 0,34.67"
                fill={`url(#${lavenderFaceId})`}
                stroke="#A78BFA"
                strokeOpacity="0.22"
                strokeWidth="0.6"
              />
              <polygon
                points="0,34.67 30,52 30,86.67 0,69.33"
                fill={`url(#${violetFaceId})`}
                stroke="#A78BFA"
                strokeOpacity="0.18"
                strokeWidth="0.6"
              />
              <polygon
                points="30,52 60,34.67 60,69.33 30,86.67"
                fill={`url(#${darkFaceId})`}
                stroke="#8B5CF6"
                strokeOpacity="0.16"
                strokeWidth="0.6"
              />

              {/* Staggered Row 1 right cube (90, 52) — Deep Midnight Surface */}
              <polygon
                points="90,17.33 120,34.67 90,52 60,34.67"
                fill={`url(#${surfaceFaceId})`}
                stroke="#8B5CF6"
                strokeOpacity="0.16"
                strokeWidth="0.6"
              />
              <polygon
                points="60,34.67 90,52 90,86.67 60,69.33"
                fill={`url(#${darkFaceId})`}
                stroke="#8B5CF6"
                strokeOpacity="0.14"
                strokeWidth="0.6"
              />
              <polygon
                points="90,52 120,34.67 120,69.33 90,86.67"
                fill={`url(#${shadowFaceId})`}
                stroke="#8B5CF6"
                strokeOpacity="0.14"
                strokeWidth="0.6"
              />

              {/* Row 2 wrapped bottom cubes: (0,104), (60,104), (120,104) */}
              <polygon
                points="0,69.33 30,86.67 0,104 -30,86.67"
                fill={`url(#${surfaceFaceId})`}
                stroke="#8B5CF6"
                strokeOpacity="0.16"
                strokeWidth="0.6"
              />
              <polygon
                points="0,104 30,86.67 30,121.33 0,138.67"
                fill={`url(#${shadowFaceId})`}
                stroke="#8B5CF6"
                strokeOpacity="0.14"
                strokeWidth="0.6"
              />
              <polygon
                points="60,69.33 90,86.67 60,104 30,86.67"
                fill={`url(#${lavenderFaceId})`}
                stroke="#A78BFA"
                strokeOpacity="0.2"
                strokeWidth="0.6"
              />
              <polygon
                points="30,86.67 60,104 60,138.67 30,121.33"
                fill={`url(#${darkFaceId})`}
                stroke="#8B5CF6"
                strokeOpacity="0.14"
                strokeWidth="0.6"
              />
              <polygon
                points="60,104 90,86.67 90,121.33 60,138.67"
                fill={`url(#${violetFaceId})`}
                stroke="#A78BFA"
                strokeOpacity="0.16"
                strokeWidth="0.6"
              />
              <polygon
                points="120,69.33 150,86.67 120,104 90,86.67"
                fill={`url(#${surfaceFaceId})`}
                stroke="#8B5CF6"
                strokeOpacity="0.16"
                strokeWidth="0.6"
              />
              <polygon
                points="90,86.67 120,104 120,138.67 90,121.33"
                fill={`url(#${darkFaceId})`}
                stroke="#8B5CF6"
                strokeOpacity="0.14"
                strokeWidth="0.6"
              />
            </pattern>
          </defs>

          <rect width="100%" height="100%" fill={`url(#${patternId})`} />
        </svg>
      </div>

      {/* Subtle radial edge vignette so center authentication remains primary focus */}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_22%,rgba(11,9,18,0.78)_88%)]" />
    </div>
  );
}
