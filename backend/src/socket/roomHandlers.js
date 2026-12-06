const { createRoom, joinRoom, leaveRoom, leaveRoomExplicit, pickTeam, transferHost, removeAbsentUser, restoreRoom, deleteRoom, getRoomBySocket, getRawRoom } = require('./roomStore');
const timer = require('./auctionTimer');
const acceleratedStore = require('./acceleratedStore');
const { removeRooms } = require('../services/roomCleanup');
const roomMeta = require('../services/roomMeta');
const { createRoomData, ensureRoomData } = require('../services/roomData');
const Team = require('../models/Team');
const AuctionSession = require('../models/AuctionSession');

/**
 * Attach all room:* handlers to a connected socket.
 * socket.user is set by the auth middleware before this runs.
 */
const registerRoomHandlers = (io, socket) => {
  const { userId, username } = socket.user;

  // ── room:create ────────────────────────────────────────────────────────────
  // Client sends: (no payload needed — user info comes from socket.user)
  // Server emits to caller: room:created  { room }
  socket.on('room:create', async () => {
    // If already in a room, leave it first
    const existing = getRoomBySocket(socket.id);
    if (existing) _leave(io, socket);

    // Create the room first so we have the code for the scoped session reset
    const room = createRoom(socket.id, userId, username);
    socket.join(room.code);
    roomMeta.drop(room.code);

    try {
      // The host is saved with the room so it can be restored after a server restart
      await createRoomData(room.code, { roomHostUserId: userId });
    } catch (err) {
      console.error('[room:create] room setup error:', err.message);
      return socket.emit('room:error', { message: 'Could not prepare a fresh auction room' });
    }

    roomMeta.warm(room.code);
    socket.emit('room:created', { room });

    // Broadcast fresh user list to the room (just the creator for now)
    io.to(room.code).emit('room:users', { users: room.users, hostId: room.hostId, hostUserId: room.hostUserId });

    console.log(`[room] ${username} created room ${room.code}`);
  });

  // ── room:join ──────────────────────────────────────────────────────────────
  // Client sends: { code }
  // Server emits to caller:         room:joined  { room }
  // Server emits to all in room:    room:users   { users, hostId }
  // Server emits to existing members: room:userJoined { user }
  socket.on('room:join', async ({ code }) => {
    if (!code || typeof code !== 'string') {
      return socket.emit('room:error', { message: 'Invalid room code' });
    }

    const existing = getRoomBySocket(socket.id);
    if (existing) _leave(io, socket);

    const roomCode = code.toUpperCase();
    let result = joinRoom(roomCode, socket.id, userId, username);

    // A room saved before rooms had their own data gets its copy now.
    try {
      const known = !result.error || await AuctionSession.exists({ roomCode });
      if (known) { await ensureRoomData(roomCode); roomMeta.warm(roomCode); }
    } catch (err) {
      console.error('[room:join] room setup error:', err.message);
      return socket.emit('room:error', { message: 'Could not load this room' });
    }

    // Room not in memory — try to restore from DB (server may have restarted)
    if (result.error === 'Room not found') {
      try {
        const session = await AuctionSession.findOne({ roomCode })
          .select('roomHostUserId roomTeamAssignments status showRatings tradingMode')
          .lean();
        if (session?.roomHostUserId) {
          restoreRoom(roomCode, session.roomHostUserId, session.roomTeamAssignments ?? {}, session.showRatings, session.tradingMode);
          result = joinRoom(roomCode, socket.id, userId, username);
        }
      } catch (err) {
        console.error('[room:join] DB restore error:', err.message);
      }
    }

    if (result.error) {
      return socket.emit('room:error', { message: result.error });
    }

    socket.join(result.room.code);
    socket.emit('room:joined', { room: result.room });

    // Tell everyone else a new user arrived
    socket.to(result.room.code).emit('room:userJoined', {
      user: { socketId: socket.id, userId, username },
    });

    // Broadcast fresh user list to all (including the joiner)
    io.to(result.room.code).emit('room:users', {
      users: result.room.users,
      hostId: result.room.hostId,
    });

    console.log(`[room] ${username} joined room ${result.room.code}`);
  });

  // ── room:leave ─────────────────────────────────────────────────────────────
  // Explicit leave — keeps team assignment so the user can rejoin later
  socket.on('room:leave', () => _leaveExplicit(io, socket));

  // ── room:delete ────────────────────────────────────────────────────────────
  // Only the host. Everyone is sent out and the room's data is erased for good.
  socket.on('room:delete', async () => {
    const raw = getRawRoom(socket.id);
    if (!raw || raw.hostId !== socket.id) {
      return socket.emit('room:error', { message: 'Only the host can delete the room' });
    }
    const code = raw.code;
    try {
      timer.stop(code);
      acceleratedStore.reset(code);
      io.to(code).emit('room:deleted', { code });
      for (const id of deleteRoom(code)) io.sockets.sockets.get(id)?.leave(code);
      roomMeta.drop(code);
      await removeRooms([code]);
      console.log(`[room] ${code} deleted by its host`);
    } catch (err) {
      console.error('[room] delete failed:', err.message);
    }
  });

  // ── room:pick-team ─────────────────────────────────────────────────────────
  // Client sends: { teamId, name, shortName, color }
  // Server emits to all in room: room:teams-updated { teamAssignments }
  socket.on('room:pick-team', async (teamInfo) => {
    if (!teamInfo?.teamId) return socket.emit('room:error', { message: 'Invalid team' });

    // Only a team belonging to this room can be picked.
    const current = getRoomBySocket(socket.id);
    if (!current) return socket.emit('room:error', { message: 'Invalid team' });
    // Answered from memory (read once per room), so the pick reaches everyone at once.
    // If the room's details cannot be read, refuse rather than allow a switch mid-auction.
    const meta = await roomMeta.getMeta(current.code);
    if (!meta) return socket.emit('room:error', { message: 'Could not pick the team. Try again.' });
    if (!meta.teamIds.has(String(teamInfo.teamId))) return socket.emit('room:error', { message: 'Invalid team' });

    const result = pickTeam(socket.id, teamInfo, { started: meta.started });
    if (result.error) return socket.emit('room:error', { message: result.error });

    io.to(result.room.code).emit('room:teams-updated', {
      teamAssignments: result.room.teamAssignments,
    });

    await persistAssignments(result.room);
  });

  // ── room:remove-absent ─────────────────────────────────────────────────────
  // Host frees the team of someone who left or is offline. Client sends: { userId }
  socket.on('room:remove-absent', async ({ userId: targetUserId } = {}) => {
    const result = removeAbsentUser(socket.id, String(targetUserId));
    if (result.error) return socket.emit('room:error', { message: result.error });

    io.to(result.room.code).emit('room:teams-updated', {
      teamAssignments: result.room.teamAssignments,
    });
    await persistAssignments(result.room);
  });

  // ── room:kick ──────────────────────────────────────────────────────────────
  // Only the host can kick. Client sends: { targetSocketId }
  socket.on('room:kick', ({ targetSocketId }) => {
    const room = getRoomBySocket(socket.id);
    if (!room) return;
    if (room.hostId !== socket.id) {
      return socket.emit('room:error', { message: 'Only the host can kick users' });
    }
    if (targetSocketId === socket.id) {
      return socket.emit('room:error', { message: 'You cannot kick yourself' });
    }

    const targetSocket = io.sockets.sockets.get(targetSocketId);
    if (targetSocket) {
      targetSocket.emit('room:kicked', { message: 'You were removed from the room by the host' });
      _leaveExplicit(io, targetSocket, { releaseTeam: true });
      const updated = getRoomBySocket(socket.id);
      if (updated) persistAssignments(updated); // or a restart would restore the team
    }
  });

  // ── room:transfer-host ─────────────────────────────────────────────────────
  // Host transfers host role to another user. Client sends: { targetSocketId }
  socket.on('room:transfer-host', ({ targetSocketId }) => {
    const result = transferHost(socket.id, targetSocketId);
    if (result.error) return socket.emit('room:error', { message: result.error });

    io.to(result.room.code).emit('room:users', {
      users: result.room.users,
      hostId: result.room.hostId,
    });

    console.log(`[room] ${username} transferred host to ${targetSocketId} in ${result.room.code}`);
  });

  // ── disconnect ─────────────────────────────────────────────────────────────
  socket.on('disconnecting', () => _leave(io, socket));
};

