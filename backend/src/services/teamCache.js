// What a bid needs to know about the team making it, kept in memory so a bid does not
// have to read the database first. A team's purse and overseas count only change when a
// player is sold, a trade is made, or the room is reset: those call invalidate().
const Team = require('../models/Team');
const { getOverseasCount } = require('../utils/teamRules');

const rooms = new Map(); // roomCode -> Map(teamId -> entry | Promise<entry>)

const load = async (roomCode, teamId) => {
  const team = await Team.findOne({ _id: teamId, roomCode })
    .select('name shortName color remainingPurse maxPlayers').lean();
  if (!team) return null;
  const overseas = await getOverseasCount(team._id);
  return { id: String(team._id), name: team.name, shortName: team.shortName, color: team.color,
    remainingPurse: team.remainingPurse, maxPlayers: team.maxPlayers, overseas };
};

const get = (roomCode, teamId) => {
  const key = String(teamId);
  if (!rooms.has(roomCode)) rooms.set(roomCode, new Map());
  const teams = rooms.get(roomCode);
  if (!teams.has(key)) {
    const loading = load(roomCode, key)
      .then((entry) => { if (entry) teams.set(key, entry); else teams.delete(key); return entry; })
      .catch(() => { teams.delete(key); return null; });
    teams.set(key, loading);
  }
  return Promise.resolve(teams.get(key));
};

const invalidate = (roomCode) => rooms.delete(roomCode);

module.exports = { get, invalidate };
