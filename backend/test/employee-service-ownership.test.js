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
    $queryRaw: async () => [{ id: 'employee-a' }],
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
      findFirst: async ({ where }) => {
        assert.equal(where.is_system, true);
        return { id: 'role-a', name: 'Employee', is_system: true };
      },
    },
    audit_logs: { create: async () => ({ id: 'audit-a' }) },
  };
  const db = { $transaction: (callback) => callback(tx) };

  const result = await employeeService.createLogin(db, 'company-a', 'employee-a', {});
  assert.equal(result.email, 'asha@example.test');
  assert.notEqual(result.tempPassword, 'PAN-CIPHER-TEXT');
  assert.ok(result.tempPassword.length >= 20);
});


test('employee update can explicitly clear nullable profile and identity fields', async () => {
  const existing = {
    id: 'employee-a', company_id: 'company-a', employee_code: 'A-001',
    first_name: 'Asha', last_name: 'Rao',
    middle_name: 'K', father_name: 'Father', phone: '9999999999',
    personal_email: 'asha@example.test', address: 'Old address',
    date_of_birth: new Date('1990-01-01T00:00:00.000Z'), date_of_leaving: new Date('2025-01-01T00:00:00.000Z'),
    aadhaar_number: 'encrypted-aadhaar', pan_number: 'encrypted-pan',
    department_id: null, designation_id: null, branch_id: null, reporting_to: null,
    status: 'active', employment_type: 'full_time',
  };
  let updateData;
  const db = {
    $transaction: (callback) => callback(db),
    $queryRaw: async () => [{ id: 'employee-a' }],
    employees: {
      findFirst: async () => existing,
      updateMany: async ({ data }) => {
        updateData = data;
        return { count: 1 };
      },
    },
    audit_logs: { create: async () => ({ id: 'audit-a' }) },
  };

  await employeeService.update(db, 'company-a', 'employee-a', {
    middleName: null,
    fatherName: null,
    phone: null,
    personalEmail: null,
    address: null,
    dateOfBirth: null,
    dateOfLeaving: null,
    panNumber: null,
  });

  assert.equal(updateData.middle_name, null);
  assert.equal(updateData.father_name, null);
  assert.equal(updateData.phone, null);
  assert.equal(updateData.personal_email, null);
  assert.equal(updateData.address, null);
  assert.equal(updateData.date_of_birth, null);
  assert.equal(updateData.date_of_leaving, null);
  assert.equal(updateData.aadhaar_number, undefined);
  assert.equal(updateData.pan_number, null);
});


test('soft deleting an employee also disables their login in the same transaction', async () => {
  let employeeUpdate;
  let userUpdate;
  const tx = {
    employees: {
      findFirst: async () => ({
        id: 'employee-a', company_id: 'company-a', employee_code: 'A-001',
        first_name: 'Asha', last_name: 'Rao', date_of_leaving: null,
      }),
      updateMany: async ({ where, data }) => { employeeUpdate = { where, data }; return { count: 1 }; },
    },
    users: {
      updateMany: async ({ where, data }) => {
        userUpdate = { where, data };
        return { count: 1 };
      },
    },
    employee_shifts: {
      updateMany: async ({ where, data }) => {
        assert.deepEqual(where, { company_id: 'company-a', employee_id: 'employee-a', effective_to: null, deleted_at: null });
        assert.ok(data.effective_to instanceof Date);
        return { count: 1 };
      },
    },
    audit_logs: { create: async () => ({ id: 'audit-a' }) },
  };
  const db = { $transaction: (callback) => callback(tx) };

  await employeeService.softDelete(db, 'company-a', 'employee-a');

  assert.deepEqual(employeeUpdate.where, { id: 'employee-a', company_id: 'company-a', deleted_at: null });
  assert.equal(employeeUpdate.data.status, 'terminated');
  assert.ok(employeeUpdate.data.deleted_at instanceof Date);
  assert.ok(employeeUpdate.data.date_of_leaving instanceof Date);
  assert.deepEqual(userUpdate.where, {
    employee_id: 'employee-a', company_id: 'company-a', deleted_at: null,
  });
  assert.deepEqual(userUpdate.data, { is_active: false });
});


test('employee login fails closed when the seeded system Employee role is missing', async () => {
  let roleFallbackCalled = false;
  let userCreated = false;
  const tx = {
    employees: { findFirst: async () => ({ id: 'employee-a', company_id: 'company-a', status: 'active', work_email: 'a@example.test' }) },
    users: { findFirst: async () => null, create: async () => { userCreated = true; } },
    roles: {
      findFirst: async ({ where }) => { assert.equal(where.is_system, true); return null; },
      findMany: async () => { roleFallbackCalled = true; return [{ id: 'admin-role', name: 'Super Admin' }]; },
    },
  };
  const db = { $transaction: (callback) => callback(tx) };
  await assert.rejects(employeeService.createLogin(db, 'company-a', 'employee-a', {}), /NO_ROLE/);
  assert.equal(roleFallbackCalled, false);
  assert.equal(userCreated, false);
});

