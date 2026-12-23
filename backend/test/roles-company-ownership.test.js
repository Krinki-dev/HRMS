'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const roles = require('../modules/roles/roles.service');

const companyA = 'company-a';

test('role list includes only company roles and explicitly global system roles', async () => {
  let roleQuery;
  let countQuery;
  const db = {
    roles: {
      findMany: async (args) => {
        roleQuery = args;
        return [
          { id: 'role-a', name: 'HR Admin', description: null, is_system: false, permissions: '{}' },
          { id: 'global-role', name: 'System Employee', description: null, is_system: true, permissions: '{}' },
        ];
      },
    },
    users: {
      groupBy: async (args) => {
        countQuery = args;
        return [
          { role_id: 'role-a', _count: { _all: 2 } },
          { role_id: 'global-role', _count: { _all: 1 } },
        ];
      },
    },
  };

  const result = await roles.list(db, companyA);
  assert.deepEqual(roleQuery.where.OR, [
    { company_id: companyA },
    { company_id: null, is_system: true },
  ]);
  assert.deepEqual(countQuery.where, { company_id: companyA, role_id: { in: ['role-a', 'global-role'] } });
  assert.deepEqual(result.map((role) => role.userCount), [2, 1]);
});

test('role assignment rejects another company system role', async () => {
  let userLookupCalled = false;
  let roleWhere;
  const tx = {
    $queryRaw: async (strings, ...values) => { roleWhere = { sql: strings.join('?'), values }; return []; },
    users: { findFirst: async () => { userLookupCalled = true; return { id: 'user-a' }; } },
  };
  const db = { $transaction: async (callback) => callback(tx) };

  await assert.rejects(roles.assignRole(db, companyA, 'user-a', 'foreign-system-role'), { message: 'ROLE_NOT_FOUND' });
  assert.match(roleWhere.sql, /company_id = \?/);
  assert.match(roleWhere.sql, /company_id IS NULL AND is_system = true/);
  assert.deepEqual(roleWhere.values, ['foreign-system-role', companyA]);
  assert.equal(userLookupCalled, false);
});

test('role assignment permits an explicitly global system role', async () => {
  let updateArgs;
  const tx = {
    $queryRaw: async (strings) => strings.join('?').includes('FROM roles')
      ? [{ id: 'global-role' }]
      : [{ id: 'user-a' }],
    users: {
      updateMany: async (args) => { updateArgs = args; return { count: 1 }; },
      findFirst: async () => ({ id: 'user-a', company_id: companyA, role_id: 'global-role' }),
    },
  };
  const db = { $transaction: async (callback) => callback(tx) };

  await roles.assignRole(db, companyA, 'user-a', 'global-role');
  assert.deepEqual(updateArgs, { where: { id: 'user-a', company_id: companyA, deleted_at: null }, data: { role_id: 'global-role' } });
});

test('role removal counts only users in the role-owning company', async () => {
  let countWhere;
  let updateCalled = false;
  const tx = {
    $queryRaw: async () => [{ id: 'role-a', is_system: false }],
    users: { count: async ({ where }) => { countWhere = where; return 1; } },
    roles: { updateMany: async () => { updateCalled = true; return { count: 1 }; } },
  };
  const db = { $transaction: async (callback) => callback(tx) };

  await assert.rejects(roles.remove(db, companyA, 'role-a'), { message: 'ROLE_IN_USE' });
  assert.deepEqual(countWhere, { role_id: 'role-a', company_id: companyA, deleted_at: null });
  assert.equal(updateCalled, false);
});
