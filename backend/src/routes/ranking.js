const express = require('express');
const router  = express.Router();
const { protect } = require('../middleware/auth');
const manual = require('../controllers/manualRankingController');
const { getRankings, generateRankings } = require('../controllers/rankingController');

// GET /api/ranking — any logged-in user can view the currently saved rankings
router.get('/', protect, getRankings);

// POST /api/ranking — ONLY room host can generate new rankings
router.post('/', protect, generateRankings);

// Hand-picked line-ups, owner voting and machine scores of those line-ups.
router.get('/manual', protect, manual.get);
router.post('/manual/lineup', protect, manual.saveLineup);
router.post('/manual/lock', protect, manual.lock);
router.post('/manual/score', protect, manual.score);
router.post('/manual/vote', protect, manual.vote);
router.post('/manual/reveal', protect, manual.reveal);

module.exports = router;
