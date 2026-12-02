# Student Resource Hub — Login System

A small Node.js/Express app providing separate Student and Teacher login,
teacher-managed student accounts, password resets with forced
temporary-password changes, teacher/student session requests, teacher
availability, and scheduled sessions.

**No email addresses are used anywhere.** Students sign in with a
Student ID + password; teachers sign in with a username + password.

## Design

Clean purple / white / lavender theme throughout (`public/css/style.css`).

## Requirements

- Node.js **22.5+** (uses the built-in `node:sqlite` module — no database
  server or native build step needed).

## Setup

```bash
npm install
```

Create at least one teacher account from the command line (there is no
on-screen teacher signup — teacher accounts are provisioned by whoever
administers the deployment):

```bash
npm run create-teacher -- --username msmith --name "Ms. Smith" --subject Mathematics
```

This prints a one-time temporary password for that teacher — share it with
them securely. They'll be required to set their own password the first
time they log in. Run the same command again for any username to reset
that teacher's password later.

Start the server:

```bash
npm start
```

Then open **http://localhost:3000**.

## Free hosting on Render

1. Push this folder to a GitHub repo (`node_modules/` and `data/*.db` are gitignored).
2. On render.com, sign up free → **New → Web Service** → connect the repo.
3. Settings: Runtime **Node**, Build command `npm install`, Start command
   `npm start`, Instance type **Free**.
4. Under **Environment**, add:
   - `TEACHER_USERNAME` / `TEACHER_PASSWORD` (8+ chars), optionally
     `TEACHER_NAME`, `TEACHER_SUBJECT`
   - optionally `DEMO_STUDENT_ID` / `DEMO_STUDENT_PASSWORD` for judges
   - `DEMO_MODE` = `true` to show **Try as Student** / **Try as Teacher**
     buttons on the login page, so visitors (e.g. competition judges) can
     explore without any login details. The demo accounts' passwords can't
     be changed or reset, and the demo student can't be deactivated, so one
     visitor can't lock out the next.
5. Deploy. Your site is at `https://<name>.onrender.com`.

**Free-plan caveats:** the free filesystem is wiped on every restart, redeploy,
or after 15 minutes idle, so the SQLite database starts empty each time. The
accounts above are recreated automatically on startup (`src/seed.js`), but
anything created in the app (extra students, requests, sessions) is lost.
The first visit after idling takes about a minute to wake up. Open the site
a few minutes before judging, and keep it busy while judges use it.

## How it works

### Login

- `/` — the single login page, with a **Student Login** / **Teacher Login**
  toggle. Students sign in with **Student ID / Username** only — no email
  field exists anywhere in the app. "Forgot password" for students points
  them to their teacher rather than an email reset flow, per spec.
- `/student` and `/teacher` — the two dashboards. Each checks its own
  session role on load and bounces back to `/` if you're not logged in, or
  logged in as the wrong role — so a student session can never reach the
  teacher dashboard, and vice versa (enforced again server-side on every
  API call, not just in the UI).

### Student Account Management (teacher dashboard)

Teachers can create new student accounts (auto-generating a Student ID and
a temporary password, or supplying their own), search students by name or
ID, reset a password (entering one or generating one), and
activate/deactivate accounts. A generated/reset password is shown **once**,
immediately after the action, and is never stored or displayed again — the
students table only ever shows whether a student is on a *temporary*
password or has *set their own*, never the password itself.

### Forced password change

Whenever an account is created or reset, `must_change_password` is set.
The dashboard shows a non-dismissable "Set a New Password" modal the moment
that account logs in, before anything else in the dashboard is usable.

### Requests / Approvals / Sessions

Students use **Find a Teacher** / **Request a Teacher** to send a help
request (with an optional message and preferred date/time) and track it
under **My Requests**. Teachers see incoming requests under **Student
Requests**, and can **Approve** (confirming a date/time, which creates a
row in **Scheduled Sessions**) or **Decline** (with an optional reason sent
back to the student). **Manage Availability** lets a teacher publish a
weekly availability grid (informational for students browsing teachers;
it isn't yet enforced against double-booking — see "Possible extensions"
below).

## Security notes

- Passwords are hashed with Node's built-in `scrypt` (random salt per
  password, constant-time comparison on verify) — plaintext passwords are
  never stored, logged, or displayed, including by teachers resetting a
  student's password (they only ever see a **newly generated** one, once).
- Sessions are opaque random tokens stored server-side (not JWTs), set as
  `httpOnly`, `sameSite=lax` cookies, so they can't be read or forged from
  page JavaScript and are instantly revocable by deleting the row.
- Every state-changing request must carry a custom header the browser only
  attaches to same-origin `fetch()` calls, which blocks basic cross-site
  CSRF without needing a separate token handshake.
- A basic in-memory login rate limiter blunts naive password-guessing
  scripts. It resets if the server restarts and is **not** a substitute for
  a real rate-limiting/WAF layer in front of a production deployment.
- Role is **never** trusted from the client: every `/api/student/*` and
  `/api/teacher/*` route re-checks the caller's session role server-side.

## Project structure

```
server.js                   Express app wiring
src/db.js                   node:sqlite schema (teachers, students, sessions,
                             requests, availability, scheduled_sessions)
src/auth.js                 Password hashing, session cookies, role middleware
src/rateLimit.js             In-memory login attempt limiter
src/util.js                  Temp password / Student ID generators, validation
src/routes/auth.js           /api/auth/* — login, logout, me, change-password
src/routes/student.js        /api/student/* — teachers, requests, cancel
src/routes/teacher.js        /api/teacher/* — requests, accounts, availability, sessions
scripts/create-teacher.js    CLI to create/reset a teacher account
public/                      Static frontend (login page + both dashboards)
data/                        SQLite database file lives here (gitignored)
```

## Possible extensions

- Enforce availability when approving a request (currently advisory only).
- An admin role distinct from "any teacher can manage any student," if a
  school wants finer-grained permissions.
- Pagination for large student/request lists.
- A proper production rate limiter / reverse proxy in front of the app.
