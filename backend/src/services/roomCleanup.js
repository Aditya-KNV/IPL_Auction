// Every room keeps its own copy of the players and teams, so old rooms add up in
// the database. Rooms nobody has touched for a while are removed here. The master
// templates (roomCode = null) and rooms people are in right now are never touched.
const AuctionSession = require('../models/AuctionSession');
const Player = require('../models/Player');
const Team = require('../models/Team');
const Trade = require('../models/Trade');
const LotResult = require('../models/LotResult');
const { roomExists } = require('../socket/roomStore');

const DAY = 24 * 60 * 60 * 1000;
const RETENTION_DAYS = Math.max(1, Number(process.env.ROOM_RETENTION_DAYS) || 14);
const EVERY = 6 * 60 * 60 * 1000;

// Removes every document a room owns. The session goes last: it is what marks a room as existing.
const removeRooms = async (codes) => {
  const where = { roomCode: { $in: codes } };
  await Promise.all([
    Player.deleteMany(where),
    Team.deleteMany(where),
    Trade.deleteMany(where),
    LotResult.deleteMany(where),
  ]);
  await AuctionSession.deleteMany(where);
};

const cleanOldRooms = async (now = Date.now()) => {
  const cutoff = new Date(now - RETENTION_DAYS * DAY);
  const old = await AuctionSession.find({ updatedAt: { $lt: cutoff }, roomCode: { $ne: null } })
    .select('roomCode').lean();
  const codes = old.map((s) => s.roomCode).filter((code) => code && !roomExists(code));
  if (!codes.length) return 0;

  await removeRooms(codes);
  console.log(`[cleanup] removed ${codes.length} room(s) idle for more than ${RETENTION_DAYS} days`);
  return codes.length;
};

// Runs shortly after the server starts, then every few hours.
const startRoomCleanup = () => {
  const run = () => cleanOldRooms().catch((err) => console.error('[cleanup] failed:', err.message));
  setTimeout(run, 60 * 1000).unref();
  setInterval(run, EVERY).unref();
};

module.exports = { removeRooms, cleanOldRooms, startRoomCleanup, RETENTION_DAYS };
