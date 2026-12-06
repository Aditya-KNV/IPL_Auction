/**
 * In-memory room registry.
 *
 * Room shape:
 * {
 *   code:            string,
 *   hostId:          string | null,  // socket.id of CONNECTED host (null while host is offline)
 *   hostUserId:      string,         // userId of the current/pending host — persists across reconnects
 *   users:           Map<socketId, { socketId, userId, username }>,
 *   teamAssignments: Map<userId, { teamId, name, shortName, color, claimedBy }>,
 *   createdAt:       Date,
 * }
 *
 * Host grace logic:
 *   When the host disconnects, hostId is set to null but hostUserId is kept.
 *   A 5-minute timer starts. If the host reconnects in time, their new socket
 *   is promoted back to host and the timer is cancelled.
 *   If the timer fires, the first connected user is promoted.
 */

const crypto = require('crypto');

const rooms             = new Map();
const socketToRoom      = new Map();
const roomCleanupTimers = new Map();
const hostTransferTimers = new Map(); // code → setTimeout handle

const EMPTY_ROOM_TTL_MS   = 12 * 60 * 60 * 1000;
const HOST_GRACE_MS        =  5 * 60 * 1000;       // 5 minutes

const generateCode = () => {
  const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code;
  do {
    code = Array.from(crypto.randomBytes(6))
      .map((b) => CHARS[b % CHARS.length])
      .join('');
  } while (rooms.has(code));
  return code;
};

const serializeRoom = (room) => ({
  code:        room.code,
  hostId:      room.hostId,
  hostUserId:  room.hostUserId,
  users:       [...room.users.values()],
  teamAssignments: Object.fromEntries(room.teamAssignments),
  createdAt:   room.createdAt,
  showRatings: !!room.showRatings,
  tradingMode: room.tradingMode === 'during' ? 'during' : 'after',
});

// ── Room cleanup (empty room TTL) ─────────────────────────────────────────────

const cancelRoomCleanup = (code) => {
  const t = roomCleanupTimers.get(code);
  if (!t) return;
  clearTimeout(t);
  roomCleanupTimers.delete(code);
};

const scheduleRoomCleanup = (code) => {
  cancelRoomCleanup(code);
  const t = setTimeout(() => {
    const room = rooms.get(code);
    if (!room || room.users.size > 0) return;
    rooms.delete(code);
    roomCleanupTimers.delete(code);
  }, EMPTY_ROOM_TTL_MS);
  roomCleanupTimers.set(code, t);
};

// ── Host transfer (grace period) ──────────────────────────────────────────────

const cancelHostTransfer = (code) => {
  const t = hostTransferTimers.get(code);
  if (!t) return;
  clearTimeout(t);
  hostTransferTimers.delete(code);
};

/**
 * Start the 5-minute grace window after the host disconnects.
 * onTransfer(code, serializedRoom) is called if the timer fires.
 */
const scheduleHostTransfer = (code, onTransfer) => {
  cancelHostTransfer(code);
  const t = setTimeout(() => {
    hostTransferTimers.delete(code);
    const room = rooms.get(code);
    if (!room || room.users.size === 0) return; // room empty — nothing to do

    // Promote the first connected user
    const [newSocketId] = room.users.keys();
    const newUser       = room.users.get(newSocketId);
    room.hostId         = newSocketId;
    room.hostUserId     = newUser.userId;
    room.hostLeftAt     = null;

    console.log(`[room] host grace expired for ${code} — promoted ${newUser.username}`);
    if (onTransfer) onTransfer(code, serializeRoom(room));
  }, HOST_GRACE_MS);
  hostTransferTimers.set(code, t);
};

// ── Core operations ───────────────────────────────────────────────────────────

const createRoom = (socketId, userId, username) => {
  const code = generateCode();
  const room = {
    code,
    showRatings: false,
    tradingMode: 'after',
    hostId:     socketId,
    hostUserId: userId,
    users:      new Map([[socketId, { socketId, userId, username }]]),
    teamAssignments: new Map(),
    createdAt:  new Date(),
  };
  rooms.set(code, room);
  socketToRoom.set(socketId, code);
  return serializeRoom(room);
};