test('employee login cannot be created or reactivated after resignation or retirement', async () => {
  for (const status of ['resigned', 'retired', 'terminated']) {
    let roleLookup = false;
    let userLookup = false;
    const tx = {
      employees: { findFirst: async ({ where } = {}) => {
        if (where?.status?.notIn?.includes(status)) return null;
        return { id: 'employee-a', company_id: 'company-a', status, work_email: 'a@example.test' };
      } },
      users: { findFirst: async () => { userLookup = true; return { id: 'user-a', is_active: false }; }, updateMany: async () => ({ count: 1 }) },
      roles: { findFirst: async () => { roleLookup = true; return { id: 'role-a', name: 'Employee', is_system: true }; } },
    };
    const db = { $transaction: (callback) => callback(tx) };
    await assert.rejects(employeeService.createLogin(db, 'company-a', 'employee-a', {}), /EMPLOYMENT_TERMINATED/);
    await assert.rejects(employeeService.toggleLogin(db, 'company-a', 'employee-a'), /NOT_FOUND/);
    assert.equal(roleLookup, false);
    assert.equal(userLookup, false);
  }
});

test('employee partial update obtains a row lock before reading its snapshot', async () => {
  const calls = [];
  const tx = {
    $queryRaw: async () => { calls.push('lock'); return [{ id: 'employee-a' }]; },
    employees: {
      findFirst: async () => { calls.push('read'); return { id: 'employee-a', company_id: 'company-a', first_name: 'Asha', last_name: 'Rao', status: 'active' }; },
      updateMany: async () => { calls.push('write'); return { count: 1 }; },
    },
    audit_logs: { create: async () => ({ id: 'audit-a' }) },
  };
  const db = { $transaction: (callback) => callback(tx) };
  await employeeService.update(db, 'company-a', 'employee-a', { phone: '9999999999' });
  assert.deepEqual(calls.slice(0, 3), ['lock', 'read', 'write']);
});


test('employee create rejects impossible DOB and employment chronology before insert', async () => {
  let createCalled = false;
  const db = {
    $transaction: (callback) => callback(db),
    employees: { create: async () => { createCalled = true; } },
  };
  await assert.rejects(employeeService.create(db, 'company-a', {
    firstName: 'Asha', lastName: 'Rao', dateOfBirth: '2099-01-01', dateOfJoining: '2026-01-01',
  }), /INVALID_EMPLOYMENT_DATE/);
  await assert.rejects(employeeService.create(db, 'company-a', {
    firstName: 'Asha', lastName: 'Rao', dateOfJoining: '2026-01-01', dateOfLeaving: '2025-12-31',
  }), /INVALID_EMPLOYMENT_DATE/);
  assert.equal(createCalled, false);
});

test('employee update rejects invalid chronology before changing the employee', async () => {
  let updateCalled = false;
  const tx = {
    $queryRaw: async () => [{ id: 'employee-a' }],
    employees: {
      findFirst: async () => ({ id: 'employee-a', company_id: 'company-a', status: 'active', date_of_joining: new Date('2020-01-01') }),
      updateMany: async () => { updateCalled = true; return { count: 1 }; },
    },
  };
  const db = { $transaction: (callback) => callback(tx) };
  await assert.rejects(employeeService.update(db, 'company-a', 'employee-a', {
    dateOfLeaving: '2019-12-31',
  }), /INVALID_EMPLOYMENT_DATE/);
  assert.equal(updateCalled, false);
});


test('terminal employment records cannot be restored after an exit process exists', async () => {
  let employeeWrite = false;
  const tx = {
    employees: {
      findFirst: async () => ({ id: 'employee-a', company_id: 'company-a', deleted_at: new Date(), employee_code: 'A-001' }),
      updateMany: async () => { employeeWrite = true; return { count: 1 }; },
    },
    employee_exits: { findFirst: async () => ({ id: 'exit-a', status: 'initiated', fnf_processed: false }) },
  };
  const db = { $transaction: (callback) => callback(tx) };
  await assert.rejects(employeeService.restore(db, 'company-a', 'employee-a'), /EMPLOYEE_EXIT_COMPLETED/);
  assert.equal(employeeWrite, false);
});

test('terminal employment status cannot be changed back to active', async () => {
  let employeeWrite = false;
  const tx = {
    $queryRaw: async () => [{ id: 'employee-a' }],
    employees: {
      findFirst: async () => ({ id: 'employee-a', company_id: 'company-a', status: 'resigned' }),
      updateMany: async () => { employeeWrite = true; return { count: 1 }; },
    },
  };
  const db = { $transaction: (callback) => callback(tx) };
  await assert.rejects(employeeService.update(db, 'company-a', 'employee-a', { status: 'active' }), /INVALID_EMPLOYMENT_STATUS_TRANSITION/);
  assert.equal(employeeWrite, false);
});
