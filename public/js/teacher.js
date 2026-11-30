let currentApprovingRequestId = null;
let currentResetStudent = null;

(async function init() {
  const me = await requireAuth('teacher');
  if (!me) return;

  document.getElementById('teacherNameLabel').textContent = me.name;
  document.getElementById('teacherUsernameLabel').textContent = '@' + me.username;

  wireLogout('logoutBtn');
  setupChangePasswordModal({ forced: me.mustChangePassword });

  wireNav();
  wireRequests();
  wireAccounts();
  wireAvailability();
  wireSessions();

  await loadRequests();
})();

function wireNav() {
  document.querySelectorAll('.nav-item[data-section]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.nav-item[data-section]').forEach(b => b.classList.toggle('active', b === btn));
      document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
      document.getElementById(`view-${btn.dataset.section}`).classList.add('active');
      const loaders = { requests: loadRequests, accounts: loadStudents, availability: loadAvailability, sessions: loadSessions };
      loaders[btn.dataset.section] && loaders[btn.dataset.section]();
    });
  });
}

function debounce(fn, ms) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

// =====================================================================
// Student Requests + Approve/Decline
// =====================================================================
function wireRequests() {
  document.getElementById('requestStatusFilter').addEventListener('change', loadRequests);

  const approveOverlay = document.getElementById('approveModalOverlay');
  document.getElementById('apCancelBtn').addEventListener('click', () => { approveOverlay.hidden = true; });
  document.getElementById('approveForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const alertBox = document.getElementById('approveAlert');
    alertBox.hidden = true;
    try {
      await api(`/api/teacher/requests/${currentApprovingRequestId}/approve`, {
        method: 'POST',
        body: {
          sessionDate: document.getElementById('apDate').value,
          startTime: document.getElementById('apStart').value,
          endTime: document.getElementById('apEnd').value,
        },
      });
      approveOverlay.hidden = true;
      loadRequests();
    } catch (err) {
      alertBox.textContent = err.message;
      alertBox.hidden = false;
    }
  });
}

async function loadRequests() {
  const el = document.getElementById('requestsList');
  el.innerHTML = '<div class="loading-text">Loading…</div>';
  const status = document.getElementById('requestStatusFilter').value;
  const qs = status ? `?status=${status}` : '';
  const { requests } = await api(`/api/teacher/requests${qs}`);

  if (!requests.length) {
    el.innerHTML = '<div class="empty-row">No requests here.</div>';
    return;
  }

  el.innerHTML = requests.map(r => `
    <div class="request-item">
      <div class="top-row">
        <div><strong>${escapeHtml(r.student_name)}</strong> <span style="color:var(--ink-soft)">(ID: ${escapeHtml(r.student_code)})</span></div>
        <span class="badge ${r.status}">${r.status}</span>
      </div>
      ${r.message ? `<p class="msg">${escapeHtml(r.message)}</p>` : ''}
      <div class="meta">
        ${r.preferred_date ? `Preferred: ${formatDate(r.preferred_date)}${r.preferred_time ? ' · ' + formatTime(r.preferred_time) : ''}` : 'No preferred time specified'}
        ${r.decline_reason ? `<br/>Decline reason: ${escapeHtml(r.decline_reason)}` : ''}
      </div>
      ${r.status === 'pending' ? `
        <div class="actions">
          <button class="btn small" data-approve="${r.id}" data-student="${escapeHtml(r.student_name)}" data-date="${r.preferred_date || ''}" data-time="${r.preferred_time || ''}">Approve</button>
          <button class="btn secondary small" data-decline="${r.id}">Decline</button>
        </div>` : ''}
    </div>
  `).join('');

  el.querySelectorAll('[data-approve]').forEach(btn => {
    btn.addEventListener('click', () => {
      currentApprovingRequestId = btn.dataset.approve;
      document.getElementById('apStudentName').textContent = btn.dataset.student;
      document.getElementById('apDate').value = btn.dataset.date || '';
      document.getElementById('apStart').value = btn.dataset.time || '';
      document.getElementById('apEnd').value = '';
      document.getElementById('approveAlert').hidden = true;
      document.getElementById('approveModalOverlay').hidden = false;
    });
  });
  el.querySelectorAll('[data-decline]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const reason = prompt('Optional: reason for declining (shown to the student)') || '';
      btn.disabled = true;
      try {
        await api(`/api/teacher/requests/${btn.dataset.decline}/decline`, { method: 'POST', body: { reason } });
        loadRequests();
      } catch (err) {
        alert(err.message);
        btn.disabled = false;
      }
    });
  });
}

