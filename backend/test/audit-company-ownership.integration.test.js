'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const DATABASE_URL = process.env.OPERATIONAL_RESTRICTED_TEST_DATABASE_URL;

function responseRecorder() {
  return {
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    setHeader(name, value) { this.headers ||= {}; this.headers[name] = value; },
    send(body) { this.sent = body; return this; },
  };
}

function getHandler(router, routePath) {
  const layer = router.stack.find((item) => item.route?.path === routePath && item.route.methods.get);
  return layer?.route?.stack?.[layer.route.stack.length - 1]?.handle;
}

test('audit list, detail and export isolate audit rows and actor identity by company', {
  skip: !DATABASE_URL && 'OPERATIONAL_RESTRICTED_TEST_DATABASE_URL is not configured',
}, async (t) => {
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });
  const router = require('../modules/audit/audit.routes');
  const listHandler = getHandler(router, '/');
  const exportHandler = getHandler(router, '/export');
  const detailHandler = getHandler(router, '/:id');
  assert.equal(typeof listHandler, 'function');
  assert.equal(typeof exportHandler, 'function');
  assert.equal(typeof detailHandler, 'function');
  t.after(() => db.$disconnect());

  const companyA = await db.companies.create({ data: { name: 'Audit Isolation A' } });
  const companyB = await db.companies.create({ data: { name: 'Audit Isolation B' } });
  const employeeA = await db.employees.create({
    data: { company_id: companyA.id, employee_code: 'AUD-A-001', first_name: 'Asha', last_name: 'Rao', work_email: 'asha.audit@example.test', status: 'active' },
  });
  const employeeB = await db.employees.create({
    data: { company_id: companyB.id, employee_code: 'AUD-B-001', first_name: 'Bilal', last_name: 'Khan', work_email: 'bilal.audit@example.test', status: 'active' },
  });
  const roleA = await db.roles.create({ data: { company_id: companyA.id, name: 'Audit Role A', permissions: '[]' } });
  const roleB = await db.roles.create({ data: { company_id: companyB.id, name: 'Audit Role B', permissions: '[]' } });
  const userA = await db.users.create({
    data: { company_id: companyA.id, role_id: roleA.id, employee_id: employeeA.id, email: 'asha.audit@example.test', password_hash: 'test-only-hash' },
  });
  const userB = await db.users.create({
    data: { company_id: companyB.id, role_id: roleB.id, employee_id: employeeB.id, email: 'bilal.audit@example.test', password_hash: 'test-only-hash' },
  });
  const logA = await db.audit_logs.create({
    data: { company_id: companyA.id, user_id: userA.id, module: 'audit-test', action: 'company_a_event', record_id: 'record-a', created_at: new Date('2026-12-01T00:00:00.000Z') },
  });
  const logA2 = await db.audit_logs.create({
    data: { company_id: companyA.id, user_id: userA.id, module: 'audit-test', action: 'company_a_event_new', record_id: 'record-a-new', created_at: new Date('2026-12-02T00:00:00.000Z') },
  });
  const logB = await db.audit_logs.create({
    data: { company_id: companyB.id, user_id: userB.id, module: 'audit-test', action: 'company_b_event', record_id: 'record-b', created_at: new Date('2026-12-03T00:00:00.000Z') },
  });

  t.after(async () => {
    await db.audit_logs.deleteMany({ where: { id: { in: [logA.id, logA2.id, logB.id] } } });
    await db.users.deleteMany({ where: { id: { in: [userA.id, userB.id] } } });
    await db.roles.deleteMany({ where: { id: { in: [roleA.id, roleB.id] } } });
    await db.employees.deleteMany({ where: { id: { in: [employeeA.id, employeeB.id] } } });
    await db.companies.deleteMany({ where: { id: { in: [companyA.id, companyB.id] } } });
  });

  const req = { db, user: { companyId: companyA.id, role: 'admin' }, query: {}, params: {} };

  await t.test('list/count/cursor pages remain company-scoped and resolve actors only within that company', async () => {
    const firstPage = responseRecorder();
    await listHandler({ ...req, query: { limit: '1' } }, firstPage);
    assert.equal(firstPage.statusCode, 200);
    assert.equal(firstPage.body.data.pagination.total, 2, 'count must exclude Company B audit rows');
    assert.equal(firstPage.body.data.pagination.hasMore, true);
    assert.equal(firstPage.body.data.pagination.cursor, logA2.id);
    assert.deepEqual(firstPage.body.data.logs.map((row) => row.action), ['company_a_event_new']);
    assert.equal(firstPage.body.data.logs[0].actor.name, 'Asha Rao');
    assert.equal(firstPage.body.data.logs[0].actor.email, 'asha.audit@example.test');

    const secondPage = responseRecorder();
    await listHandler({ ...req, query: { limit: '1', cursor: firstPage.body.data.pagination.cursor } }, secondPage);
    assert.equal(secondPage.statusCode, 200);
    assert.equal(secondPage.body.data.pagination.total, 2);
    assert.equal(secondPage.body.data.pagination.hasMore, false);
    assert.equal(secondPage.body.data.pagination.cursor, null);
    assert.deepEqual(secondPage.body.data.logs.map((row) => row.action), ['company_a_event']);
  });

  await t.test('export contains only the authenticated company rows and actor data', async () => {
    const res = responseRecorder();
    await exportHandler(req, res);
    assert.match(res.sent, /company_a_event/);
    assert.match(res.sent, /asha.audit@example.test/);
    assert.doesNotMatch(res.sent, /company_b_event|bilal.audit@example.test/);
  });

  await t.test('detail lookup cannot return another company log', async () => {
    const res = responseRecorder();
    await detailHandler({ ...req, params: { id: logB.id } }, res);
    assert.equal(res.statusCode, 404);
  });
});
