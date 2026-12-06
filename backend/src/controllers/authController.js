const jwt  = require('jsonwebtoken');
const User = require('../models/User');

const generateToken = (id) =>
  jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: '7d' });

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Accounts are made with just a username and password. The email column is unique
// and required in the database, so an account without one gets a placeholder.
const PLACEHOLDER_DOMAIN = '@noemail.local';
const publicEmail = (email) => (email && !email.endsWith(PLACEHOLDER_DOMAIN) ? email : undefined);
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const register = async (req, res) => {
  const { username: rawName, password } = req.body;
  const username = typeof rawName === 'string' ? rawName.trim() : '';
  // An email is optional; a real one is kept, anything else is ignored.
  const email = typeof req.body.email === 'string' && EMAIL_RE.test(req.body.email.trim())
    ? req.body.email.trim() : `${username.toLowerCase()}${PLACEHOLDER_DOMAIN}`;

  if (!username || !password)
    return res.status(400).json({ message: 'Username and password are required' });
  if (username.length < 3)
    return res.status(400).json({ message: 'Username must be at least 3 characters' });
  if (password.length < 6)
    return res.status(400).json({ message: 'Password must be at least 6 characters' });

  try {
    const usernameTaken = await User.findOne({ username: new RegExp(`^${escapeRe(username)}$`, 'i') });
    if (usernameTaken) return res.status(400).json({ message: 'Username already taken' });

    if (await User.findOne({ email })) return res.status(400).json({ message: 'Email already in use' });

    const user = await User.create({ username, email, password });
    res.status(201).json({
      token: generateToken(user._id),
      user:  { id: user._id, username: user.username, email: publicEmail(email) },
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const login = async (req, res) => {
  // Sign in with the username (or the email, for older accounts).
  const who = String(req.body.identifier ?? req.body.email ?? '').trim();
  const { password } = req.body;

  if (!who || !password)
    return res.status(400).json({ message: 'Username and password are required' });

  try {
    const user = await User.findOne({ username: who })
      || await User.findOne({ username: new RegExp(`^${escapeRe(who)}$`, 'i') })
      || await User.findOne({ email: who.toLowerCase() })
      || await User.findOne({ email: who });
    if (!user || !(await user.matchPassword(password)))
      return res.status(401).json({ message: 'Invalid credentials' });

    res.json({
      token: generateToken(user._id),
      user:  { id: user._id, username: user.username, email: publicEmail(user.email) },
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const getMe = async (req, res) => {
  res.json({
    id:       req.user._id,
    username: req.user.username,
    email:    publicEmail(req.user.email),
  });
};

module.exports = { register, login, getMe };
