// Manual ranking. After trading closes each owner picks a playing 11, in batting
// order, and four subs; the rest of the squad is the bench. Line-ups are visible to the room as
// soon as they are saved. Once the host locks them, owners rank the other teams
// and the host can also have the machine score the hand-picked line-ups.
const mongoose = require('mongoose');
const AuctionSession = require('../models/AuctionSession');
const Player = require('../models/Player');
const Team = require('../models/Team');
const { getIO } = require('../socket');
const { getRawRoomByCode } = require('../socket/roomStore');
const { scoreBreakdown, scoreBreakdownSquad } = require('../utils/teamScoring');
const { annotateWithBattingOrder } = require('./rankingController');
const { isOverseasPlayer, MAX_OVERSEAS_PLAYING } = require('../utils/teamRules');

const XI_SIZE = 11;
const SUB_COUNT = 4;

class RankingError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const round = (value) => Number(value.toFixed(2));

// How many starters and subs a squad must name. At most four overseas players
// can be among them, so the rest of the overseas players don't count.
const lineupSizes = (squad) => {
  const abroad = squad.filter(isOverseasPlayer).length;
  const usable = squad.length - abroad + Math.min(abroad, MAX_OVERSEAS_PLAYING);
  const xi = Math.min(XI_SIZE, usable);
  return { xi, subs: Math.min(SUB_COUNT, usable - xi) };
};