// =====================================================================
// Student Account Management
// =====================================================================
function wireAccounts() {
  document.getElementById('studentSearchInput').addEventListener('input', debounce(loadStudents, 250));

  const newModal = document.getElementById('newStudentModalOverlay');
  document.getElementById('newStudentBtn').addEventListener('click', () => {
    document.getElementById('newStudentForm').reset();
    document.getElementById('newStudentForm').hidden = false;
    document.getElementById('newStudentResult').hidden = true;
    document.getElementById('newStudentAlert').hidden = true;
    newModal.hidden = false;
  });
  document.getElementById('nsCancelBtn').addEventListener('click', () => { newModal.hidden = true; });
  document.getElementById('nsDoneBtn').addEventListener('click', () => { newModal.hidden = true; loadStudents(); });

  document.getElementById('newStudentForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const alertBox = document.getElementById('newStudentAlert');
    alertBox.hidden = true;
    try {
      const result = await api('/api/teacher/students', {
        method: 'POST',
        body: {
          name: document.getElementById('nsName').value.trim(),
          studentId: document.getElementById('nsStudentId').value.trim(),
          password: document.getElementById('nsPassword').value.trim(),
        },
      });
      document.getElementById('resultStudentId').textContent = result.student.studentId;
      document.getElementById('resultPassword').textContent = result.temporaryPassword;
      document.getElementById('newStudentForm').hidden = true;
      document.getElementById('newStudentResult').hidden = false;
    } catch (err) {
      alertBox.textContent = err.message;
      alertBox.hidden = false;
    }
  });

  const resetModal = document.getElementById('resetPwModalOverlay');
  document.getElementById('rpCancelBtn').addEventListener('click', () => { resetModal.hidden = true; });
  document.getElementById('rpDoneBtn').addEventListener('click', () => { resetModal.hidden = true; loadStudents(); });
  document.getElementById('resetPwForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const alertBox = document.getElementById('resetPwAlert');
    alertBox.hidden = true;
    try {
      const result = await api(`/api/teacher/students/${currentResetStudent.id}/reset-password`, {
        method: 'POST',
        body: { newPassword: document.getElementById('rpNewPassword').value.trim() },
      });
      document.getElementById('rpResultStudentId').textContent = result.student.studentId;
      document.getElementById('rpResultPassword').textContent = result.temporaryPassword;
      document.getElementById('resetPwForm').hidden = true;
      document.getElementById('resetPwResult').hidden = false;
    } catch (err) {
      alertBox.textContent = err.message;
      alertBox.hidden = false;
    }
  });
}

async function loadStudents() {
  const tbody = document.getElementById('studentsTableBody');
  tbody.innerHTML = `<tr><td colspan="6" class="empty-row">Loading…</td></tr>`;
  const search = document.getElementById('studentSearchInput').value.trim();
  const qs = search ? `?search=${encodeURIComponent(search)}` : '';
  const { students } = await api(`/api/teacher/students${qs}`);

  if (!students.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="empty-row">No students found.</td></tr>`;
    return;
  }

  tbody.innerHTML = students.map(s => `
    <tr>
      <td>${escapeHtml(s.student_id)}</td>
      <td>${escapeHtml(s.name)}</td>
      <td><span class="badge ${s.active ? 'active' : 'inactive'}">${s.active ? 'Active' : 'Deactivated'}</span></td>
      <td>${s.must_change_password ? '<span class="badge pending">Temporary</span>' : '<span class="badge approved">Set by student</span>'}</td>
      <td>${new Date(s.created_at + 'Z').toLocaleDateString()}</td>
      <td>
        <button class="btn secondary small" data-reset="${s.id}" data-name="${escapeHtml(s.name)}" data-sid="${escapeHtml(s.student_id)}">Reset Password</button>
        <button class="btn ${s.active ? 'danger' : ''} small" data-toggle="${s.id}" data-active="${s.active}">${s.active ? 'Deactivate' : 'Activate'}</button>
      </td>
    </tr>
  `).join('');

  tbody.querySelectorAll('[data-reset]').forEach(btn => {
    btn.addEventListener('click', () => {
      currentResetStudent = { id: btn.dataset.reset, name: btn.dataset.name, studentId: btn.dataset.sid };
      document.getElementById('rpStudentName').textContent = btn.dataset.name;
      document.getElementById('rpStudentId').textContent = btn.dataset.sid;
      document.getElementById('rpNewPassword').value = '';
      document.getElementById('resetPwForm').hidden = false;
      document.getElementById('resetPwResult').hidden = true;
      document.getElementById('resetPwAlert').hidden = true;
      document.getElementById('resetPwModalOverlay').hidden = false;
    });
  });

  tbody.querySelectorAll('[data-toggle]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const makeActive = btn.dataset.active !== 'true';
      const verb = makeActive ? 'reactivate' : 'deactivate';
      if (!confirm(`Are you sure you want to ${verb} this student's account?`)) return;
      btn.disabled = true;
      try {
        await api(`/api/teacher/students/${btn.dataset.toggle}/active`, { method: 'POST', body: { active: makeActive } });
        loadStudents();
      } catch (err) {
        alert(err.message);
        btn.disabled = false;
      }
    });
  });
}

