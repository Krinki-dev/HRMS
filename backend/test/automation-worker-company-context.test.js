'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const queue = require('../modules/automation/automation.queue');

test('automation queue fails closed without a middleware-resolved Operational DB handle and company context', async () => {
  await assert.rejects(
    queue.enqueue('aadhaar_kyc', 'missing-company', { centralTenantId: 'tenant-a', db: { automation_tasks: { findFirst() {} } } }),
    /middleware-resolved Operational database handle, tenant ID, and authenticated company context are required/i,
  );
  await assert.rejects(
    queue.enqueue('aadhaar_kyc', 'missing-db', { companyId: 'company-a', centralTenantId: 'tenant-a', dbUrl: 'postgresql://wrong-database/test' }),
    /middleware-resolved Operational database handle, tenant ID, and authenticated company context are required/i,
  );
  await assert.rejects(
    queue.enqueue('aadhaar_kyc', 'missing-task-delegate', { companyId: 'company-a', centralTenantId: 'tenant-a', db: {} }),
    /middleware-resolved Operational database handle, tenant ID, and authenticated company context are required/i,
  );
});

test('root Automation KYC route passes the middleware-resolved database handle', () => {
  const source = fs.readFileSync(
    path.join(__dirname, '../modules/automation/automation.routes.js'),
    'utf8',
  );

  assert.doesNotMatch(source, /DEV_TENANT_DATABASE_URL|DATABASE_URL|_datasources/);
  assert.match(source, /db: req\.db/);
});

test('nested KYC route passes the middleware-resolved database handle without a global datasource fallback', () => {
  const source = fs.readFileSync(
    path.join(__dirname, '../modules/automation/kyc/kyc.routes.js'),
    'utf8',
  );

  assert.doesNotMatch(source, /DEV_TENANT_DATABASE_URL|DATABASE_URL|_datasources/);
  assert.match(source, /db: req\.db/);
  const dbGuard = source.indexOf('if (!db)');
  const taskCreate = source.indexOf('db.automation_tasks.create');
  assert.ok(dbGuard >= 0 && taskCreate > dbGuard, 'must reject missing tenant DB before creating a task');
});


test('worker run fails closed without the middleware-resolved Operational database handle', async () => {
  await assert.rejects(
    () => queue.runWorker('task-a', { companyId: 'company-a' }),
    /resolved Operational database, Central tenant, company and originating user are required/i,
  );
});


test('worker receives the exact middleware-resolved database handle and company-scoped helpers', async () => {
  const workerPath = require.resolve('../modules/automation/kyc/kyc.worker');
  const previousWorker = require.cache[workerPath];
  const calls = [];
  const authService = require('../modules/auth/auth.service');
  const originalGetCentralPrincipal = authService.getCentralPrincipal;
  authService.getCentralPrincipal = async (userId, tenantId) => ({ id: 'principal-a', user_id: userId, company_id: tenantId });
  const db = {
    companies: { findFirst: async ({ where }) => ({ id: where.id }) },
    users: { findFirst: async ({ where }) => ({ id: where.id, company_id: where.company_id }) },
    automation_tasks: {
      findFirst: async () => ({ id: 'task-a' }),
      updateMany: async (args) => {
        calls.push(args);
        return { count: 1 };
      },
    },
  };
  require.cache[workerPath] = {
    id: workerPath,
    filename: workerPath,
    loaded: true,
    exports: {
      run: async (taskId, payload, helpers) => {
        assert.equal(taskId, 'task-a');
        assert.equal(helpers.db, db);
        assert.equal(payload.companyId, 'company-a');
        await helpers.updateTask(taskId, { status: 'completed' });
      },
    },
  };

  try {
    await queue.runWorker('task-a', {
      db,
      companyId: 'company-a',
      centralTenantId: 'tenant-a',
      createdBy: 'user-a',
    });
    assert.deepEqual(calls, [{
      where: { id: 'task-a', company_id: 'company-a' },
      data: { status: 'completed' },
    }]);
  } finally {
    authService.getCentralPrincipal = originalGetCentralPrincipal;
    if (previousWorker) require.cache[workerPath] = previousWorker;
    else delete require.cache[workerPath];
  }
});
