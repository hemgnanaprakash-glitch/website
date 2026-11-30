#!/usr/bin/env node
// Creates (or resets) a teacher account from the command line. There is
// intentionally no teacher self-signup page in the app — teacher accounts
// are provisioned by whoever administers the school's deployment.
//
// Usage:
//   node scripts/create-teacher.js --username msmith --name "Ms. Smith" --subject Mathematics
//   node scripts/create-teacher.js --username msmith --password "a specific password"
//
// If --password is omitted, a random temporary password is generated and
// printed once — it is not recoverable afterwards, only resettable by
// running this script again.

const db = require('../src/db');
const { hashPassword } = require('../src/auth');
const { generateTempPassword, isValidPassword, isNonEmptyString } = require('../src/util');

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const key = argv[i].slice(2);
      const value = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
      out[key] = value;
    }
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));

if (!isNonEmptyString(args.username, 100) || !/^[A-Za-z0-9._-]{3,50}$/.test(args.username)) {
  console.error('Usage: node scripts/create-teacher.js --username <username> --name "<Full Name>" [--subject <subject>] [--password <password>]');
  process.exit(1);
}

const name = isNonEmptyString(args.name, 200) ? args.name : args.username;
const subject = typeof args.subject === 'string' ? args.subject : null;
const password = isValidPassword(args.password) ? args.password : generateTempPassword();
const passwordHash = hashPassword(password);

const existing = db.prepare('SELECT id FROM teachers WHERE username = ?').get(args.username);

if (existing) {
  db.prepare(
    `UPDATE teachers SET name = ?, subject = ?, password_hash = ?, must_change_password = 1, active = 1, updated_at = datetime('now') WHERE id = ?`
  ).run(name, subject, passwordHash, existing.id);
  console.log(`Updated existing teacher account "${args.username}" and reset their password.`);
} else {
  db.prepare(
    `INSERT INTO teachers (username, name, subject, password_hash, must_change_password) VALUES (?, ?, ?, ?, 1)`
  ).run(args.username, name, subject, passwordHash);
  console.log(`Created teacher account "${args.username}".`);
}

console.log('--------------------------------------------------');
console.log(`Username:          ${args.username}`);
console.log(`Temporary password: ${password}`);
console.log('--------------------------------------------------');
console.log('Share this password with the teacher through a secure channel.');
console.log('They will be required to change it the first time they log in.');
