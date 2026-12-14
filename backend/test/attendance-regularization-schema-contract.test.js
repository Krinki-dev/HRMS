'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('../modules/attendance/attendance.service');
const settingsService = require('../modules/settings/settings.service');
const eventNotifier = require('../modules/notifications/event-notifier.service');
const leaveService = require('../modules/leave/leave.service');

const COMPANY_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const EMPLOYEE_A = '11111111-1111-4111-8111-111111111111';
const EMPLOYEE_B = '22222222-2222-4222-8222-222222222222';

test('regularization submission uses only Prisma fields declared by the model', async () => {
  let duplicateWhere;
  let createData;
  const date = new Date('2026-11-28T00:00:00.000Z');
  const requestedCheckIn = new Date('2026-11-28T03:30:00.000Z');
  const requestedCheckOut = new Date('2026-11-28T12:30:00.000Z');

  const db = {
    employees: {
      findFirst: async ({ where }) => {
        assert.deepEqual(where, { id: EMPLOYEE_A, company_id: COMPANY_A, deleted_at: null });
        return { id: EMPLOYEE_A };
      },
    },
    regularization_requests: {
      findFirst: async ({ where }) => { duplicateWhere = where; return null; },
      create: async ({ data }) => { createData = data; return data; },
    },
  };

  await service.submitRegularization(db, EMPLOYEE_A, COMPANY_A, {
    date: '2026-11-28',
    requestedCheckIn: requestedCheckIn.toISOString(),
    requestedCheckOut: requestedCheckOut.toISOString(),
    reason: 'Please correct my attendance',
  });

  assert.deepEqual(duplicateWhere, {
    employee_id: EMPLOYEE_A,
    date,
    status: 'pending',
  });
  assert.deepEqual(createData, {
    employee_id: EMPLOYEE_A,
    date,
    requested_checkin: requestedCheckIn,
    requested_checkout: requestedCheckOut,
    reason: 'Please correct my attendance',
    status: 'pending',
  });
  assert.equal(Object.hasOwn(createData, 'company_id'), false);
  assert.equal(Object.hasOwn(createData, 'requested_check_in'), false);
  assert.equal(Object.hasOwn(createData, 'requested_check_out'), false);
});

test('pending regularizations are joined to employees under the authenticated company', async () => {
  let sql = '';
  let values = [];
  const expected = [{
    id: 'request-a',
    employee_id: EMPLOYEE_A,
    date: new Date('2026-11-28T00:00:00.000Z'),
    requested_checkin: null,
    requested_checkout: null,
    reason: 'Attendance correction',
    status: 'pending',
    employee: { id: EMPLOYEE_A, first_name: 'A', last_name: 'Employee', employee_code: 'A-001' },
  }];
  const db = {
    $queryRaw: async (strings, ...params) => {
      sql = strings.join('');
      values = params;
      return expected;
    },
  };

  const result = await service.getPendingRegularizations(db, COMPANY_A);

  assert.match(sql, /INNER JOIN employees AS e ON e\.id = rr\.employee_id/);
  assert.match(sql, /e\.company_id =/);
  assert.match(sql, /e\.deleted_at IS NULL/);
  assert.deepEqual(values, [COMPANY_A]);
  assert.deepEqual(result, expected);
});

test('approval rejects a foreign-company request before attendance or status writes', async () => {
  let attendanceWrite = false;
  let requestWrite = false;
  let employeeQuery;
  const tx = {
    regularization_requests: {
      findFirst: async ({ where }) => {
        assert.deepEqual(where, { id: 'request-b', status: 'pending' });
        return {
          id: 'request-b',
          employee_id: EMPLOYEE_B,
          date: new Date('2026-11-28T00:00:00.000Z'),
          requested_checkin: null,
          requested_checkout: null,
        };
      },
      updateMany: async () => { requestWrite = true; return { count: 1 }; },
    },
    employees: {
      findFirst: async ({ where }) => { employeeQuery = where; return null; },
    },
    attendance: {
      upsert: async () => { attendanceWrite = true; },
    },
  };
  const db = { $transaction: async (callback) => callback(tx) };

  await assert.rejects(
    service.approveRegularization(db, 'request-b', COMPANY_A, 'manager-a'),
    /NOT_FOUND/
  );
  assert.deepEqual(employeeQuery, { id: EMPLOYEE_B, company_id: COMPANY_A, deleted_at: null });
  assert.equal(attendanceWrite, false);
  assert.equal(requestWrite, false);
});

