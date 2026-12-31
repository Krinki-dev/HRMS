'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('../modules/attendance/attendance.service');

const companyA = 'company-a';
const employeeB = 'employee-b';

const employeeLockQueryRaw = async (strings, ...params) => {
  const sql = strings.join('');
  if (!sql.includes('FROM employees')) return [];
  return params[0] === 'employee-a' ? [{ id: params[0] }] : [];
};

test('check-in rejects an employee outside the authenticated company', async () => {
  let attendanceQueried = false;
  const db = {
    $transaction: async (callback) => callback(db),
    $queryRaw: employeeLockQueryRaw,
    employees: { findFirst: async () => null },
    attendance: { findFirst: async () => { attendanceQueried = true; return null; } },
  };
  await assert.rejects(service.checkIn(db, companyA, employeeB), /NOT_FOUND/);
  assert.equal(attendanceQueried, false);
});

test('check-in scopes the effective shift to the authenticated company and does not persist location or IP', async () => {
  let created;
  let shiftWhere;
  const db = {
    $transaction: async (callback) => callback(db),
    $queryRaw: employeeLockQueryRaw,
    employees: { findFirst: async () => ({ id: 'employee-a' }) },
    attendance: {
      findFirst: async () => null,
      create: async ({ data }) => { created = data; },
    },
    employee_shifts: {
      findFirst: async ({ where }) => { shiftWhere = where; return null; },
    },
  };
  await service.checkIn(db, companyA, 'employee-a');
  assert.deepEqual(shiftWhere.shift, { company_id: companyA, deleted_at: null, is_active: true });
  assert.equal(shiftWhere.deleted_at, null, 'soft-deleted assignments must not affect check-in');
  assert.equal(shiftWhere.employee_id, 'employee-a');
  assert.equal(created.location_lat, null);
  assert.equal(created.location_lng, null);
  assert.equal(created.ip_address, null);
});

test('check-out scopes the effective shift to the authenticated company', async () => {
  let shiftWhere;
  let updateWhere;
  const db = {
    $transaction: async (callback) => callback(db),
    $queryRaw: employeeLockQueryRaw,
    employees: { findFirst: async () => ({ id: 'employee-a' }) },
    attendance: {
      findFirst: async () => ({
        id: 'attendance-a',
        check_in: new Date(Date.now() - 9 * 60 * 60 * 1000),
        check_out: null,
      }),
      updateMany: async ({ where }) => { updateWhere = where; return { count: 1 }; },
    },
    employee_shifts: {
      findFirst: async ({ where }) => {
        shiftWhere = where;
        return { shift: { total_hours: 8, end_time: '18:00', early_leave_mins: 15 } };
      },
    },
  };
  await service.checkOut(db, companyA, 'employee-a');
  assert.deepEqual(shiftWhere.shift, { company_id: companyA, deleted_at: null, is_active: true });
  assert.equal(shiftWhere.deleted_at, null, 'soft-deleted assignments must not affect check-out');
  assert.equal(shiftWhere.employee_id, 'employee-a');
  assert.deepEqual(updateWhere, { id: 'attendance-a', check_out: null });
});

test('check-out rejects an employee outside the authenticated company', async () => {
  let attendanceQueried = false;
  const db = {
    $transaction: async (callback) => callback(db),
    $queryRaw: employeeLockQueryRaw,
    employees: { findFirst: async () => null },
    attendance: { findFirst: async () => { attendanceQueried = true; return null; } },
  };
  await assert.rejects(service.checkOut(db, companyA, employeeB), /NOT_FOUND/);
  assert.equal(attendanceQueried, false);
});


test('bulk attendance marking skips employees outside the company', async () => {
  let upsertCalled = false;
  const db = {
    $transaction: async (callback) => callback(db),
    $queryRaw: employeeLockQueryRaw,
    employees: { findFirst: async () => null },
    attendance: { upsert: async () => { upsertCalled = true; } },
    audit_logs: { create: async () => {} },
  };
  const result = await service.bulkMark(db, companyA, 'manager-a', {
    date: new Date().toISOString().slice(0, 10),
    records: [{ employeeId: employeeB, status: 'present' }],
  });
  assert.equal(result.saved, 0);
  assert.equal(result.errors.length, 1);
  assert.equal(upsertCalled, false);
});

