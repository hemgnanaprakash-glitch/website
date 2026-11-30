const crypto = require('node:crypto');

// Characters chosen to avoid visually-ambiguous ones (0/O, 1/l/I) since
// students may be copying these off a screen or a slip of paper.
const TEMP_PASSWORD_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
const STUDENT_ID_DIGITS = '0123456789';

function randomString(length, alphabet) {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

/** Generates a readable one-time temporary password, e.g. "kP7mTq9x". */
function generateTempPassword() {
  return randomString(10, TEMP_PASSWORD_CHARS);
}

/** Generates a fresh numeric Student ID like "482913", retrying on collision. */
function generateStudentId(db) {
  const stmt = db.prepare('SELECT 1 FROM students WHERE student_id = ?');
  for (let attempt = 0; attempt < 50; attempt++) {
    const candidate = randomString(6, STUDENT_ID_DIGITS);
    if (!stmt.get(candidate)) return candidate;
  }
  throw new Error('Could not generate a unique Student ID, please try again.');
}

function isValidPassword(pw) {
  return typeof pw === 'string' && pw.length >= 8 && pw.length <= 128;
}

function isNonEmptyString(v, maxLen = 200) {
  return typeof v === 'string' && v.trim().length > 0 && v.length <= maxLen;
}

module.exports = {
  generateTempPassword,
  generateStudentId,
  isValidPassword,
  isNonEmptyString,
};
