import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSocket } from '../../context/SocketContext';
import { useRoom } from '../../context/RoomContext';
import { useResume } from '../../hooks/useResume';
import api from '../../services/api';
import { TeamLogo } from '../common/Logos';
import { textOn } from '../../utils/teamColors';
import { formatCroreAmount, normalizeCroreAmount } from '../../utils/currency';

// A small pill that floats at the top while you are on another tab, so you can
// keep an eye on the lot being auctioned. Tap it to go back to the Auction tab.
// It listens to the room itself, so it works whether or not the auction page is open.
export default function AuctionIsland({ show, onOpen }) {
  const { socket } = useSocket();
  const { room } = useRoom();
  const [status, setStatus] = useState(null);
  const [player, setPlayer] = useState(null);
  const [bid, setBid] = useState(0);
  const [leader, setLeader] = useState(null);
  const [endsAt, setEndsAt] = useState(0); // local-clock ms
  const [secs, setSecs] = useState(0);
  const [flash, setFlash] = useState(null); // { kind: 'sold' | 'unsold', text }
  const flashTimer = useRef(null);

  const local = (timerEndsAt, serverNow) => {
    if (!timerEndsAt) return 0;
    const t = new Date(timerEndsAt).getTime();
    return serverNow ? t - (serverNow - Date.now()) : t;
  };

  const load = useCallback(async () => {
    if (!room?.code) return;
    try {
      const { data } = await api.get(`/auction/session?roomCode=${room.code}`);
      if (!data) { setStatus(null); setPlayer(null); return; }
      setStatus(data.status);
      setPlayer(data.currentPlayer || null);
      setBid(normalizeCroreAmount(data.currentBid || 0));
      setLeader(data.currentHighestBidder || null);
      setEndsAt(data.status === 'active' ? local(data.timerEndsAt, data.serverNow) : 0);
    } catch { /* the island is optional */ }
  }, [room?.code]);

  useEffect(() => { load(); }, [load]);
  useResume(load);

  useEffect(() => {
    if (!socket) return undefined;
    const showFlash = (f) => {
      clearTimeout(flashTimer.current);
      setFlash(f);
      flashTimer.current = setTimeout(() => setFlash(null), 3500);
    };
    const on = {
      'auction:nextPlayer': ({ player: p, currentBid, timerDuration, timerEndsAt, serverNow }) => {
        setFlash(null); setStatus('active'); setPlayer(p); setLeader(null);
        setBid(normalizeCroreAmount(currentBid));
        setEndsAt(timerEndsAt ? local(timerEndsAt, serverNow) : Date.now() + (timerDuration || 10) * 1000);
      },
      'bid:update': ({ currentBid, highestBidder, timerEndsAt, serverNow }) => {
        setBid(normalizeCroreAmount(currentBid)); setLeader(highestBidder);
        if (timerEndsAt) setEndsAt(local(timerEndsAt, serverNow));
      },
      'auction:timer': ({ expiresAt, serverNow }) => setEndsAt(expiresAt ? local(expiresAt, serverNow) : 0),
      'auction:resumed': ({ timerDuration, timerEndsAt, serverNow }) => {
        setStatus('active');
        setEndsAt(timerEndsAt ? local(timerEndsAt, serverNow) : Date.now() + (timerDuration || 10) * 1000);
      },
      'auction:sold': ({ player: p, team, amount }) => {
        setPlayer(null); setEndsAt(0); setLeader(null);
        showFlash({ kind: 'sold', text: `${p?.name} → ${team?.shortName ?? team?.name} · ₹${formatCroreAmount(normalizeCroreAmount(amount))} Cr`, team });
      },
      'auction:unsold': ({ player: p }) => {
        setPlayer(null); setEndsAt(0); setLeader(null);
        showFlash({ kind: 'unsold', text: `${p?.name} went unsold` });
      },
      'auction:status': ({ status: s }) => {
        setStatus(s);
        if (s !== 'active') setEndsAt(0);
        if (s === 'waiting') setPlayer(null);
      },
      'auction:completed': () => { setStatus('completed'); setPlayer(null); setEndsAt(0); },
    };
    Object.entries(on).forEach(([e, fn]) => socket.on(e, fn));
    return () => {
      Object.entries(on).forEach(([e, fn]) => socket.off(e, fn));
      clearTimeout(flashTimer.current);
    };
  }, [socket]);

  useEffect(() => {
    if (!endsAt) { setSecs(0); return undefined; }
    const tick = () => setSecs(Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [endsAt]);

  // The pill wears the colour of whoever holds the bid (or just bought the player).
  const tint = flash ? (flash.kind === 'sold' ? flash.team?.color : null) : (status === 'active' && player ? leader?.color : null);
  const ink = tint ? textOn(tint) : '#ffffff';

  let body = null;
  if (flash) {
    body = (
      <span className="flex min-w-0 items-center gap-2">
        {flash.kind === 'sold' && flash.team?.shortName && <TeamLogo shortName={flash.team.shortName} className="h-6 w-7 flex-shrink-0" />}
        <span className={`truncate font-bold ${tint ? '' : flash.kind === 'sold' ? 'text-[#FFD54A]' : 'text-[#fff]'}`}>
          {flash.kind === 'sold' ? 'SOLD ' : ''}{flash.text}
        </span>
      </span>
    );
  } else if (status === 'active' && player) {
    body = (
      <>
        <span className="relative flex h-2 w-2 flex-shrink-0"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-bid-red opacity-75" /><span className="relative inline-flex h-2 w-2 rounded-full bg-bid-red" /></span>
        <span className="min-w-0 truncate font-bold">{player.name}</span>
        <span className={`flex flex-shrink-0 items-center gap-1 font-mono font-black ${tint ? '' : 'text-[#FFD54A]'}`}>
          ₹{formatCroreAmount(bid)} Cr
          {leader?.shortName && <TeamLogo shortName={leader.shortName} className="h-6 w-7" />}
        </span>
        {secs > 0 && <span className={`flex-shrink-0 font-mono font-black tabular-nums ${secs <= 3 ? `animate-pulse ${tint ? '' : 'text-[#FF7A66]'}` : ''}`}>{secs}s</span>}
      </>
    );
  } else if (status === 'active') {
    body = <span className="font-bold text-[#fff]">Next player coming up…</span>;
  } else if (status === 'paused') {
    body = <span className="font-bold text-[#fff]">Auction paused{player ? ` · ${player.name}` : ''}</span>;
  } else if (status === 'completed') {
    body = <span className="font-bold text-[#fff]">Auction complete</span>;
  }

  if (!show || !body) return null;
  return (
    <button type="button" onClick={onOpen} data-testid="auction-island" aria-label="Live auction, go to the Auction tab"
      style={tint ? { background: tint, color: ink, borderColor: ink } : undefined}
      className={`fixed left-1/2 top-[60px] z-50 flex max-w-[92vw] -translate-x-1/2 items-center gap-2.5 rounded-full border-2 px-5 py-2.5 text-base font-bold shadow-[0_8px_28px_rgba(0,0,0,0.85)] transition-all duration-300 hover:scale-[1.03] sm:text-lg ${tint ? '' : 'border-[#fff] bg-[#000] text-[#fff]'}`}>
      {body}
    </button>
  );
}
