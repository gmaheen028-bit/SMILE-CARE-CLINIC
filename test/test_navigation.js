/**
 * Smile Care — Navigation Flow Tests
 * Tests: root redirect, auth guard, login→dashboard, logout→login
 */
'use strict';

const http = require('node:http');
const path = require('node:path');
const { EventEmitter } = require('node:events');

// ── In-process dispatcher (no real TCP needed in sandbox) ──────────────────
process.chdir(path.join(__dirname, '..'));
const server = require('../server');

function dispatchRequest({ method = 'GET', url = '/', headers = {}, body = null }) {
  return new Promise((resolve) => {
    const reqEE = new EventEmitter();
    const chunks = [];
    const resEE = new EventEmitter();

    Object.assign(reqEE, {
      method, url,
      headers: { host: 'localhost', ...headers },
      connection: { destroy: () => {} },
    });

    let statusCode = 200;
    const responseHeaders = {};
    const resObj = {
      setHeader(k, v) { responseHeaders[k] = v; },
      writeHead(code, hdrs = {}) {
        statusCode = code;
        Object.assign(responseHeaders, hdrs);
      },
      end(data) {
        resolve({
          status: statusCode,
          headers: responseHeaders,
          body: (data || '').toString()
        });
      }
    };

    server.emit('request', reqEE, resObj);

    if (body) {
      const buf = Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
      reqEE.emit('data', buf);
    }
    reqEE.emit('end');
  });
}

// ── Test helpers ─────────────────────────────────────────────────────────────
let passed = 0, failed = 0;

function assert(label, condition, detail = '') {
  if (condition) {
    console.log(`  ✅ PASS: ${label}`);
    passed++;
  } else {
    console.log(`  ❌ FAIL: ${label}${detail ? ' — ' + detail : ''}`);
    failed++;
  }
}

async function loginAs(role, identifier, password) {
  const res = await dispatchRequest({
    method: 'POST', url: '/api/login',
    headers: { 'content-type': 'application/json' },
    body: { role, identifier, password }
  });
  const cookie = (res.headers['Set-Cookie'] || '').split(';')[0];
  const data = JSON.parse(res.body || '{}');
  return { res, cookie, data };
}

