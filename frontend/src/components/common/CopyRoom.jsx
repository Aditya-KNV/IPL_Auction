import React, { useState } from 'react';

const Icon = ({ d }) => (
  <svg className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden="true">
    <path d={d} />
  </svg>
);

const COPY = 'M9 9h10v11H9zM5 15V4h10';
const LINK = 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.700l1-1';
const DONE = 'M5 12.500l4.500 4.500L19 7';

// Small buttons beside the room code: one copies the code, one an invite link.
export default function CopyRoom({ code }) {
  const [done, setDone] = useState(null);
  if (!code) return null;

  const copy = async (what, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setDone(what);
      setTimeout(() => setDone(null), 1600);
    } catch {
      window.prompt('Copy this:', text);
    }
  };
  const link = `${window.location.origin}/room?code=${code}`;

  return (
    <span className="flex flex-shrink-0 items-center gap-1">
      {[['code', 'Copy room code', code, COPY], ['link', 'Copy invite link', link, LINK]].map(([what, label, text, icon]) => (
        <button key={what} type="button" title={label} aria-label={label} onClick={() => copy(what, text)}
          className="flex h-8 w-8 items-center justify-center border-2 border-white text-white hover:bg-white/[0.08]">
          <Icon d={done === what ? DONE : icon} />
        </button>
      ))}
    </span>
  );
}
