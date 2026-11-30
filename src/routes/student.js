const express = require('express');
const db = require('../db');
const { requireRole } = require('../auth');
const { isNonEmptyString } = require('../util');

const router = express.Router();
router.use(requireRole('student'));

// ---- Find a Teacher ----
router.get('/teachers', (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  let rows;
  if (search) {
    rows = db.prepare(
      `SELECT id, name, subject FROM teachers
       WHERE active = 1 AND (name LIKE ? OR subject LIKE ?)
       ORDER BY name ASC`
    ).all(`%${search}%`, `%${search}%`);
  } else {
    rows = db.prepare('SELECT id, name, subject FROM teachers WHERE active = 1 ORDER BY name ASC').all();
  }
  res.json({ teachers: rows });
});

// ---- Request a Teacher ----
router.post('/requests', (req, res) => {
  const { teacherId, message, preferredDate, preferredTime } = req.body || {};
  const tid = Number(teacherId);
  if (!Number.isInteger(tid)) return res.status(400).json({ error: 'A teacher must be selected.' });

  const teacher = db.prepare('SELECT * FROM teachers WHERE id = ? AND active = 1').get(tid);
  if (!teacher) return res.status(404).json({ error: 'That teacher could not be found.' });

  if (message !== undefined && message !== null && typeof message !== 'string') {
    return res.status(400).json({ error: 'Invalid message.' });
  }
  if (message && message.length > 1000) return res.status(400).json({ error: 'Message is too long.' });

  const info = db.prepare(
    `INSERT INTO requests (student_id, teacher_id, message, preferred_date, preferred_time)
     VALUES (?, ?, ?, ?, ?)`
  ).run(
    req.auth.userId,
    tid,
    message || null,
    preferredDate && isNonEmptyString(preferredDate, 10) ? preferredDate : null,
    preferredTime && isNonEmptyString(preferredTime, 5) ? preferredTime : null,
  );

  res.status(201).json({ ok: true, requestId: info.lastInsertRowid });
});

// ---- My Requests ----
router.get('/requests', (req, res) => {
  const rows = db.prepare(
    `SELECT r.id, r.message, r.preferred_date, r.preferred_time, r.status, r.decline_reason, r.created_at,
            t.name AS teacher_name, t.subject AS teacher_subject,
            s.session_date, s.start_time AS session_start, s.end_time AS session_end
     FROM requests r
     JOIN teachers t ON t.id = r.teacher_id
     LEFT JOIN scheduled_sessions s ON s.request_id = r.id
     WHERE r.student_id = ?
     ORDER BY r.created_at DESC`
  ).all(req.auth.userId);
  res.json({ requests: rows });
});

router.post('/requests/:id/cancel', (req, res) => {
  const id = Number(req.params.id);
  const reqRow = db.prepare('SELECT * FROM requests WHERE id = ? AND student_id = ?').get(id, req.auth.userId);
  if (!reqRow) return res.status(404).json({ error: 'Request not found.' });
  if (reqRow.status !== 'pending') return res.status(400).json({ error: 'Only a pending request can be cancelled.' });

  db.prepare(`UPDATE requests SET status = 'cancelled', updated_at = datetime('now') WHERE id = ?`).run(id);
  res.json({ ok: true });
});

module.exports = router;
