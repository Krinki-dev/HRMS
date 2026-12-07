'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { resolveEmployeeImportReferences } = require('../modules/employees/employeeImportValidation');

const lookups = {
  departments: { engineering: 'dept-1' },
  designations: { 'software engineer': 'desig-1' },
  branches: { 'head office': 'branch-1' },
};

test('resolves exact-name references case-insensitively and trims whitespace', () => {
  assert.deepEqual(resolveEmployeeImportReferences({
    departmentName: ' Engineering ', designationName: 'SOFTWARE ENGINEER', branchName: 'Head Office',
  }, lookups), { departmentId: 'dept-1', designationId: 'desig-1', branchId: 'branch-1' });
});

test('leaves optional blank organisation references empty', () => {
  assert.deepEqual(resolveEmployeeImportReferences({}, lookups), { departmentId: null, designationId: null, branchId: null });
});

test('rejects unknown department instead of silently dropping it', () => {
  assert.throws(() => resolveEmployeeImportReferences({ departmentName: 'Unknown' }, lookups), /Unknown department/);
});

test('rejects unknown designation and branch references', () => {
  assert.throws(() => resolveEmployeeImportReferences({ designationName: 'Unknown' }, lookups), /Unknown designation/);
  assert.throws(() => resolveEmployeeImportReferences({ branchName: 'Unknown' }, lookups), /Unknown branch/);
});