test('regularization submission rejects an employee outside the company', async () => {
  let createCalled = false;
  const db = {
    $transaction: async (callback) => callback(db),
    $queryRaw: employeeLockQueryRaw,
    employees: { findFirst: async () => null },
    regularization_requests: {
      findFirst: async () => null,
      create: async () => { createCalled = true; },
    },
  };
  await assert.rejects(
    service.submitRegularization(db, employeeB, companyA, {
      date: '2026-11-28',
      reason: 'Please correct my attendance',
    }),
    /NOT_FOUND/
  );
  assert.equal(createCalled, false);
});

test('regularization rejection filters foreign requests in the company-bound lookup before update', async () => {
  let sql = '';
  let values = [];
  let updateCalled = false;
  const db = {
    $transaction: async (callback) => callback(db),
    $queryRaw: async (strings, ...params) => {
      const query = strings.join('');
      if (query.includes('FROM employees')) return [{ id: params[0] }];
      sql = query;
      values = params;
      return [];
    },
    regularization_requests: {
      updateMany: async () => { updateCalled = true; return { count: 1 }; },
    },
  };
  await assert.rejects(
    service.rejectRegularization(db, 'request-b', companyA, 'manager-a', 'Invalid'),
    /NOT_FOUND/
  );
  assert.match(sql, /INNER JOIN employees AS e\s+ON e\.company_id = rr\.company_id AND e\.id = rr\.employee_id/);
  assert.match(sql, /e\.company_id =/);
  assert.deepEqual(values, ['request-b', companyA, 'pending']);
  assert.equal(updateCalled, false);
});

test('today attendance rejects an employee outside the authenticated company', async () => {
  let attendanceQueried = false;
  const db = {
    $transaction: async (callback) => callback(db),
    $queryRaw: employeeLockQueryRaw,
    employees: { findFirst: async () => null },
    attendance: { findFirst: async () => { attendanceQueried = true; return null; } },
  };
  await assert.rejects(service.getToday(db, employeeB, companyA), /NOT_FOUND/);
  assert.equal(attendanceQueried, false);
});


test('manual attendance time correction recalculates overtime, records the reason and resets prior approval', async () => {
  let updateData;
  let auditData;
  let findCount = 0;
  const recordDate = new Date('2026-11-28T00:00:00.000Z');
  const originalRecord = {
    id: 'attendance-a',
    employee_id: 'employee-a',
    date: recordDate,
    check_in: new Date('2026-11-28T03:30:00.000Z'),
    check_out: new Date('2026-11-28T12:30:00.000Z'),
    working_hours: 9,
    overtime_hours: 0,
    ot_status: null,
    ot_type: null,
    late_arrival: false,
    early_departure: false,
    status: 'present',
    regularized: false,
  };
  const updatedRecord = { ...originalRecord, check_out: new Date('2026-11-28T14:00:00.000Z'), working_hours: 10.5, overtime_hours: 1.5, ot_status: 'pending' };
  const tx = {
    $queryRaw: employeeLockQueryRaw,
    attendance: {
      findFirst: async () => (++findCount === 1 ? originalRecord : updatedRecord),
      updateMany: async ({ data }) => { updateData = data; return { count: 1 }; },
    },
    employee_shifts: {
      findFirst: async () => ({
        shift: {
          total_hours: 9,
          start_time: '09:00',
          end_time: '18:00',
          late_grace_mins: 15,
          early_leave_mins: 15,
        },
      }),
    },
    audit_logs: { create: async ({ data }) => { auditData = data; return { id: 'audit-a' }; } },
  };
  const db = { $transaction: (callback) => callback(tx) };

  await service.updateRecord(db, 'attendance-a', companyA, 'manager-a', {
    checkOut: '2026-11-28T14:00:00.000Z',
    correctionReason: 'Manager verified the attendance correction against the shift record.',
  });

  assert.equal(updateData.working_hours, 10.5);
  assert.equal(updateData.overtime_hours, 1.5);
  assert.equal(updateData.ot_status, 'pending');
  assert.equal(updateData.ot_type, null);
  assert.equal(updateData.early_departure, false);
  assert.equal(auditData.module, 'attendance');
  assert.equal(auditData.action, 'correction');
  assert.equal(auditData.user_id, 'manager-a');
  assert.equal(JSON.parse(auditData.new_values).correctionReason, 'Manager verified the attendance correction against the shift record.');
});


