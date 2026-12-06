import React, { useEffect, useRef, useState } from 'react';
import { useSocket } from '../../context/SocketContext';

export const TRADING_LABEL = {
  after: 'Trades only after the auction ends',
  during: 'Trades during and after the auction',
};
const DETAIL = {
  after: 'Players can swap squads only once the auction has ended.',
  during: 'Players can swap squads while the auction is running, and after it.',
};

// How trading works in this room. Everyone sees it; the host chooses it before the
// auction starts, and it is fixed once the auction begins.
export default function TradingRule({ mode = 'after', amHost, locked }) {
  const { socket } = useSocket();
  const [changed, setChanged] = useState(false);
  const first = useRef(true);

  // A change made by the host is called out to everyone for a few seconds.
  useEffect(() => {
    if (first.current) { first.current = false; return undefined; }
    setChanged(true);
    const id = setTimeout(() => setChanged(false), 6000);
    return () => clearTimeout(id);
  }, [mode]);

  const choose = (next) => { if (next !== mode) socket?.emit('settings:update-trading', { mode: next }); };

  return (
    <div data-testid="trading-rule" role="group" aria-label="When trading is allowed"
      className={`border-2 p-3 ${changed ? 'border-gold-bright bg-gold-bright/10' : 'border-white'}`}>
      <p className="section-title !text-2xl">Trading</p>
      <p className="mt-0.5 text-base font-bold text-white">
        {changed && <span className="mr-2 text-gold-bright">The host changed it:</span>}
        {TRADING_LABEL[mode]}
      </p>
      <p className="text-sm text-white/70">
        {DETAIL[mode]}{locked ? ' This is fixed now that the auction has started.' : ''}
      </p>
      {amHost && !locked && (
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {['after', 'during'].map((key) => (
            <button key={key} type="button" aria-pressed={mode === key} onClick={() => choose(key)}
              className={`border-2 border-white px-3 py-2 text-left text-sm font-extrabold ${mode === key ? 'bg-neon text-black' : 'bg-surface text-white hover:bg-white/[0.08]'}`}>
              {key === 'after' ? 'Only after the auction ends' : 'During and after the auction'}
            </button>
          ))}
        </div>
      )}
      {amHost && !locked && <p className="mt-1 text-xs text-white/60">Choose before you start. Everyone in the room is told.</p>}
    </div>
  );
}
