'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const DATABASE_URL = process.env.OPERATIONAL_RESTRICTED_TEST_DATABASE_URL;

test('announcements validate audience users and read markers against company ownership', {
  skip: !DATABASE_URL && 'OPERATIONAL_RESTRICTED_TEST_DATABASE_URL is not configured',
}, async (t) => {
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });
  const notifications = require('../modules/notifications/notifications.service');
  t.after(() => db.$disconnect());
  const companyA = await db.companies.create({ data: { name: 'Announcement Isolation A' } });
  const companyB = await db.companies.create({ data: { name: 'Announcement Isolation B' } });
  const roleA = await db.roles.create({ data: { company_id: companyA.id, name: 'Announcement Role A', permissions: '[]' } });
  const roleB = await db.roles.create({ data: { company_id: companyB.id, name: 'Announcement Role B', permissions: '[]' } });
  const userA = await db.users.create({
    data: { company_id: companyA.id, role_id: roleA.id, email: 'announcement-a@example.test', password_hash: 'test-only-hash' },
  });
  const userB = await db.users.create({
    data: { company_id: companyB.id, role_id: roleB.id, email: 'announcement-b@example.test', password_hash: 'test-only-hash' },
  });
  const payload = { type: 'manual', title: 'Company notice', body: 'Test announcement' };
  const announcementA = await notifications.create(db, companyA.id, { ...payload, userIds: [userA.id] }, 'tenant-a');
  const announcementB = await notifications.create(db, companyB.id, { ...payload, userIds: [userB.id] }, 'tenant-b');

  t.after(async () => {
    await db.announcement_reads.deleteMany({ where: { announcement_id: { in: [announcementA.id, announcementB.id] } } });
    await db.announcements.deleteMany({ where: { id: { in: [announcementA.id, announcementB.id] } } });
    await db.users.deleteMany({ where: { id: { in: [userA.id, userB.id] } } });
    await db.roles.deleteMany({ where: { id: { in: [roleA.id, roleB.id] } } });
    await db.companies.deleteMany({ where: { id: { in: [companyA.id, companyB.id] } } });
  });

  await assert.rejects(
    () => notifications.create(db, companyA.id, { ...payload, userIds: [userB.id] }, 'tenant-a'),
    { message: 'FOREIGN_AUDIENCE' },
  );
  await assert.rejects(
    () => notifications.markRead(db, announcementB.id, userA.id, companyA.id),
    { message: 'NOT_FOUND' },
  );
  await notifications.markRead(db, announcementA.id, userA.id, companyA.id);

  const companyAList = await notifications.list(db, companyA.id, userA.id);
  assert.deepEqual(companyAList.data.map((item) => item.id), [announcementA.id]);
  assert.equal(await db.announcement_reads.count({ where: { announcement_id: announcementB.id } }), 0);
  assert.equal(await db.announcement_reads.count({ where: { announcement_id: announcementA.id, user_id: userA.id } }), 1);
});
