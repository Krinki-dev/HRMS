'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const DATABASE_URL = process.env.OPERATIONAL_RESTRICTED_TEST_DATABASE_URL;

function responseRecorder() {
  return {
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('Operational route guard verifies the authenticated user is active in the selected company', {
  skip: !DATABASE_URL && 'OPERATIONAL_RESTRICTED_TEST_DATABASE_URL is not configured',
}, async (t) => {
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });
  const requireCompanyContext = require('../shared/middleware/requireCompanyContext');
  t.after(() => db.$disconnect());

  const companyA = await db.companies.create({ data: { name: 'Auth Membership A' } });
  const companyB = await db.companies.create({ data: { name: 'Auth Membership B' } });
  const roleA = await db.roles.create({ data: { company_id: companyA.id, name: 'Auth Membership Role A', permissions: '[]' } });
  const roleB = await db.roles.create({ data: { company_id: companyB.id, name: 'Auth Membership Role B', permissions: '[]' } });
  const userA = await db.users.create({
    data: { company_id: companyA.id, role_id: roleA.id, email: 'auth-membership-a@example.test', password_hash: 'test-only-hash' },
  });
  const userB = await db.users.create({
    data: { company_id: companyB.id, role_id: roleB.id, email: 'auth-membership-b@example.test', password_hash: 'test-only-hash' },
  });
  t.after(async () => {
    await db.users.deleteMany({ where: { id: { in: [userA.id, userB.id] } } });
    await db.roles.deleteMany({ where: { id: { in: [roleA.id, roleB.id] } } });
    await db.companies.deleteMany({ where: { id: { in: [companyA.id, companyB.id] } } });
  });

  async function runGuard(userId, companyId) {
    const req = { user: { id: userId, companyId }, db };
    const res = responseRecorder();
    let nextCalled = false;
    await requireCompanyContext(req, res, () => { nextCalled = true; });
    return { req, res, nextCalled };
  }

  const valid = await runGuard(userA.id, companyA.id);
  assert.equal(valid.nextCalled, true);
  assert.equal(valid.req.operationalCompanyId, companyA.id);
  assert.equal(valid.req.operationalUser.id, userA.id);

  const wrongCompany = await runGuard(userB.id, companyA.id);
  assert.equal(wrongCompany.nextCalled, false);
  assert.equal(wrongCompany.res.statusCode, 403);

  await db.users.update({ where: { id: userA.id }, data: { is_active: false } });
  const inactive = await runGuard(userA.id, companyA.id);
  assert.equal(inactive.nextCalled, false);
  assert.equal(inactive.res.statusCode, 403);

  await db.users.update({ where: { id: userA.id }, data: { is_active: true, role_id: roleB.id } });
  const foreignRole = await runGuard(userA.id, companyA.id);
  assert.equal(foreignRole.nextCalled, false);
  assert.equal(foreignRole.res.statusCode, 403);
});