// Teams ordered by the average place the other owners gave them (1 = best).
// Ties go to the team with more first places, then to the name.
const tally = (teams, votes) => {
  const stats = new Map(teams.map((team) => [String(team._id), []]));
  for (const order of Object.values(votes)) {
    order.forEach((teamId, index) => stats.get(String(teamId))?.push(index + 1));
  }
  const rows = teams.map((team) => {
    const ranks = stats.get(String(team._id));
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

// Scores one hand-picked line-up in the owner's batting order: the starters plus
// whichever sub, batting wherever suits best, gives the highest score. The
// starters are never changed or reordered; those below the sub move down one.
const scoreLineup = (squad, lineup, mode) => {
  const byId = new Map(squad.map((player) => [String(player._id), player]));
  const starters = lineup.xi.map((id) => byId.get(String(id))).filter(Boolean);
  const overseas = starters.filter(isOverseasPlayer).length;
  const eligible = lineup.subs
    .map((id) => byId.get(String(id)))
    .filter((sub) => sub && (!isOverseasPlayer(sub) || overseas < MAX_OVERSEAS_PLAYING))
    .sort((a, b) => a.name.localeCompare(b.name));

  const score = (order) => (mode === 'squad'
    ? scoreBreakdownSquad(order, squad, order)
    : scoreBreakdown(order, order));

  let best = eligible.length ? null : { sub: null, position: null, order: starters, breakdown: score(starters) };
  for (const sub of eligible) {
    // Lowest place first, so on a tie the sub bats as late as possible.
    for (let index = starters.length; index >= 0; index -= 1) {
      const order = [...starters.slice(0, index), sub, ...starters.slice(index)];
      const breakdown = score(order);
      if (!best || breakdown.final > best.breakdown.final) best = { sub, position: index + 1, order, breakdown };
    }
  }
  const { breakdown, sub, position, order } = best;
  return {
    score: round(breakdown.final),
    impactSub: sub ? { _id: String(sub._id), name: sub.name, position } : null,
    batting: round(breakdown.batting.total),
    bowling: round(breakdown.bowling.total),
    bench: mode === 'squad' ? round(breakdown.benchStrength.score) : null,
    breakdown,
    players: annotateWithBattingOrder(order, breakdown),
  };
};

// Loads what every action needs.
const load = async (req) => {
  const roomCode = String(req.body?.roomCode ?? req.query.roomCode ?? '');
  const room = getRawRoomByCode(roomCode);
  if (!room) throw new RankingError('Room not found. Rejoin the room and try again.', 404);
  const session = await AuctionSession.findOne({ roomCode })
    .select('status tradingClosed lineups lineupsLocked lineupScores ownerVotes ownerResult').lean();
  const userId = String(req.user.id);
  return {
    roomCode,
    session,
    ready: session?.status === 'completed' && !!session.tradingClosed,
    isHost: room.hostUserId === userId,
    myTeamId: room.teamAssignments.get(userId)?.teamId ?? null,
    owners: Object.fromEntries([...room.teamAssignments.values()].map((a) => [String(a.teamId), a.claimedBy])),
  };
};

const guard = (handler) => async (req, res) => {
  try {
    await handler(req, res);
  } catch (err) {
    if (err instanceof RankingError) return res.status(err.status).json({ message: err.message });
    console.error('[manualRanking]', err.message);
    res.status(500).json({ message: 'Something went wrong. Please try again.' });
  }
};

const announce = (roomCode) => getIO().to(roomCode).emit('ranking:manual-updated');

const requireReady = (ready) => {
  if (!ready) throw new RankingError('This opens once the auction has ended and trading is closed.');
};

const requireHost = (isHost) => {
  if (!isHost) throw new RankingError('Only the room host can do that.', 403);
};

// Only teams taking part are shown and ranked: ones with an owner or players.
const participating = (teams, owners, players) => {
  const holding = new Set(players.map((p) => String(p.team)));
  return teams.filter((team) => owners[String(team._id)] || holding.has(String(team._id)));
};

const squadsOf = (roomCode, fields) => Player.find({ roomCode, status: 'sold' }).select(fields).lean();

// Writes only while the session is still in the state the check was made in.
const update = async (roomCode, condition, change, message) => {
  const saved = await AuctionSession.updateOne({ roomCode, ...condition }, change);
  if (!saved.matchedCount) throw new RankingError(message, 409);
  announce(roomCode);
};

// GET /api/ranking/manual?roomCode= — line-ups and voting status. Ballots stay private.
exports.get = guard(async (req, res) => {
  const { roomCode, session, ready, myTeamId, owners } = await load(req);
  const [allTeams, players] = await Promise.all([
    Team.find({ roomCode }).select('name shortName color').sort({ name: 1 }).lean(),
    squadsOf(roomCode, 'name role nationality team'),
  ]);
  const teams = participating(allTeams, owners, players);
  const votes = session?.ownerVotes ?? {};
  res.json({
    ready,
    auctionEnded: session?.status === 'completed',
    locked: !!session?.lineupsLocked,
    teams: teams.map((team) => ({
      ...team,
      owner: owners[String(team._id)] ?? null,
      players: players.filter((p) => String(p.team) === String(team._id))
        .map(({ team: _team, ...player }) => player),
    })),
    myTeamId,
    lineups: session?.lineups ?? {},
    scores: session?.lineupScores ?? null,
    myVote: myTeamId ? votes[String(myTeamId)] ?? null : null,
    voted: Object.keys(votes),
    expected: Object.keys(owners),
    result: session?.ownerResult ?? null,
  });
});

// POST /api/ranking/manual/lineup — { roomCode, xi: [], subs: [] } for my own team
exports.saveLineup = guard(async (req, res) => {
  const { roomCode, session, ready, myTeamId, owners } = await load(req);
  requireReady(ready);
  if (!myTeamId) throw new RankingError('Pick a team first.', 403);

  const squad = await Player.find({ roomCode, team: myTeamId, status: 'sold' }).select('nationality').lean();
  if (!squad.length) throw new RankingError('Your squad is empty.');
  const byId = new Map(squad.map((p) => [String(p._id), p]));
  const xi = Array.isArray(req.body.xi) ? req.body.xi.map(String) : [];
  const subs = Array.isArray(req.body.subs) ? req.body.subs.map(String) : [];
  const sizes = lineupSizes(squad);
  if (xi.length !== sizes.xi || subs.length !== sizes.subs) {
    throw new RankingError(`Choose ${sizes.xi} starters and ${sizes.subs} subs.`);
  }
  const all = [...xi, ...subs];
  if (new Set(all).size !== all.length || !all.every((id) => byId.has(id))) {
    throw new RankingError('Each chosen player must be in your squad, once.');
  }
  const overseas = all.filter((id) => isOverseasPlayer(byId.get(id))).length;
  if (overseas > MAX_OVERSEAS_PLAYING) {
    throw new RankingError(`The 11 and subs together can have at most ${MAX_OVERSEAS_PLAYING} overseas players.`);
  }

  await update(roomCode, { lineupsLocked: { $ne: true } },
    { $set: { [`lineups.${myTeamId}`]: { xi, subs } } }, 'The host has locked the line-ups.');

  // Saving closes by itself once the last owner has saved. Saving again after the
  // host unlocks does not lock it again: only the save that completes the set does.
  const everyone = Object.keys(owners);
  const had = new Set(Object.keys(session.lineups ?? {}));
  const complete = everyone.length > 0 && everyone.every((id) => had.has(id) || id === String(myTeamId));
  const wasComplete = everyone.length > 0 && everyone.every((id) => had.has(id));
  if (complete && !wasComplete) {
    await update(roomCode, { lineupsLocked: { $ne: true } }, { $set: { lineupsLocked: true } },
      'The host has locked the line-ups.');
  }
  res.json({ message: 'Line-up saved' });
});

// POST /api/ranking/manual/lock — host. { roomCode, locked }
exports.lock = guard(async (req, res) => {
  const { roomCode, session, ready, isHost } = await load(req);
  requireHost(isHost);
  requireReady(ready);
  const locked = !!req.body.locked;
  if (locked && !Object.keys(session.lineups ?? {}).length) {
    throw new RankingError('Nobody has saved a line-up yet.');
  }
  // Unlocking throws away rankings and scores that were based on the old line-ups.
  await update(roomCode, { ownerResult: null }, {
    $set: { lineupsLocked: locked, ...(locked ? {} : { ownerVotes: {}, lineupScores: null }) },
  }, 'The results have been revealed; line-ups can no longer change.');
  res.json({ message: locked ? 'Line-ups locked' : 'Line-ups unlocked' });
});

// POST /api/ranking/manual/score — host. The machine rates the locked line-ups.
exports.score = guard(async (req, res) => {
  const { roomCode, session, ready, isHost } = await load(req);
  requireHost(isHost);
  requireReady(ready);
  if (!session.lineupsLocked) throw new RankingError('Lock the line-ups first.');

  const [teams, players] = await Promise.all([
    Team.find({ roomCode }).select('name shortName color').lean(),
    Player.find({ roomCode, status: 'sold' }).lean(),
  ]);
  const scores = {};
  for (const mode of ['playing12', 'squad']) {
    scores[mode] = teams
      .filter((team) => session.lineups?.[String(team._id)])
      .map((team) => ({
        teamId: String(team._id),
        name: team.name,
        shortName: team.shortName,
        color: team.color,
        ...scoreLineup(
          players.filter((p) => String(p.team) === String(team._id)),
          session.lineups[String(team._id)],
          mode,
        ),
      }))
      .sort((a, b) => (b.score - a.score) || a.name.localeCompare(b.name))
      .map((row, index) => ({ ...row, position: index + 1 }));
  }
  await update(roomCode, { lineupsLocked: true }, { $set: { lineupScores: scores } }, 'The line-ups were unlocked.');
  res.json({ message: 'Line-ups scored' });
});

// POST /api/ranking/manual/vote — { roomCode, order: [teamId, …] } best first
exports.vote = guard(async (req, res) => {
  const { roomCode, session, ready, myTeamId, owners } = await load(req);
  requireReady(ready);
  if (!myTeamId) throw new RankingError('Pick a team to take part in the ranking.', 403);
  if (!session.lineupsLocked) throw new RankingError('Voting opens when the host locks the line-ups.');

  const [allTeams, players] = await Promise.all([
    Team.find({ roomCode }).select('_id').lean(),
    squadsOf(roomCode, 'team'),
  ]);
  const teams = participating(allTeams, owners, players);
  const others = teams.map((team) => String(team._id)).filter((id) => id !== String(myTeamId));
  const order = Array.isArray(req.body.order) ? req.body.order.map(String) : [];
  if (!others.length) throw new RankingError('There is no other team to rank.');
  const valid = order.length === others.length
    && order.every((id) => mongoose.isValidObjectId(id))
    && new Set(order).size === order.length
    && others.every((id) => order.includes(id));
  if (!valid) throw new RankingError('Rank every team except your own, each exactly once.');

  await update(roomCode, { ownerResult: null, lineupsLocked: true },
    { $set: { [`ownerVotes.${myTeamId}`]: order } }, 'Voting is closed.');
  res.json({ message: 'Ranking saved' });
});

// POST /api/ranking/manual/reveal — host only. { roomCode, force }
exports.reveal = guard(async (req, res) => {
  const { roomCode, session, ready, isHost, owners } = await load(req);
  requireHost(isHost);
  requireReady(ready);
  if (!session.lineupsLocked) throw new RankingError('Lock the line-ups first.');
  const votes = session.ownerVotes ?? {};
  if (!Object.keys(votes).length) throw new RankingError('Nobody has submitted a ranking yet.');
  const waiting = Object.keys(owners).filter((id) => !votes[id]);
  if (waiting.length && !req.body.force) {
    throw new RankingError(`${waiting.length} owner(s) have not ranked yet.`, 409);
  }

  const [allTeams, players] = await Promise.all([
    Team.find({ roomCode }).select('name shortName color').lean(),
    squadsOf(roomCode, 'team'),
  ]);
  const teams = participating(allTeams, owners, players);
  const result = { rows: tally(teams, votes), voters: Object.keys(votes).length, revealedAt: new Date() };
  await update(roomCode, { ownerResult: null, lineupsLocked: true },
    { $set: { ownerResult: result } }, 'The results have already been revealed.');
  res.json({ message: 'Results revealed' });
});

exports.scoreLineup = scoreLineup;
