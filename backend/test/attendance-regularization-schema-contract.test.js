'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('../modules/attendance/attendance.service');
const eventNotifier = require('../modules/notifications/event-notifier.service');

const COMPANY_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const EMPLOYEE_A = '11111111-1111-4111-8111-111111111111';
const EMPLOYEE_B = '22222222-2222-4222-8222-222222222222';

const employeeLockQueryRaw = async (strings, ...params) => {
  const sql = strings.join('');
  return sql.includes('FROM employees') || sql.includes('FROM leave_types')
    ? [{ id: params[0] }]
    : [];
};

test('regularization submission uses only Prisma fields declared by the model', async () => {
  let duplicateWhere;
  let createData;
  const date = new Date('2026-11-28T00:00:00.000Z');
  const requestedCheckIn = new Date('2026-11-28T03:30:00.000Z');
  const requestedCheckOut = new Date('2026-11-28T14:00:00.000Z');

  const tx = {
    $queryRaw: employeeLockQueryRaw,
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
  const db = { $transaction: async (callback, options) => {
    assert.deepEqual(options, { isolationLevel: 'Serializable' });
    return callback(tx);
  } };

  await service.submitRegularization(db, EMPLOYEE_A, COMPANY_A, {
    date: '2026-11-28',
    requestedCheckIn: requestedCheckIn.toISOString(),
    requestedCheckOut: requestedCheckOut.toISOString(),
    reason: 'Please correct my attendance',
  });

  assert.deepEqual(duplicateWhere, {
    company_id: COMPANY_A,
    employee_id: EMPLOYEE_A,
    date,
    status: 'pending',
  });
  assert.deepEqual(createData, {
    company_id: COMPANY_A,
    employee_id: EMPLOYEE_A,
    date,
    requested_checkin: requestedCheckIn,
    requested_checkout: requestedCheckOut,
    reason: 'Please correct my attendance',
    status: 'pending',
  });
  assert.equal(createData.company_id, COMPANY_A);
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

  assert.match(sql, /INNER JOIN employees AS e\s+ON e\.company_id = rr\.company_id AND e\.id = rr\.employee_id/);
  assert.match(sql, /e\.company_id =/);
  assert.match(sql, /e\.deleted_at IS NULL/);
  assert.deepEqual(values, [COMPANY_A, true, '']);
  assert.deepEqual(result, expected);
});

test('approval rejects a foreign-company request in the ownership-bound lookup before writes', async () => {
  let sql = '';
  let values = [];
  let attendanceWrite = false;
  let requestWrite = false;
  const db = {
    $transaction: (callback) => callback(db),
    $queryRaw: async (strings, ...params) => {
      const query = strings.join('');
      if (query.includes('FROM employees')) return [{ id: params[0] }];
      sql = query;
      values = params;
      return [];
    },
    regularization_requests: {
      updateMany: async () => { requestWrite = true; return { count: 1 }; },
    },
    attendance: {
      upsert: async () => { attendanceWrite = true; },
    },
  };

  await assert.rejects(
    service.approveRegularization(db, 'request-b', COMPANY_A, 'manager-a'),
    /NOT_FOUND/
  );
  assert.match(sql, /INNER JOIN employees AS e\s+ON e\.company_id = rr\.company_id AND e\.id = rr\.employee_id/);
  assert.match(sql, /rr\.id =/);
  assert.match(sql, /rr\.status =/);
  assert.match(sql, /e\.company_id =/);
  assert.match(sql, /e\.deleted_at IS NULL/);
  assert.deepEqual(values, ['request-b', COMPANY_A, 'pending']);
  assert.equal(attendanceWrite, false);
  assert.equal(requestWrite, false);
});

test('approval uses the schema-declared requested_checkin and requested_checkout fields', async () => {
  let attendanceArgs;
  let updateArgs;
  const requestedCheckIn = new Date('2026-11-28T03:30:00.000Z');
  const requestedCheckOut = new Date('2026-11-28T14:00:00.000Z');
  let sql = '';
  let values = [];
  const db = {
    $transaction: (callback) => callback(db),
    $queryRaw: async (strings, ...params) => {
      const query = strings.join('');
      if (query.includes('FROM employees')) return [{ id: params[0] }];
      sql = query;
      values = params;
      return [{
        id: 'request-a',
        employee_id: EMPLOYEE_A,
        date: new Date('2026-11-28T00:00:00.000Z'),
        requested_checkin: requestedCheckIn,
        requested_checkout: requestedCheckOut,
      }];
    },
    regularization_requests: {
      updateMany: async (args) => { updateArgs = args; return { count: 1 }; },
    },
    employee_shifts: {
      findFirst: async () => ({
        shift: { total_hours: 9, start_time: '09:00', end_time: '18:00', late_grace_mins: 15, early_leave_mins: 15 },
      }),
    },
    attendance: {
      upsert: async (args) => { attendanceArgs = args; },
    },
  };

  await service.approveRegularization(db, 'request-a', COMPANY_A, 'manager-a');

  assert.match(sql, /INNER JOIN employees AS e\s+ON e\.company_id = rr\.company_id AND e\.id = rr\.employee_id/);
  assert.match(sql, /e\.company_id =/);
  assert.deepEqual(values, ['request-a', COMPANY_A, 'pending']);
  assert.equal(attendanceArgs.update.check_in, requestedCheckIn);
  assert.equal(attendanceArgs.update.check_out, requestedCheckOut);
  assert.equal(attendanceArgs.create.check_in, requestedCheckIn);
  assert.equal(attendanceArgs.create.check_out, requestedCheckOut);
  assert.equal(attendanceArgs.update.overtime_hours, 1.5);
  assert.equal(attendanceArgs.update.ot_status, 'pending');
  assert.equal(attendanceArgs.update.ot_type, null);
  assert.equal(attendanceArgs.create.overtime_hours, 1.5);
  assert.deepEqual(updateArgs, {
    where: { id: 'request-a', company_id: COMPANY_A, employee_id: EMPLOYEE_A, status: 'pending' },
    data: { status: 'approved', approved_by: 'manager-a', approved_at: updateArgs.data.approved_at },
  });
  assert.ok(updateArgs.data.approved_at instanceof Date);
});

test('regularization notification scopes the request lookup through its company-owned employee', async () => {
  let sql = '';
  let values = [];
  let employeeQuery = false;
  let userQuery = false;
  const db = {
    $queryRaw: async (strings, ...params) => {
      sql = strings.join('');
      values = params;
      return [];
    },
    employees: {
      findFirst: async () => { employeeQuery = true; return null; },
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

  assert.match(sql, /INNER JOIN employees AS e\s+ON e\.company_id = rr\.company_id AND e\.id = rr\.employee_id/);
  assert.match(sql, /rr\.id =/);
  assert.match(sql, /e\.company_id =/);
  assert.match(sql, /e\.deleted_at IS NULL/);
  assert.deepEqual(values, ['request-b', COMPANY_A]);
  assert.equal(employeeQuery, false, 'foreign regularization requests must be filtered before employee lookup');
  assert.equal(userQuery, false, 'foreign regularization requests must not trigger notifications');
});


test('check-in selects the effective employee shift using declared fields', async () => {
  let shiftQuery;
  const db = {
    $transaction: (callback) => callback(db),
    $queryRaw: employeeLockQueryRaw,
    employees: { findFirst: async () => ({ id: EMPLOYEE_A }) },
    attendance: {
      findFirst: async () => null,
      create: async () => {},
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
  assert.equal(shiftQuery.where.shift.company_id, COMPANY_A);
  assert.equal(shiftQuery.where.shift.is_active, true);
  assert.deepEqual(shiftQuery.orderBy, { effective_from: 'desc' });
});

test('check-out selects the effective employee shift using declared fields', async () => {
  let shiftQuery;
  const db = {
    $transaction: (callback) => callback(db),
    $queryRaw: employeeLockQueryRaw,
    employees: { findFirst: async () => ({ id: EMPLOYEE_A }) },
    attendance: {
      findFirst: async () => ({
        id: 'attendance-a',
        check_in: new Date(Date.now() - 8 * 60 * 60 * 1000),
        check_out: null,
      }),
      updateMany: async () => ({ count: 1 }),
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
  assert.equal(shiftQuery.where.deleted_at, null, 'soft-deleted shift assignments must be ignored');
});

test('shift creation writes the declared grace-period fields', async () => {
  let createData;
  const db = {
    shifts: { create: async ({ data }) => { createData = data; return data; } },
    $transaction: async (callback) => callback({
      shifts: { create: async ({ data }) => { createData = data; return data; } },
      audit_logs: { create: async () => ({ id: 'audit-shift-create' }) },
    }),
  };

  await service.createShift(db, COMPANY_A, {
    name: 'General',
    startTime: '09:00',
    endTime: '18:00',
    lateGraceMinutes: 20,
    earlyGraceMinutes: 10,
    weekOffs: ['sunday'],
  }, { userId: 'manager-a' });

  assert.equal(createData.late_grace_mins, 20);
  assert.equal(createData.early_leave_mins, 10);
  assert.equal(Object.hasOwn(createData, 'late_grace_minutes'), false);
  assert.equal(Object.hasOwn(createData, 'early_grace_minutes'), false);
});

test('holiday creation supplies required year and declared recurrence/branch fields', async () => {
  let createData;
  const db = { holidays: { create: async ({ data }) => { createData = data; return data; } } };

  await service.addHoliday(db, COMPANY_A, {
    date: '2026-08-15',
    name: 'Independence Day',
    type: 'national',
    isRecurring: true,
    branchIds: ['branch-a', 'branch-b'],
  });

  assert.equal(createData.year, 2026);
  assert.equal(createData.recurring_yearly, true);
  assert.equal(createData.applicable_branches, JSON.stringify(['branch-a', 'branch-b']));
  assert.equal(Object.hasOwn(createData, 'is_recurring'), false);
  assert.equal(Object.hasOwn(createData, 'branch_id'), false);
});

test('overtime comp-off creates leave balance using only declared fields', async () => {
  let balanceArgs;
  const db = {
    $transaction: (callback) => callback(db),
    $queryRaw: employeeLockQueryRaw,
    attendance: {
      findFirst: async () => ({
        id: 'attendance-a',
        employee_id: EMPLOYEE_A,
        date: new Date('2026-11-28T00:00:00.000Z'),
        overtime_hours: 8,
      }),
      updateMany: async () => ({ count: 1 }),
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

  await service.approveOvertime(db, 'attendance-a', COMPANY_A, { type: 'comp_off' });

  assert.equal(balanceArgs.create.employee_id, EMPLOYEE_A);
  assert.equal(balanceArgs.create.leave_type_id, 'comp-off-type-a');
  assert.equal(balanceArgs.create.accrued, 1);
  assert.equal(balanceArgs.create.company_id, COMPANY_A);
  assert.equal(balanceArgs.where.company_id, COMPANY_A);
});


test('comp-off accrual is proportional to overtime hours and shift length', async () => {
  let balanceArgs;
  const db = {
    $transaction: (callback) => callback(db),
    $queryRaw: employeeLockQueryRaw,
    attendance: {
      findFirst: async () => ({
        id: 'attendance-half',
        employee_id: EMPLOYEE_A,
        date: new Date('2026-11-28T00:00:00.000Z'),
        overtime_hours: 4,
      }),
      updateMany: async () => ({ count: 1 }),
    },
    leave_types: { findFirst: async () => ({ id: 'comp-off-type-a' }) },
    employee_shifts: {
      findFirst: async () => ({ shift: { total_hours: 8 } }),
    },
    leave_balances: { upsert: async (args) => { balanceArgs = args; } },
  };

  await service.approveOvertime(db, 'attendance-half', COMPANY_A, { type: 'comp_off' });
  assert.equal(balanceArgs.create.accrued, 0.5);
});

test('paid overtime approval requires a configured salary structure multiplier', async () => {
  let claimed = false;
  const db = {
    $transaction: (callback) => callback(db),
    $queryRaw: employeeLockQueryRaw,
    attendance: {
      findFirst: async () => ({
        id: 'attendance-pay',
        employee_id: EMPLOYEE_A,
        date: new Date('2026-11-28T00:00:00.000Z'),
        overtime_hours: 2,
      }),
      updateMany: async () => { claimed = true; return { count: 1 }; },
    },
    employee_salaries: {
      findMany: async () => [{
        salary_structure: { company_id: COMPANY_A, deleted_at: null, components: JSON.stringify([{ code: 'overtime', value: 1.5 }]) },
      }],
    },
  };

  await service.approveOvertime(db, 'attendance-pay', COMPANY_A, { type: 'pay' });
  assert.equal(claimed, true);
});

test('paid overtime approval fails when no multiplier is configured', async () => {
  const db = {
    $transaction: (callback) => callback(db),
    $queryRaw: employeeLockQueryRaw,
    attendance: {
      findFirst: async () => ({
        id: 'attendance-pay',
        employee_id: EMPLOYEE_A,
        date: new Date('2026-11-28T00:00:00.000Z'),
        overtime_hours: 2,
      }),
      updateMany: async () => ({ count: 1 }),
    },
    employee_salaries: {
      findMany: async () => [{ salary_structure: { company_id: COMPANY_A, deleted_at: null, components: '[]' } }],
    },
  };

  await assert.rejects(
    service.approveOvertime(db, 'attendance-pay', COMPANY_A, { type: 'pay' }),
    /OT_RATE_NOT_CONFIGURED/
  );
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
