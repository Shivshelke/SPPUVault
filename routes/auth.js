/**
 * routes/auth.js — Admin login using env credentials
 */
require('dotenv').config();
const express = require('express');
const bcrypt  = require('bcryptjs');
const router  = express.Router();
const rateLimit = require('../utils/rateLimiter');
const { signToken, setAuthCookie, clearAuthCookie } = require('../utils/jwt');

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // Limit each IP to 5 login requests per windowMs
  message: { error: 'Too many login attempts from this IP, please try again after 15 minutes' }
});

// Hash is computed once at startup from ADMIN_PASSWORD env var
// This avoids $ sign corruption in Railway environment variables
let adminPasswordHash = null;

async function getAdminHash() {
  if (adminPasswordHash) return adminPasswordHash;

  // 1. Check for a pre-computed hash in the env (prioritized)
  if (process.env.ADMIN_PASSWORD_HASH) {
    adminPasswordHash = process.env.ADMIN_PASSWORD_HASH;
  } 
  // 2. Fallback to plain password from env
  else if (process.env.ADMIN_PASSWORD) {
    adminPasswordHash = await bcrypt.hash(process.env.ADMIN_PASSWORD, 10);
  } 
  return adminPasswordHash;
}

// POST /auth/login
router.post('/login', loginLimiter, async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password)
    return res.status(400).json({ error: 'Username and password required.' });

  if (!process.env.ADMIN_USERNAME || !process.env.JWT_SECRET ||
      (!process.env.ADMIN_PASSWORD_HASH && !process.env.ADMIN_PASSWORD))
    return res.status(503).json({error:'Admin login unavailable.'});
  if (username !== process.env.ADMIN_USERNAME || typeof password !== 'string')
    return res.status(401).json({ error: 'Invalid credentials.' });

  const hash = await getAdminHash();
  const valid = await bcrypt.compare(password, hash);
  if (!valid) return res.status(401).json({ error: 'Invalid credentials.' });

  const token = signToken({ isAdmin: true, adminUser: username });
  setAuthCookie(res, 'sppuvault_admin_token', token);
  req.session.isAdmin   = true;
  req.session.adminUser = username;
  return res.json({ success: true, token });
});

// POST /auth/logout
router.post('/logout', (req, res) => {
  clearAuthCookie(res, 'sppuvault_admin_token');
  req.session.destroy();
  res.json({ success: true });
});

// GET /auth/status
router.get('/status', (req, res) => {
  res.json({ loggedIn: !!(req.session && req.session.isAdmin) });
});

// POST /auth/change-password
router.post('/change-password', async (req, res) => {
  if (!req.session || !req.session.isAdmin)
    return res.status(401).json({ error: 'Unauthorized.' });

  const { currentPassword, newPassword } = req.body;
  if (!currentPassword || !newPassword)
    return res.status(400).json({ error: 'Both passwords required.' });
  if (newPassword.length < 8)
    return res.status(400).json({ error: 'New password must be at least 8 characters.' });

  const hash  = await getAdminHash();
  const valid = await bcrypt.compare(currentPassword, hash);
  if (!valid) return res.status(401).json({ error: 'Current password is incorrect.' });

  adminPasswordHash = await bcrypt.hash(newPassword, 10);
  res.json({ success: true, message: 'Password updated for this session.' });
});

module.exports = router;
