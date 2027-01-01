'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const payroll = require('../modules/payroll/payroll.service');

const COMPANY_A = 'company-a';

test('salary structure list counts only employee salary rows whose employee belongs to the company', async () => {
  let salaryQuery;
  const db = {
    salary_structures: {
      findMany: async () => [
        { id: 'structure-a', company_id: COMPANY_A, components: '[]' },
      ],
    },
    employee_salaries: {
      groupBy: async (args) => {
        salaryQuery = args;
        return [{ salary_structure_id: 'structure-a', _count: { _all: 1 } }];
      },
    },
  };

  const result = await payroll.listSalaryStructures(db, COMPANY_A);
  assert.deepEqual(salaryQuery.where, {
    company_id: COMPANY_A,
    salary_structure_id: { in: ['structure-a'] },
    employee: { company_id: COMPANY_A },
  });
  assert.deepEqual(result[0]._count, { employee_salaries: 1 });
});


test('salary structure update ignores assignments owned by another company', async () => {
  let countWhere;
  let updateCalled = false;
  const tx = {
    $queryRaw: async () => [{ id: 'structure-a' }],
    salary_structures: { findFirst: async () => ({ id: 'structure-a', name: 'Original', components: '[]' }), updateMany: async () => { updateCalled = true; return { count: 1 }; } },
    employee_salaries: { count: async ({ where }) => { countWhere = where; return 0; } },
  };
  const db = { $transaction: async (callback) => callback(tx) };

  await payroll.updateSalaryStructure(db, 'structure-a', COMPANY_A, { name: 'Updated' });
  assert.deepEqual(countWhere, {
    company_id: COMPANY_A,
    salary_structure_id: 'structure-a',
    employee: { company_id: COMPANY_A },
  });
  assert.equal(updateCalled, true);
});

test('salary structure deletion ignores assignments owned by another company', async () => {
  let countWhere;
  let updateCalled = false;
  const tx = {
    $queryRaw: async () => [{ id: 'structure-a' }],
    salary_structures: { findFirst: async () => ({ id: 'structure-a' }), updateMany: async () => { updateCalled = true; return { count: 1 }; } },
    employee_salaries: { count: async ({ where }) => { countWhere = where; return 0; } },
  };
  const db = { $transaction: async (callback) => callback(tx) };

  await payroll.deleteSalaryStructure(db, 'structure-a', COMPANY_A);
  assert.deepEqual(countWhere, {
    company_id: COMPANY_A,
    salary_structure_id: 'structure-a',
    employee: { company_id: COMPANY_A },
  });
  assert.equal(updateCalled, true);
});
