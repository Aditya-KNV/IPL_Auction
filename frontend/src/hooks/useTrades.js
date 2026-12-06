import { useState, useEffect, useCallback, useRef } from 'react';
import { useSocket } from '../context/SocketContext';
import { useResume } from './useResume';
import api from '../services/api';

const EMPTY = { auctionEnded: false, closed: false, open: false, trades: [] };
// Events after which the trading status or the offers may have changed.
const EVENTS = ['trade:updated', 'auction:completed', 'auction:status', 'connect'];

// Trading status and offers for a room. `teamId` is the caller's team: the
// offers they may see change when it does.
export const useTrades = (roomCode, teamId = null) => {
  const { socket } = useSocket();
  const [data, setData] = useState(EMPTY);
  const [error, setError] = useState('');
  const latest = useRef(0);

  const refresh = useCallback(async () => {
    latest.current += 1;
    const request = latest.current;
    if (!roomCode) {
      setData(EMPTY);
      return;
    }
    try {
      const res = await api.get('/trades', { params: { roomCode } });
      if (request !== latest.current) return; // a newer request has been made
      setData(res.data);
      setError('');
    } catch (err) {
      if (request !== latest.current) return;
      setError(err.response?.data?.message ?? 'Could not load trading.');
    }
  }, [roomCode]);

  useEffect(() => {
    setData(EMPTY);
  }, [roomCode, teamId]);

  useEffect(() => { refresh(); }, [refresh, teamId]);

  useEffect(() => {
    if (!socket) return undefined;
    EVENTS.forEach((event) => socket.on(event, refresh));
    return () => EVENTS.forEach((event) => socket.off(event, refresh));
  }, [socket, refresh]);

  useResume(refresh);

  return { ...data, error, refresh };
};
