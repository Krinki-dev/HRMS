'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const auth = require('../shared/middleware/auth');
const requireCompanyContext = require('../shared/middleware/requireCompanyContext');

function responseRecorder() {
  return {
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('authenticated requests fail closed when Central membership authority is unavailable', async () => {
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
    assert.equal(res.statusCode, 503);
    assert.match(res.body.message, /company membership could not be verified/i);
  } finally {
    if (oldSecret === undefined) delete process.env.JWT_ACCESS_SECRET;
    else process.env.JWT_ACCESS_SECRET = oldSecret;
    if (oldCentralUrl === undefined) delete process.env.CENTRAL_DATABASE_URL;
    else process.env.CENTRAL_DATABASE_URL = oldCentralUrl;
  }
});

test('signed operational company identity is not trusted without Central membership verification', async () => {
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
    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 503);
  } finally {
    if (oldSecret === undefined) delete process.env.JWT_ACCESS_SECRET;
    else process.env.JWT_ACCESS_SECRET = oldSecret;
    if (oldCentralUrl === undefined) delete process.env.CENTRAL_DATABASE_URL;
    else process.env.CENTRAL_DATABASE_URL = oldCentralUrl;
  }
});


test('Operational route guard rejects platform administrators without an explicit company selection', async () => {
  const req = { user: { is_platform_admin: true, companyId: null } };
  const res = responseRecorder();
  let nextCalled = false;
  await requireCompanyContext(req, res, () => { nextCalled = true; });
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 403);
});

test('Operational route guard verifies active membership and binds the company identity', async () => {
  const companyId = '55555555-5555-4555-8555-555555555555';
  const userId = '66666666-6666-4666-8666-666666666666';
  const req = {
    user: { id: userId, companyId },
    db: { users: { findFirst: async ({ where }) => ({ id: where.id, employee_id: null, role_id: 'role-a', role: { company_id: null, is_system: true, deleted_at: null } }) } },
  };
  const res = responseRecorder();
  let nextCalled = false;
  await requireCompanyContext(req, res, () => { nextCalled = true; });
  assert.equal(nextCalled, true);
  assert.equal(req.operationalCompanyId, companyId);
  assert.equal(req.operationalUser.id, userId);
});

test('Operational route guard rejects a user whose active membership belongs to another company', async () => {
  const req = {
    user: { id: '66666666-6666-4666-8666-666666666666', companyId: '55555555-5555-4555-8555-555555555555' },
    db: { users: { findFirst: async () => null } },
  };
  const res = responseRecorder();
  let nextCalled = false;
  await requireCompanyContext(req, res, () => { nextCalled = true; });
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 403);
});
