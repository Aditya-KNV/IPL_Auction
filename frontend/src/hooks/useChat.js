import { useState, useEffect, useCallback, useRef } from 'react';
import { useSocket } from '../context/SocketContext';

const KEPT = 200;

// Oldest first, without repeats.
const merge = (current, incoming) => {
  const byId = new Map([...current, ...incoming].map((m) => [m._id, m]));
  return [...byId.values()]
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
    .slice(-KEPT);
};

// Text chat of a room. `open` tells whether the messages are on screen.
export const useChat = (roomCode, myUserId, open) => {
  const { socket } = useSocket();
  const [messages, setMessages] = useState([]);
  const [unread, setUnread] = useState(0);
  const [error, setError] = useState('');
  const openRef = useRef(open);
  openRef.current = open;

  useEffect(() => { if (open) setUnread(0); }, [open]);

  useEffect(() => {
    setMessages([]);
    setUnread(0);
    setError('');
    if (!socket || !roomCode) return undefined;
    let active = true;

    const load = () => socket.emit('chat:history', {}, (res) => {
      if (!active) return;
      if (res?.error) setError(res.error);
      else setMessages((current) => merge(current, res.messages));
    });
    const onMessage = (message) => {
      if (message.roomCode !== roomCode) return;
      setMessages((current) => merge(current, [message]));
      if (!openRef.current && message.userId !== String(myUserId)) setUnread((n) => n + 1);
    };

    load();
    // After a reconnect, fetch what was said in the meantime.
    socket.on('room:joined', load);
    socket.on('chat:message', onMessage);
    return () => {
      active = false;
      socket.off('room:joined', load);
      socket.off('chat:message', onMessage);
    };
  }, [socket, roomCode, myUserId]);

  // Resolves true when the server has accepted the message.
  const send = useCallback((text) => new Promise((resolve) => {
    if (!socket?.connected) {
      setError('You are offline. Try again in a moment.');
      resolve(false);
      return;
    }
    socket.emit('chat:send', { text }, (res) => {
      setError(res?.error ?? '');
      resolve(!res?.error);
    });
  }), [socket]);

  return { messages, unread, error, send };
};
