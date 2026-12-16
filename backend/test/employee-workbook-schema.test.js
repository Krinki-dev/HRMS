'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EMPLOYEE_WORKBOOK_SCHEMA } = require('../modules/employees/employee-workbook.schema');
const { IMPORT_MODES, validateWorkbookData } = require('../shared/import-export/workbookSchema');

const valid = {
  Employees: [{ employeeCode: 'EMP0001', firstName: 'Asha', lastName: 'Sharma', dateOfJoining: '2026-01-01' }],
  ContactDetails: [{ employeeCode: 'EMP0001', phone: '9876543210', personalEmail: 'asha@example.com' }],
  Addresses: [{ employeeCode: 'EMP0001', addressType: 'local', pincode: '110001' }],
  Family: [{ employeeCode: 'EMP0001', name: 'Ravi', relationship: 'spouse', isDependent: true }],
  Education: [{ employeeCode: 'EMP0001', eduLevel: 'graduate', passingYear: 2020 }],
  PreviousEmployment: [{ employeeCode: 'EMP0001', organizationName: 'Example Ltd' }],
};

test('employee workbook defines relational child sheets with stable Employee Code references', () => {
  assert.equal(EMPLOYEE_WORKBOOK_SCHEMA.version, 3);
  assert.deepEqual(EMPLOYEE_WORKBOOK_SCHEMA.sheets.map((sheet) => sheet.name), [
    'Employees', 'IdentityVerification', 'ContactDetails', 'Addresses', 'Family',
    'Education', 'EmploymentLifecycle', 'DocumentsIndex',
    'ReferenceData', 'PreviousEmployment',
  ]);
  for (const sheet of EMPLOYEE_WORKBOOK_SCHEMA.sheets.filter((item) => item.parent)) {
    assert.equal(sheet.parent.field, 'employeeCode');
    assert.equal(sheet.parent.sheet, 'Employees');
  }
  assert.equal(EMPLOYEE_WORKBOOK_SCHEMA.sheets.some((sheet) => sheet.name === 'BankAccounts'), false);
  assert.equal(EMPLOYEE_WORKBOOK_SCHEMA.sheets.some((sheet) => sheet.fields.aadhaarNumber), false);
});

test('requires the Employees worksheet before accepting a workbook preview', () => {
  const result = validateWorkbookData(EMPLOYEE_WORKBOOK_SCHEMA, {
    ContactDetails: [{ employeeCode: 'EMP0001', phone: '9876543210' }],
  }, { mode: 'create-only' });
  assert.ok(result.errors.some((error) => error.sheet === 'Employees' && /Required worksheet/.test(error.message)));
});

test('validates a relational employee workbook for create-only mode', () => {
  const result = validateWorkbookData(EMPLOYEE_WORKBOOK_SCHEMA, valid, { mode: 'create-only' });
  assert.equal(result.valid, true);
  assert.equal(result.rowCount, 6);
  assert.deepEqual(result.errors, []);
});

test('rejects child rows whose Employee Code is not present in Employees sheet', () => {
  const data = { ...valid, Family: [{ employeeCode: 'EMP9999', name: 'Ravi', relationship: 'spouse' }] };
  const result = validateWorkbookData(EMPLOYEE_WORKBOOK_SCHEMA, data);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.sheet === 'Family' && error.field === 'employeeCode'));
});

test('rejects duplicate parent keys, read-only lifecycle status, malformed dates and formula objects', () => {
  const data = {
    ...valid,
    Employees: [
      { employeeCode: 'EMP0001', firstName: 'Asha', lastName: 'Sharma', status: 'active' },
      { employeeCode: 'emp0001', firstName: 'Ravi', lastName: 'Kumar', status: 'unknown' },
      { employeeCode: 'EMP0003', firstName: 'Mina', lastName: 'Das', dateOfJoining: 'not-a-date' },
    ],
    ContactDetails: [{ employeeCode: 'EMP0001', phone: { formula: '1+1' } }],
  };
  const result = validateWorkbookData(EMPLOYEE_WORKBOOK_SCHEMA, data);
  assert.ok(result.errors.some((error) => error.field === 'employeeCode' && /Duplicate/.test(error.message)));
  assert.ok(result.errors.some((error) => error.field === 'status' && /read-only/.test(error.message)));
  assert.ok(result.errors.some((error) => error.field === 'dateOfJoining'));
  assert.ok(result.errors.some((error) => error.field === 'phone' && /Formula/.test(error.message)));
});

test('rejects invalid calendar dates and unresolved manager Employee Code references', () => {
  const data = {
    ...valid,
    Employees: [{
      employeeCode: 'EMP0001',
      firstName: 'Asha',
      lastName: 'Sharma',
      dateOfJoining: '2026-02-31',
      managerEmployeeCode: 'EMP9999',
    }],
  };
  const result = validateWorkbookData(EMPLOYEE_WORKBOOK_SCHEMA, data);
  assert.ok(result.errors.some((error) => error.field === 'dateOfJoining' && /valid date/.test(error.message)));
  assert.ok(result.errors.some((error) => error.field === 'managerEmployeeCode' && /Reference/.test(error.message)));
});

test('supports only explicit non-destructive conflict modes', () => {
  assert.deepEqual(IMPORT_MODES, ['create-only', 'update-only', 'upsert']);
  assert.equal(validateWorkbookData(EMPLOYEE_WORKBOOK_SCHEMA, valid, { mode: 'replace-all' }).valid, false);
});

