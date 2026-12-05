// Room chat: a sticker or an emoji, a short comment, or both. Only the latest message of a
// room is kept, in memory, so nothing is written to the database.
// Stickers 0-3 are the sender's own team's; the rest are common to every team.
// Keep in step with frontend/src/components/auction/RoomChat.jsx.
const TEAM_STICKERS = 4;
const COMMON_STICKERS = 7;
// Emoji are sent as their place in this list (the same list is in
// frontend/src/utils/stickers.js).
const EMOJI_COUNT = 8;
const MAX_TEXT = 80;
const MIN_GAP_MS = 600;

const latest = new Map(); // roomCode → message

const slotIn = (value, count) => (Number.isInteger(value) && value >= 0 && value < count ? value : null);

const cleanMessage = ({ sticker, emoji, text } = {}) => {
  const slot = slotIn(sticker, TEAM_STICKERS + COMMON_STICKERS);
  const face = slot === null ? slotIn(emoji, EMOJI_COUNT) : null; // one or the other
  const words = typeof text === 'string' ? text.replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT) : '';
  return slot === null && face === null && !words ? null : { sticker: slot, emoji: face, text: words };
};

const registerChatHandlers = (io, socket, { getRoomCode, getAssignedTeamForSocket }) => {
  let sentAt = 0;
  let count = 0;

  socket.on('chat:send', (payload, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    const roomCode = getRoomCode(socket);
    const team = roomCode && getAssignedTeamForSocket(socket);
    if (!team) return reply({ error: 'Pick a team to chat' });
    const message = cleanMessage(payload || {});
    if (!message) return reply({ error: 'Nothing to send' });
    const now = Date.now();
    if (now - sentAt < MIN_GAP_MS) return reply({ error: 'Slow down a little' });
    sentAt = now;
    count += 1;

    const out = {
      ...message,
      id: `${socket.id}:${count}`,
      team: { shortName: team.shortName, name: team.name, color: team.color },
    };
    latest.set(roomCode, out);
    io.to(roomCode).emit('chat:message', out);
    return reply({ ok: true });
  });

  // For someone joining or reloading: what was said last.
  socket.on('chat:latest', (ack) => {
    if (typeof ack === 'function') ack(latest.get(getRoomCode(socket)) ?? null);
  });
};

module.exports = { registerChatHandlers, cleanMessage };
