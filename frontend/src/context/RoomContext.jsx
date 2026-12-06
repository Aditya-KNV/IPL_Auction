import React, { createContext, useContext, useEffect, useReducer, useCallback, useRef } from 'react';
import { useSocket } from './SocketContext';
import { useAuth }   from './AuthContext';

const RoomContext = createContext(null);

const STORAGE_KEY = 'ipl_room_code';
const INVITE_KEY = 'ipl_invite_code';

// The last room is remembered together with whose it was, so another account
// signing in on this browser never lands in it.
const signedInId = () => {
  try { return String(JSON.parse(localStorage.getItem('user'))?.id ?? ''); } catch { return ''; }
};
const rememberRoom = (code) => localStorage.setItem(STORAGE_KEY, JSON.stringify({ code, userId: signedInId() }));
const rememberedRoom = (userId) => {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return saved?.code && saved.userId && saved.userId === String(userId) ? saved.code : null;
  } catch {
    return null; // an older format: forget it
  }
};

// An invite link looks like /room?code=AB3X7K. The code is kept for after sign-in.
try {
  const invited = new URLSearchParams(window.location.search).get('code');
  if (invited && /^[A-Za-z0-9]{6}$/.test(invited)) sessionStorage.setItem(INVITE_KEY, invited.toUpperCase());
} catch { /* no storage */ }

const initialState = {
  room:            null,
  status:          'idle',
  teamAssignments: {},
  error:           null,
  creating:        false,
};

const reducer = (state, action) => {
  switch (action.type) {
    case 'JOINED':
      rememberRoom(action.room.code);
      return {
        ...state,
        creating:        false,
        room:            action.room,
        status:          'in-room',
        teamAssignments: action.room.teamAssignments ?? {},
        error:           null,
      };
    case 'USERS_UPDATED':
      return {
        ...state,
        room: state.room ? { ...state.room, users: action.users, hostId: action.hostId, hostUserId: action.hostUserId ?? state.room.hostUserId } : state.room,
      };
    case 'RATINGS':
      return { ...state, room: state.room ? { ...state.room, showRatings: action.showRatings } : state.room };
    case 'TRADING':
      return { ...state, room: state.room ? { ...state.room, tradingMode: action.tradingMode } : state.room };
    case 'TEAMS_UPDATED':
      return { ...state, teamAssignments: action.teamAssignments };
    case 'LEFT':
      localStorage.removeItem(STORAGE_KEY);
      sessionStorage.removeItem(INVITE_KEY);
      return initialState;
    case 'CREATING':
      return { ...state, creating: true, error: null };
    case 'ERROR':
      return { ...state, creating: false, error: action.message };
    case 'CLEAR_ERROR':
      return { ...state, error: null };
    default:
      return state;
  }
};

