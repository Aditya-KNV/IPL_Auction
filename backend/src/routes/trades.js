const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { getRawRoomByCode } = require('../socket/roomStore');
const { getIO } = require('../socket');
const trades = require('../services/trades');

// Resolves the room and the caller's team from the room itself, never from the
// request, so nobody can act for a team they do not hold.
const inRoom = (handler) => async (req, res) => {
  try {
    const roomCode = String(req.body?.roomCode ?? req.query.roomCode ?? '');
    const room = getRawRoomByCode(roomCode);
    if (!room) return res.status(404).json({ message: 'Room not found. Rejoin the room and try again.' });
    const userId = String(req.user.id);
    await handler(req, res, {
      room,
      roomCode,
      isHost: room.hostUserId === userId,
      teamId: room.teamAssignments.get(userId)?.teamId ?? null,
    });
  } catch (err) {
    if (err instanceof trades.TradeError) return res.status(err.status).json({ message: err.message });
    console.error('[trades]', err.message);
    res.status(500).json({ message: 'Something went wrong. Please try again.' });
  }
};

const announce = (roomCode, event = 'trade:updated') => getIO().to(roomCode).emit(event);

const requireTeam = (teamId) => {
  if (!teamId) throw new trades.TradeError('Pick a team before trading.', 403);
};

// GET /api/trades?roomCode= — trading status and the offers the caller may see
router.get('/', protect, inRoom(async (req, res, { roomCode, teamId }) => {
  const [state, list] = await Promise.all([
    trades.getTradingState(roomCode),
    trades.listTrades(roomCode, teamId),
  ]);
  res.json({ ...state, trades: list });
}));

// POST /api/trades — offer players to another team
router.post('/', protect, inRoom(async (req, res, { room, roomCode, teamId }) => {
  requireTeam(teamId);
  const { toTeamId, offered, requested, cash } = req.body;
  const owned = [...room.teamAssignments.values()].some((a) => String(a.teamId) === String(toTeamId));
  if (!owned) throw new trades.TradeError('That team has no owner to accept the offer.');
  await trades.proposeTrade({ roomCode, fromTeamId: teamId, toTeamId, offered, requested, cash });
  announce(roomCode);
  res.status(201).json({ message: 'Offer sent' });
}));

// POST /api/trades/close — host only
router.post('/close', protect, inRoom(async (req, res, { roomCode, isHost }) => {
  if (!isHost) throw new trades.TradeError('Only the room host can close trading.', 403);
  await trades.closeTrading(roomCode);
  announce(roomCode);
  res.json({ message: 'Trading closed' });
}));

// POST /api/trades/:id/accept | reject | cancel
router.post('/:id/:action(accept|reject|cancel)', protect, inRoom(async (req, res, { roomCode, teamId }) => {
  requireTeam(teamId);
  const { id: tradeId, action } = req.params;
  await trades.respondToTrade({ roomCode, tradeId, teamId, action });
  announce(roomCode);
  // A trade clears saved ratings.
  if (action === 'accept') {
    announce(roomCode, 'auction:rankings-updated');
    // The trade is saved by now, so a failure to describe it only loses the pop-up.
    trades.describeTrade(tradeId)
      .then((summary) => getIO().to(roomCode).emit('trade:completed', summary))
      .catch((err) => console.error('[trades]', err.message));
  }
  res.json({ message: 'Done' });
}));

module.exports = router;
