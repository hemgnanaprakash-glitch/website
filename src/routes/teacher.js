const express = require('express');
const db = require('../db');
const { requireRole, hashPassword } = require('../auth');
const { generateTempPassword, generateStudentId, isValidPassword, isNonEmptyString } = require('../util');
const { isDemoStudentRow } = require('../demo');

const router = express.Router();
router.use(requireRole('teacher'));

// ---------------------------------------------------------------------
// Student Requests (incoming requests addressed to this teacher)
// ---------------------------------------------------------------------
router.get('/requests', (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : null;
  const valid = ['pending', 'approved', 'declined', 'cancelled'];
  let rows;
  if (status && valid.includes(status)) {
    rows = db.prepare(
      `SELECT r.*, st.name AS student_name, st.student_id AS student_code
       FROM requests r JOIN students st ON st.id = r.student_id
       WHERE r.teacher_id = ? AND r.status = ?
       ORDER BY r.created_at DESC`
    ).all(req.auth.userId, status);
  } else {
    rows = db.prepare(
      `SELECT r.*, st.name AS student_name, st.student_id AS student_code
       FROM requests r JOIN students st ON st.id = r.student_id
       WHERE r.teacher_id = ?
       ORDER BY r.created_at DESC`
    ).all(req.auth.userId);
  }
  res.json({ requests: rows });
});

