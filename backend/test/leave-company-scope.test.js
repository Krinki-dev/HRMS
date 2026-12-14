'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const leaveService = require('../modules/leave/leave.service');

const COMPANY_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const COMPANY_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const EMPLOYEE_A = '11111111-1111-4111-8111-111111111111';

function baseDb(overrides = {}) {
  return {
    employees: {
      findFirst: async () => ({ id: EMPLOYEE_A, reporting_to: null }),
      ...overrides.employees,
    },
    leave_applications: {
      findMany: async () => [],
      findFirst: async () => null,
      count: async () => 0,
      ...overrides.leave_applications,
    },
    leave_balances: {
      findMany: async () => [],
      ...overrides.leave_balances,
    },
    leave_types: {
      findFirst: async () => null,
      update: async () => ({}),
      ...overrides.leave_types,
    },
    employee_shifts: { findFirst: async () => null, ...overrides.employee_shifts },
    holidays: { findMany: async () => [] },
  };
}

test('self-service applications query is constrained to the authenticated employee and company', async () => {
  let query;
  const db = baseDb({
    leave_applications: {
      findMany: async (args) => { query = args; return []; },
    },
  });
  await leaveService.myApplications(db, EMPLOYEE_A, COMPANY_A, {});
  assert.deepEqual(query.where, {
    employee_id: EMPLOYEE_A,
    employee: { company_id: COMPANY_A },
  });
});

test('self-service balances query is constrained to the authenticated employee and company', async () => {
  let query;
  const db = baseDb({
    leave_balances: {
      findMany: async (args) => { query = args; return []; },
    },
  });
  await leaveService.getBalances(db, EMPLOYEE_A, COMPANY_A, 2026);
  assert.equal(query.where.employee_id, EMPLOYEE_A);
  assert.equal(query.where.employee.company_id, COMPANY_A);
});

test('dashboard non-HR team queries are restricted to direct reports in the same company', async () => {
  const calls = [];
  const db = baseDb({
    leave_applications: {
      findMany: async (args) => { calls.push(args.where); return []; },
      count: async (args) => { calls.push(args.where); return 0; },
    },
  });
  await leaveService.dashboard(db, EMPLOYEE_A, COMPANY_A, false);
  const teamScopes = calls.filter(where => where.employee?.reporting_to);
  assert.equal(teamScopes.length, 2);
  for (const where of teamScopes) {
    assert.equal(where.employee.company_id, COMPANY_A);
    assert.equal(where.employee.reporting_to, EMPLOYEE_A);
  }
});

test('cross-company employee IDs are rejected before self-service queries', async () => {
  const db = baseDb({
    employees: { findFirst: async () => null },
    leave_applications: {
      findMany: async () => { throw new Error('query must not execute'); },
    },
  });
  await assert.rejects(
    leaveService.myApplications(db, EMPLOYEE_A, COMPANY_B, {}),
    /NOT_FOUND/
  );
});

test('leave type deletion refuses a record owned by another company', async () => {
  let updateCalled = false;
  const db = baseDb({
    leave_types: {
      findFirst: async () => null,
      update: async () => { updateCalled = true; },
    },
  });
  await assert.rejects(
    leaveService.deleteLeaveType(db, 'foreign-leave-type', COMPANY_A),
    /NOT_FOUND/
  );
  assert.equal(updateCalled, false);
});

test('company-wide leave listing requires the leave.view permission middleware', () => {
  const routes = fs.readFileSync(path.join(__dirname, '../modules/leave/leave.routes.js'), 'utf8');
  assert.match(routes, /router\.get\('\/',\s*checkPermission\('leave', 'view'\),\s*ctrl\.list\)/);
  assert.match(routes, /router\.get\('\/my',\s*ctrl\.myApplications\)/);
});

test('non-HR dashboard does not accept another employee ID from the query string', () => {
  const controller = fs.readFileSync(path.join(__dirname, '../modules/leave/leave.controller.js'), 'utf8');
  assert.match(controller, /req\.user\.employeeId \|\| \(isHR \? req\.query\.employeeId : null\)/);
});


