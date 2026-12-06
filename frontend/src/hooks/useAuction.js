import { useState, useEffect, useCallback, useRef } from 'react';
import { useSocket } from '../context/SocketContext';
import { useRoom } from '../context/RoomContext';
import { useResume } from './useResume';
import api from '../services/api';
import { normalizeCroreAmount } from '../utils/currency';

export const useAuction = () => {
  const { socket } = useSocket();
  const { room } = useRoom();

  const [session,       setSession]       = useState(null);
  const [currentPlayer, setCurrentPlayer] = useState(null);
  const [currentBid,    setCurrentBid]    = useState(0);
  const [minNextBid,    setMinNextBid]    = useState(0);
  const [highestBidder, setHighestBidder] = useState(null);
  const [withdrawnTeams, setWithdrawnTeams] = useState([]);
  const [timeLeft,      setTimeLeft]      = useState(0);
  const [timerTotal,    setTimerTotal]    = useState(10); // full duration of current period
  const [bidHistory,    setBidHistory]    = useState([]);
  const [bidError,      setBidError]      = useState('');
  const [soldFlash,     setSoldFlash]     = useState(null);
  const [unsoldFlash,   setUnsoldFlash]   = useState(null);
  const [loading,       setLoading]       = useState(true);

  // ── Accelerated auction state ──────────────────────────────────────────────
  // null  = not active
  // object = { players, expectedTeamIds, submittedTeamIds, allSubmitted }
  const [accelerated, setAccelerated] = useState(null);
  const [roundDone, setRoundDone] = useState(null); // { remaining } after an accelerated round runs out

  const tickRef = useRef(null);
  const expiryRef = useRef(0); // local-clock ms when the running countdown ends

  // Compute the server-clock-adjusted expiry from a raw timerEndsAt + serverNow.
  // clockOffset = serverNow - Date.now() (positive if server is ahead of client).
  // adjustedExpiresAt = timerEndsAt - clockOffset → when subtracted from local
  // Date.now() it gives the true remaining time regardless of local clock drift.
  const adjustExpiry = (timerEndsAt, serverNow) => {
    if (!timerEndsAt) return 0;
    const endsAt = new Date(timerEndsAt).getTime();
    if (!serverNow) return endsAt; // no offset info, fall back to raw
    const clockOffset = serverNow - Date.now();
    return endsAt - clockOffset;
  };

  // adjustedExpiresAt = timerEndsAt - clockOffset, where clockOffset = serverNow - Date.now()
  // This corrects for the client's clock being ahead/behind the server, keeping all
  // clients in sync regardless of their local system time.
  const startLocalTick = useCallback((adjustedExpiresAt) => {
    clearInterval(tickRef.current);
    expiryRef.current = adjustedExpiresAt;
    tickRef.current = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((adjustedExpiresAt - Date.now()) / 1000));
      setTimeLeft(remaining);
      if (remaining === 0) clearInterval(tickRef.current);
    }, 250);
  }, []);

  const stopLocalTick = useCallback(() => {
    clearInterval(tickRef.current);
    expiryRef.current = 0;
    tickRef.current = null;
  }, []);

  useEffect(() => () => stopLocalTick(), [stopLocalTick]);

  // ── Initial load ────────────────────────────────────────────────────────────
  const fetchSession = useCallback(async () => {
    try {
      const roomCode = room?.code;
      if (!roomCode) {
        setLoading(false);
        return;
      }
      const { data } = await api.get(`/auction/session?roomCode=${roomCode}`);
      if (!data) {
        setSession(null);
        setCurrentPlayer(null);
        setCurrentBid(0);
        setMinNextBid(0);
        setHighestBidder(null);
        setWithdrawnTeams([]);
        setTimeLeft(0);
        setBidHistory([]);
        setBidError('');
        setSoldFlash(null);
        setLoading(false);
        return;
      }

      setSession(data);
      // Between accelerated rounds: keep the "round is over" panel after a reload too.
      setRoundDone(data.acceleratedPhase === 'between' && data.status === 'paused' ? { remaining: data.acceleratedRemaining ?? 0 } : null);
      setCurrentPlayer(data.currentPlayer || null);
      setCurrentBid(normalizeCroreAmount(data.currentBid || 0));
      setMinNextBid(normalizeCroreAmount(data.minNextBid || 0));
      setHighestBidder(data.currentHighestBidder || null);
      setWithdrawnTeams(data.withdrawnTeams || []);

      if (data.timerEndsAt && data.status === 'active') {
        const adj       = adjustExpiry(data.timerEndsAt, data.serverNow);
        const remaining = Math.max(0, Math.ceil((adj - Date.now()) / 1000));
        setTimeLeft(remaining);
        setTimerTotal(data.timerDuration || remaining || 10);
        if (remaining > 0) startLocalTick(adj);
      } else {
        setTimeLeft(0);
      }

      setBidHistory(
        (data.bids || [])
          .slice(-20)
          .reverse()
          .map((bid) => ({ ...bid, amount: normalizeCroreAmount(bid.amount) }))
      );
    } finally {
      setLoading(false);
    }
  }, [startLocalTick, room?.code]);

  useEffect(() => {
    setLoading(true);
    fetchSession();
  }, [fetchSession, room?.code]);

  // Back from another tab, or the connection came back: show the live state.
  useResume(fetchSession);

  // Also bring back the accelerated-round picker if one is open (or was closed
  // while away). The socket must be in the room first, so ask on joining too.
  useEffect(() => {
    if (!socket) return undefined;
    const sync = () => socket.emit('accelerated:sync');
    if (socket.connected && room?.code) sync(); // opened after the join already happened
    socket.on('room:joined', sync);
    window.addEventListener('app:resume', sync);
    return () => { socket.off('room:joined', sync); window.removeEventListener('app:resume', sync); };
  }, [socket, room?.code]);

  // Safety net. Events can be missed or arrive late (a connection that looks open but is
  // dead, a sleeping laptop, a busy phone, a server restart). The server sends the room's
  // true state every second; if the screen differs, reload it at once and replace a
  // connection that has gone quiet. Should the heartbeat itself stop, ask over HTTP.
  const shown = useRef({});
  shown.current = {
    status: session?.status ?? null, playerId: currentPlayer?._id ? String(currentPlayer._id) : null,
    bid: currentBid, bidderId: highestBidder ? String(highestBidder.id || highestBidder._id || highestBidder) : null,
    expires: expiryRef.current, loading,
  };
  useEffect(() => {
    const roomCode = room?.code;
    if (!roomCode) return undefined;
    let lastEvent = Date.now();   // any message from the server
    let lastPulse = Date.now();   // the heartbeat
    let lastFix = 0;
    const noteEvent = () => { lastEvent = Date.now(); };
    socket?.onAny(noteEvent);

    const behind = (p) => {
      const mine = shown.current;
      if (mine.loading || !p) return false;
      const same = (mine.status ?? 'waiting') === p.status
        && mine.playerId === p.playerId
        && (!p.playerId || (Math.abs(mine.bid - normalizeCroreAmount(p.currentBid)) < 0.001
            && mine.bidderId === p.bidderId));
      if (!same) return true;
      if (p.status === 'active' && p.playerId && p.timerEndsAt) {
        const due = new Date(p.timerEndsAt).getTime() - (p.serverNow - Date.now());
        const onTime = Math.abs(mine.expires - due) < 2500 || (due < Date.now() && mine.expires < Date.now());
        if (!onTime) return true;
      }
      return false;
    };
    const catchUp = () => {
      // Events are normally in flight for a moment: give them half a second before reacting.
      if (Date.now() - lastFix < 1500) return;
      lastFix = Date.now();
      if (socket?.connected && Date.now() - lastEvent > 6000) { socket.disconnect(); socket.connect(); }
      window.dispatchEvent(new Event('app:resume'));
    };
    let pending = null;
    const onPulse = (p) => {
      lastPulse = Date.now();
      if (!behind(p)) { clearTimeout(pending); pending = null; return; }
      // Same lot, only the price or clock is off (a window that was in the background):
      // take it from the heartbeat straight away instead of reloading everything.
      const mine = shown.current;
      if (p.status === 'active' && p.playerId && mine.status === 'active' && mine.playerId === p.playerId && !mine.loading) {
        socket.listeners('bid:update').forEach((fn) => fn({
          currentBid: p.currentBid, minNextBid: p.minNextBid, highestBidder: p.bidder, timerEndsAt: p.timerEndsAt, serverNow: p.serverNow,
        }));
      }
      if (pending) return;
      // Still behind half a second later (not just an event on its way): reload.
      pending = setTimeout(() => { pending = null; if (behind(latestPulse)) catchUp(); }, 600);
    };
    let latestPulse = null;
    const handler = (p) => { latestPulse = p; onPulse(p); };
    socket?.on('auction:pulse', handler);

    // Fallback: no heartbeat for a few seconds means the connection is not delivering.
    let busy = false;
    const poll = async () => {
      if (busy || Date.now() - lastPulse < 4000) return;
      busy = true;
      try {
        const { data: p } = await api.get('/auction/pulse', { params: { roomCode } });
        if (behind(p)) catchUp();
      } catch { /* try again next time */ } finally { busy = false; }
    };
    const id = setInterval(poll, 3000);
    return () => {
      clearInterval(id); clearTimeout(pending);
      socket?.offAny(noteEvent); socket?.off('auction:pulse', handler);
    };
  }, [socket, room?.code]);

  // The host showed or hid ratings: fetch the current player again.
  useEffect(() => {
    if (!socket) return undefined;
    socket.on('settings:ratings-updated', fetchSession);
    return () => socket.off('settings:ratings-updated', fetchSession);
  }, [socket, fetchSession]);

  // ── Socket events ─────────────────────────────────────────────────────────
  // IMPORTANT: always pass the named handler to socket.off — generic
  // socket.off('event') removes ALL listeners including other hooks'.
  useEffect(() => {
    if (!socket) return;

    const onNextPlayer = ({ player, currentBid, timerDuration, timerEndsAt, serverNow, minNextBid }) => {
      const adj       = timerEndsAt ? adjustExpiry(timerEndsAt, serverNow) : Date.now() + timerDuration * 1000;
      const remaining = Math.max(0, Math.ceil((adj - Date.now()) / 1000));
      setSoldFlash(null);
      setUnsoldFlash(null);
      setCurrentPlayer(player);
      setCurrentBid(normalizeCroreAmount(currentBid));
      setMinNextBid(normalizeCroreAmount(minNextBid || 0));
      setHighestBidder(null);
      setWithdrawnTeams([]);
      setBidHistory([]);
      setBidError('');
      setTimerTotal(timerDuration || 10);
      setTimeLeft(remaining);
      startLocalTick(adj);
    };

    const onBidUpdate = ({ currentBid, highestBidder, minNextBid, bidEntry, timerEndsAt, serverNow }) => {
      setCurrentBid(normalizeCroreAmount(currentBid));
      setMinNextBid(normalizeCroreAmount(minNextBid || 0));
      setHighestBidder(highestBidder);
      setWithdrawnTeams([]);
      if (timerEndsAt) {
        const adj       = adjustExpiry(timerEndsAt, serverNow);
        const remaining = Math.max(0, Math.ceil((adj - Date.now()) / 1000));
        setTimerTotal(remaining); // ring resets to full on each bid
        setTimeLeft(remaining);
        startLocalTick(adj);
      }
      if (bidEntry) {
        setBidHistory((prev) => [
          { ...bidEntry, amount: normalizeCroreAmount(bidEntry.amount) },
          ...prev,
        ].slice(0, 20));
      }
    };

    // Server emits auction:timer at start/extend/expire. serverNow corrects clock skew.
    const onTimer = ({ expiresAt, serverNow }) => {
      if (!expiresAt) { setTimeLeft(0); return; }
      const adj       = adjustExpiry(expiresAt, serverNow);
      const remaining = Math.max(0, Math.ceil((adj - Date.now()) / 1000));
      setTimeLeft(remaining);
      startLocalTick(adj);
    };

    const onSold = ({ player, team, amount, auto }) => {
      stopLocalTick();
      setTimeLeft(0);
      setSoldFlash({ player, team, amount: normalizeCroreAmount(amount), auto });
      setTimeout(() => setSoldFlash(null), 2400);
      setCurrentPlayer(null);
      setCurrentBid(0);
      setMinNextBid(0);
      setHighestBidder(null);
      setWithdrawnTeams([]);
      setBidHistory([]);
      setSession((prev) => prev ? {
        ...prev,
        soldPlayers: [...(prev.soldPlayers || []), player],
      } : prev);
    };

    const onUnsold = ({ player }) => {
      stopLocalTick();
      setTimeLeft(0);
      setUnsoldFlash(player);
      setTimeout(() => setUnsoldFlash(null), 2400);
      setCurrentPlayer(null);
      setCurrentBid(0);
      setMinNextBid(0);
      setHighestBidder(null);
      setWithdrawnTeams([]);
      setBidHistory([]);
      setSession((prev) => prev ? {
        ...prev,
        unsoldPlayers: [...(prev.unsoldPlayers || []), player],
      } : prev);
    };

    const onStatus = ({ status }) => {
      setSession((prev) => prev ? { ...prev, status } : prev);
      if (status !== 'paused') setRoundDone(null);
      if (status === 'active' && Notification.permission === 'granted') {
        new Notification('IPL Auction', {
          body: 'Auction has started! Head to the Auction tab to bid.',
          icon: '/favicon.ico',
        });
      }
      if (status === 'waiting') {
        stopLocalTick();
        setCurrentPlayer(null);
        setCurrentBid(0);
        setMinNextBid(0);
        setHighestBidder(null);
        setWithdrawnTeams([]);
        setTimeLeft(0);
        setBidHistory([]);
        setBidError('');
        setSoldFlash(null);
      }
      if (status === 'paused') { stopLocalTick(); setTimeLeft(0); }
    };

    const onResumed = ({ timerDuration, timerEndsAt, serverNow, currentBid, minNextBid, highestBidder }) => {
      const adj       = timerEndsAt ? adjustExpiry(timerEndsAt, serverNow) : Date.now() + timerDuration * 1000;
      const remaining = Math.max(0, Math.ceil((adj - Date.now()) / 1000));
      if (typeof currentBid === 'number') setCurrentBid(normalizeCroreAmount(currentBid));
      if (typeof minNextBid === 'number') setMinNextBid(normalizeCroreAmount(minNextBid));
      if (highestBidder !== undefined) setHighestBidder(highestBidder || null);
      setTimerTotal(timerDuration || remaining || 10);
      setTimeLeft(remaining);
      startLocalTick(adj);
    };

    const onWithdrawUpdated = ({ withdrawnTeams = [], reason }) => {
      setWithdrawnTeams(withdrawnTeams);
      if (reason === 'reset') {
        setWithdrawnTeams([]);
      }
    };

    const onCompleted = () => {
      stopLocalTick();
      setSession((prev) => prev ? { ...prev, status: 'completed' } : prev);
      setCurrentPlayer(null);
      setWithdrawnTeams([]);
    };

    const onBidError = ({ message }) => {
      setBidError(message);
      setTimeout(() => setBidError(''), 3500);
    };

    // ── Accelerated auction events ─────────────────────────────────────────
    const onAcceleratedOpen = ({ players, maxPicks, expectedTeamIds, submittedTeamIds, allSubmitted }) => {
      setAccelerated({ players, maxPicks, expectedTeamIds, submittedTeamIds, allSubmitted });
    };

    const onAcceleratedProgress = ({ submittedTeamIds, expectedTeamIds, allSubmitted, maxPicks }) => {
      setAccelerated((prev) =>
        prev ? { ...prev, submittedTeamIds, expectedTeamIds, allSubmitted, ...(maxPicks != null ? { maxPicks } : {}) } : null
      );
    };

    const onAcceleratedStarted = () => {
      setAccelerated(null);
    };

    const onAcceleratedClosed = () => {
      setAccelerated(null);
    };

    const onAcceleratedFinished = ({ remaining }) => setRoundDone({ remaining });

    socket.on('auction:nextPlayer', onNextPlayer);
    socket.on('bid:update',         onBidUpdate);
    socket.on('auction:timer',      onTimer);
    socket.on('auction:sold',       onSold);
    socket.on('auction:unsold',     onUnsold);
    socket.on('auction:status',     onStatus);
    socket.on('auction:resumed',    onResumed);
    socket.on('auction:completed',  onCompleted);
    socket.on('auction:withdraw-updated', onWithdrawUpdated);
    socket.on('bid:error',          onBidError);
    socket.on('accelerated:open',     onAcceleratedOpen);
    socket.on('accelerated:progress', onAcceleratedProgress);
    socket.on('accelerated:started',  onAcceleratedStarted);
    socket.on('accelerated:closed',   onAcceleratedClosed);
    socket.on('accelerated:finished', onAcceleratedFinished);

    return () => {
      socket.off('auction:nextPlayer', onNextPlayer);
      socket.off('bid:update',         onBidUpdate);
      socket.off('auction:timer',      onTimer);
      socket.off('auction:sold',       onSold);
      socket.off('auction:unsold',     onUnsold);
      socket.off('auction:status',     onStatus);
      socket.off('auction:resumed',    onResumed);
      socket.off('auction:completed',  onCompleted);
      socket.off('auction:withdraw-updated', onWithdrawUpdated);
      socket.off('bid:error',          onBidError);
      socket.off('accelerated:open',     onAcceleratedOpen);
      socket.off('accelerated:progress', onAcceleratedProgress);
      socket.off('accelerated:started',  onAcceleratedStarted);
      socket.off('accelerated:closed',   onAcceleratedClosed);
      socket.off('accelerated:finished', onAcceleratedFinished);
    };
  }, [socket, startLocalTick, stopLocalTick]);

  const placeBid = useCallback((amount) => {
    setBidError('');
    socket?.emit('bid:place', { amount: normalizeCroreAmount(amount) });
  }, [socket]);

  const withdraw = useCallback(() => {
    setBidError('');
    socket?.emit('auction:withdraw');
  }, [socket]);

  // ── Accelerated auction actions ────────────────────────────────────────────
  const initAcceleratedMode     = useCallback((maxPicks) => socket?.emit('accelerated:init', { maxPicks }), [socket]);
  const submitAcceleratedPicks  = useCallback((picks) => socket?.emit('accelerated:submit', { picks }), [socket]);
  const beginAcceleratedAuction = useCallback(() => socket?.emit('accelerated:begin'),                  [socket]);
  const cancelAcceleratedMode   = useCallback(() => socket?.emit('accelerated:cancel'),                 [socket]);

  return {
    session, currentPlayer, currentBid, minNextBid,
    highestBidder, withdrawnTeams, timeLeft, timerTotal, bidHistory, bidError,
    soldFlash, unsoldFlash, loading, placeBid, withdraw, refetch: fetchSession,
    // accelerated
    accelerated, initAcceleratedMode, submitAcceleratedPicks,
    beginAcceleratedAuction, cancelAcceleratedMode, roundDone,
  };
};
