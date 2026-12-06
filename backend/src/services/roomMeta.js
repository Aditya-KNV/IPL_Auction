// What picking a team has to check, kept in memory so a pick can be shared with the
// room straight away instead of waiting on two database lookups first.
//   teamIds: the teams that belong to the room (they never change)
//   started: whether the auction has begun (after that teams can no longer be swapped)
const Team = require('../models/Team');
const AuctionSession = require('../models/AuctionSession');

const metas = new Map(); // roomCode -> { teamIds: Set, started: boolean } or a loading promise

const load = async (roomCode) => {
  const [teams, session] = await Promise.all([
    Team.find({ roomCode }).select('_id').lean(),
    AuctionSession.findOne({ roomCode }).select('status').lean(),
  ]);
  if (!session) return null; // not readable yet: do not remember that
  return { teamIds: new Set(teams.map((t) => String(t._id))), started: session.status !== 'waiting' };
};

// The room's details; the first call for a room reads the database, the rest do not.
const getMeta = (roomCode) => {
  if (!metas.has(roomCode)) {
    const loading = load(roomCode).then((meta) => { if (meta) metas.set(roomCode, meta); else metas.delete(roomCode); return meta; })
      .catch(() => { metas.delete(roomCode); return null; });
    metas.set(roomCode, loading);
  }
  return Promise.resolve(metas.get(roomCode));
};
const warm = (roomCode) => { getMeta(roomCode); };

const setStarted = (roomCode, started) => {
  const meta = metas.get(roomCode);
  if (meta && !(meta instanceof Promise)) meta.started = started;
  else metas.delete(roomCode); // reload next time
};
const drop = (roomCode) => metas.delete(roomCode);

module.exports = { getMeta, warm, setStarted, drop };
