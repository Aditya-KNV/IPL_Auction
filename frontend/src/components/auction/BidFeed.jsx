import React from 'react';
import { formatCroreAmount } from '../../utils/currency';
import { TeamLogo } from '../common/Logos';

// "9:41:07 PM" in the viewer's own clock.
export const bidTime = (timestamp) => {
  const d = timestamp ? new Date(timestamp) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' }) : '';
};

// Bids on the current lot, newest first and largest.
export default function BidFeed({ bids }) {
  if (!bids.length) return <p className="py-3 text-sm text-white/50">No bids yet</p>;

  return (
    <ol>
      {bids.map((bid, i) => (
        <li key={`${bid.amount}-${bid.timestamp}`}
          className={`bid-drop flex items-center gap-2.5 border-b border-white py-2.5 text-white ${
            i ? 'text-[17px] font-normal' : 'text-[22px] font-black'
          }`}>
          <TeamLogo shortName={bid.team?.shortName} className={i ? 'h-6 w-6' : 'h-8 w-8'} />
          <span className="min-w-0 flex-1 truncate">{bid.team?.shortName || bid.team?.name || '—'}</span>
          <span className="text-xs font-normal text-white/60 tabular-nums">{bidTime(bid.timestamp)}</span>
          <span>₹{formatCroreAmount(bid.amount)}</span>
        </li>
      ))}
    </ol>
  );
}
