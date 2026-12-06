const LotResult = require('../models/LotResult');
const Team = require('../models/Team');

// A failure here must never stop the auction.
const recordLot = async ({ roomCode, player, team = null, amount = 0, bids = [] }) => {
  try {
    await LotResult.create({
      roomCode,
      player: { _id: player._id, name: player.name, role: player.role, nationality: player.nationality },
      team,
      amount,
      bids: bids.map((bid) => ({ team: bid.team, amount: bid.amount, timestamp: bid.timestamp })),
    });
  } catch (err) {
    console.error('[history] could not record lot:', err.message);
  }
};

// Newest lot first, and newest bid first within a lot.
const roomHistory = async (roomCode) => {
  const [lots, teams] = await Promise.all([
    LotResult.find({ roomCode }).sort({ createdAt: -1, _id: -1 }).lean(),
    Team.find({ roomCode }).select('shortName name color').lean(),
  ]);
  const byId = new Map(teams.map((t) => [String(t._id), { shortName: t.shortName, name: t.name, color: t.color }]));
  const teamOf = (id) => (id ? byId.get(String(id)) ?? null : null);
  return lots.map((lot) => ({
    _id: lot._id,
    player: lot.player,
    team: teamOf(lot.team),
    amount: lot.amount,
    bids: [...lot.bids].reverse().map((bid) => ({ team: teamOf(bid.team), amount: bid.amount, timestamp: bid.timestamp })),
  }));
};

const clearHistory = (roomCode) => LotResult.deleteMany({ roomCode });

module.exports = { recordLot, roomHistory, clearHistory };
