'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EMPLOYEE_WORKBOOK_SCHEMA } = require('../modules/employees/employee-workbook.schema');
const { validateWorkbookData } = require('../shared/import-export/workbookSchema');
const { buildEmployeeWorkbook, parseEmployeeWorkbook } = require('../modules/employees/employeeWorkbookXlsx');

test('sample XLSX template round-trips all relational sheets and validates', () => {
  const buffer = buildEmployeeWorkbook(EMPLOYEE_WORKBOOK_SCHEMA);
  assert.ok(Buffer.isBuffer(buffer));
  assert.ok(buffer.length > 500);
  const parsed = parseEmployeeWorkbook(buffer, EMPLOYEE_WORKBOOK_SCHEMA);
  assert.equal(parsed.rowCount, 7);
  assert.deepEqual(Object.keys(parsed.sheets), [
    'Employees', 'IdentityVerification', 'ContactDetails', 'Addresses', 'Family',
    'Education', 'EmploymentLifecycle', 'DocumentsIndex', 'ReferenceData', 'PreviousEmployment',
  ]);
  const validation = validateWorkbookData(EMPLOYEE_WORKBOOK_SCHEMA, parsed.sheets, { mode: 'create-only' });
  assert.equal(validation.valid, true, JSON.stringify(validation.errors));
  assert.equal(parsed.sheets.Employees[0].employeeCode, 'EMP-SAMPLE-001');
  assert.equal(parsed.sheets.IdentityVerification[0].aadhaarVerificationRequested, 'false');
});

test('XLSX parser rejects empty and oversized buffers', () => {
  assert.throws(() => parseEmployeeWorkbook(Buffer.alloc(0), EMPLOYEE_WORKBOOK_SCHEMA), /non-empty XLSX/);
  assert.throws(() => parseEmployeeWorkbook(Buffer.alloc(10 * 1024 * 1024 + 1), EMPLOYEE_WORKBOOK_SCHEMA), /10 MB/);
});
