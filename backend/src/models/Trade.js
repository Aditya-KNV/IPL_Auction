const mongoose = require('mongoose');

const ref = (model) => ({ type: mongoose.Schema.Types.ObjectId, ref: model, required: true });

// An offer to exchange players between two teams of the same room.
const tradeSchema = new mongoose.Schema({
  roomCode:  { type: String, required: true },
  fromTeam:  ref('Team'),     // made the offer
  toTeam:    ref('Team'),     // accepts or rejects it
  offered:   [ref('Player')], // leave fromTeam
  requested: [ref('Player')], // leave toTeam
  status: {
    type:    String,
    enum:    ['pending', 'accepted', 'rejected', 'cancelled'],
    default: 'pending',
  },
}, { timestamps: true });

tradeSchema.index({ roomCode: 1, status: 1 });

module.exports = mongoose.model('Trade', tradeSchema);
