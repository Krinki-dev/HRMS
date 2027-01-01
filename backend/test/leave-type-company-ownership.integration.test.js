'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const DATABASE_URL = process.env.OPERATIONAL_RESTRICTED_TEST_DATABASE_URL;

test('Leave applications and balances cannot expose or mutate foreign-company leave types in PostgreSQL', {
  skip: !DATABASE_URL && 'OPERATIONAL_RESTRICTED_TEST_DATABASE_URL is not configured',
}, async (t) => {
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });
  const leave = require('../modules/leave/leave.service');
  t.after(() => db.$disconnect());

  const companyA = await db.companies.create({ data: { name: 'Leave Type Isolation A' } });
  const companyB = await db.companies.create({ data: { name: 'Leave Type Isolation B' } });
  const employeeA = await db.employees.create({
    data: { company_id: companyA.id, employee_code: 'LEAVE-A-001', first_name: 'Asha', last_name: 'Rao', status: 'active' },
  });
  const employeeB = await db.employees.create({
    data: { company_id: companyB.id, employee_code: 'LEAVE-B-001', first_name: 'Bilal', last_name: 'Khan', status: 'active' },
  });
  const leaveTypeA = await db.leave_types.create({
    data: { company_id: companyA.id, name: 'Company A Annual Leave', code: 'A-ANNUAL' },
  });
  const leaveTypeB = await db.leave_types.create({
    data: { company_id: companyB.id, name: 'Company B Confidential Leave', code: 'B-CONFIDENTIAL' },
  });
  const leaveTypeDeleteA = await db.leave_types.create({
    data: { company_id: companyA.id, name: 'Company A Deletable Leave', code: 'A-DELETE' },
  });
  await assert.rejects(
    () => db.leave_balances.create({
      data: { company_id: companyA.id, employee_id: employeeA.id, leave_type_id: leaveTypeB.id, year: 2026, opening: 50 },
    }),
    (error) => error.code === 'P2003',
  );
  const foreignBalance = await db.leave_balances.create({
    data: { company_id: companyB.id, employee_id: employeeB.id, leave_type_id: leaveTypeB.id, year: 2026, opening: 50 },
  });
  await assert.rejects(
    () => db.leave_applications.create({
      data: {
        company_id: companyA.id,
        employee_id: employeeA.id,
        leave_type_id: leaveTypeB.id,
        from_date: new Date('2026-12-20T00:00:00.000Z'),
        to_date: new Date('2026-12-20T00:00:00.000Z'),
        days: 1,
        reason: 'Cross-company leave type probe',
        status: 'pending',
      },
    }),
    (error) => error.code === 'P2003',
  );
  const foreignApplication = await db.leave_applications.create({
    data: {
      company_id: companyB.id,
      employee_id: employeeB.id,
      leave_type_id: leaveTypeB.id,
      from_date: new Date('2026-12-20T00:00:00.000Z'),
      to_date: new Date('2026-12-20T00:00:00.000Z'),
      days: 1,
      reason: 'Company B leave application',
      status: 'pending',
    },
  });

  t.after(async () => {
    await db.leave_applications.deleteMany({ where: { employee_id: { in: [employeeA.id, employeeB.id] } } });
    await db.leave_balances.deleteMany({ where: { employee_id: { in: [employeeA.id, employeeB.id] } } });
    await db.leave_policy_versions.deleteMany({ where: { leave_type_id: { in: [leaveTypeA.id, leaveTypeB.id, leaveTypeDeleteA.id] } } });
    await db.employee_leave_locks.deleteMany({ where: { employee_id: { in: [employeeA.id, employeeB.id] } } });
    await db.attendance.deleteMany({ where: { employee_id: { in: [employeeA.id, employeeB.id] } } });
    await db.employees.deleteMany({ where: { id: { in: [employeeA.id, employeeB.id] } } });
    await db.leave_types.deleteMany({ where: { id: { in: [leaveTypeA.id, leaveTypeB.id, leaveTypeDeleteA.id] } } });
    await db.companies.deleteMany({ where: { id: { in: [companyA.id, companyB.id] } } });
  });

  await t.test('all company A leave reads exclude company B leave type references', async () => {
    assert.deepEqual(await leave.getBalances(db, employeeA.id, companyA.id, 2026), []);
    assert.deepEqual(await leave.getAllBalances(db, companyA.id, 2026), []);
    assert.deepEqual(await leave.list(db, companyA.id, { employeeId: employeeA.id }), []);
    assert.deepEqual(await leave.myApplications(db, employeeA.id, companyA.id), []);
    assert.deepEqual(await leave.getPendingApprovals(db, companyA.id, true), []);
    assert.deepEqual(await leave.report(db, companyA.id, { employeeId: employeeA.id }), []);
    assert.deepEqual((await leave.calendar(db, companyA.id, 12, 2026)).leaves, []);

    const dashboard = await leave.dashboard(db, employeeA.id, companyA.id, true);
    assert.deepEqual(dashboard.balances, []);
    assert.deepEqual(dashboard.myPending, []);
    assert.equal(dashboard.pendingApprovals, 0);
  });

  await t.test('manual accrual leaves corrupted foreign leave-type balances untouched', async () => {
    await leave.manualAccrue(db, companyA.id, null);

    const foreignBalanceAfter = await db.leave_balances.findUnique({
      where: { id: foreignBalance.id },
      select: { opening: true, accrued: true, used: true, pending: true },
    });
    assert.deepEqual(foreignBalanceAfter, {
      opening: 50,
      accrued: corruptBalance.accrued,
      used: corruptBalance.used,
      pending: 0,
    });

    const currentISTYear = Number(new Date(Date.now() + 330 * 60 * 1000).toISOString().slice(0, 4));
    const ownBalance = await db.leave_balances.findUnique({
      where: {
        employee_id_leave_type_id_year: {
          employee_id: employeeA.id,
          leave_type_id: leaveTypeA.id,
          year: currentISTYear,
        },
      },
      select: { employee_id: true, leave_type_id: true },
    });
    assert.deepEqual(ownBalance, { employee_id: employeeA.id, leave_type_id: leaveTypeA.id });
  });

  await t.test('company A cannot approve, reject, cancel or adjust a foreign leave-type record', async () => {
    await assert.rejects(
      () => leave.approveLeave(db, foreignApplication.id, companyA.id, 'company-a-approver', null, true),
      { message: 'NOT_FOUND' },
    );
    await assert.rejects(
      () => leave.rejectLeave(db, corruptApplication.id, companyA.id, 'company-a-approver', 'Not a Company A leave type', null, true),
      { message: 'NOT_FOUND' },
    );
    await assert.rejects(
      () => leave.cancelLeave(db, corruptApplication.id, employeeA.id, companyA.id),
      { message: 'NOT_FOUND' },
    );
    await assert.rejects(
      () => leave._updateBalance(db, employeeA.id, leaveTypeB.id, 2026, companyA.id, { pendingDelta: 1 }),
      { message: 'INVALID_LEAVE_TYPE' },
    );

    const [application, balance] = await Promise.all([
      db.leave_applications.findUnique({ where: { id: corruptApplication.id }, select: { status: true } }),
      db.leave_balances.findUnique({ where: { id: corruptBalance.id }, select: { opening: true, pending: true } }),
    ]);
    assert.equal(application.status, 'pending');
    assert.equal(balance.opening, 50);
    assert.equal(balance.pending, 0);
  });

  await t.test('company A cannot submit a new application using Company B leave type', async () => {
    await assert.rejects(
      () => leave.apply(db, employeeA.id, companyA.id, {
        leaveTypeId: leaveTypeB.id,
        fromDate: '2026-12-17',
        toDate: '2026-12-17',
        reason: 'Attempt to use a foreign leave type',
      }),
      { message: 'INVALID_LEAVE_TYPE' },
    );
    assert.equal(
      await db.leave_applications.count({ where: { employee_id: employeeA.id, leave_type_id: leaveTypeB.id, from_date: new Date('2026-12-17T00:00:00.000Z') } }),
      0,
    );
  });

  await t.test('leave type update and delete reject foreign ownership and preserve same-company controls', async () => {
    const beforeForeign = await db.leave_types.findUnique({
      where: { id: leaveTypeB.id },
      select: { name: true, is_active: true, deleted_at: true },
    });

    await assert.rejects(
      () => leave.updateLeaveType(db, leaveTypeB.id, companyA.id, { name: 'Company A takeover' }, { userId: 'leave-owner-actor' }),
      { message: 'NOT_FOUND' },
    );
    await assert.rejects(
      () => leave.deleteLeaveType(db, leaveTypeB.id, companyA.id, { userId: 'leave-owner-actor' }),
      { message: 'NOT_FOUND' },
    );

    const afterForeign = await db.leave_types.findUnique({
      where: { id: leaveTypeB.id },
      select: { name: true, is_active: true, deleted_at: true },
    });
    assert.deepEqual(afterForeign, beforeForeign);

    const updatedOwn = await leave.updateLeaveType(db, leaveTypeA.id, companyA.id, { name: 'Company A Annual Leave Updated', effectiveFrom: new Date().toISOString().slice(0, 10) }, { userId: 'leave-owner-actor' });
    assert.equal(updatedOwn.name, 'Company A Annual Leave Updated');

    await leave.deleteLeaveType(db, leaveTypeDeleteA.id, companyA.id, { userId: 'leave-owner-actor' });
    const deletedOwn = await db.leave_types.findUnique({
      where: { id: leaveTypeDeleteA.id },
      select: { is_active: true, deleted_at: true },
    });
    assert.equal(deletedOwn.is_active, false);
    assert.ok(deletedOwn.deleted_at);
  });
});
