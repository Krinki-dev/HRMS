'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const auth = require('../shared/middleware/auth');

function responseRecorder() {
  return {
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('authenticated non-platform users without company identity fail closed', async () => {
  const oldSecret = process.env.JWT_ACCESS_SECRET;
  const oldCentralUrl = process.env.CENTRAL_DATABASE_URL;
  process.env.JWT_ACCESS_SECRET = 'auth-company-context-test-secret';
  delete process.env.CENTRAL_DATABASE_URL;
  try {
    const token = jwt.sign({ id: '11111111-1111-4111-8111-111111111111', role: 'admin' }, process.env.JWT_ACCESS_SECRET);
    const req = { headers: { authorization: `Bearer ${token}` }, tenant: null, path: '/api/v1/employees' };
    const res = responseRecorder();
    let nextCalled = false;
    await auth(req, res, () => { nextCalled = true; });
    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 403);
    assert.match(res.body.message, /company context is required/i);
  } finally {
    if (oldSecret === undefined) delete process.env.JWT_ACCESS_SECRET;
    else process.env.JWT_ACCESS_SECRET = oldSecret;
    if (oldCentralUrl === undefined) delete process.env.CENTRAL_DATABASE_URL;
    else process.env.CENTRAL_DATABASE_URL = oldCentralUrl;
  }
});

test('signed operational company identity is preserved as the trusted company context', async () => {
  const oldSecret = process.env.JWT_ACCESS_SECRET;
  const oldCentralUrl = process.env.CENTRAL_DATABASE_URL;
  process.env.JWT_ACCESS_SECRET = 'auth-company-context-test-secret';
  delete process.env.CENTRAL_DATABASE_URL;
  try {
    const companyId = '22222222-2222-4222-8222-222222222222';
    const token = jwt.sign({
      id: '11111111-1111-4111-8111-111111111111',
      role: 'admin',
      companyId,
      centralTenantId: '33333333-3333-4333-8333-333333333333',
    }, process.env.JWT_ACCESS_SECRET);
    const req = { headers: { authorization: `Bearer ${token}` }, tenant: null, path: '/api/v1/employees' };
    const res = responseRecorder();
    let nextCalled = false;
    await auth(req, res, () => { nextCalled = true; });
    assert.equal(nextCalled, true);
    assert.equal(req.user.companyId, companyId);
  } finally {
    if (oldSecret === undefined) delete process.env.JWT_ACCESS_SECRET;
    else process.env.JWT_ACCESS_SECRET = oldSecret;
    if (oldCentralUrl === undefined) delete process.env.CENTRAL_DATABASE_URL;
    else process.env.CENTRAL_DATABASE_URL = oldCentralUrl;
  }
});