const joinRoom = (code, socketId, userId, username) => {
  const room = rooms.get(code);
  if (!room) return { error: 'Room not found' };
  if (room.users.has(socketId)) return { error: 'Already in this room' };

  cancelRoomCleanup(code);

  // Remove any stale socket entry for this userId (handles reconnect)
  for (const [existingSocketId, existingUser] of room.users.entries()) {
    if (existingUser.userId === userId) {
      room.users.delete(existingSocketId);
      socketToRoom.delete(existingSocketId);
    }
  }

  room.users.set(socketId, { socketId, userId, username });
  socketToRoom.set(socketId, code);

  // The host is only replaced once they have been gone for the whole grace period.
  const hostGone = !room.hostId && room.hostLeftAt && Date.now() - room.hostLeftAt >= HOST_GRACE_MS;

  // Restore host if this is the pending host reconnecting
  if (userId === room.hostUserId) {
    cancelHostTransfer(code);
    room.hostId = socketId;
    room.hostLeftAt = null;
    console.log(`[room] host ${username} reconnected to ${code} — host restored`);
  }

  // Nobody is left to hold the room and the old host's time is up: this person takes over.
  // Before that, a reload or a short drop never moves the host.
  if (!room.hostId && (hostGone || !room.hostLeftAt)) {
    room.hostId     = socketId;
    room.hostUserId = userId;
    room.hostLeftAt = null;
    cancelHostTransfer(code);
  }

  return { room: serializeRoom(room) };
};

/**
 * Called on socket disconnect.
 * If the host disconnects, starts the 5-minute grace window instead of
 * immediately transferring host. onHostTransfer is called if it expires.
 */
const leaveRoom = (socketId, { onHostTransfer } = {}) => {
  const code = socketToRoom.get(socketId);
  if (!code) return null;

  const room = rooms.get(code);
  if (!room) return null;

  const wasHost = room.hostId === socketId;

  room.users.delete(socketId);
  socketToRoom.delete(socketId);

  if (room.users.size === 0) {
    cancelHostTransfer(code);
    if (wasHost) { room.hostId = null; room.hostLeftAt = Date.now(); }
    scheduleRoomCleanup(code);
    return null;
  }

  if (wasHost) {
    // Don't transfer yet — set hostId to null and wait HOST_GRACE_MS
    room.hostId = null;
    room.hostLeftAt = Date.now();
    scheduleHostTransfer(code, onHostTransfer);
    console.log(`[room] host disconnected from ${code} — ${HOST_GRACE_MS / 1000}s grace started`);
  }

  return serializeRoom(room);
};

/**
 * Called on explicit room:leave.
 * Explicit leave still uses the same grace window — user may have hit
 * leave by mistake and could rejoin within 5 minutes.
 */
const leaveRoomExplicit = (socketId, { releaseTeam = false, onHostTransfer } = {}) => {
  const code = socketToRoom.get(socketId);
  if (!code) return null;

  const room = rooms.get(code);
  const userEntry = room?.users.get(socketId);
  if (releaseTeam && userEntry) room.teamAssignments.delete(userEntry.userId);

  return leaveRoom(socketId, { onHostTransfer });
};

// `started` is true once the auction has begun: from then on a team can only be
// claimed by someone who holds none, never swapped.
const pickTeam = (socketId, teamInfo, { started = false } = {}) => {
  const code = socketToRoom.get(socketId);
  if (!code) return { error: 'Not in a room' };

  const room   = rooms.get(code);
  const socket = room?.users.get(socketId);
  if (!room || !socket) return { error: 'Not in a room' };

  const { userId } = socket;
  const held = room.teamAssignments.get(userId);
  if (started && held && String(held.teamId) !== String(teamInfo.teamId)) {
    return { error: 'The auction has started, so you cannot switch teams' };
  }

  for (const [uid, info] of room.teamAssignments) {
    if (info.teamId === teamInfo.teamId && uid !== userId) {
      return { error: `${info.claimedBy} already picked ${info.shortName}` };
    }
  }

  room.teamAssignments.set(userId, { ...teamInfo, claimedBy: socket.username });
  return { room: serializeRoom(room) };
};

/**
 * Host removes someone who is no longer connected, freeing the team they held.
 * The team's squad and purse are untouched.
 */
