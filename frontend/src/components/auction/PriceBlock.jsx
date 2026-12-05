import React from 'react';
import AuctionTimer from './AuctionTimer';
import BidPaddle from './BidPaddle';
import { formatCroreAmount } from '../../utils/currency';
import { textOn, calm } from '../../utils/teamColors';
import { TeamLogo } from '../common/Logos';

// How hot the bidding is, from the price in crores.
const heat = (bid) => (bid >= 16 ? 3 : bid >= 13 ? 2 : bid >= 10 ? 1 : 0);
const VIGNETTE = [0, 0.18, 0.34, 0.55];

// The block takes the leading team's colour.
export default function PriceBlock({ currentBid, highestBidder, amLeading, timeLeft, timerTotal, active }) {
  const background = calm(highestBidder?.color) || null;
  const level = highestBidder ? heat(currentBid) : 0;
  const pct = timerTotal > 0 ? Math.min(100, Math.max(0, (timeLeft / timerTotal) * 100)) : 0;
  const lead = !highestBidder ? 'Opening bid, who is in?'
    : amLeading ? 'You lead'
    : `${highestBidder.name || highestBidder.shortName} lead`;

  return (
    <div data-testid="price-block"
      className={`relative h-full min-h-[170px] overflow-hidden border-y-2 border-white transition-colors duration-300 ${
        background ? '' : 'bg-surface-3 text-white'
      }`}
      style={background ? { background, color: textOn(background) } : undefined}>
      <div key={`wipe-${currentBid}`} className="price-wipe absolute inset-x-0 top-0 h-2.5 bg-current" />
      {highestBidder && (
        <BidPaddle key={`${highestBidder.shortName}-${currentBid}`} team={highestBidder}
          className="absolute bottom-0 right-3 text-[88px] lg:right-5 lg:text-[clamp(110px,min(13vw,28vh),235px)]" />
      )}
      <div className="relative z-[1] flex h-full flex-col justify-between gap-1.5 px-4 py-3 lg:px-7 lg:py-4">
        <div className="flex items-center justify-between gap-3">
          <span className="on-team-colour flex min-w-0 items-center gap-2.5">
            {highestBidder && <TeamLogo shortName={highestBidder.shortName} className="h-10 w-10 lg:h-14 lg:w-14" />}
            <span className="font-wide line-clamp-2 min-w-0 text-base font-extrabold leading-tight lg:text-2xl">{lead}</span>
          </span>
          <AuctionTimer timeLeft={timeLeft} active={active} />
        </div>
        <div key={currentBid} data-testid="current-bid"
          className="price-slam font-bebas whitespace-nowrap text-[76px] leading-[0.85] lg:text-[clamp(72px,min(9vw,21vh),180px)]">
          <span data-testid="bid-figure" className="inline-block">
            ₹{formatCroreAmount(currentBid)}
            <span className="ml-3 text-[0.3em]">Cr</span>
          </span>
        </div>
        <div className="relative h-2">
          <div className="absolute inset-0 bg-current opacity-25" />
          <div className="absolute inset-y-0 left-0 bg-current transition-[width] duration-300 ease-linear"
            style={{ width: `${pct}%` }} />
        </div>
      </div>
      <div className="pointer-events-none absolute inset-0 transition-opacity duration-700"
        style={{ opacity: VIGNETTE[level], background: 'radial-gradient(ellipse at 70% 50%, transparent 30%, rgba(0,0,0,.9) 100%)' }} />
      {level >= 2 && (
        <div className="price-sweep pointer-events-none absolute inset-y-0 left-0 w-1/5"
          style={{ background: 'linear-gradient(90deg, transparent, rgba(255,255,255,.12), transparent)' }} />
      )}
    </div>
  );
}