test('bulk attendance marking calculates shift overtime and resets approval state', async () => {
  let upsertArgs;
  let auditData;
  let existingAttendance = null;
  const db = {
    $transaction: async (callback) => callback(db),
    $queryRaw: employeeLockQueryRaw,
    employees: { findFirst: async () => ({ id: 'employee-a' }) },
    employee_shifts: {
      findFirst: async () => ({
        shift: {
          total_hours: 9,
          start_time: '09:00',
          end_time: '18:00',
          late_grace_mins: 15,
          early_leave_mins: 15,
        },
      }),
    },
    attendance: { findUnique: async () => existingAttendance, upsert: async (args) => { upsertArgs = args; } },
    audit_logs: { create: async ({ data }) => { auditData = data; return { id: 'audit-a' }; } },
  };

  const result = await service.bulkMark(db, companyA, 'manager-a', {
    date: '2026-11-28',
    records: [{
      employeeId: 'employee-a',
      status: 'present',
      checkIn: '2026-11-28T03:30:00.000Z',
      checkOut: '2026-11-28T14:00:00.000Z',
    }],
  });

  assert.equal(result.saved, 1);
  assert.equal(auditData.company_id, companyA);
  assert.equal(auditData.user_id, 'manager-a');
  assert.equal(auditData.module, 'attendance');
  assert.equal(auditData.action, 'bulk_mark');
  assert.ok(auditData.new_values);
  assert.equal(Object.hasOwn(auditData, 'meta'), false);
  assert.deepEqual(JSON.parse(auditData.new_values), { date: '2026-11-28', count: 1 });
  assert.equal(upsertArgs.update.working_hours, 10.5);
  assert.equal(upsertArgs.update.overtime_hours, 1.5);
  assert.equal(upsertArgs.update.ot_status, 'pending');
  assert.equal(upsertArgs.update.ot_type, null);

  existingAttendance = {
    check_in: new Date('2026-11-28T03:30:00.000Z'),
    check_out: new Date('2026-11-28T14:00:00.000Z'),
  };
  await service.bulkMark(db, companyA, 'manager-a', {
    date: '2026-11-28',
    records: [{ employeeId: 'employee-a', status: 'present' }],
  });
  assert.deepEqual(upsertArgs.update.check_in, existingAttendance.check_in);
  assert.deepEqual(upsertArgs.update.check_out, existingAttendance.check_out);
});

test('regularization rejection performs company-bound lookup and compare-and-set in one transaction', async () => {
  const calls = [];
  const tx = {
    $queryRaw: async (strings, ...params) => {
      const sql = strings.join('');
      if (sql.includes('FROM employees')) return [{ id: params[0] }];
      calls.push(['lookup', sql, params]);
      return [{ id: 'request-a', company_id: companyA, employee_id: 'employee-a' }];
    },
    regularization_requests: {
      updateMany: async ({ where, data }) => {
        calls.push(['update', where, data]);
        return { count: 1 };
      },
    },
  };
  let transactionStarted = false;
  const db = {
    $transaction: async (callback) => {
      transactionStarted = true;
      return callback(tx);
    },
  };

  const result = await service.rejectRegularization(db, 'request-a', companyA, 'manager-a', 'Duplicate entry');
  assert.deepEqual(result, { rejected: true });
  assert.equal(transactionStarted, true);
  assert.match(calls[0][1], /INNER JOIN employees AS e\s+ON e\.company_id = rr\.company_id AND e\.id = rr\.employee_id/);
  assert.match(calls[0][1], /e\.company_id =/);
  assert.deepEqual(calls[0][2], ['request-a', companyA, 'pending']);
  assert.deepEqual(calls[1][1], { id: 'request-a', company_id: companyA, employee_id: 'employee-a', status: 'pending' });
  assert.deepEqual(calls[1][2], {
    status: 'rejected',
    approved_by: 'manager-a',
    rejection_reason: 'Duplicate entry',
  });
});