const removeAbsentUser = (hostSocketId, userId) => {
  const room = rooms.get(socketToRoom.get(hostSocketId));
  if (!room) return { error: 'Not in a room' };
  if (room.hostId !== hostSocketId) return { error: 'Only the host can remove users' };
  if ([...room.users.values()].some((user) => user.userId === userId)) {
    return { error: 'That user is online — use Kick instead' };
  }
  if (!room.teamAssignments.delete(userId)) return { error: 'That user holds no team' };
  return { room: serializeRoom(room) };
};

const transferHost = (fromSocketId, toSocketId) => {
  const code = socketToRoom.get(fromSocketId);
  if (!code) return { error: 'Not in a room' };

  const room = rooms.get(code);
  if (!room) return { error: 'Room not found' };
  if (room.hostId !== fromSocketId) return { error: 'Only the host can transfer host' };
  if (!room.users.has(toSocketId)) return { error: 'Target user is not in the room' };

  const newUser    = room.users.get(toSocketId);
  room.hostId      = toSocketId;
  room.hostUserId  = newUser.userId;
  cancelHostTransfer(code); // cancel any pending grace timer
  return { room: serializeRoom(room) };
};

/**
 * Restore a room from persisted DB data (called after server restart when room not in memory).
 * hostUserId: the userId of the original host
 * teamAssignments: plain object { [userId]: { teamId, name, shortName, color, claimedBy } }
 */
const restoreRoom = (code, hostUserId, teamAssignments = {}, showRatings = false, tradingMode = 'after') => {
  if (rooms.has(code)) return; // already in memory
  const room = {
    code,
    showRatings: !!showRatings,
    tradingMode: tradingMode === 'during' ? 'during' : 'after',
    hostId:     null,        // no socket connected yet
    hostUserId: String(hostUserId),
    hostLeftAt: Date.now(), // the saved host gets the full grace period to come back
    users:      new Map(),
    teamAssignments: new Map(Object.entries(teamAssignments)),
    createdAt:  new Date(),
  };
  rooms.set(code, room);
  scheduleRoomCleanup(code); // clean up if no one joins within TTL
  console.log(`[room] restored room ${code} from DB (host: ${hostUserId})`);
};

// Forgets a room and everyone's place in it (the host deleted it).
const deleteRoom = (code) => {
  const room = rooms.get(code);
  if (!room) return [];
  const socketIds = [...room.users.keys()];
  socketIds.forEach((id) => socketToRoom.delete(id));
  cancelHostTransfer(code);
  cancelRoomCleanup(code);
  rooms.delete(code);
  return socketIds;
};

const getRoom          = (code)     => { const r = rooms.get(code); return r ? serializeRoom(r) : null; };
const getRoomBySocket  = (socketId) => { const code = socketToRoom.get(socketId); return code ? getRoom(code) : null; };
const getRawRoom       = (socketId) => { const code = socketToRoom.get(socketId); return code ? rooms.get(code) : null; };
const getRawRoomByCode = (code)     => rooms.get(code) ?? null;
// Rooms that have someone connected right now.
const occupiedRoomCodes = () => [...rooms.entries()].filter(([, r]) => r.users.size > 0).map(([code]) => code);

const roomExists       = (code)     => rooms.has(code);

const getRawRoomByUserId = (userId) => {
  for (const room of rooms.values()) {
    if (room.teamAssignments.has(userId)) return room;
  }
  return null;
};

const getAssignedTeamIds = (roomCode) => {
  const assignedTeamIds = new Set();
  const targets = roomCode
    ? (rooms.get(roomCode) ? [rooms.get(roomCode)] : [])
    : [...rooms.values()];
  for (const room of targets) {
    for (const user of room.users.values()) {
      const assignment = room.teamAssignments.get(user.userId);
      if (assignment?.teamId) assignedTeamIds.add(String(assignment.teamId));
    }
  }
  return [...assignedTeamIds];
};

const isUserHost = (userId) => {
  for (const room of rooms.values()) {
    if (room.hostUserId === String(userId)) return true;
  }
  return false;
};

module.exports = {
  createRoom,
  joinRoom,
  leaveRoom,
  leaveRoomExplicit,
  pickTeam,
  transferHost,
  removeAbsentUser,
  restoreRoom,
  deleteRoom,
  getRoom,
  getRoomBySocket,
  getRawRoom,
  getRawRoomByCode,
  getRawRoomByUserId,
  getAssignedTeamIds,
  roomExists,
  occupiedRoomCodes,
  isUserHost,
};
