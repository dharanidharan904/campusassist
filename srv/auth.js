const crypto = require('crypto');
const cds = require('@sap/cds');
const { hashPassword, verifyPassword, isValidEmail, normalizeText } = require('./utils/validation');
const { getDbEntities } = require('./utils/entities');

// Ephemeral fallback secret for local development only if CAMPUSASSIST_SESSION_SECRET is omitted
const SESSION_SECRET =
  process.env.CAMPUSASSIST_SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const COOKIE_NAME = 'campusassist_sid';
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

function signToken(payloadObj) {
  const data = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader) {
  const result = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx > -1) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      result[k] = decodeURIComponent(v);
    }
  }
  return result;
}

function extractToken(req) {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[COOKIE_NAME] || null;
}

function setSessionCookie(req, res, token) {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  const isHttps = Boolean(req.secure || forwardedProto === 'https');
  const flags = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.floor(TOKEN_TTL_MS / 1000)}`
  ];
  if (isHttps) flags.push('Secure');
  res.setHeader('Set-Cookie', flags.join('; '));
}

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

function buildSafeUser(user) {
  return {
    ID: user.ID,
    FullName: user.FullName,
    Email: user.Email,
    Role: user.Role,
    Department_ID: user.Department_ID || null,
    StudentRollNumber: user.StudentRollNumber || null,
    Phone: user.Phone || null,
    ApprovalStatus: user.ApprovalStatus || 'Approved',
    IsActive: user.IsActive
  };
}

async function resolveUserFromRequest(req) {
  const token = extractToken(req);
  if (!token) return null;
  const payload = verifyToken(token);
  if (!payload || !payload.uid) return null;

  const db = await cds.connect.to('db');
  const { Users } = getDbEntities(db);
  const user = await db.run(
    SELECT.one.from(Users).where({ ID: payload.uid, IsActive: true })
  );
  if (!user) return null;
  return user;
}

/**
 * CAP Custom Auth Middleware (used in development / local mode via package.json cds.requires.auth.impl)
 */
async function capAuthMiddleware(req, res, next) {
  try {
    const user = await resolveUserFromRequest(req);
    if (user) {
      req.user = new cds.User({
        id: user.Email,
        roles: [user.Role],
        attr: {
          userId: user.ID,
          fullName: user.FullName,
          email: user.Email,
          role: user.Role,
          departmentId: user.Department_ID || null
        }
      });
      req.campusUser = buildSafeUser(user);
    } else {
      req.user = cds.User.anonymous;
      req.campusUser = null;
    }
    return next();
  } catch (err) {
    req.user = cds.User.anonymous;
    req.campusUser = null;
    return next();
  }
}

function registerAuthRoutes(app) {
  const express = require('express');
  const router = express.Router();
  router.use(express.json({ limit: '1mb' }));

  router.get('/departments', async (req, res) => {
    try {
      const db = await cds.connect.to('db');
      const { Departments } = getDbEntities(db);
      const depts = await db.run(
        SELECT.from(Departments)
          .columns('ID', 'DepartmentName', 'Description')
          .where({ IsActive: true })
          .orderBy('DepartmentName asc')
      );
      return res.json({ departments: depts || [] });
    } catch {
      return res.status(500).json({ error: 'Failed to load departments.' });
    }
  });

  router.post('/login', async (req, res) => {
    try {
      const email = normalizeText(req.body?.email, 160).toLowerCase();
      const password = String(req.body?.password || '');

      if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required.' });
      }

      const db = await cds.connect.to('db');
      const { Users, Departments, AuditLogs } = getDbEntities(db);
      const user = await db.run(SELECT.one.from(Users).where({ Email: email }));

      if (!user || !verifyPassword(password, user.PasswordHash)) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }
      if (user.ApprovalStatus === 'Pending') {
        return res.status(403).json({ error: 'Your account registration is pending administrator approval.' });
      }
      if (user.ApprovalStatus === 'Rejected') {
        return res.status(403).json({ error: 'Your registration request was rejected by the administrator.' });
      }
      if (!user.IsActive) {
        return res.status(403).json({ error: 'Account is deactivated. Contact the campus administrator.' });
      }

      let departmentName = null;
      if (user.Department_ID) {
        const dept = await db.run(SELECT.one.from(Departments).where({ ID: user.Department_ID }));
        departmentName = dept?.DepartmentName || null;
      }

      const token = signToken({
        uid: user.ID,
        role: user.Role,
        exp: Date.now() + TOKEN_TTL_MS
      });
      setSessionCookie(req, res, token);

      await db.run(
        INSERT.into(AuditLogs).entries({
          ID: cds.utils.uuid(),
          User_ID: user.ID,
          UserName: user.FullName,
          UserRole: user.Role,
          Action: 'USER_LOGIN',
          EntityName: 'Users',
          EntityID: user.ID,
          Details: `User ${user.Email} signed in.`
        })
      );

      return res.json({
        user: { ...buildSafeUser(user), DepartmentName: departmentName },
        token
      });
    } catch (err) {
      return res.status(500).json({ error: 'Authentication failed.' });
    }
  });

  router.post('/register', async (req, res) => {
    try {
      const fullName = normalizeText(req.body?.fullName, 120);
      const email = normalizeText(req.body?.email, 160).toLowerCase();
      const password = String(req.body?.password || '');
      const role = req.body?.role === 'Staff' ? 'Staff' : 'Student';
      const studentRollNumber = normalizeText(req.body?.studentRollNumber, 40);
      const departmentId = req.body?.departmentId ? String(req.body.departmentId).trim() : null;
      const phone = normalizeText(req.body?.phone, 30);

      if (!fullName || fullName.length < 2) {
        return res.status(400).json({ error: 'Full name is required (min 2 characters).' });
      }
      if (!isValidEmail(email)) {
        return res.status(400).json({ error: 'Please enter a valid email address.' });
      }
      if (password.length < 6) {
        return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
      }

      const db = await cds.connect.to('db');
      const { Users, Departments, Notifications, AuditLogs } = getDbEntities(db);
      const existing = await db.run(SELECT.one.from(Users).where({ Email: email }));
      if (existing) {
        return res.status(409).json({ error: 'An account with this email already exists.' });
      }

      let validDeptId = null;
      if (role === 'Staff') {
        if (!departmentId) {
          return res.status(400).json({ error: 'Staff registration requires selecting a department.' });
        }
        const dept = await db.run(SELECT.one.from(Departments).where({ ID: departmentId, IsActive: true }));
        if (!dept) {
          return res.status(400).json({ error: 'Selected department is invalid or inactive.' });
        }
        validDeptId = dept.ID;
      }

      const userId = cds.utils.uuid();
      const newUser = {
        ID: userId,
        FullName: fullName,
        Email: email,
        PasswordHash: hashPassword(password),
        Role: role,
        Department_ID: validDeptId,
        StudentRollNumber: role === 'Student' ? (studentRollNumber || null) : null,
        Phone: phone || null,
        ApprovalStatus: 'Pending',
        IsActive: false
      };

      await db.run(INSERT.into(Users).entries(newUser));

      // Notify all active administrators of pending registration request
      const admins = await db.run(SELECT.from(Users).where({ Role: 'Admin', IsActive: true }));
      for (const adm of admins) {
        await db.run(
          INSERT.into(Notifications).entries({
            ID: cds.utils.uuid(),
            User_ID: adm.ID,
            Title: `New ${role} Registration Pending`,
            Message: `${fullName} (${email}) registered as ${role} and is awaiting your approval.`,
            Type: 'Warning',
            IsRead: false
          })
        );
      }

      await db.run(
        INSERT.into(AuditLogs).entries({
          ID: cds.utils.uuid(),
          User_ID: userId,
          UserName: fullName,
          UserRole: role,
          Action: 'REGISTRATION_REQUESTED',
          EntityName: 'Users',
          EntityID: userId,
          Details: `${role} registration submitted by ${email}; awaiting administrator approval.`
        })
      );

      return res.status(201).json({
        pendingApproval: true,
        message: 'Registration submitted! An administrator must approve your account before you can sign in.',
        user: buildSafeUser(newUser)
      });
    } catch (err) {
      return res.status(500).json({ error: 'Registration failed.' });
    }
  });

  router.post('/logout', (req, res) => {
    clearSessionCookie(res);
    return res.json({ success: true });
  });

  router.get('/me', async (req, res) => {
    try {
      const user = await resolveUserFromRequest(req);
      if (!user) {
        return res.status(401).json({ error: 'Not authenticated.' });
      }
      const db = await cds.connect.to('db');
      const { Departments } = getDbEntities(db);
      let departmentName = null;
      if (user.Department_ID) {
        const dept = await db.run(SELECT.one.from(Departments).where({ ID: user.Department_ID }));
        departmentName = dept?.DepartmentName || null;
      }
      return res.json({
        user: { ...buildSafeUser(user), DepartmentName: departmentName },
        authMode: process.env.VCAP_SERVICES ? 'SAP XSUAA' : 'Local Session Auth'
      });
    } catch {
      return res.status(401).json({ error: 'Session verification failed.' });
    }
  });

  app.use('/api/auth', router);
}

module.exports = capAuthMiddleware;
module.exports.registerAuthRoutes = registerAuthRoutes;
module.exports.resolveUserFromRequest = resolveUserFromRequest;
module.exports.buildSafeUser = buildSafeUser;
