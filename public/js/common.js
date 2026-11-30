// Shared dashboard plumbing used by both student.js and teacher.js:
// auth-gating, the forced/voluntary change-password modal, and logout.

async function requireAuth(expectedRole) {
  let me;
  try {
    me = await api('/api/auth/me');
  } catch {
    window.location.href = '/';
    return null;
  }
  if (me.role !== expectedRole) {
    // A student session hitting the teacher dashboard (or vice versa) is
    // bounced straight back to login — defense in depth on top of the
    // server-side role check on every API call.
    window.location.href = '/';
    return null;
  }
  return me;
}

function wireLogout(buttonId) {
  document.getElementById(buttonId).addEventListener('click', async () => {
    try { await api('/api/auth/logout', { method: 'POST' }); } catch { /* ignore */ }
    window.location.href = '/';
  });
}

/**
 * Wires the change-password modal. If `forced` is true, the modal opens
 * immediately, has no close/cancel button, and the rest of the dashboard
 * stays covered until the password is changed — matching the
 * "must change temporary password at next login" requirement.
 */
function setupChangePasswordModal({ forced, onChanged }) {
  const overlay = document.getElementById('pwModalOverlay');
  const form = document.getElementById('pwForm');
  const alertBox = document.getElementById('pwAlert');
  const cancelBtn = document.getElementById('pwCancelBtn');
  const title = document.getElementById('pwModalTitle');
  const lead = document.getElementById('pwModalLead');

  function open() {
    overlay.hidden = false;
    alertBox.hidden = true;
    form.reset();
    cancelBtn.hidden = !!forced;
    title.textContent = forced ? 'Set a New Password' : 'Change Password';
    lead.textContent = forced
      ? 'You are using a temporary password. Please choose a new password to continue.'
      : 'Enter your current password and a new password.';
  }
  function close() { if (!forced) overlay.hidden = true; }

  cancelBtn.addEventListener('click', close);
  document.getElementById('openChangePasswordBtn')?.addEventListener('click', open);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    alertBox.hidden = true;
    const currentPassword = document.getElementById('pwCurrent').value;
    const newPassword = document.getElementById('pwNew').value;
    const confirmPassword = document.getElementById('pwConfirm').value;

    if (newPassword.length < 8) {
      alertBox.textContent = 'New password must be at least 8 characters.';
      alertBox.hidden = false;
      return;
    }
    if (newPassword !== confirmPassword) {
      alertBox.textContent = 'New password and confirmation do not match.';
      alertBox.hidden = false;
      return;
    }

    try {
      await api('/api/auth/change-password', { method: 'POST', body: { currentPassword, newPassword } });
      overlay.hidden = true;
      onChanged && onChanged();
    } catch (err) {
      alertBox.textContent = err.message;
      alertBox.hidden = false;
    }
  });

  if (forced) open();
}
