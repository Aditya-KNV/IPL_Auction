// Room text chat and the signalling for the room's voice channel.
//
// Voice audio travels directly between browsers (WebRTC). The server only keeps
// the list of who is in the channel and passes connection messages between them.
const ChatMessage = require('../models/ChatMessage');
const { getRoomBySocket } = require('./roomStore');

const HISTORY_SIZE = 100;
const RATE_WINDOW_MS = 5000;
const RATE_MESSAGES = 5;
// Every participant connects to every other one, so the channel is kept small.
const MAX_VOICE_USERS = 12;
const MAX_SIGNAL_BYTES = 64 * 1024;

const channels = new Map();   // roomCode → Map<socketId, participant>
const hostMutes = new Map();  // roomCode → Set<userId>, kept if they rejoin

// Free public STUN lets most browsers find each other. A TURN relay for
// restrictive networks can be added through environment variables.
const iceServers = () => {
  const servers = [{ urls: 'stun:stun.l.google.com:19302' }];
  const { TURN_URL, TURN_USERNAME, TURN_CREDENTIAL } = process.env;
  if (TURN_URL) {
    servers.push({
      urls: TURN_URL.split(',').map((url) => url.trim()).filter(Boolean),
      username: TURN_USERNAME,
      credential: TURN_CREDENTIAL,
    });
  }
  return servers;
};

const participants = (roomCode) => [...(channels.get(roomCode)?.values() ?? [])];

const broadcast = (io, roomCode) =>
  io.to(roomCode).emit('voice:state', { participants: participants(roomCode) });

// Removes a socket from whichever voice channel it is in.
const leaveVoice = (io, socket) => {
  for (const [roomCode, channel] of channels) {
    if (!channel.delete(socket.id)) continue;
    if (!channel.size) channels.delete(roomCode);
    broadcast(io, roomCode);
  }
};

const reply = (ack, data) => { if (typeof ack === 'function') ack(data); };

const registerChatHandlers = (io, socket) => {
  const userId = String(socket.user.userId);
  const { username } = socket.user;
  let sentAt = [];

  // The room the socket is really in; never taken from the client.
  const currentRoom = () => getRoomBySocket(socket.id);
  const me = () => {
    const room = currentRoom();
    return room && channels.get(room.code)?.get(socket.id);
  };

  // ── Text chat ──────────────────────────────────────────────────────────────
  socket.on('chat:history', async (_payload, ack) => {
    const room = currentRoom();
    if (!room) return reply(ack, { error: 'Not in a room' });
    try {
      const latest = await ChatMessage.find({ roomCode: room.code })
        .sort({ createdAt: -1, _id: -1 }).limit(HISTORY_SIZE).lean();
      reply(ack, { messages: latest.reverse() });
    } catch (err) {
      console.error('[chat:history]', err.message);
      reply(ack, { error: 'Could not load messages' });
    }
  });

  socket.on('chat:send', async (payload, ack) => {
    const room = currentRoom();
    if (!room) return reply(ack, { error: 'Not in a room' });
    const text = typeof payload?.text === 'string' ? payload.text.trim() : '';
    if (!text) return reply(ack, { error: 'Message is empty' });
    if (text.length > ChatMessage.MAX_MESSAGE_LENGTH) return reply(ack, { error: 'Message is too long' });

    const now = Date.now();
    sentAt = sentAt.filter((time) => now - time < RATE_WINDOW_MS);
    if (sentAt.length >= RATE_MESSAGES) return reply(ack, { error: 'You are sending messages too fast' });
    sentAt.push(now);

    try {
      const message = await ChatMessage.create({ roomCode: room.code, userId, username, text });
      io.to(room.code).emit('chat:message', message.toObject());
      reply(ack, { ok: true });
    } catch (err) {
      console.error('[chat:send]', err.message);
      reply(ack, { error: 'Could not send the message' });
    }
  });

  // ── Voice channel ──────────────────────────────────────────────────────────
  socket.on('voice:who', (_payload, ack) => {
    const room = currentRoom();
    reply(ack, { participants: room ? participants(room.code) : [] });
  });

  // Answers with the people already there; the newcomer connects to each.
  socket.on('voice:join', (payload, ack) => {
    const room = currentRoom();
    if (!room) return reply(ack, { error: 'Not in a room' });
    leaveVoice(io, socket);

    const channel = channels.get(room.code) ?? new Map();
    // One voice connection per person: a newer tab or device replaces the old.
    for (const [socketId, other] of channel) {
      if (other.userId !== userId) continue;
      channel.delete(socketId);
      io.to(socketId).emit('voice:removed', { reason: 'You joined voice from another window.' });
    }
    if (channel.size >= MAX_VOICE_USERS) {
      return reply(ack, { error: `The voice channel is full (${MAX_VOICE_USERS} people).` });
    }

    const peers = [...channel.values()];
    channel.set(socket.id, {
      socketId: socket.id,
      userId,
      username,
      muted: !!payload?.muted,
      deafened: false,
      hostMuted: !!hostMutes.get(room.code)?.has(userId),
    });
    channels.set(room.code, channel);
    reply(ack, { peers, iceServers: iceServers() });
    broadcast(io, room.code);
  });

  socket.on('voice:leave', () => leaveVoice(io, socket));

  socket.on('voice:update', (payload) => {
    const self = me();
    if (!self) return;
    self.muted = !!payload?.muted;
    self.deafened = !!payload?.deafened;
    broadcast(io, currentRoom().code);
  });

  // Connection messages are passed only between members of the same channel.
  socket.on('voice:signal', (payload) => {
    const room = currentRoom();
    const channel = room && channels.get(room.code);
    if (!channel?.has(socket.id) || !channel.has(payload?.to)) return;
    const { data } = payload;
    if (!data || JSON.stringify(data).length > MAX_SIGNAL_BYTES) return;
    io.to(payload.to).emit('voice:signal', { from: socket.id, data });
  });

  socket.on('voice:host-mute', (payload) => {
    const room = currentRoom();
    if (!room || room.hostId !== socket.id) {
      return socket.emit('room:error', { message: 'Only the host can mute others' });
    }
    const target = channels.get(room.code)?.get(payload?.socketId);
    if (!target || target.socketId === socket.id) return;
    target.hostMuted = !!payload.muted;
    const muted = hostMutes.get(room.code) ?? new Set();
    if (target.hostMuted) muted.add(target.userId);
    else muted.delete(target.userId);
    hostMutes.set(room.code, muted);
    broadcast(io, room.code);
  });
};

module.exports = { registerChatHandlers, leaveVoice };
