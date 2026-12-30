'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const settingsService = require('../modules/settings/settings.service');

const COMPANY_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const COMPANY_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const SHIFT_A = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const EMPLOYEE_A = '11111111-1111-4111-8111-111111111111';
const EMPLOYEE_B = '22222222-2222-4222-8222-222222222222';
const HR_ADMIN = {
  userId: 'hr-admin-user',
  employeeId: null,
  operationalUser: { role: { name: 'HR Admin', is_system: true } },
};

function createDb({ shift = { id: SHIFT_A }, employees = [], activeAssignments = [], manager = null, scopeRows = [] } = {}) {
  const calls = { transaction: 0, employeeQuery: null, activeQuery: null, lockQueries: [], updates: [], creates: [], audit: [], scopeSql: null };
  const tx = {
    $queryRaw: async (strings, ...params) => {
      const sql = strings.join('');
      if (sql.includes('FROM shifts')) {
        calls.lockQueries.push({ table: 'shifts', id: params[0], companyId: params[1] });
        return shift ? [{ id: params[0] }] : [];
      }
      if (sql.includes('WITH RECURSIVE shift_assignment_scope')) {
        calls.scopeSql = sql;
        return scopeRows;
      }
      if (sql.includes('FROM employees') && sql.includes('branch_id')) {
        calls.lockQueries.push({ table: 'manager', id: params[0], companyId: params[1] });
        return manager ? [manager] : [];
      }
      if (sql.includes('FROM employees')) {
        calls.lockQueries.push({ table: 'employees', id: params[0], companyId: params[1] });
        return employees.some((employee) => employee.id === params[0]) ? [{ id: params[0] }] : [];
      }
      return [];
    },
    shifts: {
      findFirst: async ({ where }) => {
        calls.shiftQuery = where;
        return shift;
      },
    },
    employees: {
      findMany: async ({ where }) => {
        calls.employeeQuery = where;
        return employees;
      },
    },
    employee_shifts: {
      findMany: async ({ where }) => {
        calls.activeQuery = where;
        return activeAssignments;
      },
      updateMany: async (args) => { calls.updates.push(args); return { count: 1 }; },
      create: async (args) => {
        calls.creates.push(args);
        return { id: `assignment-${args.data.employee_id}`, ...args.data };
      },
    },
    audit_logs: {
      create: async (args) => { calls.audit.push(args); return args.data; },
    },
  };
  return {
    calls,
    $transaction: async (callback) => {
      calls.transaction++;
      return callback(tx);
    },
  };
}

test('shift assignment rejects a foreign employee before any assignment write', async () => {
  const db = createDb({ employees: [{ id: EMPLOYEE_A }] });
  await assert.rejects(
    settingsService.assignShift(db, COMPANY_A, SHIFT_A, {
      employeeIds: [EMPLOYEE_A, EMPLOYEE_B],
      effectiveFrom: '2026-11-30',
    }, HR_ADMIN),
    /NOT_FOUND/
  );
  assert.equal(db.calls.employeeQuery, null);
  assert.deepEqual(db.calls.lockQueries.filter((query) => query.table === 'employees').map((query) => query.id), [EMPLOYEE_A, EMPLOYEE_B]);
  assert.equal(db.calls.activeQuery, null);
  assert.equal(db.calls.updates.length, 0);
  assert.equal(db.calls.creates.length, 0);
});

test('mixed-company employee selection is all-or-nothing', async () => {
  const db = createDb({ employees: [{ id: EMPLOYEE_A }] });
  await assert.rejects(
    settingsService.assignShift(db, COMPANY_A, SHIFT_A, {
      employeeIds: [EMPLOYEE_A, EMPLOYEE_B],
      effectiveFrom: '2026-11-30',
    }, HR_ADMIN),
    /NOT_FOUND/
  );
  assert.equal(db.calls.updates.length, 0);
  assert.equal(db.calls.creates.length, 0);
});

test('valid shift assignment deduplicates IDs, writes transactionally and records an audit row per employee', async () => {
  const db = createDb({ employees: [{ id: EMPLOYEE_A }, { id: EMPLOYEE_B }] });
  const result = await settingsService.assignShift(db, COMPANY_A, SHIFT_A, {
    employeeIds: [EMPLOYEE_A, EMPLOYEE_A, EMPLOYEE_B],
    effectiveFrom: '2026-11-30',
  }, HR_ADMIN);
  assert.deepEqual(result, { assigned: 2 });
  assert.equal(db.calls.transaction, 1);
  assert.equal(db.calls.updates.length, 2);
  assert.equal(db.calls.creates.length, 2);
  assert.equal(db.calls.audit.length, 2);
  assert.deepEqual(db.calls.creates.map((x) => x.data.employee_id), [EMPLOYEE_A, EMPLOYEE_B]);
  assert.ok(db.calls.creates.every((x) => x.data.shift_id === SHIFT_A));
  assert.ok(db.calls.audit.every((x) => x.data.action === 'shift_assign'));
  assert.ok(db.calls.audit.every((x) => x.data.user_id === HR_ADMIN.userId));
});

test('shift assignment refuses to overwrite an existing cross-company assignment', async () => {
  const db = createDb({
    employees: [{ id: EMPLOYEE_A }],
    activeAssignments: [{ employee_id: EMPLOYEE_A, shift: { company_id: COMPANY_B } }],
  });
  await assert.rejects(
    settingsService.assignShift(db, COMPANY_A, SHIFT_A, {
      employeeIds: [EMPLOYEE_A],
      effectiveFrom: '2026-11-30',
    }, HR_ADMIN),
    /SHIFT_ASSIGNMENT_CONFLICT/
  );
  assert.equal(db.calls.updates.length, 0);
  assert.equal(db.calls.creates.length, 0);
  assert.equal(db.calls.audit.length, 0);
});

