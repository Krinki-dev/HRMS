'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const queue = require('../modules/automation/automation.queue');

test('automation queue fails closed without a middleware-resolved Operational DB handle and company context', () => {
  assert.throws(
    () => queue.enqueue('aadhaar_kyc', 'missing-company', { db: { automation_tasks: { findFirst() {} } } }),
    /middleware-resolved Operational database handle and authenticated company context are required/i,
  );
  assert.throws(
    () => queue.enqueue('aadhaar_kyc', 'missing-db', { companyId: 'company-a', dbUrl: 'postgresql://wrong-database/test' }),
    /middleware-resolved Operational database handle and authenticated company context are required/i,
  );
  assert.throws(
    () => queue.enqueue('aadhaar_kyc', 'missing-task-delegate', { companyId: 'company-a', db: {} }),
    /middleware-resolved Operational database handle and authenticated company context are required/i,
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
});
