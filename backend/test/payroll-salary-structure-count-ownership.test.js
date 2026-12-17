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