test('regularization rejection fails closed when another approver already decided the request', async () => {
  let updateWhere;
  const tx = {
    $queryRaw: async (strings, ...params) => strings.join('').includes('FROM employees')
      ? [{ id: params[0] }]
      : [{ id: 'request-a', employee_id: 'employee-a' }],
    regularization_requests: {
      updateMany: async ({ where }) => { updateWhere = where; return { count: 0 }; },
    },
  };
  const db = { $transaction: async (callback) => callback(tx) };
  await assert.rejects(
    service.rejectRegularization(db, 'request-a', companyA, 'manager-a', 'Duplicate entry'),
    { message: 'ALREADY_DECIDED' }
  );
  assert.deepEqual(updateWhere, { id: 'request-a', company_id: companyA, employee_id: 'employee-a', status: 'pending' });
});

test('regularization submission uses a Serializable transaction for duplicate protection', async () => {
  let transactionOptions;
  let createData;
  const tx = {
    $queryRaw: employeeLockQueryRaw,
    employees: { findFirst: async () => ({ id: 'employee-a' }) },
    regularization_requests: {
      findFirst: async ({ where }) => {
        assert.deepEqual(where, {
          company_id: companyA,
          employee_id: 'employee-a',
          date: new Date('2026-11-28'),
          status: 'pending',
        });
        return null;
      },
      create: async ({ data }) => { createData = data; return { id: 'request-a' }; },
    },
  };
  const db = {
    $transaction: async (callback, options) => {
      transactionOptions = options;
      return callback(tx);
    },
  };
  const result = await service.submitRegularization(db, 'employee-a', companyA, {
    date: '2026-11-28',
    requestedCheckIn: '2026-11-28T03:00:00.000Z',
    requestedCheckOut: '2026-11-28T12:00:00.000Z',
    reason: 'Please correct the attendance record',
  });
  assert.equal(result.id, 'request-a');
  assert.deepEqual(transactionOptions, { isolationLevel: 'Serializable' });
  assert.equal(createData.reason, 'Please correct the attendance record');
});

test('regularization submission fails closed when a concurrent duplicate is detected', async () => {
  let createCalled = false;
  const tx = {
    $queryRaw: employeeLockQueryRaw,
    employees: { findFirst: async () => ({ id: 'employee-a' }) },
    regularization_requests: {
      findFirst: async () => ({ id: 'existing-request' }),
      create: async () => { createCalled = true; },
    },
  };
  const db = { $transaction: async (callback) => callback(tx) };
  await assert.rejects(
    service.submitRegularization(db, 'employee-a', companyA, {
      date: '2026-11-28',
      reason: 'Please correct the attendance record',
    }),
    /DUPLICATE_REQUEST/
  );
  assert.equal(createCalled, false);
});


test('bulk attendance keeps saved records but explicitly reports an audit write failure', async () => {
  const db = {
    $transaction: async (callback) => callback(db),
    $queryRaw: employeeLockQueryRaw,
    employees: { findFirst: async () => ({ id: 'employee-a' }) },
    employee_shifts: { findFirst: async () => null },
    attendance: {
      findUnique: async () => null,
      upsert: async () => ({ id: 'attendance-a' }),
    },
    audit_logs: { create: async () => { throw new Error('audit store unavailable'); } },
  };

  const result = await service.bulkMark(db, companyA, 'manager-a', {
    date: '2026-11-28',
    records: [{ employeeId: 'employee-a', status: 'present' }],
  });

  assert.equal(result.saved, 1);
  assert.equal(result.auditLogFailed, true);
  assert.deepEqual(result.errors, []);
});
