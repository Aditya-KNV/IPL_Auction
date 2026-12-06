// Player exchanges between teams.
//
// Trading is open from the moment the auction starts (players already bought can be
// swapped while it is still running) until the host closes it after it has ended. Only players change teams: purses and each player's price stay as they are.
const mongoose = require('mongoose');
const Player = require('../models/Player');
const Team = require('../models/Team');
const Trade = require('../models/Trade');
const AuctionSession = require('../models/AuctionSession');
const { getOverseasSquadCap, isOverseasPlayer } = require('../utils/teamRules');

class TradeError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

// Changes to a room's trades run one at a time, so two acceptances (or an
// acceptance and the host closing trading) cannot interleave.
const _queues = new Map();
const withRoomLock = (roomCode, task) => {
  const previous = _queues.get(roomCode) ?? Promise.resolve();
  const next = previous.catch(() => {}).then(task);
  _queues.set(roomCode, next);
  return next.finally(() => {
    if (_queues.get(roomCode) === next) _queues.delete(roomCode);
  });
};

const getTradingState = async (roomCode) => {
  const session = await AuctionSession.findOne({ roomCode }).select('status tradingClosed').lean();
  const auctionEnded = session?.status === 'completed';
  const started = !!session && session.status !== 'waiting';
  const closed = auctionEnded && !!session.tradingClosed;
  return { started, auctionEnded, closed, open: started && !closed };
};

const requireOpen = async (roomCode) => {
  const { started, closed } = await getTradingState(roomCode);
  if (!started) throw new TradeError('Trading opens when the auction starts.');
  if (closed) throw new TradeError('Trading is closed.');
};

const playerList = (ids, label) => {
  if (!Array.isArray(ids) || !ids.length) throw new TradeError(`Choose at least one player to ${label}.`);
  const unique = [...new Set(ids.map(String))];
  if (unique.length !== ids.length || !unique.every((id) => mongoose.isValidObjectId(id))) {
    throw new TradeError('The player list is not valid.');
  }
  return unique;
};

// Checks the exchange against the squads as they are now.
const validateExchange = async (roomCode, fromTeamId, toTeamId, offered, requested) => {
  if (![fromTeamId, toTeamId].every((id) => mongoose.isValidObjectId(id))) {
    throw new TradeError('Team not found.', 404);
  }
  if (String(fromTeamId) === String(toTeamId)) throw new TradeError('Choose another team to trade with.');

  const [from, to] = await Promise.all(
    [fromTeamId, toTeamId].map((id) => Team.findOne({ _id: id, roomCode }).lean()),
  );
  if (!from || !to) throw new TradeError('Team not found.', 404);

  const [fromSquad, toSquad] = await Promise.all(
    [from, to].map((team) => Player.find({ roomCode, team: team._id, status: 'sold' })
      .select('nationality').lean()),
  );

  const split = (squad, ids, team) => {
    const wanted = new Set(ids);
    const moving = squad.filter((player) => wanted.has(String(player._id)));
    if (moving.length !== ids.length) {
      throw new TradeError(`${team.name} no longer has all of the chosen players.`, 409);
    }
    return { moving, staying: squad.filter((player) => !wanted.has(String(player._id))) };
  };
  const a = split(fromSquad, offered, from);
  const b = split(toSquad, requested, to);

  for (const [team, squad] of [[from, [...a.staying, ...b.moving]], [to, [...b.staying, ...a.moving]]]) {
    const maxPlayers = team.maxPlayers ?? 25;
    if (squad.length > maxPlayers) {
      throw new TradeError(`${team.name} would have ${squad.length} players (maximum ${maxPlayers}).`);
    }
    const overseas = squad.filter(isOverseasPlayer).length;
    const cap = getOverseasSquadCap(maxPlayers);
    if (overseas > cap) {
      throw new TradeError(`${team.name} would have ${overseas} overseas players (maximum ${cap}).`);
    }
  }
  return { from, to };
};

const proposeTrade = ({ roomCode, fromTeamId, toTeamId, offered, requested }) =>
  withRoomLock(roomCode, async () => {
    await requireOpen(roomCode);
    const give = playerList(offered, 'give');
    const get = playerList(requested, 'receive');
    await validateExchange(roomCode, fromTeamId, toTeamId, give, get);
    return Trade.create({ roomCode, fromTeam: fromTeamId, toTeam: toTeamId, offered: give, requested: get });
  });

