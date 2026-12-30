'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('Reports payroll summary requires sensitive employee-data permission', () => {
  const routes = fs.readFileSync(path.join(__dirname, '../modules/reports/reports.routes.js'), 'utf8');
  assert.match(
    routes,
    /router\.get\([\s\S]*?'\/payroll\/summary',[\s\S]*?checkPermission\('reports', 'view'\),[\s\S]*?checkSensitivePermission\('employees', 'view_sensitive'\),[\s\S]*?ctrl\.getPayrollSummary[\s\S]*?\);/,
  );
});
