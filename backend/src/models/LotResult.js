const mongoose = require('mongoose');

// How one lot ended, with every bid made on it. Kept apart from the auction
// session so the history never slows down bidding.
const lotResultSchema = new mongoose.Schema({
  roomCode: { type: String, required: true },
  player: {
    _id:         mongoose.Schema.Types.ObjectId,
    name:        String,
    role:        String,
    nationality: String,
  },
  team:   { type: mongoose.Schema.Types.ObjectId, ref: 'Team', default: null }, // null = unsold
  amount: { type: Number, default: 0 },
  bids:   [{ _id: false, team: { type: mongoose.Schema.Types.ObjectId, ref: 'Team' }, amount: Number, timestamp: Date }],
}, { timestamps: true });

lotResultSchema.index({ roomCode: 1, createdAt: -1 });

module.exports = mongoose.model('LotResult', lotResultSchema);
