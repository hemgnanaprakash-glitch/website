// A minimal in-memory login rate limiter: not a substitute for a real
// WAF/rate-limiting layer in front of a production deployment, but enough
// to blunt naive password-guessing scripts against this single-process app.

const attempts = new Map(); // key -> { count, resetAt }
const WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const MAX_ATTEMPTS = 10;

function keyFor(req, username) {
  return `${req.ip}:${username}`;
}

function isLoginLimited(req, username) {
  const entry = attempts.get(keyFor(req, username));
  if (!entry) return false;
  if (Date.now() > entry.resetAt) {
    attempts.delete(keyFor(req, username));
    return false;
  }
  return entry.count >= MAX_ATTEMPTS;
}

function recordFailedLogin(req, username) {
  const key = keyFor(req, username);
  const entry = attempts.get(key);
  if (!entry || Date.now() > entry.resetAt) {
    attempts.set(key, { count: 1, resetAt: Date.now() + WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function clearLoginAttempts(req, username) {
  attempts.delete(keyFor(req, username));
}

module.exports = { isLoginLimited, recordFailedLogin, clearLoginAttempts };
