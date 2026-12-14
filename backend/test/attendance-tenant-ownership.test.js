'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('../modules/attendance/attendance.service');

const companyA = 'company-a';
const employeeB = 'employee-b';

test('check-in rejects an employee outside the authenticated company', async () => {
  let attendanceQueried = false;
  const db = {
    employees: { findFirst: async () => null },
    attendance: { findFirst: async () => { attendanceQueried = true; return null; } },
  };
  await assert.rejects(service.checkIn(db, companyA, employeeB), /NOT_FOUND/);
  assert.equal(attendanceQueried, false);
});

test('check-in scopes assigned shift lookup to the authenticated company', async () => {
  let created;
  let shiftQuery;
  const db = {
    employees: { findFirst: async () => ({ id: 'employee-a' }) },
    attendance: {
      findFirst: async () => null,
      upsert: async (args) => { created = args.create; },
    },
    employee_shifts: { findFirst: async (args) => { shiftQuery = args; return null; } },
  };
  await service.checkIn(db, companyA, 'employee-a');
  assert.deepEqual(shiftQuery.where.shift, { company_id: companyA, deleted_at: null });
  assert.equal(created.location_lat, null);
  assert.equal(created.location_lng, null);
  assert.equal(created.ip_address, null);
});

test('check-out rejects an employee outside the authenticated company', async () => {
  let attendanceQueried = false;
  const db = {
    employees: { findFirst: async () => null },
    attendance: { findFirst: async () => { attendanceQueried = true; return null; } },
  };
  await assert.rejects(service.checkOut(db, companyA, employeeB), /NOT_FOUND/);
  assert.equal(attendanceQueried, false);
});


test('bulk attendance marking skips employees outside the company', async () => {
  let upsertCalled = false;
  const db = {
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

test('regularization rejection verifies request employee ownership before update', async () => {
  let employeeQuery;
  let updateCalled = false;
  const tx = {
    regularization_requests: {
      findFirst: async ({ where }) => {
        assert.deepEqual(where, { id: 'request-b', status: 'pending' });
        return { id: 'request-b', employee_id: employeeB };
      },
      updateMany: async () => { updateCalled = true; return { count: 1 }; },
    },
    employees: {
      findFirst: async ({ where }) => {
        employeeQuery = where;
        return null;
      },
    },
  };
  const db = { $transaction: async (callback) => callback(tx) };
  await assert.rejects(
    service.rejectRegularization(db, 'request-b', companyA, 'manager-a', 'Invalid'),
    /NOT_FOUND/
  );
  assert.deepEqual(employeeQuery, { id: employeeB, company_id: companyA, deleted_at: null });
  assert.equal(updateCalled, false);
});

test('today attendance rejects an employee outside the authenticated company', async () => {
  let attendanceQueried = false;
  const db = {
    employees: { findFirst: async () => null },
    attendance: { findFirst: async () => { attendanceQueried = true; return null; } },
  };
  await assert.rejects(service.getToday(db, employeeB, companyA), /NOT_FOUND/);
  assert.equal(attendanceQueried, false);
});

test('regularization approval commits attendance and decision in one transaction', async () => {
  const operations = [];
  const tx = {
    regularization_requests: {
      findFirst: async () => ({
        id: 'request-a', employee_id: 'employee-a', date: new Date('2026-12-01'),
        requested_checkin: new Date('2026-12-01T03:30:00Z'),
        requested_checkout: new Date('2026-12-01T12:30:00Z'),
      }),
      updateMany: async (args) => { operations.push(['claim', args]); return { count: 1 }; },
    },
    employees: { findFirst: async () => ({ id: 'employee-a' }) },
    attendance: { upsert: async (args) => { operations.push(['attendance', args]); } },
  };
  const db = { $transaction: async (callback, options) => {
    assert.equal(options.isolationLevel, 'Serializable');
    return callback(tx);
  } };
  await service.approveRegularization(db, 'request-a', companyA, 'manager-a');
  assert.equal(operations.length, 2);
  assert.equal(operations[0][0], 'claim');
  assert.equal(operations[0][1].where.status, 'pending');
  assert.equal(operations[1][0], 'attendance');
  assert.equal(operations[1][1].create.regularized, true);
});

test('regularization approval does not apply attendance if the pending request was already decided', async () => {
  let attendanceWrites = 0;
  const tx = {
    regularization_requests: {
      findFirst: async () => ({
        id: 'request-a', employee_id: 'employee-a', date: new Date('2026-12-01'),
        requested_checkin: null, requested_checkout: null,
      }),
      updateMany: async () => ({ count: 0 }),
    },
    employees: { findFirst: async () => ({ id: 'employee-a' }) },
    attendance: { upsert: async () => { attendanceWrites++; } },
  };
  const db = { $transaction: async (callback) => callback(tx) };
  await assert.rejects(service.approveRegularization(db, 'request-a', companyA, 'manager-a'), /ALREADY_DECIDED/);
  assert.equal(attendanceWrites, 0);
});

test('bulk attendance audit uses declared schema fields and reports audit failure', async () => {
  let auditData;
  const db = {
    employees: { findFirst: async () => ({ id: 'employee-a' }) },
    attendance: { upsert: async () => ({ id: 'attendance-a' }) },
    audit_logs: { create: async ({ data }) => { auditData = data; } },
  };
  const result = await service.bulkMark(db, companyA, 'manager-a', {
    date: new Date().toISOString().slice(0, 10),
    records: [{ employeeId: 'employee-a', status: 'present' }],
  });
  assert.equal(result.saved, 1);
  assert.equal(result.auditLogged, true);
  assert.equal(Object.hasOwn(auditData, 'meta'), false);
  assert.deepEqual(JSON.parse(auditData.new_values), {
    date: new Date().toISOString().slice(0, 10), saved: 1, errorCount: 0,
  });
});

test('bulk attendance exposes audit persistence failure instead of silently hiding it', async () => {
  const db = {
    employees: { findFirst: async () => ({ id: 'employee-a' }) },
    attendance: { upsert: async () => ({ id: 'attendance-a' }) },
    audit_logs: { create: async () => { throw new Error('audit unavailable'); } },
  };
  const result = await service.bulkMark(db, companyA, 'manager-a', {
    date: new Date().toISOString().slice(0, 10),
    records: [{ employeeId: 'employee-a', status: 'present' }],
  });
  assert.equal(result.saved, 1);
  assert.equal(result.auditLogged, false);
});
