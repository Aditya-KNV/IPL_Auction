import React, { useEffect, useRef } from 'react';
import { createGavelScene } from '../../utils/gavelScene';
import { formatCroreAmount } from '../../utils/currency';
import { textOn, calm } from '../../utils/teamColors';
import { TeamLogo } from '../common/Logos';

// Shown when a lot closes: the hammer falls, then the stamp lands.
export default function SaleOverlay({ sold, unsold }) {
  const holder = useRef(null);
  const isSold = !!sold;
  const lotKey = sold?.player?._id ?? unsold?._id ?? null;

  useEffect(() => {
    const parent = holder.current;
    if (!lotKey || !parent) return undefined;
    // A fresh canvas each time, as a released context cannot be reused.
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'width:100%;height:100%;display:block';
    parent.appendChild(canvas);
    const scene = createGavelScene(canvas);
    let frame;
    let last = performance.now();
    if (scene) {
      scene.strike(isSold);
      const loop = (now) => {
        const w = canvas.clientWidth;
        const h = canvas.clientHeight;
        const small = w < 500;
        scene.frame(Math.max(0.001, Math.min((now - last) / 1000, 0.05)), // never 0: the scene divides by it
          { cx: w / 2 - (small ? 18 : 48), cy: h * 0.18, unit: small ? 36 : 66, show: true });
        last = now;
        frame = requestAnimationFrame(loop);
      };
      frame = requestAnimationFrame(loop);
    }
    return () => {
      cancelAnimationFrame(frame);
      scene?.dispose();
      canvas.remove();
    };
  }, [lotKey, isSold]);

  if (!lotKey) return null;
  const player = sold?.player ?? unsold;
  const color = (isSold && calm(sold.team?.color)) || null;

  return (
    <div data-testid="sale-overlay" role="status"
      className="pointer-events-none absolute inset-0 z-20 overflow-hidden bg-obsidian">
      <div ref={holder} className="absolute inset-0" aria-hidden="true" />
      {/* The player and what happened to them, in the middle of the block. */}
      <div className="absolute inset-0 flex items-center justify-center p-3">
        <div className="sale-card flex w-full max-w-[640px] flex-col items-center gap-2 border-2 border-white bg-surface px-4 py-4 text-center lg:gap-3 lg:py-6">
          <div className="sale-stamp font-wide border-[5px] border-white px-5 py-1 text-4xl font-black leading-none text-white lg:border-[6px] lg:text-7xl"
            style={color ? { background: color, borderColor: color, color: textOn(color) } : undefined}>
            {isSold ? 'SOLD' : 'UNSOLD'}
          </div>
          <p className="sale-line font-bebas mt-1 text-4xl uppercase leading-[0.95] text-white lg:text-6xl">{player?.name}</p>
          {isSold ? (
            <p className="sale-line flex flex-wrap items-center justify-center gap-2 text-base font-bold text-white lg:text-2xl">
              <TeamLogo shortName={sold.team?.shortName} className="h-8 w-8 lg:h-11 lg:w-11" />
              {`to ${sold.team?.name} for ₹${formatCroreAmount(sold.amount)} Cr`}
            </p>
          ) : (
            <p className="sale-line text-base font-bold text-white lg:text-2xl">goes unsold</p>
          )}
        </div>
      </div>
    </div>
  );
}
