'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '../modules/platform/payment.controller.js'), 'utf8');

test('paid subscription checkout rejects shared storage before creating a gateway order', () => {
  const start = source.indexOf('exports.createSubscriptionOrder = async');
  const end = source.indexOf('exports.verifySubscription = async', start);
  const handler = source.slice(start, end);
  const guard = handler.indexOf('isPaidStorageReady(tenant, plan.slug)');
  const gatewayOrder = handler.indexOf('rp.orders.create');
  assert.ok(guard >= 0 && gatewayOrder > guard);
  assert.match(handler.slice(guard, gatewayOrder), /TENANT_STORAGE_MIGRATION_REQUIRED/);
});

test('captured payment cannot activate a paid plan before dedicated storage is ready', () => {
  const start = source.indexOf('exports.verifySubscription = async');
  const handler = source.slice(start);
  const guard = handler.indexOf('isPaidStorageReady(tenantStorage, plan.slug)');
  const planMutation = handler.indexOf('tx.tenants.update');
  assert.ok(guard >= 0 && planMutation > guard);
  assert.match(handler.slice(guard, planMutation), /TENANT_STORAGE_MIGRATION_REQUIRED/);
});
