const express = require('express');
const http = require('http');
const cors = require('cors');
const compression = require('compression');
const path = require('path');
const dotenv = require('dotenv');
const connectDB = require('./config/db');
const { initSocket } = require('./socket');

dotenv.config();
connectDB().then(() => require('./controllers/auctionController').recoverActiveAuctions())
  .catch((err) => console.error('[auction] recovery failed:', err.message));
require('./services/roomCleanup').startRoomCleanup();

// Prevent unhandled promise rejections from crashing the process.
// Log them instead so the server stays up for all connected clients.
process.on('unhandledRejection', (reason, promise) => {
  console.error('[server] Unhandled rejection at:', promise, 'reason:', reason);
});
process.on('uncaughtException', (err) => {
  console.error('[server] Uncaught exception:', err);
});

const app = express();
const server = http.createServer(app);

// Init Socket.IO
initSocket(server);

// Middleware
// Level 1 shrinks the JSON and scripts to a fraction for very little CPU.
app.use(compression({ level: 1 }));
app.use(cors({ origin: process.env.CLIENT_URL || '*', credentials: true }));
app.use(express.json());

// Health check — keeps Render free tier awake when pinged by an uptime monitor
app.get('/health', (_req, res) => res.json({ ok: true, ts: Date.now() }));

// Routes
app.use('/api/auth', require('./routes/auth'));
app.use('/api/players', require('./routes/players'));
app.use('/api/teams', require('./routes/teams'));
app.use('/api/auction', require('./routes/auction'));
app.use('/api/rooms',   require('./routes/rooms'));
app.use('/api/ranking', require('./routes/ranking'));
app.use('/api/trades',  require('./routes/trades'));

// Serve React frontend in production
if (process.env.NODE_ENV === 'production') {
  const buildPath = path.join(__dirname, '../../frontend/build');
  // Files under /static have a content hash in their name, so they never change.
  app.use('/static', express.static(path.join(buildPath, 'static'), { immutable: true, maxAge: '1y' }));
  // Logos, stickers and photos are not hashed, but they rarely change: let browsers keep them for a week
  // instead of re-checking each one on every visit.
  for (const dir of ['logos', 'stickers', 'players']) {
    app.use('/' + dir, express.static(path.join(buildPath, dir), { maxAge: '7d' }));
  }
  app.use(express.static(buildPath));
  app.get('*', (req, res) =>
    res.sendFile(path.join(buildPath, 'index.html'))
  );
}

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => console.log(`Server running on port ${PORT}`));
