/**
 * Smile Care - Web Application Server
 * Built with native Node.js HTTP & SQLite for zero-dependency portability.
 * Week 2 Implementation: Secure Auth, RBAC, Password Reset, Patient Management, Admin Doctor Management.
 */

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const { getDatabase, initSchema, hashPassword, verifyPassword } = require('./database/db');
const { seedDatabase } = require('./database/seed');
const { 
  parseCookies, 
  getSessionUser, 
  requireAuth, 
  requireRole, 
  enforcePatientOwnership 
} = require('./middleware/auth');

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const VIEWS_DIR = path.join(__dirname, 'views');

// Initialize database schema and development demo data
try {
  console.log('[SMILE CARE] Initializing database...');
  initSchema();
  seedDatabase();
  console.log('[SMILE CARE] Database ready.');
} catch (err) {
  console.error('[SMILE CARE] Database initialization error:', err.message);
}

// MIME types for static assets
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon'
};

// Helper to parse JSON body
function parseJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk.toString();
      if (body.length > 1e6) { // 1MB limit
        req.connection.destroy();
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (err) {
        reject(new Error('Invalid JSON format'));
      }
    });
    req.on('error', reject);
  });
}

// Helper to send JSON response
function sendJson(res, statusCode, data, headers = {}) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    ...headers
  });
  res.end(JSON.stringify(data));
}

// Helper to serve static files
function serveStaticFile(res, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';

  fs.readFile(filePath, (err, content) => {
    if (err) {
      if (err.code === 'ENOENT') {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('404 Not Found');
      } else {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end('500 Server Error');
      }
      return;
    }
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff'
    });
    res.end(content);
  });
}

