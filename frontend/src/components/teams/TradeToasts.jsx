import React, { useEffect, useState } from 'react';
import { useSocket } from '../../context/SocketContext';
import { TeamLogo } from '../common/Logos';

const LIFE_MS = 9000;

// "Name, Name go to XYZ"
const Move = ({ names, team }) => (!names.length ? null : (
  <p className="flex items-start gap-2 text-sm text-white">
    <TeamLogo shortName={team.shortName} className="h-6 w-6 flex-shrink-0" />
    <span className="min-w-0">
      <b>{names.join(', ')}</b> → {team.shortName}
    </span>
  </p>
));

// A bubble for everyone in the room whenever two teams complete a trade.
export default function TradeToasts() {
  const { socket } = useSocket();
  const [toasts, setToasts] = useState([]);

  useEffect(() => {
    if (!socket) return undefined;
    const timers = new Set();
    const completed = (trade) => {
      setToasts((list) => [...list.filter((t) => t.id !== trade.id), trade].slice(-3));
      const timer = setTimeout(() => {
        timers.delete(timer);
        setToasts((list) => list.filter((t) => t.id !== trade.id));
      }, LIFE_MS);
      timers.add(timer);
    };
    socket.on('trade:completed', completed);
    return () => {
      socket.off('trade:completed', completed);
      timers.forEach(clearTimeout);
      setToasts([]);
    };
  }, [socket]);

  return (
    <div aria-live="polite"
      className="pointer-events-none fixed right-3 top-[60px] z-[60] flex w-[min(340px,calc(100vw-24px))] flex-col gap-2">
      {toasts.map((trade) => (
        <div key={trade.id} data-testid="trade-toast"
          className="auth-rise pointer-events-auto rounded-[22px] border-2 border-white bg-surface px-4 py-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-sm font-black text-white">Trade done · {trade.from.shortName} ⇄ {trade.to.shortName}</p>
            <button type="button" aria-label="Dismiss"
              onClick={() => setToasts((list) => list.filter((t) => t.id !== trade.id))}
              className="px-1 text-lg leading-none text-white">×</button>
          </div>
          <div className="space-y-1.5">
            <Move names={trade.offered} team={trade.to} />
            <Move names={trade.requested} team={trade.from} />
            {trade.cash ? (
              <p className="text-sm font-bold text-gold-bright">
                {(trade.cash > 0 ? trade.from : trade.to).shortName} paid {(trade.cash > 0 ? trade.to : trade.from).shortName}{' '}
                ₹{Number(Math.abs(trade.cash).toFixed(2))} Cr
              </p>
            ) : null}
          </div>
        </div>
      ))}
    </div>
  );
}
