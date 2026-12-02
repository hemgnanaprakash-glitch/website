const express = require('express');
const db = require('../db');
const {
  hashPassword, verifyPassword, createSession, destroySession,
  setSessionCookie, clearSessionCookie, SESSION_COOKIE,
} = require('../auth');
const { isLoginLimited, recordFailedLogin, clearLoginAttempts } = require('../rateLimit');
const { isValidPassword } = require('../util');
const { isDemoMode, isDemoAccount, getDemoUser } = require('../demo');

const router = express.Router();

// Demo mode: lets visitors (e.g. competition judges) explore without any
// login details. Disabled unless DEMO_MODE=true.
router.get('/demo', (_req, res) => {
  res.json({ enabled: isDemoMode() });
});

router.post('/demo-login', (req, res) => {
  if (!isDemoMode()) return res.status(404).json({ error: 'Demo mode is not enabled.' });
  const role = req.body && req.body.role;
  if (role !== 'student' && role !== 'teacher') {
    return res.status(400).json({ error: 'Role must be "student" or "teacher".' });
  }
  const user = getDemoUser(role);
  if (!user || !user.active) return res.status(503).json({ error: 'Demo account is unavailable. Please refresh and try again.' });

  const { token } = createSession(role, user.id);
  setSessionCookie(res, token, req);
  res.json({ role, name: user.name, mustChangePassword: false });
});

router.post('/student/login', (req, res) => {
  const { studentId, password } = req.body || {};
  if (typeof studentId !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ error: 'Student ID and password are required.' });
  }
  if (isLoginLimited(req, `student:${studentId}`)) {
    return res.status(429).json({ error: 'Too many attempts. Please try again later, or ask your teacher for help.' });
  }

  const student = db.prepare('SELECT * FROM students WHERE student_id = ?').get(studentId.trim());
  if (!student || !verifyPassword(password, student.password_hash)) {
    recordFailedLogin(req, `student:${studentId}`);
    return res.status(401).json({ error: 'Incorrect Student ID or password.' });
  }
  if (!student.active) {
    return res.status(403).json({ error: 'This account has been deactivated. Please see your teacher.' });
  }

  clearLoginAttempts(req, `student:${studentId}`);
  const { token } = createSession('student', student.id);
  setSessionCookie(res, token, req);
  res.json({
    role: 'student',
    name: student.name,
    studentId: student.student_id,
    mustChangePassword: !!student.must_change_password,
  });
});

router.post('/teacher/login', (req, res) => {
  const { username, password } = req.body || {};
  if (typeof username !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ error: 'Username and password are required.' });
  }
  if (isLoginLimited(req, `teacher:${username}`)) {
    return res.status(429).json({ error: 'Too many attempts. Please try again later.' });
  }

  const teacher = db.prepare('SELECT * FROM teachers WHERE username = ?').get(username.trim());
  if (!teacher || !verifyPassword(password, teacher.password_hash)) {
    recordFailedLogin(req, `teacher:${username}`);
    return res.status(401).json({ error: 'Incorrect username or password.' });
  }
  if (!teacher.active) {
    return res.status(403).json({ error: 'This account has been deactivated.' });
  }

  clearLoginAttempts(req, `teacher:${username}`);
  const { token } = createSession('teacher', teacher.id);
  setSessionCookie(res, token, req);
  res.json({
    role: 'teacher',
    name: teacher.name,
    username: teacher.username,
    mustChangePassword: !!teacher.must_change_password,
  });
});

router.post('/logout', (req, res) => {
  const token = req.cookies ? req.cookies[SESSION_COOKIE] : null;
  destroySession(token);
  clearSessionCookie(res);
  res.json({ ok: true });
});

router.get('/me', (req, res) => {
  if (!req.auth) return res.status(401).json({ error: 'Not logged in.' });
  if (req.auth.role === 'student') {
    const s = db.prepare('SELECT * FROM students WHERE id = ?').get(req.auth.userId);
    if (!s || !s.active) return res.status(401).json({ error: 'Session no longer valid.' });
    return res.json({ role: 'student', name: s.name, studentId: s.student_id, mustChangePassword: !!s.must_change_password });
  }
  const t = db.prepare('SELECT * FROM teachers WHERE id = ?').get(req.auth.userId);
  if (!t || !t.active) return res.status(401).json({ error: 'Session no longer valid.' });
  res.json({ role: 'teacher', name: t.name, username: t.username, mustChangePassword: !!t.must_change_password });
});

// Shared "change my own password" endpoint for both roles — used both for
// a voluntary change and for the forced change-on-first-login flow after a
// teacher resets/generates a temporary password.
router.post('/change-password', (req, res) => {
  if (!req.auth) return res.status(401).json({ error: 'Not logged in.' });
  if (isDemoAccount(req.auth.role, req.auth.userId)) {
    return res.status(403).json({ error: 'Passwords can\'t be changed on demo accounts.' });
  }
  const { currentPassword, newPassword } = req.body || {};
  if (typeof currentPassword !== 'string' || !isValidPassword(newPassword)) {
    return res.status(400).json({ error: 'Current password and a new password (min 8 characters) are required.' });
  }

  const table = req.auth.role === 'student' ? 'students' : 'teachers';
  const user = db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(req.auth.userId);
  if (!user || !verifyPassword(currentPassword, user.password_hash)) {
    return res.status(401).json({ error: 'Current password is incorrect.' });
  }
  if (newPassword === currentPassword) {
    return res.status(400).json({ error: 'New password must be different from your current password.' });
  }

  const newHash = hashPassword(newPassword);
  db.prepare(`UPDATE ${table} SET password_hash = ?, must_change_password = 0, updated_at = datetime('now') WHERE id = ?`)
    .run(newHash, user.id);

  res.json({ ok: true });
});

module.exports = router;
