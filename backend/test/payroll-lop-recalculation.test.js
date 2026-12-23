'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const payroll = require('../modules/payroll/payroll.service');

function makeDb() {
  const run = { id: 'run-a', company_id: 'company-a', month: 3, year: 2027, status: 'processed' };
  const state = {
    payslip: {
      id: 'slip-a', payroll_run_id: 'run-a', employee_id: 'employee-a',
      working_days: 20, present_days: 18, lop_days: 2, paid_days: 18,
      gross: 1350000, basic: 900000, hra: 450000, da: 0, ta: 0,
      special_allowance: 0, other_earnings: 10000, other_deductions: 2000,
      pf_employee: 108000, pf_employer: 0, esi_employee: 10125, esi_employer: 0,
      pt: 0, tds: 1000, total_deductions: 121125, net_salary: 1238875,
    },
    runUpdate: null,
    updateCalls: 0,
  };
  const salary = {
    basic: 1000000, hra: 500000, da: 0, ta: 0, special_allowance: 0,
    pf_employee: null, pf_employer: null, esi_employee: null, esi_employer: null,
    pt_monthly: 0,
    salary_structure: { company_id: 'company-a', deleted_at: null },
  };
  const tx = {
    $queryRaw: async () => [{ id: 'run-a' }],
    payroll_runs: {
      findFirst: async () => run,
      update: async ({ data }) => { state.runUpdate = data; return { ...run, ...data }; },
    },
    payslips: {
      findFirst: async () => ({ ...state.payslip }),
      update: async ({ data }) => { state.updateCalls += 1; state.payslip = { ...state.payslip, ...data }; return { ...state.payslip }; },
      aggregate: async () => ({
        _sum: {
          gross: state.payslip.gross + 500000,
          other_earnings: state.payslip.other_earnings,
          total_deductions: state.payslip.total_deductions + 50000,
          net_salary: state.payslip.net_salary + 450000,
        },
        _count: { _all: 2 },
      }),
    },
    employee_salaries: { findMany: async () => [salary] },
  };
  return { db: { $transaction: async (callback) => callback(tx) }, state };
}

test('LOP edit recalculates paid days, salary components, deductions and payroll-run totals', async () => {
  const { db, state } = makeDb();
  const result = await payroll.updatePayslip(db, 'run-a', 'employee-a', { lop_days: 4 }, 'company-a');
  assert.equal(result.lop_days, 4);
  assert.equal(result.paid_days, 16);
  assert.equal(result.basic, 800000);
  assert.equal(result.hra, 400000);
  assert.equal(result.gross, 1200000);
  assert.equal(result.pf_employee, 96000);
  assert.equal(result.esi_employee, 9000);
  assert.equal(result.total_deductions, 108000);
  assert.equal(result.net_salary, 1102000);
  assert.deepEqual(state.runUpdate, { total_employees: 2, total_gross: 1710000, total_deductions: 158000, total_net: 1552000 });
});

test('LOP edit rejects values outside working days before any write', async () => {
  const { db, state } = makeDb();
  await assert.rejects(payroll.updatePayslip(db, 'run-a', 'employee-a', { lop_days: 21 }, 'company-a'), { message: 'INVALID_PAYSLIP_INPUT' });
  assert.equal(state.updateCalls, 0);
  assert.equal(state.runUpdate, null);
});

test('manual payroll amounts must be non-negative safe integers', async () => {
  const { db, state } = makeDb();
  await assert.rejects(payroll.updatePayslip(db, 'run-a', 'employee-a', { other_earnings: '12.5' }, 'company-a'), { message: 'INVALID_PAYSLIP_INPUT' });
  assert.equal(state.updateCalls, 0);
});