test('approval uses the schema-declared requested_checkin and requested_checkout fields', async () => {
  let attendanceArgs;
  let updateArgs;
  const requestedCheckIn = new Date('2026-11-28T03:30:00.000Z');
  const requestedCheckOut = new Date('2026-11-28T12:30:00.000Z');
  const tx = {
    regularization_requests: {
      findFirst: async () => ({
        id: 'request-a',
        employee_id: EMPLOYEE_A,
        date: new Date('2026-11-28T00:00:00.000Z'),
        requested_checkin: requestedCheckIn,
        requested_checkout: requestedCheckOut,
      }),
      updateMany: async (args) => { updateArgs = args; return { count: 1 }; },
    },
    employees: {
      findFirst: async ({ where }) => {
        assert.deepEqual(where, { id: EMPLOYEE_A, company_id: COMPANY_A, deleted_at: null });
        return { id: EMPLOYEE_A };
      },
    },
    attendance: {
      upsert: async (args) => { attendanceArgs = args; },
    },
  };
  const db = { $transaction: async (callback, options) => {
    assert.equal(options.isolationLevel, 'Serializable');
    return callback(tx);
  } };

  await service.approveRegularization(db, 'request-a', COMPANY_A, 'manager-a');

  assert.equal(attendanceArgs.update.check_in, requestedCheckIn);
  assert.equal(attendanceArgs.update.check_out, requestedCheckOut);
  assert.equal(attendanceArgs.create.check_in, requestedCheckIn);
  assert.equal(attendanceArgs.create.check_out, requestedCheckOut);
  assert.deepEqual(updateArgs.where, { id: 'request-a', status: 'pending' });
  assert.equal(updateArgs.data.status, 'approved');
  assert.equal(updateArgs.data.approved_by, 'manager-a');
  assert.ok(updateArgs.data.approved_at instanceof Date);
});

test('regularization notification does not send for a request whose employee is outside the company', async () => {
  let employeeQuery;
  let userQuery = false;
  const db = {
    regularization_requests: {
      findFirst: async ({ where }) => {
        assert.deepEqual(where, { id: 'request-b' });
        return { id: 'request-b', employee_id: EMPLOYEE_B };
      },
    },
    employees: {
      findFirst: async ({ where }) => { employeeQuery = where; return null; },
    },
    users: {
      findFirst: async () => { userQuery = true; return null; },
    },
  };

  await eventNotifier.notifyRegularizationDecision({
    db,
    tenantId: 'tenant-a',
    companyId: COMPANY_A,
    requestId: 'request-b',
    decision: 'approved',
  });

  assert.deepEqual(employeeQuery, { id: EMPLOYEE_B, company_id: COMPANY_A, deleted_at: null });
  assert.equal(userQuery, false);
});


test('check-in selects the effective employee shift using declared fields', async () => {
  let shiftQuery;
  const db = {
    employees: { findFirst: async () => ({ id: EMPLOYEE_A }) },
    attendance: {
      findFirst: async () => null,
      upsert: async () => {},
    },
    employee_shifts: {
      findFirst: async (args) => {
        shiftQuery = args;
        return { shift: { start_time: '09:00', late_grace_mins: 15 } };
      },
    },
  };

  await service.checkIn(db, COMPANY_A, EMPLOYEE_A);

  assert.equal(shiftQuery.where.employee_id, EMPLOYEE_A);
  assert.ok(shiftQuery.where.effective_from.lte instanceof Date);
  assert.deepEqual(shiftQuery.where.OR, [
    { effective_to: null },
    { effective_to: { gte: shiftQuery.where.effective_from.lte } },
  ]);
  assert.deepEqual(shiftQuery.where.shift, { company_id: COMPANY_A, deleted_at: null });
  assert.deepEqual(shiftQuery.orderBy, { effective_from: 'desc' });
});

