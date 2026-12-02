// Startup seeding for free hosts with an ephemeral filesystem (e.g. Render's
// free plan), where data/hub.db is wiped on every restart, redeploy or
// idle spin-down. Accounts are recreated from environment variables so the
// site is always usable for a demo:
//
//   TEACHER_USERNAME, TEACHER_PASSWORD   (required to seed a teacher)
//   TEACHER_NAME, TEACHER_SUBJECT        (optional)
//   DEMO_STUDENT_ID, DEMO_STUDENT_PASSWORD, DEMO_STUDENT_NAME (optional)
//
// Existing accounts are never overwritten. Passwords set here are treated as
// already chosen, so the forced "set a new password" step is skipped.

const db = require('./db');
const { hashPassword } = require('./auth');
const { isValidPassword, isNonEmptyString } = require('./util');

function seedFromEnv() {
  const env = process.env;

  let teacherId = null;
  if (isNonEmptyString(env.TEACHER_USERNAME, 50) && isValidPassword(env.TEACHER_PASSWORD)) {
    const existing = db.prepare('SELECT id FROM teachers WHERE username = ?').get(env.TEACHER_USERNAME);
    if (existing) {
      teacherId = existing.id;
    } else {
      const result = db.prepare(
        'INSERT INTO teachers (username, name, subject, password_hash, must_change_password) VALUES (?, ?, ?, ?, 0)'
      ).run(
        env.TEACHER_USERNAME,
        env.TEACHER_NAME || env.TEACHER_USERNAME,
        env.TEACHER_SUBJECT || null,
        hashPassword(env.TEACHER_PASSWORD)
      );
      teacherId = Number(result.lastInsertRowid);
      console.log(`Seeded teacher account "${env.TEACHER_USERNAME}".`);
    }
  } else if (env.TEACHER_USERNAME || env.TEACHER_PASSWORD) {
    console.warn('TEACHER_USERNAME/TEACHER_PASSWORD set but invalid (password must be 8-128 chars); skipping teacher seed.');
  }

  if (isNonEmptyString(env.DEMO_STUDENT_ID, 50) && isValidPassword(env.DEMO_STUDENT_PASSWORD)) {
    const existing = db.prepare('SELECT id FROM students WHERE student_id = ?').get(env.DEMO_STUDENT_ID);
    if (!existing) {
      db.prepare(
        'INSERT INTO students (student_id, name, password_hash, must_change_password, created_by_teacher_id) VALUES (?, ?, ?, 0, ?)'
      ).run(
        env.DEMO_STUDENT_ID,
        env.DEMO_STUDENT_NAME || 'Demo Student',
        hashPassword(env.DEMO_STUDENT_PASSWORD),
        teacherId
      );
      console.log(`Seeded demo student "${env.DEMO_STUDENT_ID}".`);
    }
  }
}

module.exports = { seedFromEnv };
