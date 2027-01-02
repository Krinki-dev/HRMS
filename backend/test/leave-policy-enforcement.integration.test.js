'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const DATABASE_URL = process.env.DEV_TENANT_DATABASE_URL;

test('Leave application enforces configured Leave Type policies', {
  skip: !DATABASE_URL && 'DEV_TENANT_DATABASE_URL is not configured',
}, async (t) => {
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });
  const leave = require('../modules/leave/leave.service');
  const company = await db.companies.create({ data: { name: 'Leave Policy Enforcement' } });
  const employee = await db.employees.create({
    data: {
      company_id: company.id,
      employee_code: `LVP-${Date.now()}`,
      first_name: 'Policy',
      last_name: 'Tester',
      gender: 'male',
      status: 'active',
      date_of_joining: new Date('2020-01-01T00:00:00.000Z'),
    },
  });
  const suffix = employee.id.slice(0, 8);
  const createdTypes = [];
  const balanceYears = new Set([new Date().getFullYear(), new Date().getFullYear() + 1]);
  const createType = async (name, policy) => {
    const type = await db.leave_types.create({
      data: {
        company_id: company.id,
        name,
        code: `P-${suffix}-${createdTypes.length}`,
        accrual_type: 'yearly',
        min_days_per_app: 0.5,
        is_active: true,
        ...policy,
      },
    });
    createdTypes.push(type);
    await db.leave_balances.createMany({
      data: [...balanceYears].map((year) => ({
        company_id: company.id,
        employee_id: employee.id, leave_type_id: type.id, year,
        opening: 20, accrued: 0, used: 0, pending: 0,
      })),
      skipDuplicates: true,
    });
    await db.leave_policy_versions.create({
      data: {
        leave_type_id: type.id,
        version_number: 1,
        effective_from: new Date(`${addDays(todayKey, -1)}T00:00:00.000Z`),
        policy_snapshot: {
        name: type.name, code: type.code, is_paid: type.is_paid,
        accrual_type: type.accrual_type, accrual_days: type.accrual_days,
        accrual_from: type.accrual_from, prorate_first_month: type.prorate_first_month,
        max_balance: type.max_balance, carry_forward: type.carry_forward,
        max_carry_forward: type.max_carry_forward, encashable: type.encashable,
        min_days_per_app: type.min_days_per_app, max_days_per_app: type.max_days_per_app,
        advance_notice_days: type.advance_notice_days, allow_past_date: type.allow_past_date,
        gap_between_apps_days: type.gap_between_apps_days, half_day_allowed: type.half_day_allowed,
        document_required: type.document_required, document_after_days: type.document_after_days,
        gender_specific: type.gender_specific, min_service_months: type.min_service_months,
        is_active: type.is_active,
      },
      },
    });
    return type;
  };
  const addDays = (key, count) => {
    const date = new Date(`${key}T00:00:00.000Z`);
    date.setUTCDate(date.getUTCDate() + count);
    return date.toISOString().slice(0, 10);
  };
  const today = new Date();
  today.setMinutes(today.getMinutes() + 330);
  const todayKey = today.toISOString().slice(0, 10);
  const nextWeekday = (key) => {
    let date = key;
    do {
      date = addDays(date, 1);
      const weekday = new Date(`${date}T00:00:00.000Z`).getUTCDay();
      if (weekday !== 0 && weekday !== 6) return date;
    } while (true);
  };
  const businessDays = (start, count) => {
    const dates = [];
    let date = start;
    while (dates.length < count) {
      const weekday = new Date(`${date}T00:00:00.000Z`).getUTCDay();
      if (weekday !== 0 && weekday !== 6) dates.push(date);
      date = addDays(date, 1);
    }
    return dates;
  };
  const futureDay = nextWeekday(addDays(todayKey, 10));
  const futureFourDays = businessDays(futureDay, 4);
  const apply = (type, fromDate, toDate = fromDate, extra = {}) => leave.apply(db, employee.id, company.id, {
    leaveTypeId: type.id, fromDate, toDate, reason: 'Policy enforcement test', ...extra,
  });

  t.after(async () => {
    await db.leave_applications.deleteMany({ where: { employee_id: employee.id } });
    await db.leave_balances.deleteMany({ where: { employee_id: employee.id } });
    await db.employee_leave_locks.deleteMany({ where: { employee_id: employee.id } });
    await db.leave_policy_versions.deleteMany({ where: { leave_type_id: { in: createdTypes.map((type) => type.id) } } });
    await db.leave_types.deleteMany({ where: { company_id: company.id } });
    await db.employees.deleteMany({ where: { id: employee.id } });
    await db.companies.deleteMany({ where: { id: company.id } });
    await db.$disconnect();
  });

  await t.test('past-date, advance-notice and half-day policies are enforced', async () => {
    const noPast = await createType('No Past', { allow_past_date: false });
    await assert.rejects(() => apply(noPast, addDays(todayKey, -1)), { message: 'PAST_DATE_NOT_ALLOWED' });

    const notice = await createType('Notice', { advance_notice_days: 3 });
    await assert.rejects(() => apply(notice, addDays(todayKey, 1)), { message: 'ADVANCE_NOTICE_REQUIRED' });

    const noHalf = await createType('No Half Day', { half_day_allowed: false });
    await assert.rejects(() => apply(noHalf, futureDay, futureDay, { halfDay: true }), { message: 'HALF_DAY_NOT_ALLOWED' });
  });

  await t.test('minimum and maximum application durations are enforced', async () => {
    const bounded = await createType('Bounded', { min_days_per_app: 2, max_days_per_app: 3 });
    await assert.rejects(() => apply(bounded, futureDay), { message: 'MINIMUM_DAYS_NOT_MET' });
    await assert.rejects(() => apply(bounded, futureFourDays[0], futureFourDays[3]), { message: 'MAXIMUM_DAYS_EXCEEDED' });
  });

  await t.test('gender and document requirements are enforced', async () => {
    const femaleOnly = await createType('Female Only', { gender_specific: 'female' });
    await assert.rejects(() => apply(femaleOnly, futureDay), { message: 'GENDER_NOT_ELIGIBLE' });

    const alwaysDocument = await createType('Document Always', { document_required: 'always' });
    await assert.rejects(() => apply(alwaysDocument, futureDay), { message: 'DOCUMENT_REQUIRED' });

    const afterDocument = await createType('Document After Days', { document_required: 'after_days', document_after_days: 2 });
    await assert.rejects(() => apply(afterDocument, futureFourDays[0], futureFourDays[2]), { message: 'DOCUMENT_REQUIRED' });
  });

  await t.test('Leave Type updates persist all application policy fields', async () => {
    const type = await createType('Update Policies', {});
    const updated = await leave.updateLeaveType(db, type.id, company.id, {
      minDaysPerApp: 1,
      maxDaysPerApp: 4,
      advanceNoticeDays: 5,
      allowPastDate: true,
      documentAfterDays: 3,
    }, { userId: "leave-policy-test-actor" });
    assert.equal(updated.min_days_per_app, 1);
    assert.equal(updated.max_days_per_app, 4);
    assert.equal(updated.advance_notice_days, 5);
    assert.equal(updated.allow_past_date, true);
    assert.equal(updated.document_after_days, 3);
  });
});