test('check-out selects the effective employee shift using declared fields', async () => {
  let shiftQuery;
  const db = {
    employees: { findFirst: async () => ({ id: EMPLOYEE_A }) },
    attendance: {
      findFirst: async () => ({
        id: 'attendance-a',
        check_in: new Date(Date.now() - 8 * 60 * 60 * 1000),
        check_out: null,
      }),
      update: async () => {},
    },
    employee_shifts: {
      findFirst: async (args) => {
        shiftQuery = args;
        return { shift: { end_time: '18:00', total_hours: 8, early_leave_mins: 15 } };
      },
    },
  };

  await service.checkOut(db, COMPANY_A, EMPLOYEE_A);

  assert.equal(shiftQuery.where.employee_id, EMPLOYEE_A);
  assert.ok(shiftQuery.where.effective_from.lte instanceof Date);
  assert.deepEqual(shiftQuery.where.shift, { company_id: COMPANY_A, deleted_at: null });
});

test('shift creation writes the declared grace-period fields', async () => {
  let createData;
  const db = { shifts: { create: async ({ data }) => { createData = data; return data; } } };

  await settingsService.createShift(db, COMPANY_A, {
    name: 'General',
    startTime: '09:00',
    endTime: '18:00',
    lateGraceMins: 20,
    earlyLeaveMins: 10,
    weekOffs: ['sunday'],
  });

  assert.equal(createData.late_grace_mins, 20);
  assert.equal(createData.early_leave_mins, 10);
  assert.equal(Object.hasOwn(createData, 'late_grace_minutes'), false);
  assert.equal(Object.hasOwn(createData, 'early_grace_minutes'), false);
});

test('holiday creation supplies required year and declared recurrence/branch fields', async () => {
  let createData;
  const db = {
    holidays: {
      findFirst: async () => null,
      create: async ({ data }) => { createData = data; return data; },
    },
  };

  await settingsService.addHoliday(db, COMPANY_A, {
    date: '2026-08-15',
    name: 'Independence Day',
    type: 'national',
    recurringYearly: true,
    applicableBranches: ['branch-a', 'branch-b'],
  });

  assert.equal(createData.year, 2026);
  assert.equal(createData.recurring_yearly, true);
  assert.equal(createData.applicable_branches, JSON.stringify(['branch-a', 'branch-b']));
  assert.equal(Object.hasOwn(createData, 'is_recurring'), false);
  assert.equal(Object.hasOwn(createData, 'branch_id'), false);
});

test('overtime comp-off creates leave balance using only declared fields', async () => {
  let balanceArgs;
  const tx = {
    attendance: {
      findFirst: async () => ({
        id: 'attendance-a',
        employee_id: EMPLOYEE_A,
        date: new Date('2026-11-28T00:00:00.000Z'),
        overtime_hours: 8,
      }),
      updateMany: async ({ where, data }) => {
        assert.equal(where.ot_status, 'pending');
        assert.equal(data.ot_status, 'approved');
        return { count: 1 };
      },
    },
    leave_types: {
      findFirst: async ({ where }) => {
        assert.deepEqual(where, { company_id: COMPANY_A, code: 'CO', deleted_at: null });
        return { id: 'comp-off-type-a' };
      },
    },
    leave_balances: {
      upsert: async (args) => { balanceArgs = args; },
    },
  };
  const db = { $transaction: async (callback, options) => {
    assert.equal(options.isolationLevel, 'Serializable');
    return callback(tx);
  } };

  await service.approveOvertime(db, 'attendance-a', COMPANY_A, { type: 'comp_off' });

  assert.equal(balanceArgs.create.employee_id, EMPLOYEE_A);
  assert.equal(balanceArgs.create.leave_type_id, 'comp-off-type-a');
  assert.equal(balanceArgs.create.accrued, 1);
  assert.equal(Object.hasOwn(balanceArgs.create, 'company_id'), false);
});


test('pending regularization PostgreSQL join executes against the generated tenant schema', {
  skip: !process.env.DEV_TENANT_DATABASE_URL && 'DEV_TENANT_DATABASE_URL is not configured',
}, async () => {
  const { PrismaClient } = require('@prisma/client');
  const { randomUUID } = require('node:crypto');
  const db = new PrismaClient({
    datasources: { db: { url: process.env.DEV_TENANT_DATABASE_URL } },
  });

  try {
    const rows = await service.getPendingRegularizations(db, randomUUID());
    assert.deepEqual(rows, []);
  } finally {
    await db.$disconnect();
  }
});


