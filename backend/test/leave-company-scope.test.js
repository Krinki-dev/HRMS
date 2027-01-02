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
  const db = {
    employees: {
      findFirst: async () => ({ id: EMPLOYEE_A, reporting_to: null, branch_id: 'branch-a' }),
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
    employee_shifts: { findMany: async () => [], ...overrides.employee_shifts },
    holidays: { findMany: async () => [], ...overrides.holidays },
  };
  db.$transaction = async (callback) => callback(db);
  db.$queryRaw = async (strings, ...params) => [{ id: params[0] }];
  return db;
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
    company_id: COMPANY_A,
    employee_id: EMPLOYEE_A,
    employee: { company_id: COMPANY_A },
    leave_type: { company_id: COMPANY_A, deleted_at: null },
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
  assert.equal(query.where.company_id, COMPANY_A);
  assert.equal(query.where.employee_id, EMPLOYEE_A);
  assert.equal(query.where.employee.company_id, COMPANY_A);
  assert.deepEqual(query.where.leave_type, { company_id: COMPANY_A, deleted_at: null });
});

test('dashboard non-HR team queries are restricted to direct reports in the same company', async () => {
  const calls = [];
  const db = baseDb({
    leave_applications: {
      findMany: async (args) => { calls.push(args.where); return []; },
      count: async (args) => { calls.push(args.where); return 0; },
    },
  });
  await leaveService.dashboard(db, EMPLOYEE_A, COMPANY_A, false, [EMPLOYEE_A]);
  const teamScopes = calls.filter(where => Array.isArray(where.employee?.id?.in));
  assert.equal(teamScopes.length, 3);
  for (const where of teamScopes) {
    assert.equal(where.company_id, COMPANY_A);
    assert.equal(where.employee.company_id, COMPANY_A);
    assert.deepEqual(where.employee.id.in, [EMPLOYEE_A]);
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
  let mutationWhere = null;
  const db = baseDb({
    leave_types: {
      updateMany: async (args) => {
        mutationWhere = args.where;
        return { count: 0 };
      },
    },
  });
  db.$queryRaw = async () => [];
  await assert.rejects(
    leaveService.deleteLeaveType(db, 'foreign-leave-type', COMPANY_A, { userId: 'leave-scope-test-actor' }),
    /NOT_FOUND/
  );
  assert.equal(mutationWhere, null, 'foreign row is rejected by the company-bound lock before mutation');
});

test('leave type update repeats id and company ownership in the conditional write', async () => {
  let mutationWhere = null;
  const db = baseDb({
    leave_types: {
      findFirst: async () => ({
        id: 'leave-type-a',
        name: 'Annual',
        is_paid: true,
        accrual_type: 'yearly',
        accrual_days: 12,
        carry_forward: false,
        max_carry_forward: null,
        encashable: false,
        half_day_allowed: true,
        document_required: 'never',
        gender_specific: 'all',
        min_service_months: 0,
        is_active: true,
      }),
      updateMany: async (args) => {
        mutationWhere = args.where;
        return { count: 0 }; // Ownership changed after the preflight read.
      },
    },
  });
  db.leave_policy_versions = { findFirst: async () => null, create: async () => ({ id: 'policy-version-test' }) };

  await assert.rejects(
    leaveService.updateLeaveType(db, 'leave-type-a', COMPANY_A, { name: 'Changed', effectiveFrom: new Date().toISOString().slice(0, 10) }, { userId: 'leave-scope-test-actor' }),
    /NOT_FOUND/
  );
  assert.deepEqual(mutationWhere, { id: 'leave-type-a', company_id: COMPANY_A, deleted_at: null });
});

test('leave type delete repeats id and company ownership in the conditional write', async () => {
  let mutationWhere = null;
  const db = baseDb({
    leave_types: {
      findFirst: async () => ({ id: 'leave-type-b', name: 'Annual', is_active: true }),
      updateMany: async (args) => {
        mutationWhere = args.where;
        return { count: 0 }; // Foreign/reassigned row must not be mutated.
      },
    },
  });
  db.$queryRaw = async () => [{ id: 'leave-type-b' }];

  await assert.rejects(
    leaveService.deleteLeaveType(db, 'leave-type-b', COMPANY_A, { userId: 'leave-scope-test-actor' }),
    /NOT_FOUND/
  );
  assert.deepEqual(mutationWhere, { id: 'leave-type-b', company_id: COMPANY_A, deleted_at: null });
});


test('company-wide leave listing requires the leave.view permission middleware', () => {
  const routes = fs.readFileSync(path.join(__dirname, '../modules/leave/leave.routes.js'), 'utf8');
  assert.match(routes, /router\.get\('\/',\s*checkPermission\('leave', 'view'\),\s*ctrl\.list\)/);
  assert.match(routes, /router\.get\('\/',\s*checkPermission\('leave', 'view'\),\s*ctrl\.list\)/);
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
  await assert.rejects(
    leaveService.approveLeave(db, 'application-id', COMPANY_A, 'user-id', EMPLOYEE_A, false, [EMPLOYEE_A]),
    /NOT_FOUND/
  );
  assert.equal(query.where.company_id, COMPANY_A);
  assert.equal(query.where.employee.company_id, COMPANY_A);
  assert.deepEqual(query.where.employee.id.in, [EMPLOYEE_A]);
});

test('manager rejection lookup is limited to direct reports in the same company', async () => {
  let query;
  const db = baseDb({
    leave_applications: {
      findFirst: async (args) => { query = args; return null; },
    },
  });
  await assert.rejects(
    leaveService.rejectLeave(db, 'application-id', COMPANY_A, 'user-id', 'reason', EMPLOYEE_A, false),
    /NOT_FOUND/
  );
  assert.equal(query.where.company_id, COMPANY_A);
  assert.equal(query.where.employee.company_id, COMPANY_A);
  assert.equal(query.where.employee.reporting_to, EMPLOYEE_A);
});


test('leave working-day calculation uses effective company shifts and branch-specific holidays', async () => {
  let shiftQuery;
  const db = baseDb({
    employee_shifts: {
      findMany: async (args) => {
        shiftQuery = args;
        return [{
          effective_from: new Date('2026-11-01T00:00:00.000Z'),
          effective_to: null,
          shift: { week_offs: '[0]' },
        }];
      },
    },
    holidays: {
      findMany: async () => [
        { date: new Date('2026-11-03T00:00:00.000Z'), applicable_branches: '["branch-a"]' },
        { date: new Date('2026-11-04T00:00:00.000Z'), applicable_branches: '["branch-b"]' },
      ],
    },
  });

  const result = await leaveService.calculateDays(db, COMPANY_A, EMPLOYEE_A, {
    fromDate: '2026-11-01',
    toDate: '2026-11-07',
    halfDay: false,
  });

  assert.equal(result.days, 5, 'Sunday is the only weekly off and the matching branch holiday is excluded');
  assert.equal(result.workingDays, 5);
  assert.equal(shiftQuery.where.employee_id, EMPLOYEE_A);
  assert.deepEqual(shiftQuery.where.shift, { company_id: COMPANY_A, deleted_at: null, is_active: true });
  assert.equal(shiftQuery.where.effective_from.lte.toISOString(), '2026-11-07T00:00:00.000Z');
});


test('leave working-day calculation preserves effective-dated shift changes', async () => {
  const db = baseDb({
    employee_shifts: {
      findMany: async () => [
        {
          effective_from: new Date('2026-11-01T00:00:00.000Z'),
          effective_to: new Date('2026-11-03T00:00:00.000Z'),
          shift: { week_offs: '[0]' },
        },
        {
          effective_from: new Date('2026-11-04T00:00:00.000Z'),
          effective_to: null,
          shift: { week_offs: '[6]' },
        },
      ],
    },
  });
  const result = await leaveService.calculateDays(db, COMPANY_A, EMPLOYEE_A, {
    fromDate: '2026-11-01',
    toDate: '2026-11-07',
    halfDay: false,
  });
  assert.equal(result.days, 5, 'the employee uses the earlier shift through Nov 3 and the later shift from Nov 4');
});

test('leave working-day calculation excludes Saturday and Sunday when no shift is assigned', async () => {
  const db = baseDb();
  const result = await leaveService.calculateDays(db, COMPANY_A, EMPLOYEE_A, {
    fromDate: '2026-11-07',
    toDate: '2026-11-08',
    halfDay: false,
  });
  assert.equal(result.days, 0);
});


test('leave working-day calculation ignores soft-deleted employee shift assignments', async () => {
  let shiftQuery;
  const assignments = [
    {
      effective_from: new Date('2026-11-01T00:00:00.000Z'),
      effective_to: null,
      deleted_at: new Date('2026-11-02T00:00:00.000Z'),
      shift: { week_offs: '[1,2,3,4,5]' },
    },
    {
      effective_from: new Date('2026-10-01T00:00:00.000Z'),
      effective_to: null,
      deleted_at: null,
      shift: { week_offs: '[0,6]' },
    },
  ];
  const db = baseDb({
    employee_shifts: {
      findMany: async (args) => {
        shiftQuery = args;
        return assignments
          .filter((row) => args.where.deleted_at === null ? row.deleted_at === null : true)
          .map(({ deleted_at, ...row }) => row);
      },
    },
  });

  const result = await leaveService.calculateDays(db, COMPANY_A, EMPLOYEE_A, {
    fromDate: '2026-11-02',
    toDate: '2026-11-06',
    halfDay: false,
  });

  assert.equal(shiftQuery.where.deleted_at, null);
  assert.equal(result.days, 5, 'the deleted weekday-only shift must not override the active weekend shift');
});


test('leave type creation and initial balances share a transaction with locked company employees', async () => {
  let transactionCalls = 0;
  let lockQuery;
  let balanceRows;
  const tx = {
    leave_types: {
      create: async ({ data }) => ({ id: 'leave-type-new', ...data }),
    },
    $queryRaw: async (strings, ...values) => {
      lockQuery = { sql: strings.join('?'), values };
      return [{ id: 'employee-a' }, { id: 'employee-b' }];
    },
    leave_balances: {
      createMany: async ({ data }) => { balanceRows = data; return { count: data.length }; },
    },
    leave_policy_versions: { create: async ({ data }) => ({ id: 'policy-version-new', ...data }) },
    audit_logs: { create: async ({ data }) => ({ id: 'audit-leave-create', ...data }) },
  };
  const db = {
    $transaction: async (callback) => {
      transactionCalls++;
      return callback(tx);
    },
  };

  const created = await leaveService.createLeaveType(db, COMPANY_A, {
    name: 'Annual Leave',
    code: 'annual',
    accrualDays: 12,
  }, { userId: 'leave-create-test-actor' });

  assert.equal(transactionCalls, 1);
  assert.equal(created.id, 'leave-type-new');
  assert.match(lockQuery.sql, /company_id = \?/);
  assert.match(lockQuery.sql, /FOR SHARE/);
  assert.ok(lockQuery.values.includes(COMPANY_A));
  assert.deepEqual(balanceRows.map((row) => row.employee_id), ['employee-a', 'employee-b']);
  assert.ok(balanceRows.every((row) => row.leave_type_id === 'leave-type-new'));
  assert.ok(balanceRows.every((row) => row.company_id === COMPANY_A));
});

test('manual leave accrual rolls back balance changes when the period ledger audit write fails', async () => {
  let committedBalanceUpserts = 0;
  let stagedBalanceUpserts = 0;
  let parentLocks = 0;
  const db = {
    $transaction: async (callback) => {
      stagedBalanceUpserts = 0;
      const tx = {
        $queryRaw: async (strings) => {
          if (strings.join('').includes('FOR SHARE')) parentLocks++;
          return [{ id: 'locked-parent' }];
        },
        leave_types: {
          findMany: async () => [{ id: 'leave-type-a', accrual_type: 'yearly', min_service_months: 0, accrual_days: 12 }],
        },
        leave_policy_versions: { findFirst: async () => ({ policy_snapshot: { accrual_type: 'yearly', min_service_months: 0, accrual_days: 12 } }) },
        employees: {
          findMany: async () => [{ id: 'employee-a', date_of_joining: new Date('2020-01-01') }],
        },
        leave_balances: { upsert: async () => { stagedBalanceUpserts++; } },
        audit_logs: {
          findFirst: async () => null,
          create: async () => { throw new Error('audit store unavailable'); },
        },
      };
      try {
        const result = await callback(tx);
        committedBalanceUpserts = stagedBalanceUpserts;
        return result;
      } catch (error) {
        throw error;
      }
    },
  };

  await assert.rejects(() => leaveService.manualAccrue(db, COMPANY_A, 'manager-a'), /audit store unavailable/);
  assert.equal(committedBalanceUpserts, 0, 'the failed transaction must not commit its balance upsert');
  assert.equal(parentLocks, 2, 'employee and leave type parent rows are locked before balance mutation');
});


test('manual leave accrual writes schema-valid company and actor-attributed audit data', async () => {
  let auditData;
  const db = {
    $transaction: async (callback) => callback(db),
    $queryRaw: async () => [{ id: 'locked-parent' }],
    leave_types: {
      findMany: async () => [{ id: 'leave-type-a', accrual_type: 'yearly', min_service_months: 0, accrual_days: 12 }],
    },
    leave_policy_versions: { findFirst: async () => ({ policy_snapshot: { accrual_type: 'yearly', min_service_months: 0, accrual_days: 12 } }) },
    employees: {
      findMany: async () => [{ id: 'employee-a', date_of_joining: new Date('2020-01-01') }],
    },
    leave_balances: { upsert: async () => ({}) },
    audit_logs: {
      findFirst: async () => null,
      create: async ({ data }) => { auditData = data; return { id: 'audit-a' }; },
    },
  };

  const result = await leaveService.manualAccrue(db, COMPANY_A, 'manager-a');

  assert.equal(result.auditLogFailed, false);
  assert.equal(auditData.company_id, COMPANY_A);
  assert.equal(auditData.user_id, 'manager-a');
  assert.equal(auditData.module, 'leave');
  assert.equal(auditData.action, 'manual_accrue');
  assert.ok(auditData.new_values);
  assert.equal(Object.hasOwn(auditData, 'meta'), false);
  const nowIST = new Date();
  nowIST.setMinutes(nowIST.getMinutes() + 330);
  const [year, month] = nowIST.toISOString().slice(0, 7).split('-').map(Number);
  assert.deepEqual(JSON.parse(auditData.new_values), {
    year,
    month,
    periodKey: String(year),
    leaveTypeId: 'leave-type-a',
    processed: 1,
    accrued: 1,
  });
});
