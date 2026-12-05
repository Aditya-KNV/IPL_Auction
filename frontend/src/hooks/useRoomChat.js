import { useCallback, useEffect, useRef, useState } from 'react';
import { useSocket } from '../context/SocketContext';

const SHOWN_MS = 5000; // a little longer than the slowest rise
const MAX_SHOWN = 6;

// The room's chat messages still on screen, and a way to send one.
export const useRoomChat = () => {
  const { socket } = useSocket();
  const [reactions, setReactions] = useState([]);
  const [error, setError] = useState('');
  const timers = useRef(new Set());

  useEffect(() => {
    if (!socket) return undefined;
    const onMessage = (next) => {
      setReactions((now) => [...now, next].slice(-MAX_SHOWN));
      const timer = setTimeout(() => {
        timers.current.delete(timer);
        setReactions((now) => now.filter((message) => message.id !== next.id));
      }, SHOWN_MS);
      timers.current.add(timer);
    };
    socket.on('chat:message', onMessage);
    return () => socket.off('chat:message', onMessage);
  }, [socket]);

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  useEffect(() => {
    if (!error) return undefined;
    const timer = setTimeout(() => setError(''), 2500);
    return () => clearTimeout(timer);
  }, [error]);

  // Resolves to true when the server accepted the message.
  const send = useCallback((payload) => new Promise((resolve) => {
    if (!socket) return resolve(false);
    return socket.emit('chat:send', payload, (reply) => {
      setError(reply?.error ?? '');
      resolve(!reply?.error);
    });
  }), [socket]);

  return { reactions, error, send };
};
