'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const queue = require('../modules/automation/automation.queue');

test('automation queue fails closed when company context or tenant database URL is missing', () => {
  assert.throws(
    () => queue.enqueue('aadhaar_kyc', 'missing-company', { dbUrl: 'postgresql://invalid/test' }),
    /tenant database URL and authenticated company context are required/i,
  );
  assert.throws(
    () => queue.enqueue('aadhaar_kyc', 'missing-db-url', { companyId: 'company-a' }),
    /tenant database URL and authenticated company context are required/i,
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
