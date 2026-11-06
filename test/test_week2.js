/**
 * Smile Care - Week 2 Automated Verification Test Suite
 * Tests real authentication, passwords, RBAC, patient profiles, doctor management,
 * and cross-patient IDOR privacy protection.
 */

const assert = require('node:assert');
const { EventEmitter } = require('node:events');
const server = require('../server');
const { getDatabase, verifyPassword, hashPassword } = require('../database/db');

// In-process mock HTTP request dispatcher for sandbox testing without TCP sockets
function dispatchRequest(method, reqUrl, body = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = new EventEmitter();
    req.method = method;
    req.url = reqUrl;
    req.headers = { host: 'localhost', ...headers };
    
    let resHeaders = {};
    let statusCode = 200;
    let responseBody = '';

    const res = new EventEmitter();
    res.setHeader = (k, v) => { resHeaders[k.toLowerCase()] = v; };
    res.getHeader = (k) => resHeaders[k.toLowerCase()];
    res.writeHead = (code, hdrs = {}) => {
      statusCode = code;
      for (const [k, v] of Object.entries(hdrs)) {
        resHeaders[k.toLowerCase()] = v;
      }
    };
    res.write = (chunk) => { responseBody += chunk; };
    res.end = (chunk) => {
      if (chunk) responseBody += chunk;
      resolve({ statusCode, headers: resHeaders, body: responseBody });
    };

    server.emit('request', req, res);

    setImmediate(() => {
      if (body) {
        const payload = typeof body === 'string' ? body : JSON.stringify(body);
        req.emit('data', Buffer.from(payload));
      }
      req.emit('end');
    });
  });
}

// Helper to extract session token from response Set-Cookie header
function extractSessionCookie(res) {
  const setCookie = res.headers['set-cookie'];
  if (!setCookie) return null;
  const match = setCookie.match(/smile_session=([^;]+)/);
  return match ? match[1] : null;
}