test('non-HR users without an employee identity receive no pending approvals', async () => {
  let queried = false;
  const db = baseDb({
    leave_applications: {
      findMany: async () => { queried = true; return []; },
    },
  });
  const result = await leaveService.getPendingApprovals(db, COMPANY_A, false, null);
  assert.deepEqual(result, []);
  assert.equal(queried, false);
});

test('manager approval lookup is limited to direct reports in the same company', async () => {
  let query;
  const db = baseDb({
    leave_applications: {
      findFirst: async (args) => { query = args; return null; },
    },
  });
  db.$transaction = async (callback) => callback(db);
  await assert.rejects(
    leaveService.approveLeave(db, 'application-id', COMPANY_A, 'user-id', EMPLOYEE_A, false),
    /NOT_FOUND/
  );
  assert.equal(query.where.employee.company_id, COMPANY_A);
  assert.equal(query.where.employee.reporting_to, EMPLOYEE_A);
});

test('manager rejection lookup is limited to direct reports in the same company', async () => {
  let query;
  const db = baseDb({
    leave_applications: {
      findFirst: async (args) => { query = args; return null; },
    },
  });
  db.$transaction = async (callback) => callback(db);
  await assert.rejects(
    leaveService.rejectLeave(db, 'application-id', COMPANY_A, 'user-id', 'reason', EMPLOYEE_A, false),
    /NOT_FOUND/
  );
  assert.equal(query.where.employee.company_id, COMPANY_A);
  assert.equal(query.where.employee.reporting_to, EMPLOYEE_A);
});

test('leave day calculation uses an effective same-company shift assignment', async () => {
  let shiftQuery;
  const db = baseDb({
    employee_shifts: {
      findFirst: async (args) => {
        shiftQuery = args;
        return { shift: { week_offs: JSON.stringify(['saturday', 'sunday']) } };
      },
    },
  });
  const result = await leaveService.calculateDays(db, COMPANY_A, EMPLOYEE_A, {
    fromDate: '2026-12-14',
    toDate: '2026-12-15',
    halfDay: false,
  });
  assert.equal(shiftQuery.where.employee_id, EMPLOYEE_A);
  assert.equal(shiftQuery.where.effective_from.lte.toISOString().slice(0, 10), '2026-12-14');
  assert.deepEqual(shiftQuery.where.shift, { company_id: COMPANY_A, deleted_at: null });
  assert.equal(Object.hasOwn(shiftQuery.where, 'deleted_at'), false);
  assert.deepEqual(shiftQuery.orderBy, { effective_from: 'desc' });
  assert.equal(result.days, 2);
});

test('leave day calculation supports numeric week-off values from canonical Settings shifts', async () => {
  const db = baseDb({
    employee_shifts: {
      findFirst: async () => ({ shift: { week_offs: JSON.stringify([0, 6]) } }),
    },
  });
  const result = await leaveService.calculateDays(db, COMPANY_A, EMPLOYEE_A, {
    fromDate: '2026-12-19',
    toDate: '2026-12-20',
    halfDay: false,
  });
  assert.equal(result.days, 0, 'Saturday and Sunday numeric week-offs must not count as leave days');
});

test('manual leave accrual audit uses declared audit_logs fields', async () => {
  let auditData;
  const db = baseDb({
    leave_types: { findMany: async () => [] },
    employees: { findMany: async () => [] },
  });
  db.audit_logs = { create: async ({ data }) => { auditData = data; } };
  const result = await leaveService.manualAccrue(db, COMPANY_A, 'manager-a');
  assert.deepEqual(result, { processed: 0, accrued: 0 });
  assert.equal(Object.hasOwn(auditData, 'meta'), false);
  assert.deepEqual(JSON.parse(auditData.new_values), {
    year: new Date().getFullYear(), processed: 0, accrued: 0,
  });
});
