'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const routes = fs.readFileSync(path.join(root, 'modules/employees/employees.routes.js'), 'utf8');
const controller = fs.readFileSync(path.join(root, 'modules/employees/employees.controller.js'), 'utf8');

test('employee XLSX preview scans the in-memory upload before workbook parsing', () => {
  const routeStart = routes.indexOf("router.post('/bulk-import/xlsx/preview'");
  assert.notEqual(routeStart, -1, 'XLSX preview route must be mounted');
  const routeEnd = routes.indexOf('\n);', routeStart);
  const route = routes.slice(routeStart, routeEnd);
  assert.ok(route.indexOf('workbookUpload.single') < route.indexOf('validateAndScanEmployeeWorkbook'));
  assert.ok(route.indexOf('validateAndScanEmployeeWorkbook') < route.indexOf('ctrl.previewWorkbookImport'));
  assert.match(routes, /async function validateAndScanEmployeeWorkbook\(req, res, next\)[\s\S]*?await scanBuffer\(req\.file\.buffer\)/);
  assert.match(routes, /Uploaded workbook failed malware scanning/);
  assert.match(routes, /Workbook preview is unavailable because malware scanning could not be completed/);
  assert.ok(controller.indexOf('parseEmployeeWorkbook(req.file.buffer') >= 0);
});

