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
    salary_structure_id: { in: ['structure-a'] },
    employee: { company_id: COMPANY_A },
  });
  assert.deepEqual(result[0]._count, { employee_salaries: 1 });
});


test('salary structure update ignores assignments owned by another company', async () => {
  let countWhere;
  let updateCalled = false;
  const db = {
    salary_structures: {
      findFirst: async () => ({ id: 'structure-a', name: 'Original', components: '[]' }),
      update: async (args) => { updateCalled = true; return args; },
    },
    employee_salaries: {
      count: async ({ where }) => { countWhere = where; return 0; },
    },
  };

  await payroll.updateSalaryStructure(db, 'structure-a', COMPANY_A, { name: 'Updated' });
  assert.deepEqual(countWhere, {
    salary_structure_id: 'structure-a',
    employee: { company_id: COMPANY_A },
  });
  assert.equal(updateCalled, true);
});

test('salary structure deletion ignores assignments owned by another company', async () => {
  let countWhere;
  let updateCalled = false;
  const db = {
    salary_structures: {
      findFirst: async () => ({ id: 'structure-a' }),
      update: async (args) => { updateCalled = true; return args; },
    },
    employee_salaries: {
      count: async ({ where }) => { countWhere = where; return 0; },
    },
  };

  await payroll.deleteSalaryStructure(db, 'structure-a', COMPANY_A);
  assert.deepEqual(countWhere, {
    salary_structure_id: 'structure-a',
    employee: { company_id: COMPANY_A },
  });
  assert.equal(updateCalled, true);
});
