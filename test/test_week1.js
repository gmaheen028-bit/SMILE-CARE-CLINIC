/**
 * Smile Care - Week 1 Automated Verification Test Suite
 * Tests database schema, password hashing, demo accounts, endpoints, and security rules.
 * Uses event-driven request dispatching to test server logic natively inside the sandbox.
 */

const assert = require('node:assert');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const server = require('../server');
const { getDatabase, verifyPassword } = require('../database/db');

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

    // Forward to server's request listener
    server.emit('request', req, res);

    // Stream body if provided
    setImmediate(() => {
      if (body) {
        const payload = typeof body === 'string' ? body : JSON.stringify(body);
        req.emit('data', Buffer.from(payload));
      }
      req.emit('end');
    });
  });
}

async function runTests() {
  console.log('=================================================================');
  console.log('   SMILE CARE CLINIC — WEEK 1 VERIFICATION TESTS');
  console.log('=================================================================\n');

  let passed = 0;
  let failed = 0;

  function test(name, fn) {
    try {
      fn();
      console.log(`  [PASS] ${name}`);
      passed++;
    } catch (err) {
      console.error(`  [FAIL] ${name}: ${err.message}`);
      failed++;
    }
  }

  async function testAsync(name, fn) {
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
    // 1. Database Foundation & Schema Tests
    // -------------------------------------------------------------
    console.log('--- 1. Database Schema & Persistence Tests ---');
    
    test('Database connects and tables are created', () => {
      const db = getDatabase();
      const tables = db.prepare(`SELECT name FROM sqlite_master WHERE type='table'`).all().map(t => t.name);
      const expected = ['users', 'patients', 'doctors', 'doctor_schedules', 'appointments', 'clinical_notes', 'dental_records', 'prescriptions', 'invoices', 'payments', 'sessions'];
      expected.forEach(tbl => {
        assert.ok(tables.includes(tbl), `Table ${tbl} should exist in schema`);
      });
    });

    test('Administrator demo account seeded correctly', () => {
      const db = getDatabase();
      const admin = db.prepare('SELECT * FROM users WHERE email = ?').get('admin@smilecare.com');
      assert.ok(admin, 'Admin account should exist in users table');
      assert.strictEqual(admin.role, 'admin');
      assert.ok(admin.password_hash.includes(':'), 'Password must be hashed with salt');
      assert.ok(verifyPassword('AdminDemo123!', admin.password_hash), 'AdminDemo123! should verify successfully');
    });

    test('Doctor demo account and clinical profile seeded correctly', () => {
      const db = getDatabase();
      const doc = db.prepare('SELECT * FROM users WHERE email = ?').get('doctor@smilecare.com');
      assert.ok(doc, 'Doctor user should exist');
      assert.strictEqual(doc.role, 'doctor');
      assert.ok(verifyPassword('DoctorDemo123!', doc.password_hash), 'DoctorDemo123! should verify successfully');

      const profile = db.prepare('SELECT * FROM doctors WHERE user_id = ?').get(doc.id);
      assert.ok(profile, 'Doctor clinical profile should exist');
      assert.strictEqual(profile.full_name, 'Dr. Sarah Jenkins');
      assert.strictEqual(profile.room_number, 'Dental Suite 1');
    });

    test('Patient demo account and clinical records seeded correctly', () => {
      const db = getDatabase();
      const patientUser = db.prepare('SELECT * FROM users WHERE email = ?').get('patient@smilecare.com');
      assert.ok(patientUser, 'Patient user should exist');
      assert.strictEqual(patientUser.patient_id, 'PT-1001');
      assert.ok(verifyPassword('PatientDemo123!', patientUser.password_hash), 'PatientDemo123! should verify successfully');

      const patient = db.prepare('SELECT * FROM patients WHERE user_id = ?').get(patientUser.id);
      assert.ok(patient, 'Patient profile should exist');
      assert.strictEqual(patient.full_name, 'John Doe');
      assert.strictEqual(patient.patient_id, 'PT-1001');

      // Verify clinical records
      const apts = db.prepare('SELECT * FROM appointments WHERE patient_id = ?').all(patient.id);
      assert.ok(apts.length >= 2, 'Patient should have sample appointments');

      const inv = db.prepare('SELECT * FROM invoices WHERE patient_id = ?').get(patient.id);
      assert.ok(inv, 'Patient should have sample invoice');
      assert.strictEqual(inv.currency, 'PKR', 'Invoice currency must be PKR');
      assert.strictEqual(inv.total_amount, 4500.0, 'Invoice total should match PKR 4,500');
    });

    // -------------------------------------------------------------
    // 2. HTTP View Delivery & Design System Tests
    // -------------------------------------------------------------
    console.log('\n--- 2. HTTP View Delivery & Design System Tests ---');

    await testAsync('Root URL redirects to /login', async () => {
      const res = await dispatchRequest('GET', '/');
      assert.strictEqual(res.statusCode, 302);
      assert.strictEqual(res.headers.location, '/login');
    });

    await testAsync('Health check API returns UP and DB status', async () => {
      const res = await dispatchRequest('GET', '/api/health');
      assert.strictEqual(res.statusCode, 200);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.status, 'UP');
      assert.ok(data.registered_users >= 4);
    });

    await testAsync('Login page renders with Tooth logo and 3 role options', async () => {
      const res = await dispatchRequest('GET', '/login');
      assert.strictEqual(res.statusCode, 200);
      assert.ok(res.body.includes('SMILE CARE') || res.body.includes('Smile Care'));
      assert.ok(res.body.includes('data-role="admin"'), 'Must have Administrator role tab');
      assert.ok(res.body.includes('data-role="doctor"'), 'Must have Doctor role tab');
      assert.ok(res.body.includes('data-role="patient"'), 'Must have Patient role tab');
      assert.ok(res.body.includes('passwordToggleBtn'), 'Must include show/hide password toggle');
      assert.ok(res.body.includes('forgotPasswordLink'), 'Must include forgot password link');
      assert.ok(res.body.includes('registerPatientLink'), 'Must include patient registration link');
    });

    await testAsync('CSS Design System contains exact preserved colors', async () => {
      const res = await dispatchRequest('GET', '/css/style.css');
      assert.strictEqual(res.statusCode, 200);
      assert.ok(res.body.includes('--color-lavender: #7770A8;'), 'Must preserve Lavender #7770A8');
      assert.ok(res.body.includes('--color-mint: #E2F2E9;'), 'Must preserve Mint #E2F2E9');
      assert.ok(res.body.includes('--color-bg-light: #F8F7FC;'), 'Must preserve Light bg #F8F7FC');
      assert.ok(res.body.includes('--color-white: #FFFFFF;'), 'Must preserve White #FFFFFF');
      assert.ok(res.body.includes('--color-text: #34344A;'), 'Must preserve Text #34344A');
    });

    await testAsync('SVG Tooth Logo contains "BIGGER SMILE LINE" tagline', async () => {
      const res = await dispatchRequest('GET', '/images/logo.svg');
      assert.strictEqual(res.statusCode, 200);
      assert.ok(res.body.includes('BIGGER SMILE LINE'), 'Must have tagline');
    });

    // Login helper to get role session for view tests
    async function getSessionCookie(role, identifier, password) {
      const res = await dispatchRequest('POST', '/api/login', { role, identifier, password }, { 'content-type': 'application/json' });
      const setCookie = res.headers['set-cookie'];
      const match = setCookie ? setCookie.match(/smile_session=([^;]+)/) : null;
      return match ? match[1] : null;
    }

    const adminTok = await getSessionCookie('admin', 'admin@smilecare.com', 'AdminDemo123!');
    const docTok = await getSessionCookie('doctor', 'doctor@smilecare.com', 'DoctorDemo123!');
    const patTok = await getSessionCookie('patient', 'patient@smilecare.com', 'PatientDemo123!');

    await testAsync('Administrator Dashboard renders with staff sidebar and metrics', async () => {
      const res = await dispatchRequest('GET', '/admin/dashboard', null, { cookie: `smile_session=${adminTok}` });
      assert.strictEqual(res.statusCode, 200);
      assert.ok(res.body.includes('Clinic Administration Overview'));
      assert.ok(res.body.includes('sidebar'));
      assert.ok(res.body.includes('Registered Patients'));
      assert.ok(res.body.includes('PKR 4,500'));
      assert.ok(res.body.includes('Dr. Sarah Jenkins'));
    });

    await testAsync('Doctor Dashboard renders with assigned appointments', async () => {
      const res = await dispatchRequest('GET', '/doctor/dashboard', null, { cookie: `smile_session=${docTok}` });
      assert.strictEqual(res.statusCode, 200);
      assert.ok(res.body.includes('Attending Doctor Workspace'));
      assert.ok(res.body.includes('My Assigned Patients'));
      assert.ok(res.body.includes('John Doe'));
    });

    await testAsync('Patient Dashboard renders with personal health records', async () => {
      const res = await dispatchRequest('GET', '/patient/dashboard', null, { cookie: `smile_session=${patTok}` });
      assert.strictEqual(res.statusCode, 200);
      assert.ok(res.body.includes('Patient Health Portal'));
      assert.ok(res.body.includes('Welcome back, John Doe'));
      assert.ok(res.body.includes('PT-1001'));
    });

    // -------------------------------------------------------------
    // 3. Authentication & Security Enforcement Tests
    // -------------------------------------------------------------
    console.log('\n--- 3. Authentication & Role Security Tests ---');

    await testAsync('Administrator login succeeds with correct credentials', async () => {
      const res = await dispatchRequest('POST', '/api/login', {
        role: 'admin',
        identifier: 'admin@smilecare.com',
        password: 'AdminDemo123!'
      }, { 'content-type': 'application/json' });
      assert.strictEqual(res.statusCode, 200);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.success, true);
      assert.strictEqual(data.redirectUrl, '/admin/dashboard');
      assert.ok(res.headers['set-cookie'], 'Must issue session cookie');
    });

    await testAsync('Doctor login succeeds with correct credentials', async () => {
      const res = await dispatchRequest('POST', '/api/login', {
        role: 'doctor',
        identifier: 'doctor@smilecare.com',
        password: 'DoctorDemo123!'
      }, { 'content-type': 'application/json' });
      assert.strictEqual(res.statusCode, 200);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.success, true);
      assert.strictEqual(data.redirectUrl, '/doctor/dashboard');
    });

    await testAsync('Patient login succeeds with Patient ID (PT-1001)', async () => {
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

    await testAsync('SECURITY TEST: Role Mismatch is blocked (Admin trying to log in via Patient tab)', async () => {
      const res = await dispatchRequest('POST', '/api/login', {
        role: 'patient',
        identifier: 'admin@smilecare.com',
        password: 'AdminDemo123!'
      }, { 'content-type': 'application/json' });
      assert.strictEqual(res.statusCode, 403, 'Must return 403 Forbidden on role mismatch');
      const data = JSON.parse(res.body);
      assert.strictEqual(data.success, false);
      assert.ok(data.message.includes('Role mismatch'));
    });

    await testAsync('SECURITY TEST: Incorrect password is rejected', async () => {
      const res = await dispatchRequest('POST', '/api/login', {
        role: 'admin',
        identifier: 'admin@smilecare.com',
        password: 'WrongPassword999!'
      }, { 'content-type': 'application/json' });
      assert.strictEqual(res.statusCode, 401, 'Must return 401 Unauthorized');
      const data = JSON.parse(res.body);
      assert.strictEqual(data.success, false);
    });

    await testAsync('Patient self-registration creates account and assigns Patient ID', async () => {
      const uniqueEmail = `patient_reg_${Date.now()}@test.com`;
      const res = await dispatchRequest('POST', '/api/register-patient', {
        fullName: 'Zainab Bibi',
        email: uniqueEmail,
        phone: '+92 300 4455667',
        password: 'PatientDemo123!'
      }, { 'content-type': 'application/json' });
      assert.strictEqual(res.statusCode, 201);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.success, true);
      assert.ok(data.patientId.startsWith('PT-'), 'Must assign PT-XXXX ID');

      // Now verify new patient can log in with new ID
      const loginRes = await dispatchRequest('POST', '/api/login', {
        role: 'patient',
        identifier: data.patientId,
        password: 'PatientDemo123!'
      }, { 'content-type': 'application/json' });
      assert.strictEqual(loginRes.statusCode, 200, 'Newly registered patient should log in');
    });

    await testAsync('Logout invalidates session and clears cookie', async () => {
      const res = await dispatchRequest('POST', '/api/logout');
      assert.strictEqual(res.statusCode, 302);
      assert.ok(res.headers['set-cookie'].includes('Max-Age=0') || res.headers['set-cookie'].includes('Expires=Thu, 01 Jan 1970'));
    });

  } catch (err) {
    console.error('Fatal error during test execution:', err);
    failed++;
  }

  console.log('\n=================================================================');
  console.log(`  TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log('=================================================================');

  if (failed > 0) {
    process.exit(1);
  }
}

if (require.main === module) {
  runTests();
}

module.exports = { runTests };
