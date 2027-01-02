'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const DATABASE_URL = process.env.OPERATIONAL_RESTRICTED_TEST_DATABASE_URL;

test('expenses service enforces company ownership on claims and claim items', {
  skip: !DATABASE_URL && 'OPERATIONAL_RESTRICTED_TEST_DATABASE_URL is not configured',
}, async (t) => {
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });
  const expenses = require('../modules/expenses/expenses.service');
  t.after(() => db.$disconnect());

  const companyA = await db.companies.create({ data: { name: 'Expense Isolation A' } });
  const companyB = await db.companies.create({ data: { name: 'Expense Isolation B' } });
  const employeeA = await db.employees.create({
    data: { company_id: companyA.id, employee_code: 'EXP-A-001', first_name: 'Asha', last_name: 'Rao', status: 'active' },
  });
  const employeeB = await db.employees.create({
    data: { company_id: companyB.id, employee_code: 'EXP-B-001', first_name: 'Bilal', last_name: 'Khan', status: 'active' },
  });
  const roleA = await db.roles.create({ data: { company_id: companyA.id, name: 'Expense Approver A', permissions: '{}' } });
  const roleB = await db.roles.create({ data: { company_id: companyB.id, name: 'Expense Approver B', permissions: '{}' } });
  const expenseApproverA = await db.users.create({ data: { company_id: companyA.id, role_id: roleA.id, name: 'Expense Approver A', email: `expense-a-${Date.now()}@example.test`, password_hash: 'test-hash' } });
  const expenseApproverB = await db.users.create({ data: { company_id: companyB.id, role_id: roleB.id, name: 'Expense Approver B', email: `expense-b-${Date.now()}@example.test`, password_hash: 'test-hash' } });

  const item = (category) => ({
    category,
    description: 'Isolation fixture',
    expenseDate: '2026-12-16',
    amount: 12500,
  });
  const claimA = await expenses.createClaim(db, employeeA.id, companyA.id, { items: [item('travel')] });
  const claimB = await expenses.createClaim(db, employeeB.id, companyB.id, { items: [item('meals')] });
  const claimBItem = claimB.items[0];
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
    await db.expense_items.deleteMany({ where: { claim_id: { in: [claimA.id, claimB.id] } } });
    await db.users.deleteMany({ where: { id: { in: [expenseApproverA.id, expenseApproverB.id] } } });
    await db.roles.deleteMany({ where: { id: { in: [roleA.id, roleB.id] } } });
    await db.expense_claims.deleteMany({ where: { id: { in: [claimA.id, claimB.id] } } });
    await db.payslips.deleteMany({ where: { id: payslipB.id } });
    await db.payroll_runs.deleteMany({ where: { id: payrollRunB.id } });
    await db.expense_policies.deleteMany({ where: { company_id: { in: [companyA.id, companyB.id] } } });
    await db.employees.deleteMany({ where: { id: { in: [employeeA.id, employeeB.id] } } });
    await db.companies.deleteMany({ where: { id: { in: [companyA.id, companyB.id] } } });
  });

  await t.test('active category policies enforce maximum amount and receipt threshold', async () => {
    await expenses.createPolicy(db, companyA.id, { category: 'travel', maxAmount: 10000 });
    await expenses.createPolicy(db, companyA.id, { category: 'meals', receiptRequiredAbove: 10000 });

    await assert.rejects(
      () => expenses.createClaim(db, employeeA.id, companyA.id, { items: [item('travel')] }),
      { message: 'POLICY_MAX_AMOUNT_EXCEEDED' },
    );
    await assert.rejects(
      () => expenses.createClaim(db, employeeA.id, companyA.id, { items: [item('meals')] }),
      { message: 'POLICY_RECEIPT_REQUIRED' },
    );
    assert.equal(await db.expense_claims.count({ where: { employee_id: employeeA.id } }), 1);
  });

  await t.test('database rejects cross-company claim ownership and foreign-employee payslip linkage', async () => {
    await assert.rejects(
      () => db.expense_claims.create({
        data: { company_id: companyA.id, employee_id: employeeB.id, total_amount: 1 },
      }),
      (error) => error.code === 'P2003',
    );
    await assert.rejects(
      () => db.expense_claims.create({
        data: { company_id: companyA.id, employee_id: employeeA.id, payslip_id: payslipB.id, total_amount: 1 },
      }),
      (error) => error.code === 'P2003',
    );
  });

  await t.test('claim creation rejects an employee from another company', async () => {
    await assert.rejects(
      () => expenses.createClaim(db, employeeB.id, companyA.id, { items: [item('travel')] }),
      { message: 'NOT_FOUND' },
    );
    assert.equal(await db.expense_claims.count({ where: { employee_id: employeeB.id } }), 1);
  });

  await t.test('claim creation rejects arbitrary and foreign-company receipt references', async () => {
    for (const receiptUrl of [
      'https://evil.invalid/receipt.pdf',
      companyB.id + '/expenses/550e8400-e29b-41d4-a716-446655440000.pdf',
      companyA.id + '/expenses/../receipt.pdf',
    ]) {
      await assert.rejects(
        () => expenses.createClaim(db, employeeA.id, companyA.id, {
          items: [{ ...item('travel'), receiptUrl }],
        }),
        { message: 'INVALID_RECEIPT_REFERENCE' },
      );
    }
    assert.equal(await db.expense_claims.count({ where: { employee_id: employeeA.id } }), 1);
  });

  await t.test('receipt URL lookup rejects a claim owned by another company', async () => {
    await assert.rejects(
      () => expenses.getReceiptUrl(db, companyA.id, claimB.id, claimBItem.id),
      { message: 'NOT_FOUND' },
    );
  });

  await t.test('company list and claim detail do not return another company claim', async () => {
    const claims = await expenses.listClaims(db, null, companyA.id, {}, { operationalUser: { role: { name: 'HR Admin', is_system: true, deleted_at: null } } });
    assert.deepEqual(claims.map((claim) => claim.id), [claimA.id]);
    await assert.rejects(
      () => expenses.getClaim(db, claimB.id, employeeA.id, companyA.id),
      { message: 'NOT_FOUND' },
    );
  });

  await t.test('employee cannot delete another company claim', async () => {
    await assert.rejects(
      () => expenses.deleteClaim(db, employeeA.id, companyA.id, claimB.id),
      { message: 'NOT_FOUND' },
    );
    assert.equal(await db.expense_claims.count({ where: { id: claimB.id } }), 1);
  });

  await t.test('foreign-company approver cannot approve a company claim', async () => {
    await assert.rejects(
      () => expenses.approveClaim(db, companyA.id, claimA.id, expenseApproverB.id, {}),
      { message: 'NOT_FOUND' },
    );
    const unchanged = await db.expense_claims.findUnique({ where: { id: claimA.id }, select: { status: true, approved_by: true } });
    assert.equal(unchanged.status, 'pending');
    assert.equal(unchanged.approved_by, null);
  });

  await t.test('approver cannot approve negative, fractional or above-requested amounts', async () => {
    const ownItem = claimA.items[0];
    for (const approvedAmount of [-1, 12500.5, '12.5', '', '12500oops']) {
      await assert.rejects(
        () => expenses.approveClaim(db, companyA.id, claimA.id, expenseApproverA.id, {
          approveItems: [{ itemId: ownItem.id, approved: true, approvedAmount }],
        }),
        { message: 'INVALID_APPROVED_AMOUNT' },
      );
    }
    await assert.rejects(
      () => expenses.approveClaim(db, companyA.id, claimA.id, 'expense-approver-a', {
        approveItems: [{ itemId: ownItem.id, approved: true, approvedAmount: 12501 }],
      }),
      { message: 'APPROVED_AMOUNT_EXCEEDS_REQUESTED' },
    );

    const [unchangedItem, unchangedClaim] = await Promise.all([
      db.expense_items.findUnique({ where: { id: ownItem.id }, select: { is_approved: true, approved_amount: true } }),
      db.expense_claims.findUnique({ where: { id: claimA.id }, select: { status: true, approved_amount: true } }),
    ]);
    assert.equal(unchangedItem.is_approved, null);
    assert.equal(unchangedItem.approved_amount, null);
    assert.equal(unchangedClaim.status, 'pending');
    assert.equal(unchangedClaim.approved_amount, null);
  });

  await t.test('approver cannot mutate an item belonging to another claim/company', async () => {
    await assert.rejects(
      () => expenses.approveClaim(db, companyA.id, claimA.id, 'expense-approver-a', {
        approveItems: [{ itemId: claimBItem.id, approved: true, approvedAmount: 12500 }],
      }),
      { message: 'ITEM_NOT_FOUND' },
    );
    const unchanged = await db.expense_items.findUnique({
      where: { id: claimBItem.id },
      select: { is_approved: true, claim_id: true },
    });
    assert.equal(unchanged.claim_id, claimB.id);
    assert.equal(unchanged.is_approved, null);
  });

  await t.test('mixed valid and foreign item IDs roll back every approval write', async () => {
    const ownItem = claimA.items[0];
    await assert.rejects(
      () => expenses.approveClaim(db, companyA.id, claimA.id, 'expense-approver-a', {
        approveItems: [
          { itemId: ownItem.id, approved: true, approvedAmount: 12500 },
          { itemId: claimBItem.id, approved: true, approvedAmount: 12500 },
        ],
      }),
      { message: 'ITEM_NOT_FOUND' },
    );

    const [unchangedOwnItem, unchangedForeignItem, unchangedClaim] = await Promise.all([
      db.expense_items.findUnique({ where: { id: ownItem.id }, select: { is_approved: true, claim_id: true } }),
      db.expense_items.findUnique({ where: { id: claimBItem.id }, select: { is_approved: true, claim_id: true } }),
      db.expense_claims.findUnique({ where: { id: claimA.id }, select: { status: true, approved_amount: true } }),
    ]);
    assert.equal(unchangedOwnItem.claim_id, claimA.id);
    assert.equal(unchangedOwnItem.is_approved, null);
    assert.equal(unchangedForeignItem.claim_id, claimB.id);
    assert.equal(unchangedForeignItem.is_approved, null);
    assert.equal(unchangedClaim.status, 'pending');
    assert.equal(unchangedClaim.approved_amount, null);
  });

  await t.test('rejection cannot target another company claim', async () => {
    await assert.rejects(
      () => expenses.rejectClaim(db, companyA.id, claimB.id, 'expense-approver-a', { reason: 'not authorised' }),
      { message: 'NOT_FOUND' },
    );
    const unchanged = await db.expense_claims.findUnique({ where: { id: claimB.id }, select: { status: true } });
    assert.equal(unchanged.status, 'pending');
  });
});
