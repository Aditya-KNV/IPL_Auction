import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSocket } from '../../context/SocketContext';
import { useRoom } from '../../context/RoomContext';
import { useResume } from '../../hooks/useResume';
import api from '../../services/api';
import { TeamLogo } from '../common/Logos';
import { textOn } from '../../utils/teamColors';
import { formatCroreAmount, normalizeCroreAmount } from '../../utils/currency';

// A small pill that floats at the top while you are on another tab, so you can
// keep an eye on the lot being auctioned. Tap it to go back to the Auction tab;
// drag it anywhere you like (double-tap to send it back to the top).
// It listens to the room itself, so it works whether or not the auction page is open.
const POS_KEY = 'ipl_island_pos'; // where it was left, as fractions of the window
const readPos = () => {
  try {
    const p = JSON.parse(localStorage.getItem(POS_KEY));
    return Number.isFinite(p?.fx) && Number.isFinite(p?.fy) ? p : null;
  } catch { return null; }
};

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
  const pillRef = useRef(null);
  const [pos, setPos] = useState(readPos); // null = the default place, top centre
  const drag = useRef(null);
  const tapTimer = useRef(null);
  const [dragging, setDragging] = useState(false);

  // Keep the pill on screen whatever its size and wherever the window goes.
  const place = (fx, fy) => {
    const w = pillRef.current?.offsetWidth ?? 200; const h = pillRef.current?.offsetHeight ?? 44;
    const cx = Math.min(Math.max(fx * window.innerWidth, w / 2 + 6), window.innerWidth - w / 2 - 6);
    const top = Math.min(Math.max(fy * window.innerHeight, 6), window.innerHeight - h - 6);
    return { left: cx, top };
  };
  const onPointerDown = (e) => {
    if (e.button != null && e.button !== 0) return;
    const r = pillRef.current.getBoundingClientRect();
    drag.current = { dx: e.clientX - (r.left + r.width / 2), dy: e.clientY - r.top, x: e.clientX, y: e.clientY, moved: false };
    pillRef.current.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e) => {
    const d = drag.current;
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
    d.moved = true; setDragging(true);
    setPos({ fx: (e.clientX - d.dx) / window.innerWidth, fy: (e.clientY - d.dy) / window.innerHeight });
  };
  const onPointerUp = () => {
    const d = drag.current; drag.current = null;
    if (!d) return;
    setDragging(false);
    if (d.moved) {
      try { localStorage.setItem(POS_KEY, JSON.stringify(pos)); } catch { /* not saved */ }
    } else {
      // A second tap straight after means "put it back", so wait a moment before opening.
      clearTimeout(tapTimer.current);
      tapTimer.current = setTimeout(onOpen, 280);
    }
  };
  const reset = () => { clearTimeout(tapTimer.current); setPos(null); try { localStorage.removeItem(POS_KEY); } catch { /* ignore */ } };
  useEffect(() => {
    const onResize = () => setPos((p) => (p ? { ...p } : p)); // re-clamp
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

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
    <button ref={pillRef} type="button" data-testid="auction-island"
      aria-label="Live auction. Tap to open the Auction tab, drag to move, double-tap to put it back"
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}
      onPointerCancel={() => { drag.current = null; setDragging(false); }}
      onDoubleClick={reset}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(); } }}
      style={{
        ...(pos ? place(pos.fx, pos.fy) : { left: '50%', top: 60 }),
        touchAction: 'none', cursor: dragging ? 'grabbing' : 'grab',
        ...(tint ? { background: tint, color: ink, borderColor: ink } : {}),
      }}
      className={`fixed z-50 flex max-w-[92vw] -translate-x-1/2 select-none items-center gap-2.5 rounded-full border-2 px-5 py-2.5 text-base font-bold shadow-[0_8px_28px_rgba(0,0,0,0.85)] transition-[background-color,border-color,color,box-shadow] duration-300 sm:text-lg ${dragging ? 'scale-105 shadow-[0_14px_36px_rgba(0,0,0,0.9)]' : ''} ${tint ? '' : 'border-[#fff] bg-[#000] text-[#fff]'}`}>
      {body}
    </button>
  );
}
