import React from 'react';

// Seconds left, on a paper chip so it stays readable over any team colour.
export default function AuctionTimer({ timeLeft, active }) {
  const closing = active && timeLeft > 0 && timeLeft <= 3;
  return (
    <span role="timer" aria-label={`${timeLeft} seconds left`}
      className={`inline-block bg-[#F6F6F2] flex-shrink-0 px-2.5 py-1 text-[2.6rem] font-black leading-none lg:px-4 lg:text-[80px] ${
        closing ? 'clock-beat text-[#C4220F]' : 'text-[#141414]'
      }`}>
      {String(Math.min(timeLeft, 99)).padStart(2, '0')}
    </span>
  );
}
