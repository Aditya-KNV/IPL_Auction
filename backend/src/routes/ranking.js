const express = require('express');
const router  = express.Router();
const { protect } = require('../middleware/auth');
const blind = require('../controllers/blindRankingController');
const { getRankings, generateRankings } = require('../controllers/rankingController');

// GET /api/ranking — any logged-in user can view the currently saved rankings
router.get('/', protect, getRankings);

// POST /api/ranking — ONLY room host can generate new rankings
router.post('/', protect, generateRankings);

// No-ratings rooms: owners rank each other's teams.
router.get('/blind', protect, blind.get);
router.post('/blind/vote', protect, blind.vote);
router.post('/blind/reveal', protect, blind.reveal);

module.exports = router;