test('shift assignment rejects an unavailable or foreign-company shift before employee lookup', async () => {
  const db = createDb({ shift: null, employees: [{ id: EMPLOYEE_A }] });
  await assert.rejects(
    settingsService.assignShift(db, COMPANY_A, SHIFT_A, {
      employeeIds: [EMPLOYEE_A],
      effectiveFrom: '2026-11-30',
    }, HR_ADMIN),
    /NOT_FOUND/
  );
  assert.equal(db.calls.employeeQuery, null);
  assert.deepEqual(db.calls.lockQueries.filter((query) => query.table === 'employees'), []);
  assert.equal(db.calls.updates.length, 0);
  assert.equal(db.calls.creates.length, 0);
});

test('shift assignment rejects an empty employee list', async () => {
  const db = createDb();
  await assert.rejects(
    settingsService.assignShift(db, COMPANY_A, SHIFT_A, { employeeIds: [] }, HR_ADMIN),
    /EMPLOYEES_REQUIRED/
  );
  assert.equal(db.calls.transaction, 0);
});

test('shift assignment refuses an effective date before the active assignment began', async () => {
  const db = createDb({
    employees: [{ id: EMPLOYEE_A }],
    activeAssignments: [{
      employee_id: EMPLOYEE_A,
      effective_from: new Date('2026-12-01T00:00:00.000Z'),
      shift: { id: 'old-shift', company_id: COMPANY_A },
    }],
  });
  await assert.rejects(
    settingsService.assignShift(db, COMPANY_A, SHIFT_A, {
      employeeIds: [EMPLOYEE_A],
      effectiveFrom: '2026-11-30',
    }, HR_ADMIN),
    /INVALID_EFFECTIVE_DATE/
  );
  assert.equal(db.calls.updates.length, 0);
  assert.equal(db.calls.creates.length, 0);
});

test('shift assignment requires an explicit valid effective date', async () => {
  const db = createDb({ employees: [{ id: EMPLOYEE_A }] });
  await assert.rejects(
    settingsService.assignShift(db, COMPANY_A, SHIFT_A, { employeeIds: [EMPLOYEE_A] }, HR_ADMIN),
    /INVALID_EFFECTIVE_DATE/
  );
  assert.equal(db.calls.updates.length, 0);
  assert.equal(db.calls.creates.length, 0);
});

test('manager may assign shifts only to active descendants in the same branch and department', async () => {
  const managerId = '33333333-3333-4333-8333-333333333333';
  const actor = {
    userId: 'manager-user',
    employeeId: managerId,
    operationalUser: { role: { name: 'Manager', is_system: true } },
  };
  const db = createDb({
    employees: [{ id: EMPLOYEE_A }],
    manager: { id: managerId, branch_id: 'branch-a', department_id: 'dept-a' },
    scopeRows: [{ id: EMPLOYEE_A }],
  });
  const result = await settingsService.assignShift(db, COMPANY_A, SHIFT_A, {
    employeeIds: [EMPLOYEE_A],
    effectiveFrom: '2026-12-01',
  }, actor);
  assert.deepEqual(result, { assigned: 1 });
  assert.match(db.calls.scopeSql, /reporting_to/);
  assert.match(db.calls.scopeSql, /branch_id/);
  assert.match(db.calls.scopeSql, /department_id/);
  assert.equal(db.calls.audit.length, 1);
  assert.equal(db.calls.audit[0].data.user_id, 'manager-user');
  assert.equal(JSON.parse(db.calls.audit[0].data.new_values).effective_date, '2026-12-01');
});

test('manager cannot assign a shift to an employee outside the downward reporting hierarchy', async () => {
  const managerId = '33333333-3333-4333-8333-333333333333';
  const actor = {
    userId: 'manager-user',
    employeeId: managerId,
    operationalUser: { role: { name: 'Manager', is_system: true } },
  };
  const db = createDb({
    employees: [{ id: EMPLOYEE_A }],
    manager: { id: managerId, branch_id: 'branch-a', department_id: 'dept-a' },
    scopeRows: [],
  });
  await assert.rejects(
    settingsService.assignShift(db, COMPANY_A, SHIFT_A, {
      employeeIds: [EMPLOYEE_A],
      effectiveFrom: '2026-12-01',
    }, actor),
    /SHIFT_ASSIGNMENT_FORBIDDEN/
  );
  assert.equal(db.calls.updates.length, 0);
  assert.equal(db.calls.creates.length, 0);
  assert.equal(db.calls.audit.length, 0);
});

test('non-manager operational roles cannot assign shifts even with a linked employee', async () => {
  const actor = {
    userId: 'employee-user',
    employeeId: '33333333-3333-4333-8333-333333333333',
    operationalUser: { role: { name: 'Employee', is_system: true } },
  };
  const db = createDb({ employees: [{ id: EMPLOYEE_A }] });
  await assert.rejects(
    settingsService.assignShift(db, COMPANY_A, SHIFT_A, {
      employeeIds: [EMPLOYEE_A],
      effectiveFrom: '2026-12-01',
    }, actor),
    /SHIFT_ASSIGNMENT_FORBIDDEN/
  );
  assert.equal(db.calls.updates.length, 0);
  assert.equal(db.calls.creates.length, 0);
});
