// The room's auction state in a few fields: what the heartbeat sends every second and
// what a screen asks for when it comes back. Enough to put a screen right without
// loading the whole session.
const AuctionSession = require('../models/AuctionSession');
const teamCache = require('./teamCache');
const { getMinNextBid } = require('../utils/bidRules');

const buildPulse = async (roomCode) => {
  const s = await AuctionSession.findOne({ roomCode })
    .select('status currentPlayer currentBid currentHighestBidder timerEndsAt').lean();
  if (!s) return null;
  const bidderId = s.currentHighestBidder ? String(s.currentHighestBidder) : null;
  const bidder = bidderId ? await teamCache.get(roomCode, bidderId) : null;
  return {
    status: s.status,
    playerId: s.currentPlayer ? String(s.currentPlayer) : null,
    currentBid: s.currentBid ?? 0,
    minNextBid: s.currentPlayer ? getMinNextBid(s.currentBid ?? 0, !!bidderId) : 0,
    bidderId,
    bidder: bidder ? { id: bidder.id, name: bidder.name, shortName: bidder.shortName, color: bidder.color } : null,
    timerEndsAt: s.status === 'active' && s.timerEndsAt ? s.timerEndsAt : null,
    serverNow: Date.now(),
  };
};

module.exports = { buildPulse };