// ── Tests ─────────────────────────────────────────────────────────────────────
async function runTests() {
  console.log('\n══════════════════════════════════════════════════════');
  console.log('  SMILE CARE — Navigation & Auth Flow Tests');
  console.log('══════════════════════════════════════════════════════\n');

  // ── 1. Root route (unauthenticated) → /login ─────────────────────────────
  console.log('▶ 1. Root route (unauthenticated)');
  {
    const r = await dispatchRequest({ method: 'GET', url: '/' });
    assert('GET / returns 302', r.status === 302, `got ${r.status}`);
    assert('GET / redirects to /login', r.headers['Location'] === '/login', `got ${r.headers['Location']}`);
  }

  // ── 2. Login page loads ───────────────────────────────────────────────────
  console.log('\n▶ 2. Login page');
  {
    const r = await dispatchRequest({ method: 'GET', url: '/login' });
    assert('GET /login returns 200', r.status === 200, `got ${r.status}`);
    assert('Login page contains SMILE CARE CLINIC', r.body.includes('SMILE CARE CLINIC'));
    assert('Login page contains role tabs', r.body.includes('role-tab-btn'));
  }

  // ── 3. Dashboard pages blocked without auth ──────────────────────────────
  console.log('\n▶ 3. Protected routes — unauthenticated');
  {
    const admin = await dispatchRequest({ method: 'GET', url: '/admin/dashboard' });
    assert('GET /admin/dashboard blocked (401/302/403)', [401, 302, 403].includes(admin.status), `got ${admin.status}`);

    const doctor = await dispatchRequest({ method: 'GET', url: '/doctor/dashboard' });
    assert('GET /doctor/dashboard blocked', [401, 302, 403].includes(doctor.status), `got ${doctor.status}`);

    const patient = await dispatchRequest({ method: 'GET', url: '/patient/dashboard' });
    assert('GET /patient/dashboard blocked', [401, 302, 403].includes(patient.status), `got ${patient.status}`);
  }

  // ── 4. Login → correct dashboard redirect ───────────────────────────────
  console.log('\n▶ 4. Login → dashboard redirect');
  {
    const { res, data } = await loginAs('admin', 'admin@smilecare.com', 'AdminDemo123!');
    assert('Admin login returns 200', res.status === 200, `got ${res.status}`);
    assert('Admin redirectUrl is /admin/dashboard', data.redirectUrl === '/admin/dashboard', `got ${data.redirectUrl}`);
  }
  {
    const { res, data } = await loginAs('doctor', 'doctor@smilecare.com', 'DoctorDemo123!');
    assert('Doctor login returns 200', res.status === 200, `got ${res.status}`);
    assert('Doctor redirectUrl is /doctor/dashboard', data.redirectUrl === '/doctor/dashboard', `got ${data.redirectUrl}`);
  }
  {
    const { res, data } = await loginAs('patient', 'patient@smilecare.com', 'PatientDemo123!');
    assert('Patient login returns 200', res.status === 200, `got ${res.status}`);
    assert('Patient redirectUrl is /patient/dashboard', data.redirectUrl === '/patient/dashboard', `got ${data.redirectUrl}`);
  }

  // ── 5. Authenticated root → correct role dashboard ───────────────────────
  console.log('\n▶ 5. Root route (authenticated) → role dashboard');
  {
    const { cookie } = await loginAs('admin', 'admin@smilecare.com', 'AdminDemo123!');
    const r = await dispatchRequest({ method: 'GET', url: '/', headers: { cookie } });
    assert('Authenticated GET / returns 302', r.status === 302, `got ${r.status}`);
    assert('Admin root redirects to /admin/dashboard', r.headers['Location'] === '/admin/dashboard', `got ${r.headers['Location']}`);
  }

  // ── 6. Authenticated dashboard access ───────────────────────────────────
  console.log('\n▶ 6. Authenticated dashboard access');
  {
    const { cookie } = await loginAs('admin', 'admin@smilecare.com', 'AdminDemo123!');
    const r = await dispatchRequest({ method: 'GET', url: '/admin/dashboard', headers: { cookie } });
    assert('Admin can access /admin/dashboard (200)', r.status === 200, `got ${r.status}`);
  }
  {
    const { cookie } = await loginAs('doctor', 'doctor@smilecare.com', 'DoctorDemo123!');
    const r = await dispatchRequest({ method: 'GET', url: '/doctor/dashboard', headers: { cookie } });
    assert('Doctor can access /doctor/dashboard (200)', r.status === 200, `got ${r.status}`);
  }
  {
    const { cookie } = await loginAs('patient', 'patient@smilecare.com', 'PatientDemo123!');
    const r = await dispatchRequest({ method: 'GET', url: '/patient/dashboard', headers: { cookie } });
    assert('Patient can access /patient/dashboard (200)', r.status === 200, `got ${r.status}`);
  }

  // ── 7. Role isolation — admin session blocked from doctor dashboard ───────
  console.log('\n▶ 7. Role isolation');
  {
    const { cookie } = await loginAs('admin', 'admin@smilecare.com', 'AdminDemo123!');
    const r = await dispatchRequest({ method: 'GET', url: '/doctor/dashboard', headers: { cookie } });
    assert('Admin cannot access /doctor/dashboard (403 or 302)', [403, 302].includes(r.status), `got ${r.status}`);

    const r2 = await dispatchRequest({ method: 'GET', url: '/patient/dashboard', headers: { cookie } });
    assert('Admin cannot access /patient/dashboard (403 or 302)', [403, 302].includes(r2.status), `got ${r2.status}`);
  }
  {
    const { cookie } = await loginAs('patient', 'patient@smilecare.com', 'PatientDemo123!');
    const r = await dispatchRequest({ method: 'GET', url: '/admin/dashboard', headers: { cookie } });
    assert('Patient cannot access /admin/dashboard (403 or 302)', [403, 302].includes(r.status), `got ${r.status}`);
  }

  // ── 8. Logout → /login redirect ──────────────────────────────────────────
  console.log('\n▶ 8. Logout');
  {
    const { cookie } = await loginAs('admin', 'admin@smilecare.com', 'AdminDemo123!');
    const r = await dispatchRequest({ method: 'POST', url: '/api/logout', headers: { cookie } });
    assert('Logout returns 302', r.status === 302, `got ${r.status}`);
    assert('Logout redirects to /login', r.headers['Location'].startsWith('/login'), `got ${r.headers['Location']}`);
    assert('Logout clears session cookie', (r.headers['Set-Cookie'] || '').includes('smile_session=;'));
  }

  // ── 9. After logout, session is invalid ──────────────────────────────────
  console.log('\n▶ 9. Post-logout session invalidation');
  {
    const { cookie } = await loginAs('admin', 'admin@smilecare.com', 'AdminDemo123!');
    await dispatchRequest({ method: 'POST', url: '/api/logout', headers: { cookie } });
    // Old cookie no longer works
    const r = await dispatchRequest({ method: 'GET', url: '/admin/dashboard', headers: { cookie } });
    assert('Invalidated session blocked from dashboard', [401, 302, 403].includes(r.status), `got ${r.status}`);
  }

  // ── 10. Wrong password rejected ──────────────────────────────────────────
  console.log('\n▶ 10. Wrong password rejected');
  {
    const { res } = await loginAs('admin', 'admin@smilecare.com', 'WrongPassword!');
    assert('Wrong password returns 401', res.status === 401);
  }

  // ── Summary ───────────────────────────────────────────────────────────────
  console.log('\n══════════════════════════════════════════════════════');
  console.log(`  Results: ${passed} PASSED, ${failed} FAILED  (${passed + failed} total)`);
  console.log('══════════════════════════════════════════════════════\n');
  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch(err => { console.error(err); process.exit(1); });
