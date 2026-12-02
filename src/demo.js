// Demo mode for competitions / showcases where login details can't be
// handed to visitors. Turn it on with DEMO_MODE=true. On startup it creates
// a demo teacher and a demo student with random passwords nobody needs to
// know; the login page then shows "Try as Student" / "Try as Teacher"
// buttons that sign straight into those accounts.
//
// The demo accounts are protected so one visitor can't lock out the next:
// their passwords can't be changed or reset, and the demo student can't be
// deactivated.

const crypto = require('node:crypto');
const db = require('./db');
const { hashPassword } = require('./auth');

const DEMO_TEACHER_USERNAME = 'demo-teacher';
const DEMO_STUDENT_ID = 'DEMO001';

function isDemoMode() {
  return String(process.env.DEMO_MODE || '').toLowerCase() === 'true';
}

function randomHash() {
  return hashPassword(crypto.randomBytes(24).toString('hex'));
}

function seedDemoAccounts() {
  if (!isDemoMode()) return;

  let teacher = db.prepare('SELECT id FROM teachers WHERE username = ?').get(DEMO_TEACHER_USERNAME);
  if (!teacher) {
    const r = db.prepare(
      'INSERT INTO teachers (username, name, subject, password_hash, must_change_password) VALUES (?, ?, ?, ?, 0)'
    ).run(DEMO_TEACHER_USERNAME, 'Demo Teacher', 'General Studies', randomHash());
    teacher = { id: Number(r.lastInsertRowid) };
  }

  if (!db.prepare('SELECT id FROM students WHERE student_id = ?').get(DEMO_STUDENT_ID)) {
    db.prepare(
      'INSERT INTO students (student_id, name, password_hash, must_change_password, created_by_teacher_id) VALUES (?, ?, ?, 0, ?)'
    ).run(DEMO_STUDENT_ID, 'Demo Student', randomHash(), teacher.id);
  }

  // Give the demo teacher some availability so students have something to see.
  const hasAvailability = db.prepare('SELECT 1 FROM availability WHERE teacher_id = ?').get(teacher.id);
  if (!hasAvailability) {
    const insert = db.prepare('INSERT INTO availability (teacher_id, day_of_week, start_time, end_time) VALUES (?, ?, ?, ?)');
    for (const day of [1, 3, 5]) insert.run(teacher.id, day, '15:00', '17:00');
  }

  console.log('Demo mode is ON: "Try as Student" / "Try as Teacher" buttons are enabled.');
}

function isDemoStudentRow(student) {
  return isDemoMode() && student && student.student_id === DEMO_STUDENT_ID;
}

function isDemoAccount(role, userId) {
  if (!isDemoMode()) return false;
  if (role === 'student') {
    const row = db.prepare('SELECT student_id FROM students WHERE id = ?').get(userId);
    return !!row && row.student_id === DEMO_STUDENT_ID;
  }
  const row = db.prepare('SELECT username FROM teachers WHERE id = ?').get(userId);
  return !!row && row.username === DEMO_TEACHER_USERNAME;
}

function getDemoUser(role) {
  if (role === 'student') {
    return db.prepare('SELECT * FROM students WHERE student_id = ?').get(DEMO_STUDENT_ID);
  }
  if (role === 'teacher') {
    return db.prepare('SELECT * FROM teachers WHERE username = ?').get(DEMO_TEACHER_USERNAME);
  }
  return null;
}

module.exports = { isDemoMode, seedDemoAccounts, isDemoAccount, isDemoStudentRow, getDemoUser };
