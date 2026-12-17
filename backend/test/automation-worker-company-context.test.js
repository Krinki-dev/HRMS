'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const queue = require('../modules/automation/automation.queue');

test('automation queue fails closed when the resolved Operational DB handle or company context is missing', () => {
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

test('KYC task route never falls back to the generic development database', () => {
  const source = fs.readFileSync(
    path.join(__dirname, '../modules/automation/automation.routes.js'),
    'utf8',
  );

  assert.doesNotMatch(source, /DEV_TENANT_DATABASE_URL/);
  assert.match(source, /const dbUrl = req\.db\?\._datasources\?\.db\?\.url;/);
  assert.match(source, /if \(!dbUrl\)/);
});

test('nested KYC route does not inspect Prisma internals or use a global datasource fallback', () => {
  const source = fs.readFileSync(
    path.join(__dirname, '../modules/automation/kyc/kyc.routes.js'),
    'utf8',
  );

  assert.doesNotMatch(source, /DEV_TENANT_DATABASE_URL|DATABASE_URL|_datasources/);
  assert.match(source, /db: req\\.db/);
});