// =====================================================================
// Manage Availability
// =====================================================================
function wireAvailability() {
  document.getElementById('availabilityForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/api/teacher/availability', {
        method: 'POST',
        body: {
          dayOfWeek: Number(document.getElementById('availDay').value),
          startTime: document.getElementById('availStart').value,
          endTime: document.getElementById('availEnd').value,
        },
      });
      e.target.reset();
      loadAvailability();
    } catch (err) {
      alert(err.message);
    }
  });
}

async function loadAvailability() {
  const el = document.getElementById('availabilityList');
  el.innerHTML = '<div class="loading-text">Loading…</div>';
  const { availability } = await api('/api/teacher/availability');
  if (!availability.length) {
    el.innerHTML = '<div class="empty-row">No availability set yet.</div>';
    return;
  }
  el.innerHTML = availability.map(a => `
    <div class="teacher-card">
      <div>
        <div class="name">${DAY_NAMES[a.day_of_week]}</div>
        <div class="subject">${formatTime(a.start_time)} – ${formatTime(a.end_time)}</div>
      </div>
      <button class="btn secondary small" data-del-avail="${a.id}">Remove</button>
    </div>
  `).join('');
  el.querySelectorAll('[data-del-avail]').forEach(btn => {
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        await api(`/api/teacher/availability/${btn.dataset.delAvail}`, { method: 'DELETE' });
        loadAvailability();
      } catch (err) {
        alert(err.message);
        btn.disabled = false;
      }
    });
  });
}

// =====================================================================
// Scheduled Sessions
// =====================================================================
function wireSessions() { /* no extra wiring beyond load, kept for symmetry */ }

async function loadSessions() {
  const tbody = document.getElementById('sessionsTableBody');
  tbody.innerHTML = `<tr><td colspan="5" class="empty-row">Loading…</td></tr>`;
  const { sessions } = await api('/api/teacher/sessions');
  if (!sessions.length) {
    tbody.innerHTML = `<tr><td colspan="5" class="empty-row">No scheduled sessions yet.</td></tr>`;
    return;
  }
  tbody.innerHTML = sessions.map(s => `
    <tr>
      <td>${escapeHtml(s.student_name)} <span style="color:var(--ink-soft)">(${escapeHtml(s.student_code)})</span></td>
      <td>${formatDate(s.session_date)}</td>
      <td>${formatTime(s.start_time)} – ${formatTime(s.end_time)}</td>
      <td><span class="badge ${s.status === 'scheduled' ? 'approved' : s.status === 'cancelled' ? 'cancelled' : 'active'}">${s.status}</span></td>
      <td>${s.status === 'scheduled' ? `<button class="btn secondary small" data-cancel-session="${s.id}">Cancel</button>` : ''}</td>
    </tr>
  `).join('');
  tbody.querySelectorAll('[data-cancel-session]').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (!confirm('Cancel this scheduled session?')) return;
      btn.disabled = true;
      try {
        await api(`/api/teacher/sessions/${btn.dataset.cancelSession}/cancel`, { method: 'POST' });
        loadSessions();
      } catch (err) {
        alert(err.message);
        btn.disabled = false;
      }
    });
  });
}
