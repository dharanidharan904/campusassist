const path = require('path');
const fs = require('fs');
const http = require('http');
const { Duplex } = require('stream');
const cds = require('@sap/cds');
const express = require('express');

let _app = null;
let _bootPromise = null;

async function getTestApp() {
  if (_app) return _app;
  if (_bootPromise) return _bootPromise;

  _bootPromise = (async () => {
    const testDbPath = path.resolve(__dirname, '..', 'db', `test-campusassist-${process.pid}.sqlite`);
    if (fs.existsSync(testDbPath)) {
      fs.unlinkSync(testDbPath);
    }
    process.on('exit', () => {
      try {
        if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
        if (fs.existsSync(testDbPath + '-wal')) fs.unlinkSync(testDbPath + '-wal');
        if (fs.existsSync(testDbPath + '-shm')) fs.unlinkSync(testDbPath + '-shm');
      } catch {}
    });

    cds.env.requires.db = {
      kind: 'sqlite',
      credentials: { url: testDbPath }
    };

    const app = express();
    require('../srv/server.js');
    await cds.emit('bootstrap', app);

    cds.model = await cds.load('*');
    const db = await cds.connect.to('db');
    await cds.deploy(cds.model).to(db);
    await cds.serve('all').in(app);
    await cds.emit('served');

    _app = app;
    return app;
  })();

  return _bootPromise;
}

function dispatchRequest(app, { method = 'GET', url = '/', headers = {}, body = null }) {
  return new Promise((resolve, reject) => {
    const socket = new Duplex({
      read() {},
      write(chunk, enc, cb) { cb(); }
    });
    socket.remoteAddress = '127.0.0.1';

    const req = new http.IncomingMessage(socket);
    req.method = method;
    req.url = url;
    req.headers = {};
    for (const [k, v] of Object.entries(headers)) {
      req.headers[k.toLowerCase()] = v;
    }

    let rawBody = null;
    if (body !== null && body !== undefined) {
      rawBody = Buffer.isBuffer(body)
        ? body
        : (typeof body === 'string' ? Buffer.from(body) : Buffer.from(JSON.stringify(body)));
      if (!req.headers['content-type'] && typeof body === 'object' && !Buffer.isBuffer(body)) {
        req.headers['content-type'] = 'application/json';
      }
      req.headers['content-length'] = String(rawBody.length);
    }

    const res = new http.ServerResponse(req);
    const chunks = [];
    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);

    res.write = function (chunk, encoding, cb) {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
      return origWrite(chunk, encoding, cb);
    };
    res.end = function (chunk, encoding, cb) {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
      const buf = Buffer.concat(chunks);
      const text = buf.toString('utf8');
      let json = null;
      const ct = String(res.getHeader('content-type') || '');
      if (ct.includes('application/json') || (text.startsWith('{') || text.startsWith('['))) {
        try { json = JSON.parse(text); } catch {}
      }
      resolve({
        status: res.statusCode,
        headers: res.getHeaders(),
        text,
        body: buf,
        json
      });
      return origEnd(chunk, encoding, cb);
    };

    res.on('error', reject);
    app.handle(req, res);

    process.nextTick(() => {
      if (rawBody) req.push(rawBody);
      req.push(null);
    });
  });
}

async function loginAs(app, email, password) {
  const resp = await dispatchRequest(app, {
    method: 'POST',
    url: '/api/auth/login',
    body: { email, password }
  });
  if (resp.status !== 200) {
    throw new Error(`Login failed for ${email}: HTTP ${resp.status} ${resp.text}`);
  }
  return resp.json;
}

async function registerAndApproveUser(app, adminToken, { fullName, email, password, role = 'Student', departmentId = null, studentRollNumber = '' }) {
  const reg = await dispatchRequest(app, {
    method: 'POST',
    url: '/api/auth/register',
    body: { fullName, email, password, role, departmentId, studentRollNumber }
  });
  if (reg.status !== 201) {
    throw new Error(`Registration failed for ${email}: HTTP ${reg.status} ${reg.text}`);
  }
  const userId = reg.json.user.ID;
  const approve = await dispatchRequest(app, {
    method: 'POST',
    url: '/odata/v4/campus-assist/approveRegistration',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: { UserID: userId, Approve: true, DepartmentID: departmentId, Comment: 'Test approved' }
  });
  if (approve.status !== 200) {
    throw new Error(`Approval failed for ${email}: HTTP ${approve.status} ${approve.text}`);
  }
  return await loginAs(app, email, password);
}

module.exports = {
  getTestApp,
  dispatchRequest,
  loginAs,
  registerAndApproveUser
};
