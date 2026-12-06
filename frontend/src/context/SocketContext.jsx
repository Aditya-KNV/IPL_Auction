import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from './AuthContext';

const SocketContext = createContext(null);

export const SocketProvider = ({ children }) => {
  const { token } = useAuth();
  const socketRef = useRef(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!token) return;

    // In production the frontend is served from the same origin as the backend
    const socketUrl = process.env.REACT_APP_SOCKET_URL ||
      (process.env.NODE_ENV === 'production' ? window.location.origin : 'http://localhost:5000');
    socketRef.current = io(socketUrl, {
      auth: { token },
    });

    socketRef.current.on('connect', () => setConnected(true));
    socketRef.current.on('disconnect', () => setConnected(false));

    // Phones and sleeping laptops freeze the page and silently drop the socket,
    // so on coming back we reconnect if needed, then tell the app to reload what
    // it shows. A page hidden for a while gets a fresh connection, because the
    // old one may look open while nothing arrives on it.
    let hiddenAt = document.hidden ? Date.now() : null;
    let lastResume = 0;
    const resume = () => {
      const socket = socketRef.current;
      if (!socket || document.hidden) return;
      const away = hiddenAt ? Date.now() - hiddenAt : 0;
      hiddenAt = null;
      if (!socket.connected) socket.connect();
      else if (away > 5000) {
        // Only start over if the connection does not answer; a healthy one is kept
        // (a needless reconnect costs seconds).
        let answered = false;
        socket.timeout(1500).emit('app:ping', (err) => { answered = !err; });
        setTimeout(() => { if (!answered && socketRef.current === socket) { socket.disconnect(); socket.connect(); } }, 1600);
      }
      if (Date.now() - lastResume < 500) return;
      lastResume = Date.now();
      window.dispatchEvent(new Event('app:resume'));
    };
    const onVisibility = () => { if (document.hidden) hiddenAt = hiddenAt ?? Date.now(); else resume(); };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', resume);
    window.addEventListener('online', resume);
    window.addEventListener('pageshow', resume);

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', resume);
      window.removeEventListener('online', resume);
      window.removeEventListener('pageshow', resume);
      socketRef.current?.disconnect();
    };
  }, [token]);

  return (
    <SocketContext.Provider value={{ socket: socketRef.current, connected }}>
      {children}
    </SocketContext.Provider>
  );
};

export const useSocket = () => useContext(SocketContext);
