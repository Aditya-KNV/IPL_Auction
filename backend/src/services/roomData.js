// Every room has its own copy of all players and teams, so nothing one room does
// is visible to another. Documents with roomCode = null are the master templates
// loaded by seed.js; rooms are copied from them and never change them.
const AuctionSession = require('../models/AuctionSession');
const Trade = require('../models/Trade');
const { clearHistory } = require('./auctionHistory');
const Player = require('../models/Player');
const Team = require('../models/Team');
const teamCache = require('./teamCache');
const { STAT_FIELDS } = require('../utils/playerView');
const { STARTING_PURSE } = require('../utils/teamRules');
const { assignSets } = require('../utils/auctionSets');
const timer = require('../socket/auctionTimer');
const roomMeta = require('./roomMeta');
const acceleratedStore = require('../socket/acceleratedStore');

// Older databases have a unique index on team name alone, which would stop a
// second copy of a team being created. Replaced by the per-room index.
let indexesReady = null;
const prepareIndexes = () => {
  if (!indexesReady) {
    indexesReady = (async () => {
      try {
        await Team.collection.dropIndex('name_1');
      } catch (err) {
        if (!['IndexNotFound', 'NamespaceNotFound'].includes(err.codeName)) throw err;
      }
      await Team.createIndexes();
      await Player.createIndexes();
    })().catch((err) => {
      indexesReady = null;
      throw err;
    });
  }
  return indexesReady;
};

const withoutIdentity = ({ _id, __v, createdAt, updatedAt, ...doc }) => doc;

// Rooms once created "without ratings" had their stats removed. Ratings are now
// only hidden, so copy them back from the templates.
const restoreStats = async (roomCode) => {
  const sessions = AuctionSession.collection;
  if (!await sessions.findOne({ roomCode, ratingMode: 'blind' })) return;
  const templates = await Player.find({ roomCode: null }).lean();
  if (templates.length) {
    await Player.bulkWrite(templates.map((template) => ({
      updateOne: {
        filter: { roomCode, name: template.name },
        update: { $set: Object.fromEntries(STAT_FIELDS.map((field) => [field, template[field]])) },
      },
    })));
  }
  await sessions.updateOne({ roomCode }, { $unset: { ratingMode: '', blindVotes: '', blindResult: '' } });
};

const resetSession = async (roomCode, extra = {}) => {
  const session = (await AuctionSession.findOne({ roomCode })) ?? new AuctionSession({ roomCode });
  roomMeta.setStarted(roomCode, false);
  session.status = 'waiting';
  session.currentPlayer = null;
  session.currentBid = 0;
  session.currentHighestBidder = null;
  session.bids = [];
  await clearHistory(roomCode);
  session.soldPlayers = [];
  session.unsoldPlayers = [];
  session.withdrawnTeams = [];
  session.timerEndsAt = null;
  session.lineups = {};
  session.lineupsLocked = false;
  session.lineupScores = null;
  session.ownerVotes = {};
  session.ownerResult = null;
  session.showRatings = false;
  session.tradingMode = 'after';
  session.latestRankings = null;
  session.latestVerdict = null;
  session.tradingClosed = false;
  session.roomTeamAssignments = {}; // team IDs belong to the previous copy
  Object.assign(session, extra);
  await session.save();
  return session;
};

// Gives the room a brand-new copy of the players and teams and a clean session.
// The templates change only when the database is seeded, so they are kept for a
// few minutes instead of being read again for every new room.
let templateCache = null;
const loadTemplates = async () => {
  if (templateCache && Date.now() - templateCache.at < 5 * 60 * 1000) return templateCache;
  const [players, teams] = await Promise.all([
    Player.find({ roomCode: null }).lean(),
    Team.find({ roomCode: null }).lean(),
  ]);
  templateCache = { players, teams, at: Date.now() };
  return templateCache;
};

const copyTemplates = async (roomCode, extra = {}) => {
  if (!roomCode) throw new Error('roomCode required');
  await prepareIndexes();

  const { players, teams } = await loadTemplates();
  if (!players.length || !teams.length) {
    throw new Error('No template players or teams found. Run "npm run seed" first.');
  }

  timer.stop(roomCode);
  acceleratedStore.reset(roomCode);
  await Promise.all([
    Player.deleteMany({ roomCode }),
    Team.deleteMany({ roomCode }),
    Trade.deleteMany({ roomCode }),
    clearHistory(roomCode),
  ]);

  // Sets are worked out here, so a new grouping applies without re-seeding.
  await Player.insertMany(assignSets(players).map((player) => ({
    ...withoutIdentity(player),
    roomCode,
    status: 'available',
    soldPrice: null,
    team: null,
  })), { ordered: false });
  // Teams are inserted last: their presence marks the copy as complete.
  await Team.insertMany(teams.map((team) => ({
    ...withoutIdentity(team),
    roomCode,
    // Set here, so a new amount applies without re-seeding the database.
    purse: STARTING_PURSE,
    remainingPurse: STARTING_PURSE,
    players: [],
    playing12: [],
    rating: null,
  })));

  teamCache.invalidate(roomCode);
  return resetSession(roomCode, extra);
};

// One setup at a time per room — two users joining together must not both copy.
const _pending = new Map();
const once = (roomCode, task) => {
  const previous = _pending.get(roomCode) ?? Promise.resolve();
  const next = previous.catch(() => {}).then(task);
  _pending.set(roomCode, next);
  return next.finally(() => {
    if (_pending.get(roomCode) === next) _pending.delete(roomCode);
  });
};

// For a newly created room.
const createRoomData = (roomCode, extra = {}) => once(roomCode, () => copyTemplates(roomCode, extra));

// For an existing room: copies the data only if the room has none yet.
const ensureRoomData = (roomCode) => once(roomCode, async () => {
  const [team, player] = await Promise.all([
    Team.exists({ roomCode }),
    Player.exists({ roomCode }),
  ]);
  if (!team || !player) await copyTemplates(roomCode);
  else await restoreStats(roomCode);
});

module.exports = { createRoomData, ensureRoomData };
