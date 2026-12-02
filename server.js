const path = require('node:path');
const express = require('express');
const cookieParser = require('cookie-parser');

const { attachAuth, requireFetchHeader } = require('./src/auth');
const authRoutes = require('./src/routes/auth');
const studentRoutes = require('./src/routes/student');
const teacherRoutes = require('./src/routes/teacher');
const { seedFromEnv } = require('./src/seed');
const { seedDemoAccounts } = require('./src/demo');

seedFromEnv();
seedDemoAccounts();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());
app.use(attachAuth);

// API routes ----------------------------------------------------------
app.use('/api/auth', requireFetchHeader, authRoutes);
app.use('/api/student', requireFetchHeader, studentRoutes);
app.use('/api/teacher', requireFetchHeader, teacherRoutes);

// Static frontend -------------------------------------------------------
app.use(express.static(path.join(__dirname, 'public')));

app.get('/student', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'student.html')));
app.get('/teacher', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'teacher.html')));

// JSON 404 for unmatched API routes, otherwise fall through to index.html
app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found.' }));

// Centralized error handler so a thrown/rejected error never leaks a stack
// trace or internals to the client.
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Student Resource Hub listening on http://localhost:${PORT}`);
});