test('regularization and overtime approvals are atomic and replay-safe in disposable PostgreSQL', {
  skip: !process.env.DEV_TENANT_DATABASE_URL && 'DEV_TENANT_DATABASE_URL is not configured',
}, async (t) => {
  const { PrismaClient } = require('@prisma/client');
  const { randomUUID } = require('node:crypto');
  const db = new PrismaClient({
    datasources: { db: { url: process.env.DEV_TENANT_DATABASE_URL } },
  });
  const company = await db.companies.create({ data: { name: `Attendance Atomicity ${randomUUID()}` } });
  const employee = await db.employees.create({
    data: {
      company_id: company.id,
      employee_code: `ATT-${randomUUID().slice(0, 8)}`,
      first_name: 'Attendance',
      last_name: 'Integration',
    },
  });
  const createdRequestIds = [];
  const createdAttendanceIds = [];
  let compOffType;
  t.after(async () => {
    await db.attendance.deleteMany({ where: { employee_id: employee.id } });
    await db.regularization_requests.deleteMany({ where: { employee_id: employee.id } });
    await db.leave_balances.deleteMany({ where: { employee_id: employee.id } });
    if (compOffType) await db.leave_types.deleteMany({ where: { id: compOffType.id } });
    await db.employees.deleteMany({ where: { id: employee.id } });
    await db.companies.deleteMany({ where: { id: company.id } });
    await db.$disconnect();
  });

  await t.test('attendance write failure rolls back the regularization decision', async () => {
    const request = await db.regularization_requests.create({
      data: {
        employee_id: employee.id,
        date: new Date('2027-01-11T00:00:00.000Z'),
        requested_checkin: new Date('2027-01-11T03:30:00.000Z'),
        requested_checkout: new Date('2027-01-11T12:30:00.000Z'),
        reason: 'PostgreSQL rollback injection test',
      },
    });
    createdRequestIds.push(request.id);
    const failingDb = {
      $transaction: (callback, options) => db.$transaction((tx) => {
        const wrapped = new Proxy(tx, {
          get(target, property) {
            if (property === 'attendance') {
              return new Proxy(target.attendance, {
                get(delegate, method) {
                  if (method === 'upsert') return async () => { throw new Error('INJECTED_ATTENDANCE_WRITE_FAILURE'); };
                  const value = Reflect.get(delegate, method, delegate);
                  return typeof value === 'function' ? value.bind(delegate) : value;
                },
              });
            }
            const value = Reflect.get(target, property, target);
            return typeof value === 'function' ? value.bind(target) : value;
          },
        });
        return callback(wrapped);
      }, options),
    };
    await assert.rejects(
      service.approveRegularization(failingDb, request.id, company.id, randomUUID()),
      /INJECTED_ATTENDANCE_WRITE_FAILURE/
    );
    const unchanged = await db.regularization_requests.findFirst({ where: { id: request.id } });
    const attendance = await db.attendance.findFirst({ where: { employee_id: employee.id, date: request.date } });
    assert.equal(unchanged.status, 'pending');
    assert.equal(attendance, null);
  });

  await t.test('concurrent regularization replays produce one attendance decision', async () => {
    const request = await db.regularization_requests.create({
      data: {
        employee_id: employee.id,
        date: new Date('2027-01-12T00:00:00.000Z'),
        requested_checkin: new Date('2027-01-12T03:30:00.000Z'),
        requested_checkout: new Date('2027-01-12T12:30:00.000Z'),
        reason: 'PostgreSQL concurrent approval test',
      },
    });
    createdRequestIds.push(request.id);
    const outcomes = await Promise.allSettled([
      service.approveRegularization(db, request.id, company.id, randomUUID()),
      service.approveRegularization(db, request.id, company.id, randomUUID()),
    ]);
    assert.equal(outcomes.filter((result) => result.status === 'fulfilled').length, 1);
    const decided = await db.regularization_requests.findFirst({ where: { id: request.id } });
    const attendance = await db.attendance.findFirst({ where: { employee_id: employee.id, date: request.date } });
    assert.equal(decided.status, 'approved');
    assert.ok(attendance?.regularized);
  });

  await t.test('concurrent overtime replays credit comp-off exactly once', async () => {
    compOffType = await db.leave_types.create({
      data: { company_id: company.id, name: 'Comp Off', code: `CO${randomUUID().slice(0, 6)}` },
    });
    // The service looks up the canonical CO code.
    await db.leave_types.update({ where: { id: compOffType.id }, data: { code: 'CO' } });
    const record = await db.attendance.create({
      data: {
        employee_id: employee.id,
        date: new Date('2027-01-13T00:00:00.000Z'),
        overtime_hours: 8,
        ot_status: 'pending',
      },
    });
    createdAttendanceIds.push(record.id);
    const outcomes = await Promise.allSettled([
      service.approveOvertime(db, record.id, company.id, { type: 'comp_off' }),
      service.approveOvertime(db, record.id, company.id, { type: 'comp_off' }),
    ]);
    assert.equal(outcomes.filter((result) => result.status === 'fulfilled').length, 1);
    const balance = await db.leave_balances.findFirst({
      where: { employee_id: employee.id, leave_type_id: compOffType.id, year: 2027 },
    });
    assert.equal(balance.accrued, 1);
    const decided = await db.attendance.findFirst({ where: { id: record.id } });
    assert.equal(decided.ot_status, 'approved');
    assert.equal(decided.ot_type, 'comp_off');
  });
});


