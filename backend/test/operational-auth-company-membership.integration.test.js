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
  const employeeA = await db.employees.create({ data: { company_id: companyA.id, employee_code: 'AUTH-A-001', first_name: 'Asha', last_name: 'Rao', status: 'active' } });
  const employeeB = await db.employees.create({ data: { company_id: companyB.id, employee_code: 'AUTH-B-001', first_name: 'Bilal', last_name: 'Khan', status: 'active' } });
  const roleA = await db.roles.create({ data: { company_id: companyA.id, name: 'Auth Membership Role A', permissions: '[]' } });
  const roleB = await db.roles.create({ data: { company_id: companyB.id, name: 'Auth Membership Role B', permissions: '[]', is_system: true } });
  const globalRole = await db.roles.create({ data: { company_id: null, name: 'Global Auth System Role', permissions: '[]', is_system: true } });
  const userA = await db.users.create({
    data: { company_id: companyA.id, employee_id: employeeA.id, role_id: roleA.id, email: 'auth-membership-a@example.test', password_hash: 'test-only-hash' },
  });
  const userB = await db.users.create({
    data: { company_id: companyB.id, employee_id: employeeB.id, role_id: roleB.id, email: 'auth-membership-b@example.test', password_hash: 'test-only-hash' },
  });
  t.after(async () => {
    await db.users.deleteMany({ where: { id: { in: [userA.id, userB.id] } } });
    await db.roles.deleteMany({ where: { id: { in: [roleA.id, roleB.id, globalRole.id] } } });
    await db.employees.deleteMany({ where: { id: { in: [employeeA.id, employeeB.id] } } });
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
  assert.equal(valid.req.user.employeeId, employeeA.id);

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

  await db.users.update({ where: { id: userA.id }, data: { role_id: globalRole.id } });
  const validGlobalRole = await runGuard(userA.id, companyA.id);
  assert.equal(validGlobalRole.nextCalled, true);

  // Free the unique Employee link from User B before corrupting User A's link.
  await db.users.update({ where: { id: userB.id }, data: { employee_id: null } });
  await db.users.update({
    where: { id: userA.id },
    data: { role_id: roleA.id, employee_id: employeeB.id },
  });
  const foreignEmployeeLink = await runGuard(userA.id, companyA.id);
  assert.equal(foreignEmployeeLink.nextCalled, false);
  assert.equal(foreignEmployeeLink.res.statusCode, 403);

  // Platform/HR admin accounts without a linked Employee remain valid.
  await db.users.update({ where: { id: userA.id }, data: { employee_id: null } });
  const adminWithoutEmployee = await runGuard(userA.id, companyA.id);
  assert.equal(adminWithoutEmployee.nextCalled, true);
  assert.equal(adminWithoutEmployee.req.user.employeeId, null);
});
