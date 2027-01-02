'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const DATABASE_URL = process.env.OPERATIONAL_RESTRICTED_TEST_DATABASE_URL;

test('Attendance regularization reads and decisions are scoped through employee company in PostgreSQL', {
  skip: !DATABASE_URL && 'OPERATIONAL_RESTRICTED_TEST_DATABASE_URL is not configured',
}, async (t) => {
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });
  const attendance = require('../modules/attendance/attendance.service');
  const eventNotifier = require('../modules/notifications/event-notifier.service');
  t.after(() => db.$disconnect());

  const companyA = await db.companies.create({ data: { name: 'Regularization Isolation A' } });
  const companyB = await db.companies.create({ data: { name: 'Regularization Isolation B' } });
  const employeeA = await db.employees.create({
    data: { company_id: companyA.id, employee_code: 'REG-A-001', first_name: 'Asha', last_name: 'Rao', status: 'active' },
  });
  const employeeB = await db.employees.create({
    data: { company_id: companyB.id, employee_code: 'REG-B-001', first_name: 'Bilal', last_name: 'Khan', status: 'active' },
  });
  const requestB = await db.regularization_requests.create({
    data: {
      company_id: companyB.id,
      employee_id: employeeB.id,
      date: new Date('2026-12-10T00:00:00.000Z'),
      requested_checkin: new Date('2026-12-10T04:00:00.000Z'),
      requested_checkout: new Date('2026-12-10T12:00:00.000Z'),
      reason: 'Company B regularization request',
      status: 'pending',
    },
  });

  t.after(async () => {
    await db.regularization_requests.deleteMany({ where: { employee_id: { in: [employeeA.id, employeeB.id] } } });
    await db.attendance.deleteMany({ where: { employee_id: { in: [employeeA.id, employeeB.id] } } });
    await db.employees.deleteMany({ where: { id: { in: [employeeA.id, employeeB.id] } } });
    await db.companies.deleteMany({ where: { id: { in: [companyA.id, companyB.id] } } });
  });

  await t.test('Company A cannot list, approve or reject Company B regularization requests', async () => {
    const pending = await attendance.getPendingRegularizations(db, companyA.id);
    assert.equal(pending.some((row) => row.id === requestB.id), false);

    await assert.rejects(
      () => attendance.approveRegularization(db, requestB.id, companyA.id, 'company-a-approver'),
      { message: 'NOT_FOUND' },
    );
    await assert.rejects(
      () => attendance.rejectRegularization(db, requestB.id, companyA.id, 'company-a-approver', 'Not authorized for this company'),
      { message: 'NOT_FOUND' },
    );
    await eventNotifier.notifyRegularizationDecision({
      db,
      tenantId: 'tenant-a',
      companyId: companyA.id,
      requestId: requestB.id,
      decision: 'approved',
    });

    const unchanged = await db.regularization_requests.findUnique({
      where: { id: requestB.id },
      select: { status: true, approved_by: true, rejection_reason: true },
    });
    assert.equal(unchanged.status, 'pending');
    assert.equal(unchanged.approved_by, null);
    assert.equal(unchanged.rejection_reason, null);
  });

  await t.test('Company A cannot submit a regularization request for Company B employee', async () => {
    await assert.rejects(
      () => attendance.submitRegularization(db, employeeB.id, companyA.id, {
        date: '2026-12-11',
        requestedCheckIn: '2026-12-11T04:00:00.000Z',
        requestedCheckOut: '2026-12-11T12:00:00.000Z',
        reason: 'Cross-company regularization attempt',
      }),
      { message: 'NOT_FOUND' },
    );
    assert.equal(
      await db.regularization_requests.count({ where: { employee_id: employeeB.id, date: new Date('2026-12-11T00:00:00.000Z') } }),
      0,
    );
  });

  await t.test('Company A can submit, approve and reject its own requests', async () => {
    const created = await attendance.submitRegularization(db, employeeA.id, companyA.id, {
      date: '2026-12-11',
      requestedCheckIn: '2026-12-11T04:00:00.000Z',
      requestedCheckOut: '2026-12-11T12:00:00.000Z',
      reason: 'Forgot to record attendance check in',
    });
    assert.equal(created.employee_id, employeeA.id);
    assert.equal(created.status, 'pending');

    await attendance.approveRegularization(db, created.id, companyA.id, 'company-a-approver');
    const approved = await db.regularization_requests.findUnique({ where: { id: created.id } });
    assert.equal(approved.status, 'approved');
    const attendanceRecord = await db.attendance.findFirst({
      where: { employee_id: employeeA.id, date: new Date('2026-12-11T00:00:00.000Z') },
    });
    assert.ok(attendanceRecord);
    assert.equal(attendanceRecord.status, 'present');

    const toReject = await attendance.submitRegularization(db, employeeA.id, companyA.id, {
      date: '2026-12-12',
      requestedCheckIn: '2026-12-12T04:00:00.000Z',
      requestedCheckOut: '2026-12-12T12:00:00.000Z',
      reason: 'Forgot to record attendance check out',
    });
    await attendance.rejectRegularization(db, toReject.id, companyA.id, 'company-a-approver', 'Request not supported');
    const rejected = await db.regularization_requests.findUnique({ where: { id: toReject.id } });
    assert.equal(rejected.status, 'rejected');
  });
});
