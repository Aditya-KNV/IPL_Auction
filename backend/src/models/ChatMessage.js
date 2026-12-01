const mongoose = require('mongoose');

const MAX_MESSAGE_LENGTH = 500;

const chatMessageSchema = new mongoose.Schema({
  roomCode: { type: String, required: true },
  userId:   { type: String, required: true },
  username: { type: String, required: true },
  text:     { type: String, required: true, maxlength: MAX_MESSAGE_LENGTH },
}, { timestamps: true });

chatMessageSchema.index({ roomCode: 1, createdAt: -1 });

const ChatMessage = mongoose.model('ChatMessage', chatMessageSchema);
ChatMessage.MAX_MESSAGE_LENGTH = MAX_MESSAGE_LENGTH;

module.exports = ChatMessage;
