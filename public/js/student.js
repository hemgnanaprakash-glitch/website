let teachersCache = [];

(async function init() {
  const me = await requireAuth('student');
  if (!me) return;

  document.getElementById('studentNameLabel').textContent = me.name;
  document.getElementById('studentIdLabel').textContent = me.studentId;

  wireLogout('logoutBtn');
  setupChangePasswordModal({ forced: me.mustChangePassword });

  wireNav();
  await loadTeachers();
  await loadMyRequests();

  document.getElementById('requestForm').addEventListener('submit', submitRequest);
  document.getElementById('findSearchInput').addEventListener('input', debounce(onFindSearch, 250));
})();

function wireNav() {
  document.querySelectorAll('.nav-item[data-section]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.nav-item[data-section]').forEach(b => b.classList.toggle('active', b === btn));
      document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
      document.getElementById(`view-${btn.dataset.section}`).classList.add('active');
      if (btn.dataset.section === 'myrequests') loadMyRequests();
    });
  });
}

function debounce(fn, ms) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

async function loadTeachers(search = '') {
  const qs = search ? `?search=${encodeURIComponent(search)}` : '';
  const { teachers } = await api(`/api/student/teachers${qs}`);
  teachersCache = teachers;
  renderTeacherSelect(teachers);
  renderTeacherList(teachers);
}

function renderTeacherSelect(teachers, preselectId) {
  const select = document.getElementById('reqTeacherSelect');
  select.innerHTML = teachers.length
    ? teachers.map(t => `<option value="${t.id}">${escapeHtml(t.name)}${t.subject ? ' — ' + escapeHtml(t.subject) : ''}</option>`).join('')
    : '<option value="">No teachers available</option>';
  if (preselectId) select.value = String(preselectId);
}

function renderTeacherList(teachers) {
  const el = document.getElementById('teacherList');
  if (!teachers.length) {
    el.innerHTML = '<div class="empty-row">No teachers found.</div>';
    return;
  }
  el.innerHTML = teachers.map(t => `
    <div class="teacher-card">
      <div>
        <div class="name">${escapeHtml(t.name)}</div>
        <div class="subject">${t.subject ? escapeHtml(t.subject) : 'General'}</div>
      </div>
      <button class="btn small" data-request-teacher="${t.id}">Request Help</button>
    </div>
  `).join('');
  el.querySelectorAll('[data-request-teacher]').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.requestTeacher;
      document.querySelector('.nav-item[data-section="request"]').click();
      renderTeacherSelect(teachersCache, id);
    });
  });
}

async function onFindSearch(e) {
  await loadTeachers(e.target.value.trim());
}

async function submitRequest(e) {
  e.preventDefault();
  const alertBox = document.getElementById('requestAlert');
  alertBox.hidden = true;
  const teacherId = document.getElementById('reqTeacherSelect').value;
  const message = document.getElementById('reqMessage').value.trim();
  const preferredDate = document.getElementById('reqDate').value;
  const preferredTime = document.getElementById('reqTime').value;

  if (!teacherId) {
    alertBox.className = 'alert error';
    alertBox.textContent = 'Please select a teacher.';
    alertBox.hidden = false;
    return;
  }

  try {
    await api('/api/student/requests', {
      method: 'POST',
      body: { teacherId: Number(teacherId), message, preferredDate, preferredTime },
    });
    alertBox.className = 'alert success';
    alertBox.textContent = 'Your request has been sent!';
    alertBox.hidden = false;
    e.target.reset();
    loadMyRequests();
  } catch (err) {
    alertBox.className = 'alert error';
    alertBox.textContent = err.message;
    alertBox.hidden = false;
  }
}

async function loadMyRequests() {
  const el = document.getElementById('myRequestsList');
  el.innerHTML = '<div class="loading-text">Loading…</div>';
  const { requests } = await api('/api/student/requests');
  if (!requests.length) {
    el.innerHTML = '<div class="empty-row">You haven\'t made any requests yet.</div>';
    return;
  }
  el.innerHTML = requests.map(r => `
    <div class="request-item">
      <div class="top-row">
        <div>
          <strong>${escapeHtml(r.teacher_name)}</strong>${r.teacher_subject ? ' · ' + escapeHtml(r.teacher_subject) : ''}
        </div>
        <span class="badge ${r.status}">${r.status}</span>
      </div>
      ${r.message ? `<p class="msg">${escapeHtml(r.message)}</p>` : ''}
      <div class="meta">
        ${r.status === 'approved' && r.session_date
          ? `Scheduled: ${formatDate(r.session_date)} · ${formatTime(r.session_start)}–${formatTime(r.session_end)}`
          : r.preferred_date ? `Requested for: ${formatDate(r.preferred_date)}${r.preferred_time ? ' · ' + formatTime(r.preferred_time) : ''}` : 'No preferred time specified'}
        ${r.status === 'declined' && r.decline_reason ? `<br/>Reason: ${escapeHtml(r.decline_reason)}` : ''}
      </div>
      ${r.status === 'pending' ? `<div class="actions"><button class="btn secondary small" data-cancel="${r.id}">Cancel Request</button></div>` : ''}
    </div>
  `).join('');

  el.querySelectorAll('[data-cancel]').forEach(btn => {
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        await api(`/api/student/requests/${btn.dataset.cancel}/cancel`, { method: 'POST' });
        loadMyRequests();
      } catch (err) {
        alert(err.message);
        btn.disabled = false;
      }
    });
  });
}
