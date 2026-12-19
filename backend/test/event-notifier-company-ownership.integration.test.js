'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const DATABASE_URL = process.env.OPERATIONAL_RESTRICTED_TEST_DATABASE_URL;

test('role notifications validate nested Employee and Role ownership before composing recipients', {
  skip: !DATABASE_URL && 'OPERATIONAL_RESTRICTED_TEST_DATABASE_URL is not configured',
}, async (t) => {
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });
  const notifier = require('../modules/notifications/event-notifier.service');
  const emailService = require('../shared/utils/emailService');
  t.after(() => db.$disconnect());

  const companyA = await db.companies.create({ data: { name: 'Notifier Ownership A' } });
  const companyB = await db.companies.create({ data: { name: 'Notifier Ownership B' } });
  const roleA = await db.roles.create({
    data: { company_id: companyA.id, name: 'HR Admin', permissions: '[]' },
  });
  const roleB = await db.roles.create({
    data: { company_id: companyB.id, name: 'HR Admin', permissions: '[]', is_system: true },
  });
  const employeeB = await db.employees.create({
    data: {
      company_id: companyB.id,
      employee_code: 'NOTIFY-B-001',
      first_name: 'Foreign',
      last_name: 'Employee',
      status: 'active',
    },
  });
  const targetUserA = await db.users.create({
    data: {
      company_id: companyA.id,
      role_id: roleA.id,
      employee_id: employeeB.id,
      email: 'notify-target-a@example.test',
      password_hash: 'test-only-hash',
    },
  });
  const corruptRoleUserA = await db.users.create({
    data: {
      company_id: companyA.id,
      role_id: roleB.id,
      email: 'notify-corrupt-role-a@example.test',
      password_hash: 'test-only-hash',
    },
  });

  t.after(async () => {
    await db.announcements.deleteMany({ where: { company_id: companyA.id } });
    await db.users.deleteMany({ where: { id: { in: [targetUserA.id, corruptRoleUserA.id] } } });
    await db.employees.deleteMany({ where: { id: employeeB.id } });
    await db.roles.deleteMany({ where: { id: { in: [roleA.id, roleB.id] } } });
    await db.companies.deleteMany({ where: { id: { in: [companyA.id, companyB.id] } } });
  });

  const originalSendCustom = emailService.sendCustom;
  emailService.sendCustom = async () => ({ skipped: true, reason: 'test_stub' });
  try {
    await notifier.notifyRoleAssigned({
      db,
      tenantId: 'notifier-tenant-a',
      companyId: companyA.id,
      userId: targetUserA.id,
      roleId: roleA.id,
      actorLabel: 'Company A Admin',
    });
  } finally {
    emailService.sendCustom = originalSendCustom;
  }

  await notifier.notifyRoleAssigned({
    db,
    tenantId: 'notifier-tenant-a',
    companyId: companyA.id,
    userId: targetUserA.id,
    roleId: roleB.id,
    actorLabel: 'Company A Admin',
  });

  const announcementCount = await db.announcements.count({
    where: { company_id: companyA.id, title: 'Role assignment updated' },
  });
  assert.equal(announcementCount, 1, 'a foreign-company Role must not produce a role-assignment alert');

  const announcement = await db.announcements.findFirst({
    where: { company_id: companyA.id, title: 'Role assignment updated' },
    orderBy: { created_at: 'desc' },
  });
  assert.ok(announcement);
  assert.match(announcement.body, /notify-target-a@example\.test/);
  assert.doesNotMatch(announcement.body, /Foreign Employee/);
  assert.deepEqual(JSON.parse(announcement.audience_ids), [targetUserA.id]);
});
