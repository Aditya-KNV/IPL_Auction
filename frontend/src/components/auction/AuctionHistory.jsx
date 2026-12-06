import React, { useCallback, useEffect, useState } from 'react';
import { useResume } from '../../hooks/useResume';
import api from '../../services/api';
import { useRoom } from '../../context/RoomContext';
import { useSocket } from '../../context/SocketContext';
import { formatCroreAmount } from '../../utils/currency';
import { TeamLogo } from '../common/Logos';
import { bidTime } from './BidFeed';

// Every lot so far, newest first. Open one to see how its bidding went.
export default function AuctionHistory() {
  const { room } = useRoom();
  const { socket } = useSocket();
  const [lots, setLots] = useState(null); // null while loading
  const [failed, setFailed] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [query, setQuery] = useState('');
  const roomCode = room?.code;

  const load = useCallback(async () => {
    if (!roomCode) return;
    try {
      const { data } = await api.get('/auction/history', { params: { roomCode } });
      setLots(data);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [roomCode]);

  useEffect(() => { load(); }, [load]);
  useResume(load);

  useEffect(() => {
    if (!socket) return undefined;
    const events = ['auction:sold', 'auction:unsold', 'auction:status'];
    events.forEach((name) => socket.on(name, load));
    return () => events.forEach((name) => socket.off(name, load));
  }, [socket, load]);

  if (failed) return <p role="alert" className="py-3 text-sm text-bid-red">Could not load the history.</p>;
  if (!lots) return <p className="py-3 text-sm text-white/50">Loading…</p>;
  if (!lots.length) return <p className="py-3 text-sm text-white/50">No player has been sold or passed yet</p>;

  // Find a lot by player, team, or "sold" / "unsold".
  const q = query.trim().toLowerCase();
  const shown = !q ? lots : lots.filter((lot) => [
    lot.player.name, lot.team?.shortName, lot.team?.name, lot.team ? 'sold' : 'unsold',
  ].some((text) => text && String(text).toLowerCase().includes(q)));

  return (
    <div>
    <div className="mb-1 flex items-center border-2 border-white bg-obsidian">
      <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search the auction history"
        placeholder="Search player or team" data-testid="history-search"
        className="min-w-0 flex-1 bg-transparent px-3 py-2 text-sm text-white placeholder:text-white/50 focus:outline-none" />
      {query && (
        <button type="button" onClick={() => setQuery('')} aria-label="Clear search"
          className="px-3 text-sm font-bold text-white/70 hover:text-white">✕</button>
      )}
    </div>
    {!shown.length && <p className="py-3 text-sm text-white/60">Nothing matches “{query.trim()}”</p>}
    <ul data-testid="auction-history">
      {shown.map((lot) => {
        const open = openId === lot._id;
        return (
          <li key={lot._id} className="border-b border-white">
            <button type="button" aria-expanded={open} onClick={() => setOpenId(open ? null : lot._id)}
              className="flex w-full items-center gap-2.5 py-2.5 text-left text-white">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold">{lot.player.name}</span>
                <span className="flex items-center gap-1.5 text-xs text-white/60">
                  {lot.team ? <><TeamLogo shortName={lot.team.shortName} className="h-5 w-5" />{lot.team.shortName}</> : 'Unsold'}
                  <span>· {lot.bids.length} {lot.bids.length === 1 ? 'bid' : 'bids'}</span>
                </span>
              </span>
              {lot.team && <span className="text-sm font-black">₹{formatCroreAmount(lot.amount)}</span>}
              <span aria-hidden="true" className="w-3 text-white/60">{open ? '−' : '+'}</span>
            </button>
            {open && (
              <ol className="mb-2 border-l-2 border-white pl-3">
                {lot.bids.length === 0 && <li className="py-1 text-xs text-white/60">Nobody bid</li>}
                {lot.bids.map((bid, i) => (
                  <li key={`${bid.amount}-${i}`} className={`flex items-center gap-2 py-1 text-sm text-white ${i ? '' : 'font-bold'}`}>
                    <TeamLogo shortName={bid.team?.shortName} className="h-5 w-5" />
                    <span className="flex-1">{bid.team?.shortName ?? '—'}</span>
                    <span className="text-xs font-normal text-white/60 tabular-nums">{bidTime(bid.timestamp)}</span>
                    <span>₹{formatCroreAmount(bid.amount)}</span>
                  </li>
                ))}
              </ol>
            )}
          </li>
        );
      })}
    </ul>
    </div>
  );
}
