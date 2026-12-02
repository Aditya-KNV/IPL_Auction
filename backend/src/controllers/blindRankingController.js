// Rankings for rooms without ratings: after trading closes, every owner ranks all
// the teams except their own, and the host reveals the combined order.
const mongoose = require('mongoose');
const AuctionSession = require('../models/AuctionSession');
const Team = require('../models/Team');
const { getIO } = require('../socket');
const { getRawRoomByCode } = require('../socket/roomStore');

class BlindError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const round = (value) => Number(value.toFixed(2));

// Teams ordered by the average place the other owners gave them (1 = best).
// Ties go to the team with more first places, then to the name.
const tally = (teams, votes) => {
  const stats = new Map(teams.map((team) => [String(team._id), { ranks: [] }]));
  for (const order of Object.values(votes)) {
    order.forEach((teamId, index) => stats.get(String(teamId))?.ranks.push(index + 1));
  }
  const rows = teams.map((team) => {
    const { ranks } = stats.get(String(team._id));
    const total = ranks.reduce((sum, rank) => sum + rank, 0);
    return {
      teamId: String(team._id),
      name: team.name,
      shortName: team.shortName,
      color: team.color,
      votes: ranks.length,
      average: ranks.length ? round(total / ranks.length) : null,
      firstPlaces: ranks.filter((rank) => rank === 1).length,
    };
  });
  rows.sort((a, b) => {
    if ((a.average === null) !== (b.average === null)) return a.average === null ? 1 : -1;
    if (a.average !== b.average) return a.average - b.average;
    if (a.firstPlaces !== b.firstPlaces) return b.firstPlaces - a.firstPlaces;
    return a.name.localeCompare(b.name);
  });
  return rows.map((row, index) => ({ ...row, position: index + 1 }));
};

// Loads what every action needs and checks that this room has no ratings.
const load = async (req) => {
  const roomCode = String(req.body?.roomCode ?? req.query.roomCode ?? '');
  const room = getRawRoomByCode(roomCode);
  if (!room) throw new BlindError('Room not found. Rejoin the room and try again.', 404);
  const session = await AuctionSession.findOne({ roomCode })
    .select('status tradingClosed ratingMode blindVotes blindResult').lean();
  if (session?.ratingMode !== 'blind') throw new BlindError('This room uses ratings.');
  const userId = String(req.user.id);
  return {
    roomCode,
    room,
    session,
    isHost: room.hostUserId === userId,
    myTeamId: room.teamAssignments.get(userId)?.teamId ?? null,
    ownedTeamIds: [...room.teamAssignments.values()].map((a) => String(a.teamId)),
  };
};

const guard = (handler) => async (req, res) => {
  try {
    await handler(req, res);
  } catch (err) {
    if (err instanceof BlindError) return res.status(err.status).json({ message: err.message });
    console.error('[blindRanking]', err.message);
    res.status(500).json({ message: 'Something went wrong. Please try again.' });
  }
};

const announce = (roomCode) => getIO().to(roomCode).emit('blind:updated');

// GET /api/ranking/blind?roomCode= — voting status. Other owners' ballots stay private.
exports.get = guard(async (req, res) => {
  const { roomCode, session, myTeamId, ownedTeamIds } = await load(req);
  const teams = await Team.find({ roomCode }).select('name shortName color').sort({ name: 1 }).lean();
  const votes = session.blindVotes ?? {};
  res.json({
    auctionEnded: session.status === 'completed',
    open: session.status === 'completed' && !!session.tradingClosed && !session.blindResult,
    teams,
    myTeamId,
    myVote: myTeamId ? votes[String(myTeamId)] ?? null : null,
    voted: Object.keys(votes),
    expected: ownedTeamIds,
    result: session.blindResult ?? null,
  });
});

// POST /api/ranking/blind/vote — { roomCode, order: [teamId, …] } best first
exports.vote = guard(async (req, res) => {
  const { roomCode, session, myTeamId } = await load(req);
  if (!myTeamId) throw new BlindError('Pick a team to take part in the ranking.', 403);
  if (session.blindResult) throw new BlindError('The results have been revealed.', 409);
  if (session.status !== 'completed' || !session.tradingClosed) {
    throw new BlindError('Ranking opens once the auction has ended and trading is closed.');
  }

  const teams = await Team.find({ roomCode }).select('_id').lean();
  const others = teams.map((team) => String(team._id)).filter((id) => id !== String(myTeamId));
  const order = Array.isArray(req.body.order) ? req.body.order.map(String) : [];
  const valid = order.length === others.length
    && order.every((id) => mongoose.isValidObjectId(id))
    && new Set(order).size === order.length
    && others.every((id) => order.includes(id));
  if (!valid) throw new BlindError('Rank every team except your own, each exactly once.');

  // Conditional on there being no result, so a vote cannot slip in during the reveal.
  const saved = await AuctionSession.updateOne(
    { roomCode, blindResult: null },
    { $set: { [`blindVotes.${myTeamId}`]: order } },
  );
  if (!saved.matchedCount) throw new BlindError('The results have been revealed.', 409);
  announce(roomCode);
  res.json({ message: 'Ranking saved' });
});

// POST /api/ranking/blind/reveal — host only. { roomCode, force }
exports.reveal = guard(async (req, res) => {
  const { roomCode, session, isHost, ownedTeamIds } = await load(req);
  if (!isHost) throw new BlindError('Only the room host can reveal the results.', 403);
  if (session.blindResult) throw new BlindError('The results have been revealed.', 409);
  if (session.status !== 'completed' || !session.tradingClosed) {
    throw new BlindError('Ranking opens once the auction has ended and trading is closed.');
  }

  const votes = session.blindVotes ?? {};
  if (!Object.keys(votes).length) throw new BlindError('Nobody has submitted a ranking yet.');
  const waiting = ownedTeamIds.filter((id) => !votes[id]);
  if (waiting.length && !req.body.force) {
    throw new BlindError(`${waiting.length} owner(s) have not ranked yet.`, 409);
  }

  const teams = await Team.find({ roomCode }).select('name shortName color').lean();
  const result = { rows: tally(teams, votes), voters: Object.keys(votes).length, revealedAt: new Date() };
  const saved = await AuctionSession.updateOne(
    { roomCode, blindResult: null },
    { $set: { blindResult: result } },
  );
  if (!saved.matchedCount) throw new BlindError('The results have been revealed.', 409);
  announce(roomCode);
  res.json({ message: 'Results revealed' });
});
