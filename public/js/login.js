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

// If already logged in, skip straight to the right dashboard.
(async () => {
  try {
    const me = await api('/api/auth/me');
    window.location.href = me.role === 'student' ? '/student' : '/teacher';
  } catch { /* not logged in — stay on login page */ }
})();
