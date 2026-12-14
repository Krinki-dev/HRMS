'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const employeeService = require('../modules/employees/employees.service');

test('employee create rejects a department owned by another company before insert', async () => {
  let createCalled = false;
  const tx = {
    departments: { findFirst: async () => null },
    employees: {
      findFirst: async () => null,
      findMany: async () => [],
      create: async () => { createCalled = true; },
    },
  };
  const db = { $transaction: (callback) => callback(tx) };

  await assert.rejects(
    employeeService.create(db, 'company-a', {
      employeeCode: 'A-001',
      firstName: 'Asha',
      lastName: 'Rao',
      departmentId: 'company-b-department',
    }),
    /INVALID_REFERENCE/
  );
  assert.equal(createCalled, false);
});

test('employee update rejects a foreign reporting manager before update', async () => {
  let updateCalled = false;
  const tx = {
    employees: {
      findFirst: async ({ where }) => where.id === 'employee-a' ? { id: 'employee-a', company_id: 'company-a' } : null,
      update: async () => { updateCalled = true; },
    },
  };
  const db = { $transaction: (callback) => callback(tx) };

  await assert.rejects(
    employeeService.update(db, 'company-a', 'employee-a', { reportingTo: 'employee-b' }),
    /INVALID_REFERENCE/
  );
  assert.equal(updateCalled, false);
});

test('employee login credentials are random and never derived from PAN', async () => {
  const tx = {
    employees: {
      findFirst: async () => ({
        id: 'employee-a',
        company_id: 'company-a',
        work_email: 'asha@example.test',
        personal_email: null,
        pan_number: 'PAN-CIPHER-TEXT',
      }),
      updateMany: async () => ({ count: 1 }),
    },
    users: {
      findFirst: async () => null,
      create: async () => ({ id: 'user-a' }),
    },
    roles: {
      findFirst: async () => ({ id: 'role-a', name: 'Employee' }),
    },
    audit_logs: { create: async () => ({ id: 'audit-a' }) },
  };
  const db = { $transaction: (callback) => callback(tx) };

  const result = await employeeService.createLogin(db, 'company-a', 'employee-a', {});
  assert.equal(result.email, 'asha@example.test');
  assert.notEqual(result.tempPassword, 'PAN-CIPHER-TEXT');
  assert.ok(result.tempPassword.length >= 20);
});
