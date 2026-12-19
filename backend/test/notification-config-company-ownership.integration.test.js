'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const DATABASE_URL = process.env.OPERATIONAL_RESTRICTED_TEST_DATABASE_URL;

test('notification config writes enforce company ownership with restricted PostgreSQL role', {
  skip: !DATABASE_URL && 'OPERATIONAL_RESTRICTED_TEST_DATABASE_URL is not configured',
}, async (t) => {
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });
  const configService = require('../modules/notifications/notification.config.service');
  t.after(() => db.$disconnect());

  const companyA = await db.companies.create({ data: { name: 'Notification Config Isolation A' } });
  const companyB = await db.companies.create({ data: { name: 'Notification Config Isolation B' } });
  const configA = await db.notification_config.create({
    data: { company_id: companyA.id, email_host: 'smtp-a.example.test', email_user: 'a@example.test' },
  });

  t.after(async () => {
    await db.notification_config.deleteMany({ where: { company_id: { in: [companyA.id, companyB.id] } } });
    await db.companies.deleteMany({ where: { id: { in: [companyA.id, companyB.id] } } });
  });

  await configService.updateConfig(db, companyA.id, configA.id, { email_verified: true });
  const reassigned = await db.notification_config.updateMany({
    where: { id: configA.id, company_id: companyA.id },
    data: { company_id: companyB.id },
  });
  assert.equal(reassigned.count, 1);

  await assert.rejects(
    () => configService.updateConfig(db, companyA.id, configA.id, { email_verified: false }),
    { message: 'NOTIFICATION_CONFIG_NOT_FOUND' },
  );
  await configService.updateConfig(db, companyB.id, configA.id, { email_verified: false });

  const companyBConfig = await db.notification_config.findFirst({
    where: { id: configA.id, company_id: companyB.id },
  });
  assert.equal(companyBConfig.email_verified, false);

  const newCompanyAConfig = await configService.saveConfig(db, companyA.id, {
    emailHost: 'smtp-a-new.example.test',
    emailUser: 'new-a@example.test',
  });
  assert.equal(newCompanyAConfig.company_id, companyA.id);
  assert.notEqual(newCompanyAConfig.id, configA.id);
  assert.equal(await db.notification_config.count({ where: { company_id: companyA.id } }), 1);
  assert.equal(await db.notification_config.count({ where: { company_id: companyB.id } }), 1);
});