test('requires explicit child record IDs for update-only and forbids them in create-only', () => {
  const updateData = {
    ...valid,
    Employees: [{ employeeCode: 'EMP0001', firstName: 'Asha', lastName: 'Sharma' }],
  };
  const updateResult = validateWorkbookData(EMPLOYEE_WORKBOOK_SCHEMA, updateData, { mode: 'update-only' });
  assert.ok(updateResult.errors.some((error) => error.sheet === 'Family' && error.field === 'recordId'));
  const createData = {
    ...valid,
    Family: [{ recordId: '123e4567-e89b-42d3-a456-426614174000', employeeCode: 'EMP0001', name: 'Ravi', relationship: 'spouse' }],
  };
  const createResult = validateWorkbookData(EMPLOYEE_WORKBOOK_SCHEMA, createData, { mode: 'create-only' });
  assert.ok(createResult.errors.some((error) => error.sheet === 'Family' && error.field === 'recordId'));
});

test('date of joining is allowed only when creating a new employee', () => {
  assert.equal(validateWorkbookData(EMPLOYEE_WORKBOOK_SCHEMA, valid, { mode: 'create-only' }).valid, true);
  for (const mode of ['update-only', 'upsert']) {
    const result = validateWorkbookData(EMPLOYEE_WORKBOOK_SCHEMA, valid, { mode });
    assert.ok(result.errors.some((error) => error.field === 'dateOfJoining' && /only be set when creating/.test(error.message)));
  }
});

test('identity and lifecycle sheets cannot assert consent or bypass authorized lifecycle workflows', () => {
  const identity = validateWorkbookData(EMPLOYEE_WORKBOOK_SCHEMA, {
    ...valid,
    IdentityVerification: [{ employeeCode: 'EMP0001', aadhaarVerificationRequested: true }],
  }, { mode: 'create-only' });
  assert.ok(identity.errors.some((error) => error.sheet === 'IdentityVerification' && error.field === 'aadhaarVerificationRequested' && /read-only/.test(error.message)));

  const lifecycle = validateWorkbookData(EMPLOYEE_WORKBOOK_SCHEMA, {
    ...valid,
    EmploymentLifecycle: [{
      employeeCode: 'EMP0001', eventType: 'exit', effectiveDate: '2026-02-01', reason: 'Resignation',
    }],
  }, { mode: 'create-only' });
  assert.ok(lifecycle.errors.some((error) => error.sheet === 'EmploymentLifecycle' && error.field === 'eventType' && /read-only/.test(error.message)));
  assert.ok(lifecycle.errors.some((error) => error.sheet === 'EmploymentLifecycle' && error.field === 'effectiveDate' && /read-only/.test(error.message)));
});

test('rejects Aadhaar, KYC reference and OTP fields from identity workbook rows', () => {
  const unsafe = {
    ...valid,
    IdentityVerification: [{ employeeCode: 'EMP0001', aadhaarNumber: '123456789012', otp: '123456', aadhaarVerificationRequested: true }],
  };
  const rejected = validateWorkbookData(EMPLOYEE_WORKBOOK_SCHEMA, unsafe, { mode: 'create-only' });
  assert.ok(rejected.errors.some((error) => error.sheet === 'IdentityVerification' && error.field === 'aadhaarNumber' && /Unknown column/.test(error.message)));
  assert.ok(rejected.errors.some((error) => error.sheet === 'IdentityVerification' && error.field === 'otp' && /Unknown column/.test(error.message)));
  assert.ok(rejected.errors.some((error) => error.sheet === 'IdentityVerification' && error.field === 'aadhaarVerificationRequested' && /read-only/.test(error.message)));
});

test('sample XLSX template round-trips relational worksheets without identity or lifecycle sample assertions', () => {
  const { buildEmployeeWorkbook, parseEmployeeWorkbook } = require('../modules/employees/employeeWorkbookXlsx');
  const workbook = buildEmployeeWorkbook(EMPLOYEE_WORKBOOK_SCHEMA);
  const parsed = parseEmployeeWorkbook(workbook, EMPLOYEE_WORKBOOK_SCHEMA);
  assert.deepEqual(
    Object.keys(parsed.sheets).sort(),
    EMPLOYEE_WORKBOOK_SCHEMA.sheets.filter((sheet) => sheet.name !== 'BankDetails').map((sheet) => sheet.name).sort(),
  );
  assert.equal(parsed.sheets.Employees[0].employeeCode, 'EMP-SAMPLE-001');
  assert.equal(parsed.sheets.ContactDetails[0].employeeCode, 'EMP-SAMPLE-001');
  assert.equal(parsed.sheets.Addresses[0].employeeCode, 'EMP-SAMPLE-001');
  assert.equal(parsed.sheets.IdentityVerification.length, 0);
  const validation = validateWorkbookData(EMPLOYEE_WORKBOOK_SCHEMA, parsed.sheets, { mode: 'create-only' });
  assert.equal(validation.valid, true, JSON.stringify(validation.errors));
});

test('rejects user-supplied values in read-only export worksheets', () => {
  const data = {
    ...valid,
    DocumentsIndex: [{
      recordId: '123e4567-e89b-42d3-a456-426614174000',
      employeeCode: 'EMP0001',
      documentType: 'identity',
      documentName: 'ID proof',
    }],
  };
  const result = validateWorkbookData(EMPLOYEE_WORKBOOK_SCHEMA, data, { mode: 'create-only' });
  assert.ok(result.errors.some((error) => error.sheet === 'DocumentsIndex' && error.field === 'documentName' && /read-only/.test(error.message)));
});
