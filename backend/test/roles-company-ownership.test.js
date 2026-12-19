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
  const db = {
    roles: {
      findFirst: async ({ where }) => { roleWhere = where; return null; },
    },
    users: {
      findFirst: async () => { userLookupCalled = true; return { id: 'user-a' }; },
    },
  };

  await assert.rejects(roles.assignRole(db, companyA, 'user-a', 'foreign-system-role'), { message: 'ROLE_NOT_FOUND' });
  assert.deepEqual(roleWhere.OR, [
    { company_id: companyA },
    { company_id: null, is_system: true },
  ]);
  assert.equal(userLookupCalled, false);
});

test('role assignment permits an explicitly global system role', async () => {
  let updateArgs;
  const db = {
    roles: {
      findFirst: async ({ where }) => {
        assert.deepEqual(where.OR, [
          { company_id: companyA },
          { company_id: null, is_system: true },
        ]);
        return { id: 'global-role', company_id: null, is_system: true };
      },
    },
    users: {
      findFirst: async () => ({ id: 'user-a', company_id: companyA }),
      update: async (args) => { updateArgs = args; return { id: 'user-a' }; },
    },
  };

  await roles.assignRole(db, companyA, 'user-a', 'global-role');
  assert.deepEqual(updateArgs, { where: { id: 'user-a' }, data: { role_id: 'global-role' } });
});

test('role removal counts only users in the role-owning company', async () => {
  let countWhere;
  let updateCalled = false;
  const db = {
    roles: {
      findFirst: async () => ({ id: 'role-a', is_system: false }),
      update: async () => { updateCalled = true; },
    },
    users: {
      count: async ({ where }) => { countWhere = where; return 1; },
    },
  };

  await assert.rejects(roles.remove(db, companyA, 'role-a'), { message: 'ROLE_IN_USE' });
  assert.deepEqual(countWhere, { role_id: 'role-a', company_id: companyA });
  assert.equal(updateCalled, false);
});
