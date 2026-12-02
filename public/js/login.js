const tabStudent = document.getElementById('tabStudent');
const tabTeacher = document.getElementById('tabTeacher');
const studentForm = document.getElementById('studentForm');
const teacherForm = document.getElementById('teacherForm');
const alertBox = document.getElementById('loginAlert');

function showTab(role) {
  const isStudent = role === 'student';
  tabStudent.classList.toggle('active', isStudent);
  tabTeacher.classList.toggle('active', !isStudent);
  studentForm.classList.toggle('active', isStudent);
  teacherForm.classList.toggle('active', !isStudent);
  alertBox.hidden = true;
}
tabStudent.addEventListener('click', () => showTab('student'));
tabTeacher.addEventListener('click', () => showTab('teacher'));

function showError(message) {
  alertBox.textContent = message;
  alertBox.hidden = false;
}

studentForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  alertBox.hidden = true;
  const studentId = document.getElementById('studentId').value.trim();
  const password = document.getElementById('studentPassword').value;
  try {
    await api('/api/auth/student/login', { method: 'POST', body: { studentId, password } });
    window.location.href = '/student';
  } catch (err) {
    showError(err.message);
  }
});

teacherForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  alertBox.hidden = true;
  const username = document.getElementById('teacherUsername').value.trim();
  const password = document.getElementById('teacherPassword').value;
  try {
    await api('/api/auth/teacher/login', { method: 'POST', body: { username, password } });
    window.location.href = '/teacher';
  } catch (err) {
    showError(err.message);
  }
});

// Demo mode: one-click sign-in buttons for visitors without an account.
async function demoLogin(role) {
  alertBox.hidden = true;
  try {
    await api('/api/auth/demo-login', { method: 'POST', body: { role } });
    window.location.href = role === 'student' ? '/student' : '/teacher';
  } catch (err) {
    showError(err.message);
  }
}
document.getElementById('demoStudent').addEventListener('click', () => demoLogin('student'));
document.getElementById('demoTeacher').addEventListener('click', () => demoLogin('teacher'));
(async () => {
  try {
    const demo = await api('/api/auth/demo');
    if (demo && demo.enabled) document.getElementById('demoBox').hidden = false;
  } catch { /* demo mode unavailable — keep the box hidden */ }
})();

// If already logged in, skip straight to the right dashboard.
(async () => {
  try {
    const me = await api('/api/auth/me');
    window.location.href = me.role === 'student' ? '/student' : '/teacher';
  } catch { /* not logged in — stay on login page */ }
})();
