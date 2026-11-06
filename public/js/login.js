/**
 * Smile Care - Login & Authentication Client Script
 * Handles role switching, dynamic placeholders, show/hide password, and modals.
 */

document.addEventListener('DOMContentLoaded', () => {
  // DOM Elements
  const roleTabBtns = document.querySelectorAll('.role-tab-btn');
  const roleInput = document.getElementById('selectedRole');
  const identifierLabel = document.getElementById('identifierLabel');
  const identifierInput = document.getElementById('identifierInput');
  const roleHintText = document.getElementById('roleHintText');
  const passwordInput = document.getElementById('passwordInput');
  const passwordToggleBtn = document.getElementById('passwordToggleBtn');
  const eyeIcon = document.getElementById('eyeIcon');
  const loginForm = document.getElementById('loginForm');
  const loginAlert = document.getElementById('loginAlert');
  const loginSubmitBtn = document.getElementById('loginSubmitBtn');

  // Role Configuration Dictionary
  const roleConfig = {
    admin: {
      label: 'Administrator Username or Email',
      placeholder: 'admin@smilecare.com',
      hint: 'Administrator Portal: Complete clinic control, doctors, patients, billing, and system settings.'
    },
    doctor: {
      label: 'Doctor Username or Email',
      placeholder: 'doctor@smilecare.com',
      hint: 'Doctor Portal: Assigned patient charts, clinical notes, prescriptions, and duty schedule.'
    },
    patient: {
      label: 'Patient ID, Username, or Email',
      placeholder: 'PT-1001 or patient@smilecare.com',
      hint: 'Patient Portal: View personal health records, upcoming appointments, prescriptions, and bills.'
    }
  };

  // 1. Role Tab Switching Handler
  roleTabBtns.forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const targetRole = btn.getAttribute('data-role');
      if (!targetRole || !roleConfig[targetRole]) return;

      // Update Tab Visuals
      roleTabBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');

      // Update Form State
      roleInput.value = targetRole;
      identifierLabel.textContent = roleConfig[targetRole].label;
      identifierInput.placeholder = roleConfig[targetRole].placeholder;
      roleHintText.textContent = roleConfig[targetRole].hint;

      // Clear any prior alert
      hideAlert();
      identifierInput.focus();
    });
  });

  // 2. Show / Hide Password Toggle
  if (passwordToggleBtn && passwordInput) {
    passwordToggleBtn.addEventListener('click', (e) => {
      e.preventDefault();
      const isPassword = passwordInput.type === 'password';
      passwordInput.type = isPassword ? 'text' : 'password';

      // Toggle Eye SVG Icon
      if (isPassword) {
        eyeIcon.innerHTML = `
          <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path>
          <line x1="1" y1="1" x2="23" y2="23"></line>
        `;
        passwordToggleBtn.setAttribute('title', 'Hide password');
      } else {
        eyeIcon.innerHTML = `
          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
          <circle cx="12" cy="12" r="3"></circle>
        `;
        passwordToggleBtn.setAttribute('title', 'Show password');
      }
    });
  }

  // 3. Login Submission via AJAX
  if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      hideAlert();

      const role = roleInput.value.trim();
      const identifier = identifierInput.value.trim();
      const password = passwordInput.value;

      // Client-Side Validation
      if (!identifier) {
        showAlert('Please enter your username, email, or Patient ID.', 'danger');
        identifierInput.focus();
        return;
      }
      if (!password) {
        showAlert('Please enter your password.', 'danger');
        passwordInput.focus();
        return;
      }

      // Button Loading State
      loginSubmitBtn.disabled = true;
      const originalBtnHTML = loginSubmitBtn.innerHTML;
      loginSubmitBtn.innerHTML = `
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
             style="animation: spin 1s linear infinite; display:inline-block;">
          <circle cx="12" cy="12" r="10" stroke-opacity="0.25"></circle>
          <path d="M12 2a10 10 0 0 1 10 10"></path>
        </svg>
        Signing in...
      `;

      try {
        const response = await fetch('/api/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ role, identifier, password })
        });

        const data = await response.json();

        if (response.ok && data.success) {
          showAlert('Login successful! Redirecting...', 'success');
          setTimeout(() => {
            window.location.href = data.redirectUrl || `/${role}/dashboard`;
          }, 400);
        } else {
          showAlert(data.message || 'Authentication failed. Please verify your credentials.', 'danger');
          loginSubmitBtn.disabled = false;
          loginSubmitBtn.innerHTML = originalBtnHTML;
        }
      } catch (err) {
        showAlert('Connection error. Please ensure the server is running.', 'danger');
        loginSubmitBtn.disabled = false;
        loginSubmitBtn.innerHTML = originalBtnHTML;
      }
    });
  }

  // 4. Modals (Forgot Password & Patient Registration)
  setupModal('forgotPasswordLink', 'forgotPasswordModal', 'closeForgotModal');
  setupModal('registerPatientLink', 'registerPatientModal', 'closeRegisterModal');

  // Forgot Password Form Submit
  const forgotForm = document.getElementById('forgotPasswordForm');
  if (forgotForm) {
    forgotForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const idVal = document.getElementById('forgotIdentifier').value.trim();
      const alertBox = document.getElementById('forgotAlert');
      const role = roleInput.value;
      if (!idVal) return;

      try {
        const response = await fetch('/api/forgot-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifier: idVal, role })
        });
        const data = await response.json();

        if (response.ok && data.success) {
          alertBox.className = 'alert alert-success';
          alertBox.innerHTML = `
            ${data.message}<br>
            <a href="/reset-password?token=${data.resetToken}" class="btn btn-secondary btn-sm mt-2" style="display:inline-block;">
              Proceed to Reset Password &rarr;
            </a>
          `;
          alertBox.style.display = 'block';
        } else {
          alertBox.className = 'alert alert-danger';
          alertBox.textContent = data.message || 'Unable to process reset request.';
          alertBox.style.display = 'block';
        }
      } catch (err) {
        alertBox.className = 'alert alert-danger';
        alertBox.textContent = 'Connection error. Please try again.';
        alertBox.style.display = 'block';
      }
    });
  }

  // Patient Registration Form Submit
  const regForm = document.getElementById('patientRegisterForm');
  if (regForm) {
    regForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const alertBox = document.getElementById('registerAlert');
      const fullName = document.getElementById('regFullName').value.trim();
      const email = document.getElementById('regEmail').value.trim();
      const phone = document.getElementById('regPhone').value.trim();
      const gender = document.getElementById('regGender') ? document.getElementById('regGender').value : 'Other';
      const dob = document.getElementById('regDob') ? document.getElementById('regDob').value : '';
      const bloodGroup = document.getElementById('regBloodGroup') ? document.getElementById('regBloodGroup').value : '';
      const medicalHistory = document.getElementById('regMedicalHistory') ? document.getElementById('regMedicalHistory').value.trim() : '';
      const password = document.getElementById('regPassword').value;

      if (!fullName || !email || !password) {
        alertBox.className = 'alert alert-danger';
        alertBox.textContent = 'Please fill in all required fields.';
        alertBox.style.display = 'block';
        return;
      }

      if (password.length < 8) {
        alertBox.className = 'alert alert-danger';
        alertBox.textContent = 'Password must be at least 8 characters long.';
        alertBox.style.display = 'block';
        return;
      }

      try {
        const response = await fetch('/api/register-patient', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fullName, email, phone, gender, dob, bloodGroup, medicalHistory, password })
        });
        const data = await response.json();

        if (response.ok && data.success) {
          alertBox.className = 'alert alert-success';
          alertBox.innerHTML = `
            <strong>Registration Successful!</strong><br>
            Your unique Patient ID is: <strong style="color:var(--color-lavender); font-size:1.1rem;">${data.patientId}</strong><br>
            <span class="text-muted" style="font-size:0.85rem;">Use this ID or your email to sign in under the Patient tab.</span>
          `;
          alertBox.style.display = 'block';
          regForm.reset();

          // Auto-select Patient Tab on the main form
          const patientTabBtn = document.querySelector('.role-tab-btn[data-role="patient"]');
          if (patientTabBtn) patientTabBtn.click();
          identifierInput.value = data.patientId;
        } else {
          alertBox.className = 'alert alert-danger';
          alertBox.textContent = data.message || 'Registration failed.';
          alertBox.style.display = 'block';
        }
      } catch (err) {
        alertBox.className = 'alert alert-danger';
        alertBox.textContent = 'Unable to connect to server.';
        alertBox.style.display = 'block';
      }
    });
  }

  // ── Helper Functions ───────────────────────────────────────────────────────

  function showAlert(msg, type) {
    if (!loginAlert) return;
    loginAlert.className = `alert alert-${type}`;
    loginAlert.textContent = msg;
    loginAlert.style.display = 'flex';
  }

  function hideAlert() {
    if (!loginAlert) return;
    loginAlert.style.display = 'none';
  }

  function setupModal(triggerId, modalId, closeId) {
    const trigger = document.getElementById(triggerId);
    const modal = document.getElementById(modalId);
    const closeBtn = document.getElementById(closeId);

    if (trigger && modal) {
      trigger.addEventListener('click', (e) => {
        e.preventDefault();
        modal.classList.add('active');
      });
    }

    if (closeBtn && modal) {
      closeBtn.addEventListener('click', () => {
        modal.classList.remove('active');
      });
    }

    if (modal) {
      modal.addEventListener('click', (e) => {
        if (e.target === modal) modal.classList.remove('active');
      });
    }
  }
});