// action: 'accept' | 'reject' (receiving team) or 'cancel' (offering team).
const respondToTrade = ({ roomCode, tradeId, teamId, action }) =>
  withRoomLock(roomCode, async () => {
    await requireOpen(roomCode);
    const trade = mongoose.isValidObjectId(tradeId)
      ? await Trade.findOne({ _id: tradeId, roomCode })
      : null;
    if (!trade) throw new TradeError('Offer not found.', 404);

    const allowed = action === 'cancel' ? trade.fromTeam : trade.toTeam;
    if (String(allowed) !== String(teamId)) {
      throw new TradeError('Your team cannot do that with this offer.', 403);
    }
    if (trade.status !== 'pending') throw new TradeError('This offer is no longer open.', 409);

    if (action === 'accept') await exchange(roomCode, trade);
    trade.status = { accept: 'accepted', reject: 'rejected', cancel: 'cancelled' }[action];
    await trade.save();
    return trade;
  });

// Moves the players. Callers must hold the room lock.
const exchange = async (roomCode, trade) => {
  const offered = trade.offered.map(String);
  const requested = trade.requested.map(String);
  const { from, to } = await validateExchange(roomCode, trade.fromTeam, trade.toTeam, offered, requested);

  const swap = (team, out, incoming) => Team.updateOne(
    { _id: team._id },
    {
      // The saved best 12 and rating belong to the old squad.
      $set: {
        players: [...team.players.map(String).filter((id) => !out.includes(id)), ...incoming],
        playing12: [],
        rating: null,
      },
    },
  );

  await Player.updateMany({ roomCode, _id: { $in: offered } }, { $set: { team: to._id, tradedFrom: from._id } });
  await Player.updateMany({ roomCode, _id: { $in: requested } }, { $set: { team: from._id, tradedFrom: to._id } });
  await Promise.all([swap(from, offered, requested), swap(to, requested, offered)]);
  await AuctionSession.updateOne({ roomCode }, { $set: { latestRankings: null, latestVerdict: null } });

  // Other offers that involve a player who has just moved cannot happen any more.
  const moved = [...offered, ...requested];
  await Trade.updateMany(
    {
      roomCode,
      status: 'pending',
      _id: { $ne: trade._id },
      $or: [{ offered: { $in: moved } }, { requested: { $in: moved } }],
    },
    { $set: { status: 'cancelled' } },
  );
};

const cancelPending = (roomCode) =>
  Trade.updateMany({ roomCode, status: 'pending' }, { $set: { status: 'cancelled' } });

const closeTrading = (roomCode) =>
  withRoomLock(roomCode, async () => {
    await requireOpen(roomCode);
    if (!(await getTradingState(roomCode)).auctionEnded) {
      throw new TradeError('Trading can be closed once the auction has ended.');
    }
    await AuctionSession.updateOne({ roomCode }, { $set: { tradingClosed: true } });
    await cancelPending(roomCode);
  });

// What everyone in the room is told about a completed trade.
const describeTrade = async (tradeId) => {
  const trade = await Trade.findById(tradeId)
    .populate('fromTeam toTeam', 'name shortName color')
    .populate('offered requested', 'name')
    .lean();
  const team = ({ name, shortName, color }) => ({ name, shortName, color });
  return {
    id: String(trade._id),
    from: team(trade.fromTeam),
    to: team(trade.toTeam),
    offered: trade.offered.map((player) => player.name),
    requested: trade.requested.map((player) => player.name),
  };
};

// Completed trades are public to the room; other offers only to the two teams.
const listTrades = (roomCode, teamId) => {
  const visible = [{ status: 'accepted' }];
  if (teamId) visible.push({ fromTeam: teamId }, { toTeam: teamId });
  return Trade.find({ roomCode, $or: visible })
    .sort({ updatedAt: -1 })
    .populate('fromTeam toTeam', 'name shortName color')
    .populate('offered requested', 'name role nationality soldPrice')
    .lean();
};

module.exports = {
  TradeError,
  cancelPending,
  closeTrading,
  describeTrade,
  getTradingState,
  listTrades,
  proposeTrade,
  respondToTrade,
  withRoomLock,
};
