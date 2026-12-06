// Player exchanges between teams.
//
// Before the auction the host chooses when trading opens: when the auction starts (players
// already bought can be swapped while it runs) or only once it has ended. Either way it
// stays open until the host closes it after the auction has ended. Only players change teams: purses and each player's price stay as they are.
const mongoose = require('mongoose');
const Player = require('../models/Player');
const Team = require('../models/Team');
const Trade = require('../models/Trade');
const AuctionSession = require('../models/AuctionSession');
const teamCache = require('./teamCache');
const { getOverseasSquadCap, isOverseasPlayer, STARTING_PURSE } = require('../utils/teamRules');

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
  const session = await AuctionSession.findOne({ roomCode }).select('status tradingClosed tradingMode').lean();
  const auctionEnded = session?.status === 'completed';
  const started = !!session && session.status !== 'waiting';
  const closed = auctionEnded && !!session.tradingClosed;
  // The host chooses before the auction: trades also while it runs, or only after it ends.
  const tradingMode = session?.tradingMode === 'during' ? 'during' : 'after';
  const allowed = tradingMode === 'during' ? started : auctionEnded;
  return { tradingMode, started, auctionEnded, closed, open: allowed && !closed };
};

const requireOpen = async (roomCode) => {
  const { tradingMode, open, closed } = await getTradingState(roomCode);
  if (closed) throw new TradeError('Trading is closed.');
  if (!open) {
    throw new TradeError(tradingMode === 'during'
      ? 'Trading opens when the auction starts.'
      : 'Trading opens after the auction ends.');
  }
};

// A side may give no players when money goes the other way; the caller checks the whole offer.
const playerList = (ids, label) => {
  if (ids == null) return [];
  if (!Array.isArray(ids)) throw new TradeError('The player list is not valid.');
  if (!ids.length) return [];
  const unique = [...new Set(ids.map(String))];
  if (unique.length !== ids.length || !unique.every((id) => mongoose.isValidObjectId(id))) {
    throw new TradeError('The player list is not valid.');
  }
  return unique;
};

const MIN_PURSE_LEFT = 0.1; // Cr: the smallest purse a team may be left with

// Money in Crores, two decimals. > 0 the offering team pays, < 0 the other team pays.
const cashAmount = (value) => {
  const amount = value == null || value === '' ? 0 : Number(value);
  if (!Number.isFinite(amount)) throw new TradeError('The amount of money is not valid.');
  return Number(amount.toFixed(2));
};

// Checks the exchange against the squads as they are now.
const validateExchange = async (roomCode, fromTeamId, toTeamId, offered, requested, cash = 0) => {
  if (!offered.length && !requested.length) throw new TradeError('Choose at least one player to give or receive.');
  if ((!offered.length || !requested.length) && cash === 0) {
    throw new TradeError('When only one side gives players, money has to go the other way.');
  }
  if (![fromTeamId, toTeamId].every((id) => mongoose.isValidObjectId(id))) {
    throw new TradeError('Team not found.', 404);
  }
  if (String(fromTeamId) === String(toTeamId)) throw new TradeError('Choose another team to trade with.');

  const [from, to] = await Promise.all(
    [fromTeamId, toTeamId].map((id) => Team.findOne({ _id: id, roomCode }).lean()),
  );
  if (!from || !to) throw new TradeError('Team not found.', 404);

  // The team that pays must have the money left in its purse.
  if (cash !== 0) {
    const [payer, receiver] = cash > 0 ? [from, to] : [to, from];
    const amount = Math.abs(cash);
    const left = payer.remainingPurse ?? payer.purse ?? 0;
    if (amount > left + 1e-9) {
      throw new TradeError(`${payer.name} has only ₹${Number(left.toFixed(2))} Cr left to pay ₹${amount} Cr.`);
    }
    // A purse never reaches zero and never goes above what a team started with.
    if (left - amount < MIN_PURSE_LEFT - 1e-9) {
      throw new TradeError(`${payer.name} must keep at least ₹${MIN_PURSE_LEFT} Cr in the purse.`);
    }
    const cap = Math.min(receiver.purse ?? STARTING_PURSE, STARTING_PURSE);
    const receiverLeft = receiver.remainingPurse ?? receiver.purse ?? 0;
    if (receiverLeft + amount > cap + 1e-9) {
      throw new TradeError(`${receiver.name} cannot hold more than ₹${cap} Cr: the purse would be ₹${Number((receiverLeft + amount).toFixed(2))} Cr.`);
    }
  }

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

const proposeTrade = ({ roomCode, fromTeamId, toTeamId, offered, requested, cash }) =>
  withRoomLock(roomCode, async () => {
    await requireOpen(roomCode);
    const give = playerList(offered, 'give');
    const get = playerList(requested, 'receive');
    const money = cashAmount(cash);
    await validateExchange(roomCode, fromTeamId, toTeamId, give, get, money);
    return Trade.create({ roomCode, fromTeam: fromTeamId, toTeam: toTeamId, offered: give, requested: get, cash: money });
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
  const cash = cashAmount(trade.cash);
  const { from, to } = await validateExchange(roomCode, trade.fromTeam, trade.toTeam, offered, requested, cash);

  // Whoever pays loses the money from their purse, the other team gains it.
  const purseChange = (team) => (cash === 0 ? 0 : String(team._id) === String(from._id) ? -cash : cash);
  const swap = (team, out, incoming) => Team.updateOne(
    { _id: team._id },
    {
      $inc: { remainingPurse: purseChange(team) },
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
  teamCache.invalidate(roomCode);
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
    cash: trade.cash ?? 0,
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
