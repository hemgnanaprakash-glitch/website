// Password hashing and session management.
//
// Passwords: scrypt (Node's built-in, CPU/memory-hard KDF) with a random
// salt per password, stored as `scrypt$<saltHex>$<hashHex>`. Nothing is
// ever stored or logged in plaintext.
//
// Sessions: an opaque random token stored server-side in the `sessions`
// table (not a JWT, so a token can be instantly revoked by deleting the
// row), set as an httpOnly, sameSite cookie. The cookie never carries the
// role or user id itself — those are only looked up server-side from the
// session table — so a client can't forge or escalate a session by editing
// the cookie.

const crypto = require('node:crypto');
const db = require('./db');

const SESSION_COOKIE = 'hub_session';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

function hashPassword(plain) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(plain, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

function verifyPassword(plain, stored) {
  if (!stored || typeof stored !== 'string') return false;
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const salt = Buffer.from(parts[1], 'hex');
  const expected = Buffer.from(parts[2], 'hex');
  const actual = crypto.scryptSync(plain, salt, expected.length);
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

function createSession(role, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  db.prepare('INSERT INTO sessions (token, role, user_id, expires_at) VALUES (?, ?, ?, ?)')
    .run(token, role, userId, expiresAt);
  return { token, expiresAt };
}

function destroySession(token) {
  if (!token) return;
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
}

function getSession(token) {
  if (!token) return null;
  const row = db.prepare('SELECT * FROM sessions WHERE token = ?').get(token);
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return null;
  }
  return row;
}

function setSessionCookie(res, token, req) {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: req.secure || req.headers['x-forwarded-proto'] === 'https',
    maxAge: SESSION_TTL_MS,
    path: '/',
  });
}

function clearSessionCookie(res) {
  res.clearCookie(SESSION_COOKIE, { path: '/' });
}

/** Attaches req.auth = { role, userId } if a valid session cookie is present. */
function attachAuth(req, _res, next) {
  const token = req.cookies ? req.cookies[SESSION_COOKIE] : null;
  const session = getSession(token);
  req.auth = session ? { role: session.role, userId: session.user_id, token } : null;
  next();
}

function requireRole(role) {
  return (req, res, next) => {
    if (!req.auth || req.auth.role !== role) {
      return res.status(401).json({ error: 'Not authenticated for this area.' });
    }
    next();
  };
}

// Lightweight CSRF mitigation for a same-origin, cookie-authenticated JSON
// API: browsers only let same-origin fetch() calls set custom headers, so
// requiring this header on every state-changing request blocks plain
// cross-site form/navigation CSRF without needing a token exchange.
function requireFetchHeader(req, res, next) {
  if (req.method !== 'GET' && req.headers['x-requested-with'] !== 'student-hub') {
    return res.status(403).json({ error: 'Request rejected.' });
  }
  next();
}

module.exports = {
  SESSION_COOKIE,
  hashPassword,
  verifyPassword,
  createSession,
  destroySession,
  setSessionCookie,
  clearSessionCookie,
  attachAuth,
  requireRole,
  requireFetchHeader,
};