test('Attendance and Leave ignore a foreign-company employee shift in disposable PostgreSQL', {
  skip: !process.env.DEV_TENANT_DATABASE_URL && 'DEV_TENANT_DATABASE_URL is not configured',
}, async (t) => {
  const { PrismaClient } = require('@prisma/client');
  const { randomUUID } = require('node:crypto');
  const db = new PrismaClient({
    datasources: { db: { url: process.env.DEV_TENANT_DATABASE_URL } },
  });
  const companyA = await db.companies.create({ data: { name: `Shift Reader A ${randomUUID()}` } });
  const companyB = await db.companies.create({ data: { name: `Shift Reader B ${randomUUID()}` } });
  const employee = await db.employees.create({
    data: {
      company_id: companyA.id,
      employee_code: `SHIFT-${randomUUID().slice(0, 8)}`,
      first_name: 'Shift',
      last_name: 'Reader',
    },
  });
  const foreignShift = await db.shifts.create({
    data: {
      company_id: companyB.id,
      name: 'Foreign Monday Off',
      start_time: '00:00',
      end_time: '08:00',
      late_grace_mins: 0,
      week_offs: JSON.stringify(['monday']),
    },
  });
  await db.employee_shifts.create({
    data: { employee_id: employee.id, shift_id: foreignShift.id, effective_from: new Date('2020-01-01T00:00:00.000Z') },
  });
  t.after(async () => {
    await db.attendance.deleteMany({ where: { employee_id: employee.id } });
    await db.employee_shifts.deleteMany({ where: { employee_id: employee.id } });
    await db.employees.deleteMany({ where: { id: employee.id } });
    await db.shifts.deleteMany({ where: { id: foreignShift.id } });
    await db.companies.deleteMany({ where: { id: { in: [companyA.id, companyB.id] } } });
    await db.$disconnect();
  });

  await service.checkIn(db, companyA.id, employee.id);
  const today = new Date();
  today.setMinutes(today.getMinutes() + 330);
  const todayKey = today.toISOString().slice(0, 10);
  const todayRecord = await db.attendance.findFirst({
    where: { employee_id: employee.id, date: new Date(todayKey) },
  });
  assert.equal(todayRecord.late_arrival, false, 'foreign-company midnight shift must not mark employee late');

  const leaveDays = await leaveService.calculateDays(db, companyA.id, employee.id, {
    fromDate: '2026-12-14',
    toDate: '2026-12-14',
    halfDay: false,
  });
  assert.equal(leaveDays.days, 1, 'foreign-company Monday-off rule must not reduce Company A leave days');
});
