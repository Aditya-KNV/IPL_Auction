import { useEffect, useRef } from 'react';
import { useSocket } from '../context/SocketContext';

// Runs `refresh` when the person comes back to the tab (or the phone wakes up,
// or the network returns) and after the socket reconnects, so what is on the
// screen is never older than the moment they looked away.
export const useResume = (refresh) => {
  const { socket } = useSocket() ?? {};
  const latest = useRef(refresh);
  latest.current = refresh;

  useEffect(() => {
    const run = () => latest.current?.();
    window.addEventListener('app:resume', run);
    socket?.on('connect', run);
    return () => {
      window.removeEventListener('app:resume', run);
      socket?.off('connect', run);
    };
  }, [socket]);
};