// Create HTTP Server
const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname;
  const method = req.method;

  // Add baseline security headers
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-XSS-Protection', '1; mode=block');

  try {
    // -------------------------------------------------------------
    // 1. Root & Status Endpoints
    // -------------------------------------------------------------
    if (pathname === '/' && method === 'GET') {
      const user = getSessionUser(req);
      if (user) {
        res.writeHead(302, { Location: `/${user.role}/dashboard` });
      } else {
        res.writeHead(302, { Location: '/login' });
      }
      res.end();
      return;
    }

    if (pathname === '/api/health' && method === 'GET') {
      const db = getDatabase();
      const userCount = db.prepare('SELECT COUNT(*) as count FROM users').get().count;
      sendJson(res, 200, {
        status: 'UP',
        system: 'Smile Care Dental Clinic Management System',
        database: 'Connected (SQLite)',
        registered_users: userCount,
        timestamp: new Date().toISOString()
      });
      return;
    }

    // -------------------------------------------------------------
    // 2. Authentication APIs
    // -------------------------------------------------------------

    // Login Endpoint
    if (pathname === '/api/login' && method === 'POST') {
      const { role, identifier, password } = await parseJsonBody(req);

      if (!role || !identifier || !password) {
        sendJson(res, 400, { success: false, message: 'Role, username/email/ID, and password are required.' });
        return;
      }

      if (!['admin', 'doctor', 'patient'].includes(role)) {
        sendJson(res, 400, { success: false, message: 'Invalid role selection.' });
        return;
      }

      const db = getDatabase();
      // Search user by email, username, or patient_id
      const user = db.prepare(`
        SELECT * FROM users 
        WHERE (email = ? OR username = ? OR patient_id = ?) AND is_active = 1
      `).get(identifier, identifier, identifier);

      if (!user) {
        sendJson(res, 401, { success: false, message: 'Invalid credentials. User account not found.' });
        return;
      }

      // Password verification
      const isPasswordValid = verifyPassword(password, user.password_hash);
      if (!isPasswordValid) {
        sendJson(res, 401, { success: false, message: 'Invalid credentials. Incorrect password.' });
        return;
      }

      // Strict Backend Role Check
      if (user.role !== role) {
        const readableRole = user.role.charAt(0).toUpperCase() + user.role.slice(1);
        sendJson(res, 403, { 
          success: false, 
          message: `Role mismatch: This account is registered as a ${readableRole}. Please select the ${readableRole} tab to sign in.`
        });
        return;
      }

      // Generate Session Token
      const sessionToken = crypto.randomBytes(32).toString('hex');
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

      db.prepare(`
        INSERT INTO sessions (token, user_id, role, expires_at)
        VALUES (?, ?, ?, ?)
      `).run(sessionToken, user.id, user.role, expiresAt);

      // Set HttpOnly Cookie
      const cookieHeader = `smile_session=${sessionToken}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400`;
      
      sendJson(res, 200, {
        success: true,
        message: 'Authentication successful',
        role: user.role,
        redirectUrl: `/${user.role}/dashboard`
      }, { 'Set-Cookie': cookieHeader });
      return;
    }

    // Logout Endpoint
    if ((pathname === '/api/logout' || pathname === '/logout') && (method === 'POST' || method === 'GET')) {
      const cookies = parseCookies(req);
      if (cookies.smile_session) {
        try {
          const db = getDatabase();
          db.prepare('DELETE FROM sessions WHERE token = ?').run(cookies.smile_session);
        } catch (e) { /* ignore */ }
      }
      res.writeHead(302, {
        'Location': '/login?status=logged_out',
        'Set-Cookie': 'smile_session=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly'
      });
      res.end();
      return;
    }

    // Change Password Endpoint (Authenticated)
    if (pathname === '/api/change-password' && method === 'POST') {
      if (!requireAuth(req, res)) return;

      const { currentPassword, newPassword } = await parseJsonBody(req);

      if (!currentPassword || !newPassword) {
        sendJson(res, 400, { success: false, message: 'Current password and new password are required.' });
        return;
      }

      if (newPassword.length < 8) {
        sendJson(res, 400, { success: false, message: 'New password must be at least 8 characters long.' });
        return;
      }

      const db = getDatabase();
      const user = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user.id);
      
      if (!user || !verifyPassword(currentPassword, user.password_hash)) {
        sendJson(res, 401, { success: false, message: 'Current password is incorrect.' });
        return;
      }

      const newHash = hashPassword(newPassword);
      db.prepare('UPDATE users SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(newHash, req.user.id);

      sendJson(res, 200, { success: true, message: 'Password has been updated successfully.' });
      return;
    }

    // Forgot Password Endpoint (Initiate reset token)
    if (pathname === '/api/forgot-password' && method === 'POST') {
      const { identifier, role } = await parseJsonBody(req);

      if (!identifier) {
        sendJson(res, 400, { success: false, message: 'Please provide your username, email, or Patient ID.' });
        return;
      }

      const db = getDatabase();
      const user = db.prepare(`
        SELECT id, role, email FROM users 
        WHERE (email = ? OR username = ? OR patient_id = ?) AND is_active = 1
      `).get(identifier, identifier, identifier);

      if (!user) {
        sendJson(res, 404, { success: false, message: 'No registered account found with that identifier.' });
        return;
      }

      // Generate secure 32-byte recovery token
      const resetToken = crypto.randomBytes(32).toString('hex');
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString(); // 1 hour

      db.prepare(`
        INSERT INTO password_resets (user_id, token, expires_at, used)
        VALUES (?, ?, ?, 0)
      `).run(user.id, resetToken, expiresAt);

      sendJson(res, 200, {
        success: true,
        resetToken: resetToken,
        message: 'Password recovery token generated. You can now reset your password.'
      });
      return;
    }

    // Reset Password Endpoint (Complete password update using token)
    if (pathname === '/api/reset-password' && method === 'POST') {
      const { token, newPassword } = await parseJsonBody(req);

      if (!token || !newPassword) {
        sendJson(res, 400, { success: false, message: 'Reset token and new password are required.' });
        return;
      }

      if (newPassword.length < 8) {
        sendJson(res, 400, { success: false, message: 'Password must be at least 8 characters long.' });
        return;
      }

      const db = getDatabase();
      const resetRecord = db.prepare(`
        SELECT pr.*, u.id as user_id 
        FROM password_resets pr
        JOIN users u ON pr.user_id = u.id
        WHERE pr.token = ? AND pr.used = 0 AND datetime(pr.expires_at) > datetime('now')
      `).get(token);

      if (!resetRecord) {
        sendJson(res, 400, { success: false, message: 'Invalid or expired password reset token.' });
        return;
      }

      const newHash = hashPassword(newPassword);

      // Update password, mark token used, and invalidate past sessions
      db.prepare('UPDATE users SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(newHash, resetRecord.user_id);
      db.prepare('UPDATE password_resets SET used = 1 WHERE id = ?').run(resetRecord.id);
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(resetRecord.user_id);

      sendJson(res, 200, {
        success: true,
        message: 'Password successfully reset. Please log in with your new credentials.'
      });
      return;
    }

    // -------------------------------------------------------------
    // 3. Patient Registration & Profile APIs
    // -------------------------------------------------------------

    // Patient Self-Registration
    if (pathname === '/api/register-patient' && method === 'POST') {
      const { fullName, email, phone, gender, dob, bloodGroup, medicalHistory, password } = await parseJsonBody(req);

      if (!fullName || !email || !password) {
        sendJson(res, 400, { success: false, message: 'Full name, email, and password are required.' });
        return;
      }

      if (password.length < 8) {
        sendJson(res, 400, { success: false, message: 'Password must be at least 8 characters long.' });
        return;
      }

      const db = getDatabase();
      const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
      if (existing) {
        sendJson(res, 409, { success: false, message: 'An account with this email already exists.' });
        return;
      }

      // Generate sequential unique Patient ID: PT-XXXX
      const maxIdResult = db.prepare('SELECT MAX(id) as max_id FROM patients').get();
      const nextNum = (maxIdResult && maxIdResult.max_id ? maxIdResult.max_id : 0) + 1;
      const newPatientId = `PT-${1000 + nextNum}`;
      const passHash = hashPassword(password);

      const userInsert = db.prepare(`
        INSERT INTO users (username, email, patient_id, password_hash, role, is_active)
        VALUES (?, ?, ?, ?, 'patient', 1)
      `).run(email, email, newPatientId, passHash);

      db.prepare(`
        INSERT INTO patients (user_id, patient_id, full_name, dob, gender, phone, email, blood_group, medical_history)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        userInsert.lastInsertRowid, 
        newPatientId, 
        fullName, 
        dob || null, 
        gender || 'Other', 
        phone || '', 
        email, 
        bloodGroup || null, 
        medicalHistory || ''
      );

      sendJson(res, 201, {
        success: true,
        patientId: newPatientId,
        message: `Patient registered successfully. Your Patient ID is ${newPatientId}.`
      });
      return;
    }

    // Get Patient Profile (Self Only)
    if (pathname === '/api/patient/profile' && method === 'GET') {
      if (!requireRole('patient')(req, res)) return;

      const db = getDatabase();
      const profile = db.prepare(`
        SELECT p.*, u.email as account_email, u.created_at as member_since
        FROM patients p
        JOIN users u ON p.user_id = u.id
        WHERE p.user_id = ?
      `).get(req.user.id);

      sendJson(res, 200, { success: true, profile });
      return;
    }

    // Update Patient Profile (Self Only)
    if (pathname === '/api/patient/profile' && method === 'PUT') {
      if (!requireRole('patient')(req, res)) return;

      const { phone, emergencyContact, medicalHistory } = await parseJsonBody(req);
      const db = getDatabase();

      db.prepare(`
        UPDATE patients 
        SET phone = COALESCE(?, phone),
            emergency_contact = COALESCE(?, emergency_contact),
            medical_history = COALESCE(?, medical_history)
        WHERE user_id = ?
      `).run(phone, emergencyContact, medicalHistory, req.user.id);

      sendJson(res, 200, { success: true, message: 'Profile updated successfully.' });
      return;
    }

    // Get Patient Clinical Records (Strict IDOR Protected)
    if (pathname === '/api/patient/records' && method === 'GET') {
      if (!requireAuth(req, res)) return;

      const queryPatientId = parsedUrl.searchParams.get('patient_id') || req.user.patient_id;

      // PRIVACY ENFORCEMENT: A patient can NEVER view records of another patient!
      if (!enforcePatientOwnership(req, queryPatientId)) {
        sendJson(res, 403, { 
          success: false, 
          message: 'Access denied: You cannot view another patient’s private clinical records.' 
        });
        return;
      }

      const db = getDatabase();
      const patient = db.prepare('SELECT id FROM patients WHERE patient_id = ?').get(queryPatientId);
      if (!patient) {
        sendJson(res, 404, { success: false, message: 'Patient records not found.' });
        return;
      }

      const appointments = db.prepare(`
        SELECT a.*, d.full_name as doctor_name, d.specialty as doctor_specialty
        FROM appointments a
        JOIN doctors d ON a.doctor_id = d.id
        WHERE a.patient_id = ?
        ORDER BY a.appointment_date DESC
      `).all(patient.id);

      const dentalRecords = db.prepare(`
        SELECT * FROM dental_records WHERE patient_id = ? ORDER BY record_date DESC
      `).all(patient.id);

      const prescriptions = db.prepare(`
        SELECT pr.*, d.full_name as doctor_name
        FROM prescriptions pr
        JOIN doctors d ON pr.doctor_id = d.id
        WHERE pr.patient_id = ?
        ORDER BY pr.prescription_date DESC
      `).all(patient.id);

      const invoices = db.prepare(`
        SELECT * FROM invoices WHERE patient_id = ? ORDER BY issue_date DESC
      `).all(patient.id);

      sendJson(res, 200, {
        success: true,
        patientId: queryPatientId,
        records: { appointments, dentalRecords, prescriptions, invoices }
      });
      return;
    }

    // -------------------------------------------------------------
    // 4. Administrator Doctor & Patient Management APIs
    // -------------------------------------------------------------

    // Admin: List all Doctors
    if (pathname === '/api/admin/doctors' && method === 'GET') {
      if (!requireRole('admin')(req, res)) return;

      const db = getDatabase();
      const doctors = db.prepare(`
        SELECT d.*, u.email as account_email, u.is_active as account_status
        FROM doctors d
        JOIN users u ON d.user_id = u.id
        ORDER BY d.id ASC
      `).all();

      sendJson(res, 200, { success: true, count: doctors.length, doctors });
      return;
    }

    // Admin: Create new Doctor Account
    if (pathname === '/api/admin/doctors' && method === 'POST') {
      if (!requireRole('admin')(req, res)) return;

      const { 
        fullName, 
        email, 
        specialty, 
        qualification, 
        phone, 
        roomNumber, 
        bio, 
        temporaryPassword 
      } = await parseJsonBody(req);

      if (!fullName || !email || !specialty || !roomNumber) {
        sendJson(res, 400, { success: false, message: 'Full name, email, specialty, and room number are required.' });
        return;
      }

      const db = getDatabase();
      const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
      if (existing) {
        sendJson(res, 409, { success: false, message: 'A user account with this email already exists.' });
        return;
      }

      // Generate sequential doctor code: DOC-XXX
      const maxDoc = db.prepare('SELECT MAX(id) as max_id FROM doctors').get();
      const nextNum = (maxDoc && maxDoc.max_id ? maxDoc.max_id : 0) + 1;
      const doctorCode = `DOC-${100 + nextNum}`;
      const tempPass = temporaryPassword || 'DoctorDemo123!';
      const passHash = hashPassword(tempPass);

      const userInsert = db.prepare(`
        INSERT INTO users (username, email, password_hash, role, is_active)
        VALUES (?, ?, ?, 'doctor', 1)
      `).run(email, email, passHash);

      const docInsert = db.prepare(`
        INSERT INTO doctors (user_id, doctor_code, full_name, specialty, qualification, phone, email, room_number, bio, avatar_url)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '/images/dr-sarah.svg')
      `).run(
        userInsert.lastInsertRowid,
        doctorCode,
        fullName,
        specialty,
        qualification || 'BDS',
        phone || '',
        email,
        roomNumber,
        bio || 'Smile Care Clinical Specialist'
      );

      // Create standard weekly working schedule
      const insertSchedule = db.prepare(`
        INSERT INTO doctor_schedules (doctor_id, day_of_week, start_time, end_time, slot_duration_minutes)
        VALUES (?, ?, '09:00', '17:00', 30)
      `);
      for (let day = 1; day <= 5; day++) {
        insertSchedule.run(docInsert.lastInsertRowid, day);
      }

      sendJson(res, 201, {
        success: true,
        doctorCode,
        username: email,
        temporaryPassword: tempPass,
        message: `Doctor account created successfully for ${fullName} (${doctorCode}).`
      });
      return;
    }

    // Admin: List all Patients
    if (pathname === '/api/admin/patients' && method === 'GET') {
      if (!requireRole('admin')(req, res)) return;

      const db = getDatabase();
      const patients = db.prepare(`
        SELECT p.*, u.email as account_email, u.is_active as account_status,
               (SELECT COUNT(*) FROM appointments a WHERE a.patient_id = p.id) as total_appointments
        FROM patients p
        JOIN users u ON p.user_id = u.id
        ORDER BY p.id ASC
      `).all();

      sendJson(res, 200, { success: true, count: patients.length, patients });
      return;
    }

    // -------------------------------------------------------------
    // 5. Web Page Views (Strict Backend-Guarded)
    // -------------------------------------------------------------

    // Common Login Page
    if (pathname === '/login' && method === 'GET') {
      const user = getSessionUser(req);
      if (user) {
        res.writeHead(302, { Location: `/${user.role}/dashboard` });
        res.end();
        return;
      }
      serveStaticFile(res, path.join(VIEWS_DIR, 'login.html'));
      return;
    }

    // Password Reset Page
    if (pathname === '/reset-password' && method === 'GET') {
      serveStaticFile(res, path.join(VIEWS_DIR, 'reset-password.html'));
      return;
    }

    // Administrator Dashboard (Admin Only)
    if (pathname === '/admin/dashboard' && method === 'GET') {
      if (!requireRole('admin')(req, res)) return;
      serveStaticFile(res, path.join(VIEWS_DIR, 'admin', 'dashboard.html'));
      return;
    }

    // Doctor Dashboard (Doctor Only)
    if (pathname === '/doctor/dashboard' && method === 'GET') {
      if (!requireRole('doctor')(req, res)) return;
      serveStaticFile(res, path.join(VIEWS_DIR, 'doctor', 'dashboard.html'));
      return;
    }

    // Patient Dashboard (Patient Only)
    if (pathname === '/patient/dashboard' && method === 'GET') {
      if (!requireRole('patient')(req, res)) return;
      serveStaticFile(res, path.join(VIEWS_DIR, 'patient', 'dashboard.html'));
      return;
    }

    // -------------------------------------------------------------
    // 6. Static Asset Serving (CSS, JS, Images)
    // -------------------------------------------------------------
    if (pathname.startsWith('/css/') || pathname.startsWith('/js/') || pathname.startsWith('/images/')) {
      const safePath = path.normalize(path.join(PUBLIC_DIR, pathname));
      if (safePath.startsWith(PUBLIC_DIR)) {
        serveStaticFile(res, safePath);
        return;
      }
    }

    // Default 404
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`
      <!DOCTYPE html>
      <html>
        <head><title>404 Not Found — Smile Care</title><link rel="stylesheet" href="/css/style.css"></head>
        <body style="display:flex;align-items:center;justify-content:center;height:100vh;text-align:center;">
          <div class="card" style="max-width:400px;">
            <h2 style="color:var(--color-lavender);">404 Page Not Found</h2>
            <p class="text-muted mt-2">The requested Smile Care page or resource does not exist.</p>
            <a href="/login" class="btn btn-primary mt-3">Return to Login</a>
          </div>
        </body>
      </html>
    `);

  } catch (err) {
    console.error('[SMILE CARE ERROR]', err);
    sendJson(res, 500, { success: false, message: 'Internal server error occurred.' });
  }
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`====================================================`);
    console.log(`  SMILE CARE CLINIC - MANAGEMENT SYSTEM`);
    console.log(`  Server running at: http://localhost:${PORT}`);
    console.log(`  Week 2 RBAC & Auth Engine Active`);
    console.log(`====================================================`);
  });
}

module.exports = server;
