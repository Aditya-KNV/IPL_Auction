// Room text chat.
const ChatMessage = require('../models/ChatMessage');
const { getRoomBySocket } = require('./roomStore');

const HISTORY_SIZE = 100;
const RATE_WINDOW_MS = 5000;
const RATE_MESSAGES = 5;
const reply = (ack, data) => { if (typeof ack === 'function') ack(data); };

const registerChatHandlers = (io, socket) => {
  const userId = String(socket.user.userId);
  const { username } = socket.user;
  let sentAt = [];

  // The room the socket is really in; never taken from the client.
  const currentRoom = () => getRoomBySocket(socket.id);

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
};

module.exports = { registerChatHandlers };
