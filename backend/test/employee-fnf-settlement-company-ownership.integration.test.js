'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const DATABASE_URL = process.env.OPERATIONAL_RESTRICTED_TEST_DATABASE_URL;

test('Employee FnF settlement scalar employee reference cannot cross the scoped exit company', {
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
  const exitA = await db.employee_exits.create({
    data: {
      employee_id: employeeA.id,
      separation_type: 'resignation',
      last_working_date: new Date('2026-12-10T00:00:00.000Z'),
      status: 'initiated',
      created_by: 'company-a-hr',
    },
  });
  const corruptSettlement = await db.fnf_settlements.create({
    data: {
      employee_id: employeeB.id,
      exit_id: exitA.id,
      salary_days: 30,
      salary_amount: 100000,
      total_payable: 100000,
      status: 'draft',
      created_by: 'company-b-hr',
    },
  });

  t.after(async () => {
    await db.fnf_settlements.deleteMany({ where: { exit_id: exitA.id } });
    await db.employee_exits.deleteMany({ where: { id: exitA.id } });
    await db.employees.deleteMany({ where: { id: { in: [employeeA.id, employeeB.id] } } });
    await db.companies.deleteMany({ where: { id: { in: [companyA.id, companyB.id] } } });
  });

  await assert.rejects(
    () => exitService.calculateFnF(db, companyA.id, employeeA.id),
    { message: 'SETTLEMENT_NOT_FOUND' },
  );
  await assert.rejects(
    () => exitService.processSettlement(db, companyA.id, employeeA.id, {
      salaryDays: 30,
      salaryAmount: 100000,
      leaveEncashment: 0,
      gratuity: 0,
      reimbursements: 0,
      noticeRecovery: 0,
      loanRecovery: 0,
    }, 'company-a-hr'),
    { message: 'SETTLEMENT_NOT_FOUND' },
  );
  await assert.rejects(
    () => exitService.approveSettlement(db, companyA.id, employeeA.id, 'company-a-approver'),
    { message: 'SETTLEMENT_NOT_FOUND' },
  );
  await assert.rejects(
    () => exitService.recordSettlementPayment(db, companyA.id, employeeA.id, {
      paymentReference: 'FNF-TEST-PAYMENT-001',
      paymentDate: new Date('2026-12-12T00:00:00.000Z'),
    }, 'company-a-payer'),
    { message: 'SETTLEMENT_NOT_FOUND' },
  );

  const [unchangedSettlement, unchangedEmployee] = await Promise.all([
    db.fnf_settlements.findUnique({
      where: { id: corruptSettlement.id },
      select: { employee_id: true, status: true, total_payable: true, payment_reference: true },
    }),
    db.employees.findUnique({ where: { id: employeeA.id }, select: { status: true } }),
  ]);
  assert.equal(unchangedSettlement.employee_id, employeeB.id);
  assert.equal(unchangedSettlement.status, 'draft');
  assert.equal(unchangedSettlement.total_payable, 100000);
  assert.equal(unchangedSettlement.payment_reference, null);
  assert.equal(unchangedEmployee.status, 'notice');
});