// Saves team assignments so they survive a server restart.
const persistAssignments = async (room) => {
  try {
    await AuctionSession.findOneAndUpdate(
      { roomCode: room.code },
      { $set: { roomTeamAssignments: room.teamAssignments } }
    );
  } catch (err) {
    console.error('[room] persist team assignments error:', err.message);
  }
};

// ── Shared leave logic ────────────────────────────────────────────────────────

/** Callback fired when the 5-min host grace timer expires. */
const _onHostTransfer = (io) => (code, room) => {
  io.to(code).emit('room:users', { users: room.users, hostId: room.hostId, hostUserId: room.hostUserId });
  io.to(code).emit('room:host-transferred', {
    newHostId: room.hostId,
    reason: 'host-offline',
  });
};

const _unsubscribe = (socket) => {
  const current = getRoomBySocket(socket.id);
  if (current) socket.leave(current.code);
};

const _leave = (io, socket) => {
  _unsubscribe(socket);
  const updatedRoom = leaveRoom(socket.id, { onHostTransfer: _onHostTransfer(io) });
  _broadcast(io, socket, updatedRoom);
};

const _leaveExplicit = (io, socket, options) => {
  _unsubscribe(socket);
  const updatedRoom = leaveRoomExplicit(socket.id, { ...options, onHostTransfer: _onHostTransfer(io) });
  _broadcast(io, socket, updatedRoom);
};

const _broadcast = (io, socket, updatedRoom) => {
  const { username } = socket.user;
  if (updatedRoom) {
    socket.leave(updatedRoom.code);
    io.to(updatedRoom.code).emit('room:userLeft', {
      socketId: socket.id, username, newHostId: updatedRoom.hostId,
    });
    io.to(updatedRoom.code).emit('room:users', {
      users: updatedRoom.users, hostId: updatedRoom.hostId,
    });
    io.to(updatedRoom.code).emit('room:teams-updated', {
      teamAssignments: updatedRoom.teamAssignments,
    });
    console.log(`[room] ${username} left room ${updatedRoom.code}`);
  }
};

module.exports = { registerRoomHandlers };
