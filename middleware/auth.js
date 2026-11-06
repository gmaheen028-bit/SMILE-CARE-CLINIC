/**
 * Smile Care - Authentication & Authorization Middleware
 * Enforces session verification, RBAC guards, and patient data isolation.
 */

const { getDatabase } = require('../database/db');

// Helper to extract cookies from HTTP request
function parseCookies(req) {
  const list = {};
  const rc = req.headers.cookie;
  if (rc) {
    rc.split(';').forEach(cookie => {
      const parts = cookie.split('=');
      list[parts.shift().trim()] = decodeURI(parts.join('='));
    });
  }
  return list;
}

// Retrieve currently authenticated user from session token
function getSessionUser(req) {
  const cookies = parseCookies(req);
  const token = cookies.smile_session;
  if (!token) return null;

  try {
    const db = getDatabase();
    // Query active session that has not expired
    const session = db.prepare(`
      SELECT s.token, s.user_id, s.role, s.expires_at,
             u.username, u.email, u.patient_id as user_patient_id, u.is_active
      FROM sessions s
      JOIN users u ON s.user_id = u.id
      WHERE s.token = ? AND u.is_active = 1 AND datetime(s.expires_at) > datetime('now')
    `).get(token);

    if (!session) return null;

    // Attach role-specific profile details
    let profile = null;
    if (session.role === 'patient') {
      profile = db.prepare(`SELECT * FROM patients WHERE user_id = ?`).get(session.user_id);
    } else if (session.role === 'doctor') {
      profile = db.prepare(`SELECT * FROM doctors WHERE user_id = ?`).get(session.user_id);
    }

    return {
      id: session.user_id,
      username: session.username,
      email: session.email,
      role: session.role,
      patient_id: profile ? profile.patient_id : session.user_patient_id,
      profile: profile || {},
      token: session.token
    };
  } catch (err) {
    console.error('[AUTH MIDDLEWARE ERROR]', err.message);
    return null;
  }
}

// Middleware: Require valid authenticated session
function requireAuth(req, res, next) {
  const user = getSessionUser(req);
  if (!user) {
    const isApi = req.url.startsWith('/api/');
    if (isApi) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, message: 'Authentication required. Please sign in.' }));
    } else {
      res.writeHead(302, { Location: '/login?error=unauthorized' });
      res.end();
    }
    return false;
  }
  req.user = user;
  return true;
}

// Middleware: Require specific role permissions (RBAC)
function requireRole(allowedRoles) {
  const rolesArray = Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles];

  return function(req, res) {
    const authenticated = requireAuth(req, res);
    if (!authenticated) return false;

    if (!rolesArray.includes(req.user.role)) {
      const isApi = req.url.startsWith('/api/');
      if (isApi) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ 
          success: false, 
          message: `Access denied. Requires role: ${rolesArray.join(' or ')}. Your role is: ${req.user.role}.` 
        }));
      } else {
        // Redirect to user's authorized home dashboard
        res.writeHead(302, { Location: `/${req.user.role}/dashboard?error=access_denied` });
        res.end();
      }
      return false;
    }
    return true;
  };
}

// IDOR & Privacy Guard: Ensure patient can only access their own records
function enforcePatientOwnership(req, targetPatientId) {
  if (req.user.role === 'patient') {
    // Patient can only access if targetPatientId matches their assigned patient_id
    if (!targetPatientId || req.user.patient_id !== targetPatientId) {
      return false;
    }
  }
  // Administrators and Doctors have authorized clinical access
  return true;
}

module.exports = {
  parseCookies,
  getSessionUser,
  requireAuth,
  requireRole,
  enforcePatientOwnership
};