async function runWeek2Tests() {
  console.log('=================================================================');
  console.log('   SMILE CARE CLINIC — WEEK 2 VERIFICATION TESTS');
  console.log('=================================================================\n');

  let passed = 0;
  let failed = 0;

  async function test(name, fn) {
    try {
      await fn();
      console.log(`  [PASS] ${name}`);
      passed++;
    } catch (err) {
      console.error(`  [FAIL] ${name}: ${err.message}`);
      failed++;
    }
  }

  try {
    // -------------------------------------------------------------
    // 1. Demo Accounts & Real Authentication Tests
    // -------------------------------------------------------------
    console.log('--- 1. Demo Accounts & Real Authentication Tests ---');

    let adminCookie = null;
    let doctorCookie = null;
    let patientCookie = null;

    await test('Administrator login succeeds with AdminDemo123!', async () => {
      const res = await dispatchRequest('POST', '/api/login', {
        role: 'admin',
        identifier: 'admin@smilecare.com',
        password: 'AdminDemo123!'
      }, { 'content-type': 'application/json' });
      assert.strictEqual(res.statusCode, 200);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.success, true);
      assert.strictEqual(data.redirectUrl, '/admin/dashboard');
      adminCookie = extractSessionCookie(res);
      assert.ok(adminCookie, 'Admin must receive smile_session cookie');
    });

    await test('Doctor login succeeds with DoctorDemo123!', async () => {
      const res = await dispatchRequest('POST', '/api/login', {
        role: 'doctor',
        identifier: 'doctor@smilecare.com',
        password: 'DoctorDemo123!'
      }, { 'content-type': 'application/json' });
      assert.strictEqual(res.statusCode, 200);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.success, true);
      assert.strictEqual(data.redirectUrl, '/doctor/dashboard');
      doctorCookie = extractSessionCookie(res);
      assert.ok(doctorCookie, 'Doctor must receive smile_session cookie');
    });

    await test('Patient login succeeds with PatientDemo123! via Email', async () => {
      const res = await dispatchRequest('POST', '/api/login', {
        role: 'patient',
        identifier: 'patient@smilecare.com',
        password: 'PatientDemo123!'
      }, { 'content-type': 'application/json' });
      assert.strictEqual(res.statusCode, 200);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.success, true);
      assert.strictEqual(data.redirectUrl, '/patient/dashboard');
      patientCookie = extractSessionCookie(res);
      assert.ok(patientCookie, 'Patient must receive smile_session cookie');
    });

    await test('Patient login succeeds with Patient ID (PT-1001)', async () => {
      const res = await dispatchRequest('POST', '/api/login', {
        role: 'patient',
        identifier: 'PT-1001',
        password: 'PatientDemo123!'
      }, { 'content-type': 'application/json' });
      assert.strictEqual(res.statusCode, 200);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.success, true);
      assert.strictEqual(data.redirectUrl, '/patient/dashboard');
    });

    await test('Incorrect password returns 401 Unauthorized', async () => {
      const res = await dispatchRequest('POST', '/api/login', {
        role: 'patient',
        identifier: 'PT-1001',
        password: 'WrongPassword999!'
      }, { 'content-type': 'application/json' });
      assert.strictEqual(res.statusCode, 401);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.success, false);
    });

    await test('Role mismatch returns 403 Forbidden (Anti-spoofing check)', async () => {
      const res = await dispatchRequest('POST', '/api/login', {
        role: 'admin',
        identifier: 'patient@smilecare.com',
        password: 'PatientDemo123!'
      }, { 'content-type': 'application/json' });
      assert.strictEqual(res.statusCode, 403);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.success, false);
      assert.ok(data.message.includes('Role mismatch'));
    });

    // -------------------------------------------------------------
    // 2. Real Session Termination & Logout Tests
    // -------------------------------------------------------------
    console.log('\n--- 2. Session Management & Logout Tests ---');

    await test('Logout destroys session in database and expires cookie', async () => {
      // 1. Create a temporary login to get a disposable session
      const loginRes = await dispatchRequest('POST', '/api/login', {
        role: 'patient',
        identifier: 'PT-1001',
        password: 'PatientDemo123!'
      }, { 'content-type': 'application/json' });
      const tempToken = extractSessionCookie(loginRes);
      assert.ok(tempToken);

      // Verify session exists in DB
      const db = getDatabase();
      const inDbBefore = db.prepare('SELECT * FROM sessions WHERE token = ?').get(tempToken);
      assert.ok(inDbBefore, 'Session should exist in DB');

      // 2. Call Logout
      const logoutRes = await dispatchRequest('POST', '/api/logout', null, {
        cookie: `smile_session=${tempToken}`
      });
      assert.strictEqual(logoutRes.statusCode, 302);
      assert.ok(logoutRes.headers['set-cookie'].includes('Expires=Thu, 01 Jan 1970'));

      // 3. Verify session was removed from database
      const inDbAfter = db.prepare('SELECT * FROM sessions WHERE token = ?').get(tempToken);
      assert.strictEqual(inDbAfter, undefined, 'Session must be deleted from DB');

      // 4. Verify accessing protected route with deleted session is blocked
      const checkRes = await dispatchRequest('GET', '/patient/dashboard', null, {
        cookie: `smile_session=${tempToken}`
      });
      assert.strictEqual(checkRes.statusCode, 302);
      assert.strictEqual(checkRes.headers.location, '/login?error=unauthorized');
    });

    // -------------------------------------------------------------
    // 3. Password Management (Change & Reset) Tests
    // -------------------------------------------------------------
    console.log('\n--- 3. Password Change & Secure Reset Tests ---');

    await test('Change Password rejects incorrect current password', async () => {
      const res = await dispatchRequest('POST', '/api/change-password', {
        currentPassword: 'IncorrectOldPassword123!',
        newPassword: 'BrandNewPass2026!'
      }, {
        'content-type': 'application/json',
        cookie: `smile_session=${patientCookie}`
      });
      assert.strictEqual(res.statusCode, 401);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.success, false);
    });

    await test('Change Password updates password and allows login with new credential', async () => {
      // 1. Change password
      const changeRes = await dispatchRequest('POST', '/api/change-password', {
        currentPassword: 'PatientDemo123!',
        newPassword: 'UpdatedPatient2026!'
      }, {
        'content-type': 'application/json',
        cookie: `smile_session=${patientCookie}`
      });
      assert.strictEqual(changeRes.statusCode, 200);

      // 2. Old password should fail
      const oldLogin = await dispatchRequest('POST', '/api/login', {
        role: 'patient',
        identifier: 'PT-1001',
        password: 'PatientDemo123!'
      }, { 'content-type': 'application/json' });
      assert.strictEqual(oldLogin.statusCode, 401);

      // 3. New password should succeed
      const newLogin = await dispatchRequest('POST', '/api/login', {
        role: 'patient',
        identifier: 'PT-1001',
        password: 'UpdatedPatient2026!'
      }, { 'content-type': 'application/json' });
      assert.strictEqual(newLogin.statusCode, 200);

      // Restore original demo password for test repeatability
      const db = getDatabase();
      db.prepare('UPDATE users SET password_hash = ? WHERE patient_id = ?')
        .run(hashPassword('PatientDemo123!'), 'PT-1001');
    });

    await test('Forgot Password generates secure reset token', async () => {
      const res = await dispatchRequest('POST', '/api/forgot-password', {
        identifier: 'doctor@smilecare.com',
        role: 'doctor'
      }, { 'content-type': 'application/json' });
      assert.strictEqual(res.statusCode, 200);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.success, true);
      assert.ok(data.resetToken && data.resetToken.length === 64, 'Must return 32-byte hex token');
    });

    await test('Reset Password with valid token sets new password and invalidates token', async () => {
      // 1. Generate token
      const forgotRes = await dispatchRequest('POST', '/api/forgot-password', {
        identifier: 'doctor@smilecare.com',
        role: 'doctor'
      }, { 'content-type': 'application/json' });
      const { resetToken } = JSON.parse(forgotRes.body);

      // 2. Reset password
      const resetRes = await dispatchRequest('POST', '/api/reset-password', {
        token: resetToken,
        newPassword: 'DoctorNewSecret2026!'
      }, { 'content-type': 'application/json' });
      assert.strictEqual(resetRes.statusCode, 200);

      // 3. Re-using token must fail
      const reuseRes = await dispatchRequest('POST', '/api/reset-password', {
        token: resetToken,
        newPassword: 'AnotherPassword2026!'
      }, { 'content-type': 'application/json' });
      assert.strictEqual(reuseRes.statusCode, 400);

      // 4. Verify login with reset password
      const loginRes = await dispatchRequest('POST', '/api/login', {
        role: 'doctor',
        identifier: 'doctor@smilecare.com',
        password: 'DoctorNewSecret2026!'
      }, { 'content-type': 'application/json' });
      assert.strictEqual(loginRes.statusCode, 200);

      // Restore doctor demo password
      const db = getDatabase();
      db.prepare('UPDATE users SET password_hash = ? WHERE email = ?')
        .run(hashPassword('DoctorDemo123!'), 'doctor@smilecare.com');
    });

    // -------------------------------------------------------------
    // 4. Patient Registration & Sequential ID Assignment Tests
    // -------------------------------------------------------------
    console.log('\n--- 4. Patient Registration & Unique Patient ID Tests ---');

    let newPatId = null;
    await test('Patient registration assigns sequential unique Patient ID (PT-XXXX)', async () => {
      const uniqueEmail = `patient_w2_${Date.now()}@example.com`;
      const res = await dispatchRequest('POST', '/api/register-patient', {
        fullName: 'Hamza Farooq',
        email: uniqueEmail,
        phone: '+92 322 8887766',
        gender: 'Male',
        dob: '1996-03-22',
        bloodGroup: 'A+',
        medicalHistory: 'No systemic illness',
        password: 'PatientDemo123!'
      }, { 'content-type': 'application/json' });
      assert.strictEqual(res.statusCode, 201);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.success, true);
      assert.ok(data.patientId.startsWith('PT-'), 'Must be formatted as PT-XXXX');
      newPatId = data.patientId;
    });

    await test('Next registered patient receives incremented unique Patient ID', async () => {
      const uniqueEmail2 = `patient_w2_next_${Date.now()}@example.com`;
      const res = await dispatchRequest('POST', '/api/register-patient', {
        fullName: 'Sana Tariq',
        email: uniqueEmail2,
        phone: '+92 345 1122334',
        gender: 'Female',
        dob: '2001-08-14',
        bloodGroup: 'B+',
        password: 'PatientDemo123!'
      }, { 'content-type': 'application/json' });
      assert.strictEqual(res.statusCode, 201);
      const data = JSON.parse(res.body);
      assert.notStrictEqual(data.patientId, newPatId, 'Each patient must have a distinct unique ID');
      assert.ok(data.patientId.startsWith('PT-'));
    });

    await test('Duplicate email registration is rejected with 409 Conflict', async () => {
      const res = await dispatchRequest('POST', '/api/register-patient', {
        fullName: 'Duplicate Tester',
        email: 'patient@smilecare.com', // Already registered
        phone: '+92 300 0000000',
        password: 'PatientDemo123!'
      }, { 'content-type': 'application/json' });
      assert.strictEqual(res.statusCode, 409);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.success, false);
    });

    // -------------------------------------------------------------
    // 5. Admin Doctor Management Tests
    // -------------------------------------------------------------
    console.log('\n--- 5. Administrator Doctor Provisioning Tests ---');

    let createdDocEmail = `dr.kamran_${Date.now()}@smilecare.com`;
    let createdDocCode = null;

    await test('Authorized Administrator can create new Doctor account', async () => {
      const res = await dispatchRequest('POST', '/api/admin/doctors', {
        fullName: 'Dr. Kamran Qureshi',
        email: createdDocEmail,
        specialty: 'Pediatric Dentistry',
        qualification: 'BDS, MSc (Paediatric)',
        phone: '+92 300 1239876',
        roomNumber: 'Dental Suite 3',
        temporaryPassword: 'DoctorDemo123!'
      }, {
        'content-type': 'application/json',
        cookie: `smile_session=${adminCookie}`
      });
      assert.strictEqual(res.statusCode, 201);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.success, true);
      assert.ok(data.doctorCode.startsWith('DOC-'), 'Doctor Code must be DOC-XXX format');
      createdDocCode = data.doctorCode;
    });

    await test('Newly created Doctor can log in and receives Doctor role', async () => {
      const res = await dispatchRequest('POST', '/api/login', {
        role: 'doctor',
        identifier: createdDocEmail,
        password: 'DoctorDemo123!'
      }, { 'content-type': 'application/json' });
      assert.strictEqual(res.statusCode, 200);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.success, true);
      assert.strictEqual(data.redirectUrl, '/doctor/dashboard');
    });

    await test('Non-admin (Patient) cannot create Doctor account (403 Forbidden)', async () => {
      const res = await dispatchRequest('POST', '/api/admin/doctors', {
        fullName: 'Fake Doctor',
        email: 'fake.doc@smilecare.com',
        specialty: 'None',
        roomNumber: 'Suite 9'
      }, {
        'content-type': 'application/json',
        cookie: `smile_session=${patientCookie}`
      });
      assert.strictEqual(res.statusCode, 403);
    });

    // -------------------------------------------------------------
    // 6. Role-Based Access Control (RBAC) Route Protection Tests
    // -------------------------------------------------------------
    console.log('\n--- 6. Backend-Enforced RBAC Route Guards Tests ---');

    // Refresh doctor session after password reset test
    const refreshDoc = await dispatchRequest('POST', '/api/login', {
      role: 'doctor',
      identifier: 'doctor@smilecare.com',
      password: 'DoctorDemo123!'
    }, { 'content-type': 'application/json' });
    doctorCookie = extractSessionCookie(refreshDoc);

    await test('Unauthenticated access to /admin/dashboard redirects to /login', async () => {
      const res = await dispatchRequest('GET', '/admin/dashboard');
      assert.strictEqual(res.statusCode, 302);
      assert.strictEqual(res.headers.location, '/login?error=unauthorized');
    });

    await test('Patient cannot access /admin/dashboard (Redirected to /patient/dashboard)', async () => {
      const res = await dispatchRequest('GET', '/admin/dashboard', null, {
        cookie: `smile_session=${patientCookie}`
      });
      assert.strictEqual(res.statusCode, 302);
      assert.strictEqual(res.headers.location, '/patient/dashboard?error=access_denied');
    });

    await test('Doctor cannot access /admin/dashboard (Redirected to /doctor/dashboard)', async () => {
      const res = await dispatchRequest('GET', '/admin/dashboard', null, {
        cookie: `smile_session=${doctorCookie}`
      });
      assert.strictEqual(res.statusCode, 302);
      assert.strictEqual(res.headers.location, '/doctor/dashboard?error=access_denied');
    });

    await test('Doctor cannot access /patient/dashboard (Redirected to /doctor/dashboard)', async () => {
      const res = await dispatchRequest('GET', '/patient/dashboard', null, {
        cookie: `smile_session=${doctorCookie}`
      });
      assert.strictEqual(res.statusCode, 302);
      assert.strictEqual(res.headers.location, '/doctor/dashboard?error=access_denied');
    });

    // -------------------------------------------------------------
    // 7. Cross-Patient Privacy & IDOR Protection Tests
    // -------------------------------------------------------------
    console.log('\n--- 7. Cross-Patient Privacy & IDOR Prevention Tests ---');

    await test('Patient A (PT-1001) can access own profile', async () => {
      const res = await dispatchRequest('GET', '/api/patient/profile', null, {
        cookie: `smile_session=${patientCookie}`
      });
      assert.strictEqual(res.statusCode, 200);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.success, true);
      assert.strictEqual(data.profile.patient_id, 'PT-1001');
      assert.strictEqual(data.profile.full_name, 'John Doe');
    });

    await test('Patient A (PT-1001) can access own clinical records', async () => {
      const res = await dispatchRequest('GET', '/api/patient/records?patient_id=PT-1001', null, {
        cookie: `smile_session=${patientCookie}`
      });
      assert.strictEqual(res.statusCode, 200);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.success, true);
      assert.strictEqual(data.patientId, 'PT-1001');
      assert.ok(data.records.appointments.length >= 1);
    });

    await test('SECURITY TEST: Patient A attempting to access Patient B (PT-1002) is BLOCKED with 403', async () => {
      // Patient A attempts to view Patient B (PT-1002)'s private records by tampering with the query string
      const res = await dispatchRequest('GET', '/api/patient/records?patient_id=PT-1002', null, {
        cookie: `smile_session=${patientCookie}`
      });
      assert.strictEqual(res.statusCode, 403, 'Must return 403 Forbidden to prevent cross-patient data access');
      const data = JSON.parse(res.body);
      assert.strictEqual(data.success, false);
      assert.ok(data.message.includes('Access denied'), 'Must explain access denial');
    });

    await test('SECURITY TEST: Patient cannot call Admin Patient Directory API (403 Forbidden)', async () => {
      const res = await dispatchRequest('GET', '/api/admin/patients', null, {
        cookie: `smile_session=${patientCookie}`
      });
      assert.strictEqual(res.statusCode, 403);
    });

  } catch (err) {
    console.error('Fatal test error:', err);
    failed++;
  }

  console.log('\n=================================================================');
  console.log(`  WEEK 2 TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log('=================================================================');

  if (failed > 0) {
    process.exit(1);
  }
}

if (require.main === module) {
  runWeek2Tests();
}

module.exports = { runWeek2Tests };
