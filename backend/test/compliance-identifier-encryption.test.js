'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const complianceService = require('../modules/compliance/compliance.service');
const { decrypt, encrypt } = require('../shared/utils/encryption');

test('compliance UAN updates encrypt the identifier before database persistence', async () => {
  let saved;
  const tx = {
    employees: {
      updateMany: async ({ where, data }) => {
        saved = { where, data };
        return { count: 1 };
      },
    },
  };
  const db = { $transaction: (callback) => callback(tx) };

  const result = await complianceService.updateUAN(db, 'company-a', [
    { employeeId: 'employee-a', uanNumber: '100200300400' },
  ]);

  assert.deepEqual(result, { updated: 1 });
  assert.equal(saved.where.company_id, 'company-a');
  assert.notEqual(saved.data.uan_number, '100200300400');
  assert.equal(decrypt(saved.data.uan_number), '100200300400');
});

test('compliance PF and ESI summaries decrypt encrypted statutory identifiers', async () => {
  const db = {
    payroll_runs: {
      findFirst: async () => ({ id: 'run-a', status: 'locked' }),
    },
    payslips: {
      findMany: async ({ where }) => [{
        employee_id: 'employee-a',
        basic: 2000000,
        gross: 3000000,
        pf_employee: where.pf_employee ? 240000 : 0,
        pf_employer: where.pf_employee ? 240000 : 0,
        esi_employee: where.esi_employee ? 22500 : 0,
        esi_employer: where.esi_employee ? 97500 : 0,
        employee: {
          id: 'employee-a',
          first_name: 'Asha',
          last_name: 'Rao',
          employee_code: 'A-001',
          uan_number: encrypt('100200300400'),
          esi_ip_number: encrypt('123456789012'),
        },
      }],
    },
  };

  const pf = await complianceService.pfSummary(db, 'company-a', 11, 2026);
  const esi = await complianceService.esiSummary(db, 'company-a', 11, 2026);
  assert.equal(pf.employees[0].uan, '100200300400');
  assert.equal(esi.employees[0].ipNumber, '123456789012');
});
