'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

test('published payroll delivery retry route requires setup and Payroll create permission', () => {
  const routes = fs.readFileSync(path.join(root, 'modules/payroll/payroll.routes.js'), 'utf8');
  assert.match(routes, /router\.post\([\s\S]*'\/runs\/:runId\/retry-deliveries'[\s\S]*requireSetupComplete[\s\S]*checkPermission\('payroll', 'create'\)[\s\S]*c\.retryPublicationDeliveries/);
});

test('retry controller invokes the published-run retry service, not initial publish', () => {
  const controller = fs.readFileSync(path.join(root, 'modules/payroll/payroll.controller.js'), 'utf8');
  assert.match(controller, /retryPublicationDeliveries: wrap\([\s\S]*svc\.retryPublicationDeliveries\(req\.db, req\.params\.runId, req\.user\.companyId\)/);
});
