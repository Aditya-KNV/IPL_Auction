// What a room is allowed to see of a player. Ratings and stats stay in the
// database for machine ranking but are left out of everything sent to clients
// until the host turns "show ratings" on.
const { getRawRoomByCode } = require('../socket/roomStore');
const { isSpinner } = require('./teamScoring');

const STAT_FIELDS = ['age', 'batting_style', 'bowling_style', 'batting', 'bowling', 'role_impact', 'fitness', 'tactical'];

const ratingsShown = (roomCode) => !!getRawRoomByCode(roomCode)?.showRatings;

// Accepts a Mongoose document or a plain object.
const viewPlayer = (player, roomCode) => {
  if (!player) return player;
  const base = typeof player.toObject === 'function' ? player.toObject() : player;
  // Fast or spin is a category, not a rating, so it is always sent (it lets the Players tab filter bowlers).
  const plain = base.role === 'Bowler' ? { ...base, bowlerType: isSpinner(base.bowling_style) ? 'spin' : 'pace' } : base;
  if (ratingsShown(roomCode)) return plain;
  const copy = { ...plain };
  STAT_FIELDS.forEach((field) => delete copy[field]);
  return copy;
};

const viewPlayers = (players, roomCode) => (players ?? []).map((player) => viewPlayer(player, roomCode));

const viewTeam = (team, roomCode) => team && { ...team, players: viewPlayers(team.players, roomCode) };

module.exports = { STAT_FIELDS, viewPlayer, viewPlayers, viewTeam };