export const RoomProvider = ({ children }) => {
  const { socket }  = useSocket();
  const { user }    = useAuth();
  const [state, dispatch] = useReducer(reducer, initialState);
  const assignmentsRef = useRef({}); // always the latest team assignments
  const beforePick = useRef(null);    // what they were before an unconfirmed pick
  assignmentsRef.current = state.teamAssignments;

  // ── Socket event listeners ────────────────────────────────────────────────
  useEffect(() => {
    if (!socket) return;

    socket.on('room:created',       ({ room })            => dispatch({ type: 'JOINED', room }));
    socket.on('room:joined',        ({ room })            => dispatch({ type: 'JOINED', room }));
    socket.on('room:users',         ({ users, hostId, hostUserId }) => dispatch({ type: 'USERS_UPDATED', users, hostId, hostUserId }));
    socket.on('room:teams-updated', ({ teamAssignments }) => { beforePick.current = null; dispatch({ type: 'TEAMS_UPDATED', teamAssignments }); });
    socket.on('settings:ratings-updated', ({ showRatings }) => dispatch({ type: 'RATINGS', showRatings }));
    socket.on('settings:trading-updated', ({ tradingMode }) => dispatch({ type: 'TRADING', tradingMode }));
    socket.on('room:kicked',        ()                    => dispatch({ type: 'LEFT' }));
    socket.on('room:deleted',       ()                    => { dispatch({ type: 'LEFT' }); dispatch({ type: 'ERROR', message: 'The host deleted this room.' }); });
    socket.on('room:host-transferred', ({ reason }) => {
      if (reason === 'host-offline') {
        dispatch({ type: 'ERROR', message: 'Host was offline for 3 minutes — host has been transferred.' });
      }
    });
    socket.on('room:error',         ({ message })         => {
      // If room not found on auto-rejoin, clear stale code
      if (message === 'Room not found') localStorage.removeItem(STORAGE_KEY);
      // A pick that was shown straight away but refused: put things back.
      if (beforePick.current) { dispatch({ type: 'TEAMS_UPDATED', teamAssignments: beforePick.current }); beforePick.current = null; }
      dispatch({ type: 'ERROR', message });
    });

    return () => {
      socket.off('room:created');
      socket.off('room:joined');
      socket.off('room:users');
      socket.off('room:teams-updated');
      socket.off('settings:trading-updated');
      socket.off('room:kicked');
      socket.off('room:deleted');
      socket.off('settings:ratings-updated');
      socket.off('room:host-transferred');
      socket.off('room:error');
    };
  }, [socket]);

  // ── Auto-rejoin on connect/reconnect ─────────────────────────────────────
  useEffect(() => {
    if (!socket || !user) return;

    const tryRejoin = () => {
      if (state.status !== 'idle') return;
      // A link someone sent wins over the room this browser was last in.
      const invited = sessionStorage.getItem(INVITE_KEY);
      if (invited) {
        sessionStorage.removeItem(INVITE_KEY);
        localStorage.removeItem(STORAGE_KEY);
        window.history.replaceState({}, '', '/room');
        socket.emit('room:join', { code: invited });
        return;
      }
      const savedCode = rememberedRoom(user.id);
      if (savedCode) socket.emit('room:join', { code: savedCode });
    };

    socket.on('connect', tryRejoin);
    // Also try immediately in case socket is already connected
    if (socket.connected) tryRejoin();

    return () => socket.off('connect', tryRejoin);
  }, [socket, user, state.status]);

  // A room that takes too long to set up should say so rather than hang.
  useEffect(() => {
    if (!state.creating) return undefined;
    const timeout = setTimeout(() => dispatch({ type: 'ERROR', message: 'Creating the room took too long. Please try again.' }), 30000);
    return () => clearTimeout(timeout);
  }, [state.creating]);

  // ── Actions ───────────────────────────────────────────────────────────────
  const createRoom = useCallback(() => {
    dispatch({ type: 'CLEAR_ERROR' });
    dispatch({ type: 'CREATING' });
    socket?.emit('room:create');
  }, [socket]);

  const joinRoom = useCallback((code) => {
    dispatch({ type: 'CLEAR_ERROR' });
    socket?.emit('room:join', { code });
  }, [socket]);

  const leaveRoom = useCallback(() => {
    socket?.emit('room:leave');
    dispatch({ type: 'LEFT' });
  }, [socket]);

  const deleteRoom = useCallback(() => {
    socket?.emit('room:delete');
  }, [socket]);

  const kickUser = useCallback((targetSocketId) => {
    socket?.emit('room:kick', { targetSocketId });
  }, [socket]);

  const removeAbsentUser = useCallback((userId) => {
    socket?.emit('room:remove-absent', { userId });
  }, [socket]);

  // The pick shows at once and the server's answer confirms (or undoes) it, so
  // choosing a team does not wait for the round trip to the server.
  const pickTeam = useCallback((teamInfo) => {
    if (user?.id != null && !beforePick.current) {
      beforePick.current = assignmentsRef.current;
      dispatch({ type: 'TEAMS_UPDATED', teamAssignments: { ...assignmentsRef.current, [user.id]: { ...teamInfo, claimedBy: user.username } } });
    }
    socket?.emit('room:pick-team', teamInfo);
  }, [socket, user]);

  const transferHost = useCallback((targetSocketId) => {
    socket?.emit('room:transfer-host', { targetSocketId });
  }, [socket]);

  return (
    <RoomContext.Provider value={{ ...state, createRoom, joinRoom, leaveRoom, deleteRoom, kickUser, removeAbsentUser, pickTeam, transferHost }}>
      {children}
    </RoomContext.Provider>
  );
};

export const useRoom = () => useContext(RoomContext);