router.post('/requests/:id/approve', (req, res) => {
  const id = Number(req.params.id);
  const request = db.prepare('SELECT * FROM requests WHERE id = ? AND teacher_id = ?').get(id, req.auth.userId);
  if (!request) return res.status(404).json({ error: 'Request not found.' });
  if (request.status !== 'pending') return res.status(400).json({ error: 'This request has already been handled.' });

  const { sessionDate, startTime, endTime } = req.body || {};
  const date = isNonEmptyString(sessionDate, 10) ? sessionDate : request.preferred_date;
  const start = isNonEmptyString(startTime, 5) ? startTime : request.preferred_time;
  const end = isNonEmptyString(endTime, 5) ? endTime : null;
  if (!date || !start || !end) {
    return res.status(400).json({ error: 'A session date, start time, and end time are required to approve.' });
  }

  db.prepare(`UPDATE requests SET status = 'approved', updated_at = datetime('now') WHERE id = ?`).run(id);
  const info = db.prepare(
    `INSERT INTO scheduled_sessions (request_id, student_id, teacher_id, session_date, start_time, end_time)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(id, request.student_id, req.auth.userId, date, start, end);

  res.json({ ok: true, sessionId: info.lastInsertRowid });
});

router.post('/requests/:id/decline', (req, res) => {
  const id = Number(req.params.id);
  const request = db.prepare('SELECT * FROM requests WHERE id = ? AND teacher_id = ?').get(id, req.auth.userId);
  if (!request) return res.status(404).json({ error: 'Request not found.' });
  if (request.status !== 'pending') return res.status(400).json({ error: 'This request has already been handled.' });

  const reason = typeof req.body?.reason === 'string' ? req.body.reason.slice(0, 500) : null;
  db.prepare(`UPDATE requests SET status = 'declined', decline_reason = ?, updated_at = datetime('now') WHERE id = ?`)
    .run(reason, id);
  res.json({ ok: true });
});

// ---------------------------------------------------------------------
// Student Account Management
// ---------------------------------------------------------------------
router.get('/students', (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  let rows;
  if (search) {
    rows = db.prepare(
      `SELECT id, student_id, name, active, must_change_password, created_at
       FROM students WHERE name LIKE ? OR student_id LIKE ?
       ORDER BY name ASC`
    ).all(`%${search}%`, `%${search}%`);
  } else {
    rows = db.prepare(
      `SELECT id, student_id, name, active, must_change_password, created_at
       FROM students ORDER BY created_at DESC`
    ).all();
  }
  res.json({ students: rows });
});

router.get('/students/:id', (req, res) => {
  const row = db.prepare(
    `SELECT id, student_id, name, active, must_change_password, created_at, updated_at FROM students WHERE id = ?`
  ).get(Number(req.params.id));
  if (!row) return res.status(404).json({ error: 'Student not found.' });
  res.json({ student: row });
});

router.post('/students', (req, res) => {
  const { name, studentId, password } = req.body || {};
  if (!isNonEmptyString(name, 200)) return res.status(400).json({ error: 'Student name is required.' });

  let finalStudentId = typeof studentId === 'string' && studentId.trim() ? studentId.trim() : null;
  if (finalStudentId) {
    if (!/^[A-Za-z0-9-]{3,20}$/.test(finalStudentId)) {
      return res.status(400).json({ error: 'Student ID may only contain letters, numbers, and hyphens (3-20 characters).' });
    }
    const existing = db.prepare('SELECT 1 FROM students WHERE student_id = ?').get(finalStudentId);
    if (existing) return res.status(409).json({ error: 'That Student ID is already in use.' });
  } else {
    finalStudentId = generateStudentId(db);
  }

  const tempPassword = isValidPassword(password) ? password : generateTempPassword();
  const passwordHash = hashPassword(tempPassword);

  const info = db.prepare(
    `INSERT INTO students (student_id, name, password_hash, must_change_password, created_by_teacher_id)
     VALUES (?, ?, ?, 1, ?)`
  ).run(finalStudentId, name.trim(), passwordHash, req.auth.userId);

  res.status(201).json({
    ok: true,
    student: { id: info.lastInsertRowid, studentId: finalStudentId, name: name.trim() },
    temporaryPassword: tempPassword,
  });
});

router.post('/students/:id/reset-password', (req, res) => {
  const id = Number(req.params.id);
  const student = db.prepare('SELECT * FROM students WHERE id = ?').get(id);
  if (!student) return res.status(404).json({ error: 'Student not found.' });
  if (isDemoStudentRow(student)) return res.status(403).json({ error: 'The demo student\'s password can\'t be reset. Try it on a student you create.' });

  const { newPassword } = req.body || {};
  const tempPassword = isValidPassword(newPassword) ? newPassword : generateTempPassword();
  const passwordHash = hashPassword(tempPassword);

  db.prepare(
    `UPDATE students SET password_hash = ?, must_change_password = 1, updated_at = datetime('now') WHERE id = ?`
  ).run(passwordHash, id);

  res.json({
    ok: true,
    student: { id: student.id, studentId: student.student_id, name: student.name },
    temporaryPassword: tempPassword,
  });
});

router.post('/students/:id/active', (req, res) => {
  const id = Number(req.params.id);
  const { active } = req.body || {};
  if (typeof active !== 'boolean') return res.status(400).json({ error: '"active" must be true or false.' });

  const student = db.prepare('SELECT * FROM students WHERE id = ?').get(id);
  if (!student) return res.status(404).json({ error: 'Student not found.' });
  if (isDemoStudentRow(student) && !active) return res.status(403).json({ error: 'The demo student can\'t be deactivated. Try it on a student you create.' });

  db.prepare(`UPDATE students SET active = ?, updated_at = datetime('now') WHERE id = ?`).run(active ? 1 : 0, id);
  res.json({ ok: true });
});

// ---------------------------------------------------------------------
// Manage Availability
// ---------------------------------------------------------------------
router.get('/availability', (req, res) => {
  const rows = db.prepare(
    `SELECT * FROM availability WHERE teacher_id = ? ORDER BY day_of_week ASC, start_time ASC`
  ).all(req.auth.userId);
  res.json({ availability: rows });
});

router.post('/availability', (req, res) => {
  const { dayOfWeek, startTime, endTime } = req.body || {};
  const day = Number(dayOfWeek);
  if (!Number.isInteger(day) || day < 0 || day > 6) {
    return res.status(400).json({ error: 'dayOfWeek must be 0 (Sunday) through 6 (Saturday).' });
  }
  if (!isNonEmptyString(startTime, 5) || !isNonEmptyString(endTime, 5) || startTime >= endTime) {
    return res.status(400).json({ error: 'A valid start time before end time is required.' });
  }

  const info = db.prepare(
    `INSERT INTO availability (teacher_id, day_of_week, start_time, end_time) VALUES (?, ?, ?, ?)`
  ).run(req.auth.userId, day, startTime, endTime);
  res.status(201).json({ ok: true, id: info.lastInsertRowid });
});

router.delete('/availability/:id', (req, res) => {
  const id = Number(req.params.id);
  const row = db.prepare('SELECT * FROM availability WHERE id = ? AND teacher_id = ?').get(id, req.auth.userId);
  if (!row) return res.status(404).json({ error: 'Availability slot not found.' });
  db.prepare('DELETE FROM availability WHERE id = ?').run(id);
  res.json({ ok: true });
});

// ---------------------------------------------------------------------
// Scheduled Sessions
// ---------------------------------------------------------------------
router.get('/sessions', (req, res) => {
  const rows = db.prepare(
    `SELECT s.*, st.name AS student_name, st.student_id AS student_code
     FROM scheduled_sessions s JOIN students st ON st.id = s.student_id
     WHERE s.teacher_id = ?
     ORDER BY s.session_date ASC, s.start_time ASC`
  ).all(req.auth.userId);
  res.json({ sessions: rows });
});

router.post('/sessions/:id/cancel', (req, res) => {
  const id = Number(req.params.id);
  const row = db.prepare('SELECT * FROM scheduled_sessions WHERE id = ? AND teacher_id = ?').get(id, req.auth.userId);
  if (!row) return res.status(404).json({ error: 'Session not found.' });
  db.prepare(`UPDATE scheduled_sessions SET status = 'cancelled' WHERE id = ?`).run(id);
  res.json({ ok: true });
});

module.exports = router;
