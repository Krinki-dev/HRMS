'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const DATABASE_URL = process.env.OPERATIONAL_RESTRICTED_TEST_DATABASE_URL;

test('Employee FnF settlement enforces company, exit-employee and payslip-employee ownership', {
  skip: !DATABASE_URL && 'OPERATIONAL_RESTRICTED_TEST_DATABASE_URL is not configured',
}, async (t) => {
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });
  const exitService = require('../modules/employees/employees.exit.service');
  t.after(() => db.$disconnect());

  const companyA = await db.companies.create({ data: { name: 'FnF Settlement Isolation A' } });
  const companyB = await db.companies.create({ data: { name: 'FnF Settlement Isolation B' } });
  const employeeA = await db.employees.create({
    data: { company_id: companyA.id, employee_code: 'FNF-A-001', first_name: 'Asha', last_name: 'Rao', status: 'notice' },
  });
  const employeeB = await db.employees.create({
    data: { company_id: companyB.id, employee_code: 'FNF-B-001', first_name: 'Bilal', last_name: 'Khan', status: 'active' },
  });
  const employeeA2 = await db.employees.create({
    data: { company_id: companyA.id, employee_code: 'FNF-A-002', first_name: 'Asha', last_name: 'Verma', status: 'notice' },
  });
  const exitA2 = await db.employee_exits.create({
    data: {
      employee_id: employeeA2.id,
      separation_type: 'resignation',
      last_working_date: new Date('2026-12-10T00:00:00.000Z'),
      status: 'initiated',
      created_by: 'company-a-hr',
    },
  });
  const exitA = await db.employee_exits.create({
    data: {
      employee_id: employeeA.id,
      separation_type: 'resignation',
      last_working_date: new Date('2026-12-10T00:00:00.000Z'),
      status: 'initiated',
      created_by: 'company-a-hr',
    },
  });

  const salaryStructureB = await db.salary_structures.create({
    data: { company_id: companyB.id, name: 'Company B Salary Structure', components: '[]' },
  });
  const leaveTypeB = await db.leave_types.create({
    data: { company_id: companyB.id, name: 'Company B Leave', code: 'FNF-B-LEAVE' },
  });
  const foreignSalary = await db.employee_salaries.create({
    data: {
      employee_id: employeeA2.id,
      salary_structure_id: salaryStructureB.id,
      ctc_annual: 12000000,
      basic: 500000,
      hra: 250000,
      gross_monthly: 1000000,
      net_monthly: 900000,
      effective_from: new Date('2026-01-01T00:00:00.000Z'),
    },
  });
  const foreignLeaveBalance = await db.leave_balances.create({
    data: {
      employee_id: employeeA2.id,
      leave_type_id: leaveTypeB.id,
      year: 2026,
      opening: 40,
    },
  });
  const payrollRunB = await db.payroll_runs.create({
    data: { company_id: companyB.id, month: 12, year: 2026, status: 'draft' },
  });
  const payslipB = await db.payslips.create({
    data: {
      company_id: companyB.id,
      payroll_run_id: payrollRunB.id,
      employee_id: employeeB.id,
      month: 12,
      year: 2026,
      working_days: 22,
      present_days: 22,
      paid_days: 22,
      gross: 100000,
      basic: 60000,
      hra: 30000,
      total_deductions: 10000,
      net_salary: 90000,
    },
  });

  t.after(async () => {
    await db.fnf_settlements.deleteMany({ where: { exit_id: { in: [exitA.id, exitA2.id] } } });
    await db.employee_exits.deleteMany({ where: { id: { in: [exitA.id, exitA2.id] } } });
    await db.payslips.deleteMany({ where: { id: payslipB.id } });
    await db.payroll_runs.deleteMany({ where: { id: payrollRunB.id } });
    await db.employee_salaries.deleteMany({ where: { id: foreignSalary.id } });
    await db.leave_balances.deleteMany({ where: { id: foreignLeaveBalance.id } });
    await db.salary_structures.deleteMany({ where: { id: salaryStructureB.id } });
    await db.leave_types.deleteMany({ where: { id: leaveTypeB.id } });
    await db.employees.deleteMany({ where: { id: { in: [employeeA.id, employeeA2.id, employeeB.id] } } });
    await db.companies.deleteMany({ where: { id: { in: [companyA.id, companyB.id] } } });
  });

  await assert.rejects(
    () => db.fnf_settlements.create({
      data: {
        company_id: companyA.id,
        employee_id: employeeB.id,
        exit_id: exitA.id,
        salary_days: 30,
        salary_amount: 100000,
        total_payable: 100000,
        status: 'draft',
        created_by: 'company-b-hr',
      },
    }),
    (error) => error.code === 'P2003',
  );
  await assert.rejects(
    () => db.fnf_settlements.create({
      data: {
        company_id: companyA.id,
        employee_id: employeeA.id,
        exit_id: exitA.id,
        payslip_id: payslipB.id,
        salary_days: 30,
        salary_amount: 100000,
        total_payable: 100000,
        status: 'draft',
        created_by: 'company-a-hr',
      },
    }),
    (error) => error.code === 'P2003',
  );

  const beforeSettlement = await exitService.calculateFnF(db, companyA.id, employeeA.id);
  assert.equal(beforeSettlement.settlement, null);

  const settlement = await exitService.processSettlement(db, companyA.id, employeeA.id, {
    salaryDays: 30,
    salaryAmount: 100000,
    leaveEncashment: 0,
    gratuity: 0,
    reimbursements: 0,
    noticeRecovery: 0,
    loanRecovery: 0,
  }, 'company-a-hr');
  assert.equal(settlement.company_id, companyA.id);
  assert.equal(settlement.employee_id, employeeA.id);
  assert.equal(settlement.exit_id, exitA.id);

  const approved = await exitService.approveSettlement(db, companyA.id, employeeA.id, 'company-a-approver');
  assert.equal(approved.status, 'approved');
  const paid = await exitService.recordSettlementPayment(db, companyA.id, employeeA.id, {
    paymentReference: 'FNF-TEST-PAYMENT-001',
    paymentDate: new Date('2026-12-12T00:00:00.000Z'),
  }, 'company-a-payer');
  assert.equal(paid.status, 'paid');
  assert.equal(paid.company_id, companyA.id);

  const [updatedEmployee, updatedExit, previewA2] = await Promise.all([
    db.employees.findUnique({ where: { id: employeeA.id }, select: { status: true } }),
    db.employee_exits.findUnique({ where: { id: exitA.id }, select: { status: true, fnf_processed: true } }),
    exitService.calculateFnF(db, companyA.id, employeeA2.id),
  ]);
  assert.equal(updatedEmployee.status, 'resigned');
  assert.equal(updatedExit.status, 'completed');
  assert.equal(updatedExit.fnf_processed, true);
  assert.equal(previewA2.salaryBasis, null);
  assert.deepEqual(previewA2.leaveBalances, []);
});
