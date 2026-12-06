import React, { useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';

const TOTAL_MS = 3600; // the strike lands at about 55% of this

// Where the little hammer on the form is, so the big one can grow out of it.
export const hammerRect = () => {
  const el = document.querySelector('[data-auth-hammer]');
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width };
};

// After signing in: the gavel grows out of the form, swings to the middle of the
// screen, lifts, and brings the hammer down on the block. Then the app opens.
export default function GavelIntro({ from, onDone }) {
  const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    const id = setTimeout(onDone, reduce ? 150 : TOTAL_MS);
    return () => clearTimeout(id);
  }, [onDone, reduce]);

  const vars = useMemo(() => {
    const vw = window.innerWidth; const vh = window.innerHeight;
    const width = Math.min(vw * 0.86, 620); // final width of the scene
    const start = from ?? { x: vw / 2, y: vh / 3, w: width * 0.2 };
    return {
      '--dx': `${start.x - vw / 2}px`,
      '--dy': `${start.y - vh / 2}px`,
      '--s0': Math.max(0.08, Math.min(0.6, start.w / width)),
      '--w': `${width}px`,
    };
  }, [from]);

  if (reduce) return null;

  return createPortal(
    <div className="gv-overlay" style={vars} role="status" aria-label="Opening the auction">
      <div className="gv-flash" />
      <div className="gv-scene">
        <div className="gv-fly">
          <svg viewBox="20 -60 520 420" className="gv-svg" aria-hidden="true">
            <defs>
              <linearGradient id="gv-wood" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#C77A3C" /><stop offset="0.35" stopColor="#9A501F" />
                <stop offset="1" stopColor="#4B1F0A" />
              </linearGradient>
              <linearGradient id="gv-head" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#E3A468" /><stop offset="0.28" stopColor="#A9591F" />
                <stop offset="0.75" stopColor="#6B3012" /><stop offset="1" stopColor="#3C1A08" />
              </linearGradient>
              <linearGradient id="gv-handle" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#D79556" /><stop offset="0.5" stopColor="#8A4318" />
                <stop offset="1" stopColor="#4B1F0A" />
              </linearGradient>
              <linearGradient id="gv-gold" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#FFE58A" /><stop offset="0.5" stopColor="#FFC233" />
                <stop offset="1" stopColor="#B47B10" />
              </linearGradient>
              <radialGradient id="gv-shadow" cx="0.5" cy="0.5" r="0.5">
                <stop offset="0" stopColor="#000" stopOpacity="0.55" /><stop offset="1" stopColor="#000" stopOpacity="0" />
              </radialGradient>
            </defs>

            {/* Floor shadow */}
            <ellipse cx="190" cy="318" rx="200" ry="26" fill="url(#gv-shadow)" />

            {/* The sound block */}
            <g className="gv-block">
              <ellipse cx="190" cy="300" rx="120" ry="22" fill="#2E1206" />
              <path d="M70 282 L70 300 A120 22 0 0 0 310 300 L310 282 Z" fill="url(#gv-wood)" />
              <ellipse cx="190" cy="282" rx="120" ry="22" fill="#B8662C" />
              <ellipse cx="190" cy="282" rx="104" ry="17" fill="#8A4318" />
              <ellipse cx="190" cy="279" rx="104" ry="15" fill="none" stroke="#FFC233" strokeWidth="3" />
              <ellipse className="gv-ring" cx="190" cy="282" rx="104" ry="17" fill="none" stroke="#FFE58A" strokeWidth="5" />
            </g>

            {/* The gavel swings about the end of its handle */}
            <g className="gv-gavel">
              <rect x="170" y="232" width="320" height="26" rx="13" fill="url(#gv-handle)" />
              <rect x="170" y="236" width="320" height="6" rx="3" fill="#fff" opacity="0.18" />
              <rect x="462" y="228" width="40" height="34" rx="12" fill="url(#gv-gold)" />
              {/* Head: a barrel seen from the side */}
              <rect x="86" y="196" width="190" height="86" rx="22" fill="url(#gv-head)" />
              <rect x="96" y="204" width="170" height="10" rx="5" fill="#fff" opacity="0.22" />
              <rect x="86" y="196" width="26" height="86" rx="12" fill="url(#gv-gold)" />
              <rect x="250" y="196" width="26" height="86" rx="12" fill="url(#gv-gold)" />
              <rect x="86" y="196" width="190" height="86" rx="22" fill="none" stroke="#1E0C03" strokeWidth="3" opacity="0.5" />
            </g>

            {/* Sparks at the moment of impact */}
            <g className="gv-sparks" stroke="#FFE58A" strokeWidth="5" strokeLinecap="round">
              <path d="M90 270 L58 246" /><path d="M110 262 L96 226" /><path d="M290 270 L322 246" />
              <path d="M270 262 L286 226" /><path d="M190 256 L190 214" />
            </g>
          </svg>
        </div>
      </div>
    </div>,
    document.body,
  );
}
