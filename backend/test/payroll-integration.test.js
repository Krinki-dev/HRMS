'use strict';

/**
 * Integration test for the payroll processing engine
 * (backend/modules/payroll/payroll.service.js), run against a real Postgres
 * tenant-schema database — not mocked.
 *
 * Covers:
 *   - Salary proration by attendance (LOP days reduce paid days/earnings)
 *   - Statutory PF wage ceiling cap (₹15,000/month) and ESI eligibility
 *     ceiling (₹21,000/month gross), matching Indian payroll rules
 *   - Multi-company isolation WITHIN one tenant database: payroll_runs and
 *     employees are only ever scoped by an explicit `company_id` column in
 *     this schema (there is no per-company RLS or DB separation — see
 *     HRMS_Blueprint/07_FROZEN_DECISIONS.md), so a run for Company A must
 *     never pick up Company B's employees or payslips.
 *   - Run lifecycle guards: lockRun requires 'processed', publishRun
 *     requires 'locked', deleteRun refuses a locked run.
 *
 * Requires a Postgres instance with the tenant schema pushed (see
 * backend/test/README.md). Skips itself if PAYROLL_TEST_TENANT_DATABASE_URL
 * is not set, so it never breaks a normal `npm test` run.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const TENANT_DB_URL = process.env.PAYROLL_TEST_TENANT_DATABASE_URL;

test('payroll.service — proration, PF/ESI ceilings, multi-company isolation, run lifecycle', { skip: !TENANT_DB_URL && 'PAYROLL_TEST_TENANT_DATABASE_URL not set — see backend/test/README.md' }, async (t) => {
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient({ datasources: { db: { url: TENANT_DB_URL } } });
  const payrollService = require('../modules/payroll/payroll.service');
  t.after(() => db.$disconnect());

  const MONTH = 3;
  const YEAR = 2027; // future month, won't collide with real seeded data

  // ── Seed two companies in the SAME tenant database ───────────────────────
  const companyA = await db.companies.create({ data: { name: 'Company A' } });
  const companyB = await db.companies.create({ data: { name: 'Company B' } });

  const structA = await db.salary_structures.create({
    data: { company_id: companyA.id, name: 'Standard', components: '{}' },
  });
  const structB = await db.salary_structures.create({
    data: { company_id: companyB.id, name: 'Standard', components: '{}' },
  });

  // Employee 1: no attendance records seeded -> full month present, no LOP.
  // Basic above the PF wage ceiling (₹15,000 = 1,500,000 paise) to test the cap.
  const emp1 = await db.employees.create({
    data: { company_id: companyA.id, employee_code: 'A-001', first_name: 'Asha', last_name: 'Rao', status: 'active' },
  });
  const salary1 = await db.employee_salaries.create({
    data: {
      employee_id: emp1.id, salary_structure_id: structA.id,
      ctc_annual: 6000000, basic: 3000000, hra: 1200000, gross_monthly: 4200000,
      net_monthly: 4200000, effective_from: new Date(YEAR, 0, 1),
      effective_to: new Date(YEAR, MONTH - 1, 1),
    },
  });
  const salary1New = await db.employee_salaries.create({
    data: {
      employee_id: emp1.id, salary_structure_id: structA.id,
      ctc_annual: 7200000, basic: 3500000, hra: 1400000, gross_monthly: 4900000,
      net_monthly: 4900000, effective_from: new Date(YEAR, MONTH - 1, 1),
    },
  });

  // Employee 2: 3 explicit absent days -> tests LOP proration. Basic below
  // the PF ceiling, so PF applies to the full (unprorated) basic wage.
  const emp2 = await db.employees.create({
    data: { company_id: companyA.id, employee_code: 'A-002', first_name: 'Bhavesh', last_name: 'Shah', status: 'active' },
  });
  const salary2 = await db.employee_salaries.create({
    data: {
      employee_id: emp2.id, salary_structure_id: structA.id,
      ctc_annual: 1500000, basic: 1000000, hra: 0, gross_monthly: 1000000,
      net_monthly: 1000000, effective_from: new Date(YEAR, 0, 1),
    },
  });
  await db.attendance.createMany({
    data: [1, 2, 3].map((d) => ({
      employee_id: emp2.id, date: new Date(YEAR, MONTH - 1, d), status: 'absent',
    })),
  });

  // Employee in Company B — must never leak into Company A's payroll run.
  const empB = await db.employees.create({
    data: { company_id: companyB.id, employee_code: 'B-001', first_name: 'Chetan', last_name: 'Nair', status: 'active' },
  });
  const salaryB = await db.employee_salaries.create({
    data: {
      employee_id: empB.id, salary_structure_id: structB.id,
      ctc_annual: 2400000, basic: 2000000, hra: 0, gross_monthly: 2000000,
      net_monthly: 2000000, effective_from: new Date(YEAR, 0, 1),
    },
  });

  t.after(async () => {
    await db.payroll_publication_deliveries.deleteMany({ where: { company_id: { in: [companyA.id, companyB.id] } } });
    await db.leave_encashments.deleteMany({ where: { employee_id: { in: [emp1.id, emp2.id, empB.id] } } });
    await db.payslips.deleteMany({ where: { employee_id: { in: [emp1.id, emp2.id, empB.id] } } });
    await db.payroll_bonuses.deleteMany({ where: { employee_id: { in: [emp1.id, emp2.id, empB.id] } } });
    await db.payroll_runs.deleteMany({ where: { company_id: { in: [companyA.id, companyB.id] } } });
    await db.attendance.deleteMany({ where: { employee_id: { in: [emp1.id, emp2.id, empB.id] } } });
    await db.employee_salaries.deleteMany({ where: { id: { in: [salary1.id, salary1New.id, salary2.id, salaryB.id] } } });
    await db.employees.deleteMany({ where: { id: { in: [emp1.id, emp2.id, empB.id] } } });
    await db.salary_structures.deleteMany({ where: { id: { in: [structA.id, structB.id] } } });
    await db.companies.deleteMany({ where: { id: { in: [companyA.id, companyB.id] } } });
  });

  let run;
  let foreignLinkedPayslip;
  await t.test('createRun + processRun computes gross/PF/ESI/net for Company A only', async () => {
    run = await payrollService.createRun(db, companyA.id, MONTH, YEAR);
    const result = await payrollService.processRun(db, run.id, companyA.id, 'tester');

    assert.equal(result.payslipCount, 2, 'only Company A employees should be included');

    const payslips = await db.payslips.findMany({ where: { payroll_run_id: run.id }, orderBy: { employee: { employee_code: 'asc' } } });
    assert.equal(payslips.length, 2);

    const [p1, p2] = payslips;

    // Employee 1: no LOP, basic above PF ceiling.
    assert.equal(p1.paid_days, p1.working_days, 'no absences -> full paid days');
    assert.equal(p1.basic, salary1New.basic, 'March payroll uses the salary revision effective March 1');
    assert.equal(p1.gross, salary1New.basic + salary1New.hra);
    assert.equal(p1.pf_employee, Math.round(1500000 * 0.12), 'PF wage capped at statutory ceiling');
    assert.equal(p1.esi_employee, p1.gross > 2100000 ? 0 : Math.round(p1.gross * 0.0075));
    assert.equal(p1.net_salary, p1.gross - p1.total_deductions);

    // Employee 2: 3 LOP days -> proration must reduce basic proportionally.
    assert.equal(p2.lop_days, 3);
    assert.equal(p2.paid_days, p2.working_days - 3);
    const expectedRatio = p2.paid_days / p2.working_days;
    assert.equal(p2.basic, Math.round(salary2.basic * expectedRatio), 'basic prorated by LOP ratio');
    assert.equal(p2.pf_employee, Math.round(p2.basic * 0.12), 'basic below PF ceiling -> PF on prorated basic');

    // Company B must be completely absent from Company A's run.
    const leaked = payslips.find((p) => p.employee_id === empB.id);
    assert.equal(leaked, undefined, 'Company B employee must not appear in Company A payroll run');
  });

  await t.test('payslip readers exclude a foreign employee linked to this company run', async () => {
    foreignLinkedPayslip = await db.payslips.create({
      data: {
        payroll_run_id: run.id,
        employee_id: empB.id,
        month: MONTH,
        year: YEAR,
        working_days: 20,
        present_days: 20,
        paid_days: 20,
        gross: 200000,
        basic: 100000,
        hra: 100000,
        pf_employee: 12000,
        esi_employee: 1500,
        total_deductions: 13500,
        net_salary: 186500,
      },
    });
    const list = await payrollService.listPayslips(db, run.id, companyA.id);
    const monthly = await payrollService.monthlyReport(db, companyA.id, MONTH, YEAR);
    const bank = await payrollService.bankTransferReport(db, companyA.id, MONTH, YEAR);
    const pf = await payrollService.pfStatement(db, companyA.id, MONTH, YEAR);
    const esi = await payrollService.esiStatement(db, companyA.id, MONTH, YEAR);
    assert.equal(list.data.length, 2);
    assert.equal(monthly.payslips.length, 2);
    assert.equal(bank.payslips.length, 2);
    assert.equal(pf.payslips.length, 2);
    assert.equal(esi.payslips.length, 1);
    assert.equal(list.data.some((payslip) => payslip.employee_id === empB.id), false);
  });

  await t.test('foreign-company salary structure cannot mutate employee salary history in PostgreSQL', async () => {
    const before = await db.employee_salaries.findMany({
      where: { employee_id: emp1.id },
      orderBy: { effective_from: 'asc' },
      select: { id: true, effective_to: true },
    });
    await assert.rejects(
      payrollService.setEmployeeSalary(db, companyA.id, {
        employee_id: emp1.id,
        salary_structure_id: structB.id,
        ctc_annual: 8400000,
        basic: 4000000,
        hra: 1600000,
        gross_monthly: 5600000,
        net_monthly: 5600000,
        effective_from: new Date(YEAR, 5, 1),
      }),
      /SALARY_STRUCTURE_NOT_FOUND/
    );
    const after = await db.employee_salaries.findMany({
      where: { employee_id: emp1.id },
      orderBy: { effective_from: 'asc' },
      select: { id: true, effective_to: true },
    });
    assert.deepEqual(after, before, 'foreign structure rejection must leave salary history unchanged');
  });

  await t.test('manual LOP correction recalculates salary and reconciles payroll-run totals', async () => {
    const before = await db.payslips.findFirst({
      where: { payroll_run_id: run.id, employee_id: emp2.id },
    });
    const updated = await payrollService.updatePayslip(
      db, run.id, emp2.id, { lop_days: 5 }, companyA.id
    );
    const expectedPaidDays = before.working_days - 5;
    const ratio = expectedPaidDays / before.working_days;
    const expectedBasic = Math.round(salary2.basic * ratio);
    const expectedGross = expectedBasic;
    const expectedPf = Math.round(expectedBasic * 0.12);
    const expectedEsi = Math.round(expectedGross * 0.0075);
    assert.equal(updated.lop_days, 5);
    assert.equal(updated.paid_days, expectedPaidDays);
    assert.equal(updated.basic, expectedBasic);
    assert.equal(updated.gross, expectedGross);
    assert.equal(updated.pf_employee, expectedPf);
    assert.equal(updated.esi_employee, expectedEsi);
    assert.equal(updated.total_deductions, expectedPf + expectedEsi + updated.pt + updated.tds + updated.other_deductions);
    assert.equal(updated.net_salary, Math.max(0, expectedGross + updated.other_earnings - updated.total_deductions));

    const all = await db.payslips.findMany({ where: { payroll_run_id: run.id, employee: { company_id: companyA.id } } });
    const refreshedRun = await db.payroll_runs.findFirst({ where: { id: run.id, company_id: companyA.id } });
    assert.equal(refreshedRun.total_employees, all.length);
    assert.equal(refreshedRun.total_gross, all.reduce((sum, row) => sum + row.gross + row.other_earnings, 0));
    assert.equal(refreshedRun.total_deductions, all.reduce((sum, row) => sum + row.total_deductions, 0));
    assert.equal(refreshedRun.total_net, all.reduce((sum, row) => sum + row.net_salary, 0));
  });

  await t.test('approved leave encashment is paid only with a generated payslip and linked to it', async () => {
    const encashment = await db.leave_encashments.create({
      data: {
        employee_id: emp1.id,
        leave_type_id: 'integration-test-leave-type',
        days: 1,
        per_day_value: 5000,
        total_amount: 5000,
        status: 'approved',
        add_to_payroll: true,
        payslip_id: null,
      },
    });
    const encashmentRun = await payrollService.createRun(db, companyA.id, 5, YEAR);
    await payrollService.processRun(db, encashmentRun.id, companyA.id, 'tester');
    const payslip = await db.payslips.findFirst({
      where: { payroll_run_id: encashmentRun.id, employee_id: emp1.id },
    });
    const paidEncashment = await db.leave_encashments.findFirst({ where: { id: encashment.id } });
    assert.ok(payslip);
    assert.equal(payslip.other_earnings, 5000);
    assert.equal(paidEncashment.status, 'paid');
    assert.equal(paidEncashment.payslip_id, payslip.id);
  });

  await t.test('concurrent payroll processing claims a draft run only once', async () => {
    const concurrentRun = await payrollService.createRun(db, companyA.id, 6, YEAR);
    const outcomes = await Promise.allSettled([
      payrollService.processRun(db, concurrentRun.id, companyA.id, 'processor-a'),
      payrollService.processRun(db, concurrentRun.id, companyA.id, 'processor-b'),
    ]);
    assert.equal(outcomes.filter((result) => result.status === 'fulfilled').length, 1);
    const finalRun = await db.payroll_runs.findFirst({
      where: { id: concurrentRun.id, company_id: companyA.id },
    });
    const generated = await db.payslips.findMany({ where: { payroll_run_id: concurrentRun.id } });
    assert.equal(finalRun.status, 'processed');
    assert.equal(generated.length, 2);
    assert.equal(finalRun.total_employees, generated.length);
    assert.equal(finalRun.total_gross, generated.reduce((sum, row) => sum + row.gross + row.other_earnings, 0));
  });

  await t.test('historical February payroll continues to use the salary effective in February', async () => {
    const februaryRun = await payrollService.createRun(db, companyA.id, 2, YEAR);
    await payrollService.processRun(db, februaryRun.id, companyA.id, 'tester');
    const februaryPayslip = await db.payslips.findFirst({
      where: { payroll_run_id: februaryRun.id, employee_id: emp1.id },
    });
    assert.equal(februaryPayslip.basic, salary1.basic, 'February must use the pre-promotion salary');
    assert.equal(februaryPayslip.gross, salary1.basic + salary1.hra);
  });

  await t.test('processRun rolls back old payslips and run totals when replacement insertion fails', async () => {
    const rollbackRun = await payrollService.createRun(db, companyA.id, 4, YEAR);
    const previousPayslip = await db.payslips.create({
      data: {
        payroll_run_id: rollbackRun.id,
        employee_id: emp1.id,
        month: 4,
        year: YEAR,
        working_days: 22,
        present_days: 22,
        paid_days: 22,
        gross: 123456,
        basic: 100000,
        hra: 0,
        total_deductions: 1000,
        net_salary: 122456,
        is_published: false,
      },
    });

    const transact = db.$transaction.bind(db);
    const failingTransactionDb = {
      $transaction: (callback, options) => transact((tx) => {
        const wrappedTx = new Proxy(tx, {
          get(target, property) {
            if (property === 'payslips') {
              return new Proxy(target.payslips, {
                get(delegate, method) {
                  if (method === 'createMany') {
                    return async () => { throw new Error('INJECTED_PAYSLIP_INSERT_FAILURE'); };
                  }
                  const value = Reflect.get(delegate, method, delegate);
                  return typeof value === 'function' ? value.bind(delegate) : value;
                },
              });
            }
            const value = Reflect.get(target, property, target);
            return typeof value === 'function' ? value.bind(target) : value;
          },
        });
        return callback(wrappedTx);
      }, options),
    };

    await assert.rejects(
      payrollService.processRun(failingTransactionDb, rollbackRun.id, companyA.id, 'tester'),
      /INJECTED_PAYSLIP_INSERT_FAILURE/
    );

    const preserved = await db.payslips.findFirst({ where: { id: previousPayslip.id } });
    const unchangedRun = await db.payroll_runs.findFirst({ where: { id: rollbackRun.id, company_id: companyA.id } });
    assert.ok(preserved, 'previous payslip must survive the failed replacement transaction');
    assert.equal(preserved.gross, 123456);
    assert.equal(unchangedRun.status, 'draft');
    assert.equal(unchangedRun.total_gross, 0);
  });

  await t.test('Company B has no payroll run created as a side effect', async () => {
    const runB = await db.payroll_runs.findFirst({ where: { company_id: companyB.id, month: MONTH, year: YEAR } });
    assert.equal(runB, null);
  });

  await t.test('lockRun rejects a run id/company mismatch (cross-company access)', async () => {
    await assert.rejects(
      () => payrollService.lockRun(db, run.id, companyB.id, 'tester'),
      /NOT_FOUND/,
      'a run belonging to Company A must not be lockable via Company B\'s id'
    );
  });

  await t.test('publishRun refuses a run that is not yet locked', async () => {
    await assert.rejects(() => payrollService.publishRun(db, run.id, companyA.id), /NOT_LOCKED/);
  });

  await t.test('publication retries failed email once and never resends successful payslips', async () => {
    const locked = await payrollService.lockRun(db, run.id, companyA.id, 'tester');
    assert.equal(locked.status, 'locked');

    await db.employees.update({ where: { id: emp1.id }, data: { work_email: 'asha.payroll@example.test' } });
    await db.employees.update({ where: { id: emp2.id }, data: { work_email: 'bhavesh.payroll@example.test' } });

    const emailService = require('../shared/utils/emailService');
    const originalSendPayslip = emailService.sendPayslip;
    let firstFailure = true;
    let sendCalls = 0;
    emailService.sendPayslip = async (_db, _companyId, args) => {
      sendCalls += 1;
      if (args.email === 'asha.payroll@example.test' && firstFailure) {
        firstFailure = false;
        throw new Error('SMTP_TEMPORARY_FAILURE');
      }
      return { success: true, messageId: `test-${sendCalls}` };
    };

    try {
      const first = await payrollService.publishRun(db, run.id, companyA.id);
      assert.equal(first.published, true);
      assert.equal(first.delivery.failed, 1);
      assert.equal(first.delivery.sent, 1);

      const ledgerAfterFirst = await db.payroll_publication_deliveries.findMany({
        where: { company_id: companyA.id, payroll_run_id: run.id },
      });
      assert.equal(ledgerAfterFirst.length, 2);
      assert.equal(ledgerAfterFirst.filter((row) => row.status === 'failed').length, 1);
      assert.equal(ledgerAfterFirst.filter((row) => row.status === 'sent').length, 1);

      const second = await payrollService.publishRun(db, run.id, companyA.id);
      assert.equal(second.delivery.sent, 1);
      assert.equal(second.delivery.alreadySent, 1);
      assert.equal(second.delivery.failed, 0);

      const third = await payrollService.publishRun(db, run.id, companyA.id);
      assert.equal(third.delivery.sent, 0);
      assert.equal(third.delivery.alreadySent, 2);
      assert.equal(sendCalls, 3, 'successful payslips must not be emailed again on retry');

      const finalLedger = await db.payroll_publication_deliveries.findMany({
        where: { company_id: companyA.id, payroll_run_id: run.id },
      });
      assert.equal(finalLedger.length, 2, 'one durable delivery row per payslip');
      assert.ok(finalLedger.every((row) => row.status === 'sent'));
      const emp1Payslip = await db.payslips.findFirst({ where: { payroll_run_id: run.id, employee_id: emp1.id } });
      assert.equal(finalLedger.find((row) => row.payslip_id === emp1Payslip.id).attempt_count, 2);
    } finally {
      emailService.sendPayslip = originalSendPayslip;
    }

    const payslips = await db.payslips.findMany({
      where: { payroll_run_id: run.id, employee: { company_id: companyA.id } },
    });
    assert.ok(payslips.every((p) => p.is_published === true));
    const foreignPayslipAfterPublish = await db.payslips.findFirst({ where: { id: foreignLinkedPayslip.id } });
    assert.equal(foreignPayslipAfterPublish.is_published, false, 'foreign employee payslip must not be published by Company A');
  });

  await t.test('concurrent publication calls claim each payslip email only once', async () => {
    const concurrentRun = await payrollService.createRun(db, companyA.id, 4, YEAR);
    await payrollService.processRun(db, concurrentRun.id, companyA.id, 'tester');
    await payrollService.lockRun(db, concurrentRun.id, companyA.id, 'tester');

    const emailService = require('../shared/utils/emailService');
    const originalSendPayslip = emailService.sendPayslip;
    const sendsByRecipient = new Map();
    emailService.sendPayslip = async (_db, _companyId, args) => {
      sendsByRecipient.set(args.email, (sendsByRecipient.get(args.email) || 0) + 1);
      await new Promise((resolve) => setTimeout(resolve, 75));
      return { success: true, messageId: `concurrent-${args.email}` };
    };

    try {
      const outcomes = await Promise.allSettled([
        payrollService.publishRun(db, concurrentRun.id, companyA.id),
        payrollService.publishRun(db, concurrentRun.id, companyA.id),
      ]);
      assert.ok(outcomes.some((outcome) => outcome.status === 'fulfilled'));
      assert.equal(sendsByRecipient.get('asha.payroll@example.test'), 1);
      assert.equal(sendsByRecipient.get('bhavesh.payroll@example.test'), 1);
      const ledger = await db.payroll_publication_deliveries.findMany({
        where: { company_id: companyA.id, payroll_run_id: concurrentRun.id },
      });
      assert.equal(ledger.length, 2);
      assert.ok(ledger.every((row) => row.status === 'sent'));
    } finally {
      emailService.sendPayslip = originalSendPayslip;
    }
  });

  await t.test('deleteRun refuses to delete a locked run', async () => {
    await assert.rejects(() => payrollService.deleteRun(db, run.id, companyA.id), /CANNOT_DELETE_LOCKED/);
  });
});
