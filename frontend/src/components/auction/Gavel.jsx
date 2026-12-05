import React from 'react';

// An auctioneer's gavel striking its sound block.
export default function Gavel({ className = '' }) {
  return (
    <svg className={`overflow-visible ${className}`} viewBox="0 0 64 64" fill="currentColor" aria-hidden="true">
      {/* the gavel swings about the end of its handle */}
      <g className="animate-hammer-bob" style={{ transformOrigin: '56px 28px', transform: 'rotate(26deg)' }}>
        {/* turned handle with a knob */}
        <rect x="24" y="25.5" width="33" height="5" rx="2.5" opacity="0.8" />
        <circle cx="57" cy="28" r="4" />
        {/* head: a barrel with a raised cap at each end */}
        <rect x="14" y="18" width="12" height="20" rx="1.5" opacity="0.75" />
        <rect x="11" y="14" width="18" height="6" rx="2.5" />
        <rect x="11" y="36" width="18" height="6" rx="2.5" />
      </g>
      {/* sound block */}
      <rect x="13" y="52" width="28" height="5" rx="1.5" />
      <rect x="9" y="57" width="36" height="5" rx="2" />
    </svg>
  );
}
