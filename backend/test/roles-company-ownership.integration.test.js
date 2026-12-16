'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const DATABASE_URL = process.env.OPERATIONAL_RESTRICTED_TEST_DATABASE_URL;

test('roles and user-role assignments cannot cross company boundaries', {
  skip: !DATABASE_URL && 'OPERATIONAL_RESTRICTED_TEST_DATABASE_URL is not configured',
}, async (t) => {
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });
  const roles = require('../modules/roles/roles.service');
  t.after(() => db.$disconnect());

  const companyA = await db.companies.create({ data: { name: 'Role Isolation A' } });
  const companyB = await db.companies.create({ data: { name: 'Role Isolation B' } });
  const roleA = await db.roles.create({ data: { company_id: companyA.id, name: 'Role A', permissions: '[]' } });
  const roleB = await db.roles.create({ data: { company_id: companyB.id, name: 'Role B', permissions: '[]' } });
  const userA = await db.users.create({
    data: { company_id: companyA.id, role_id: roleA.id, email: 'role-user-a@example.test', password_hash: 'test-only-hash' },
  });
  const userB = await db.users.create({
    data: { company_id: companyB.id, role_id: roleB.id, email: 'role-user-b@example.test', password_hash: 'test-only-hash' },
  });

  t.after(async () => {
    await db.users.deleteMany({ where: { id: { in: [userA.id, userB.id] } } });
    await db.roles.deleteMany({ where: { id: { in: [roleA.id, roleB.id] } } });
    await db.companies.deleteMany({ where: { id: { in: [companyA.id, companyB.id] } } });
  });

  const companyARoles = await roles.list(db, companyA.id);
  assert.ok(companyARoles.some((role) => role.id === roleA.id));
  assert.equal(companyARoles.some((role) => role.id === roleB.id), false);

  await assert.rejects(() => roles.assignRole(db, companyA.id, userA.id, roleB.id), { message: 'ROLE_NOT_FOUND' });
  await assert.rejects(() => roles.assignRole(db, companyA.id, userB.id, roleA.id), { message: 'USER_NOT_FOUND' });
  await assert.rejects(() => roles.update(db, companyA.id, roleB.id, { name: 'Changed from A' }), { message: 'NOT_FOUND' });
  await assert.rejects(() => roles.remove(db, companyA.id, roleB.id), { message: 'NOT_FOUND' });

  const unchanged = await db.users.findUnique({ where: { id: userA.id }, select: { role_id: true } });
  assert.equal(unchanged.role_id, roleA.id);
});
