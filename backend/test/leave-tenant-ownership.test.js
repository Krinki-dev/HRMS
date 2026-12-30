'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const service = require('../modules/leave/leave.service');
const routes = fs.readFileSync(path.join(__dirname, '../modules/leave/leave.routes.js'), 'utf8');

const companyA = 'company-a';
const employeeB = 'employee-b';

test('leave history refuses an employee outside the authenticated company', async () => {
  let queried = false;
  const db = {
    employees: { findFirst: async () => null },
    leave_applications: { findMany: async () => { queried = true; return []; } },
  };
  await assert.rejects(service.myApplications(db, employeeB, companyA), /NOT_FOUND/);
  assert.equal(queried, false);
});

test('leave balance lookup refuses an employee outside the authenticated company', async () => {
  let queried = false;
  const db = {
    employees: { findFirst: async () => null },
    leave_balances: { findMany: async () => { queried = true; return []; } },
  };
  await assert.rejects(service.getBalances(db, employeeB, companyA, 2026), /NOT_FOUND/);
  assert.equal(queried, false);
});

test('leave cancellation refuses cross-company employee/application identifiers', async () => {
  let queried = false;
  const db = {
    employees: { findFirst: async () => null },
    leave_applications: { findFirst: async () => { queried = true; return null; } },
  };
  db.$transaction = async (callback) => callback(db);
  await assert.rejects(service.cancelLeave(db, 'application-b', employeeB, companyA), /NOT_FOUND/);
  assert.equal(queried, false);
});

test('leave type deletion scopes the conditional mutation to the company', async () => {
  let mutationWhere = null;
  const db = {
    $transaction: async (callback) => callback(db),
    $queryRaw: async () => [],
    leave_types: {
      updateMany: async ({ where }) => {
        mutationWhere = where;
        return { count: 0 };
      },
    },
  };
  await assert.rejects(service.deleteLeaveType(db, 'leave-type-b', companyA, { userId: 'leave-tenant-test-actor' }), /NOT_FOUND/);
  assert.equal(mutationWhere, null, 'foreign Leave Type must fail at the locked ownership lookup before mutation');
});

test('company-wide leave balances are filtered through employee ownership', async () => {
  let query;
  const db = {
    leave_balances: { findMany: async (args) => { query = args; return []; } },
  };
  await service.getAllBalances(db, companyA, 2026);
  assert.deepEqual(query.where.employee, { company_id: companyA, deleted_at: null });
});

test('leave list and calendar routes require the view permission', () => {
  assert.match(routes, /router\.get\('\/',\s*requireTrustedHRDataAccess,\s*checkPermission\('leave', 'view'\)/);
  assert.match(routes, /router\.get\('\/calendar',\s*requireTrustedHRDataAccess,\s*checkPermission\('leave', 'view'\)/);
});

test('leave encashment stays disabled until a server-side valuation policy is configured', async () => {
  await assert.rejects(service.encashLeave({}, employeeB, companyA, { perDayValue: 999999 }), /ENCASHMENT_POLICY_REQUIRED/);
});


test('manual leave accrual uses a transaction-scoped period ledger to prevent duplicate credits', () => {
  const source = fs.readFileSync(path.join(__dirname, '../modules/leave/leave.service.js'), 'utf8');
  assert.match(source, /pg_advisory_xact_lock\(hashtextextended\(\$\{lockKey\}, 0\)\)/);
  assert.match(source, /record_type: 'leave_type_period'/);
  assert.match(source, /record_id: ledgerRecordId/);
  assert.match(source, /await tx\.audit_logs\.create\(/);
});


test('Leave correction endpoint is mounted behind edit permission and has an audit-backed service', () => {
  assert.match(routes, /router\.put\([\s\S]*?'\/:id\/correct',[\s\S]*?checkPermission\('leave', 'edit'\),[\s\S]*?ctrl\.correctLeave[\s\S]*?\);/);
  const serviceSource = fs.readFileSync(path.join(__dirname, '../modules/leave/leave.service.js'), 'utf8');
  assert.match(serviceSource, /action: 'correction'/);
  assert.match(serviceSource, /record_type: 'leave_applications'/);
  assert.match(serviceSource, /await tx\.audit_logs\.create\(/);
});

test('legacy manual accrual audit rows are checked during the current period migration window', () => {
  const serviceSource = fs.readFileSync(path.join(__dirname, '../modules/leave/leave.service.js'), 'utf8');
  assert.match(serviceSource, /record_type: 'leave_balances'/);
  assert.match(serviceSource, /created_at: \{ gte: periodStart, lt: periodEnd \}/);
});
