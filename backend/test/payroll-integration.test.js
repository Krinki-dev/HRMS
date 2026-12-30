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
  const annualLeaveType = await db.leave_types.create({
    data: { company_id: companyA.id, name: 'Annual Leave', code: 'AL', is_paid: true },
  });
  const foreignLeaveType = await db.leave_types.create({
    data: { company_id: companyB.id, name: 'Company B Leave', code: 'B-LEAVE', is_paid: true },
  });

  const structA = await db.salary_structures.create({
    data: { company_id: companyA.id, name: 'Standard', components: JSON.stringify([{ code: 'basic', value: 40 }, { code: 'hra', value: 50 }, { code: 'da', value: 10000 }, { code: 'ta', value: 5000 }, { code: 'overtime', value: 1.5 }]) },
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
    },
  });

  await db.employee_salaries.update({
    where: { id: salary1.id },
    data: { effective_to: new Date(YEAR, MONTH, 1) },
  });
  const futureSalary1 = await db.employee_salaries.create({
    data: {
      employee_id: emp1.id, salary_structure_id: structA.id,
      ctc_annual: 7200000, basic: 3500000, hra: 1400000, gross_monthly: 4900000,
      net_monthly: 4900000, effective_from: new Date(YEAR, MONTH, 1),
    },
  });

  const encashment1 = await db.leave_encashments.create({
    data: {
      employee_id: emp1.id,
      leave_type_id: annualLeaveType.id,
      days: 1,
      per_day_value: 50000,
      total_amount: 50000,
      status: 'approved',
      add_to_payroll: true,
    },
  });

  // Employee 2: 3 absent days, one half-day, one unpaid leave day and one paid leave day.
  // Basic below the PF ceiling, so PF applies to the prorated basic wage.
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
  const unpaidLeaveType = await db.leave_types.create({
    data: { company_id: companyA.id, name: 'Unpaid Leave', code: 'UL', is_paid: false },
  });
  const paidLeaveType = await db.leave_types.create({
    data: { company_id: companyA.id, name: 'Paid Leave', code: 'PL', is_paid: true },
  });
  await db.attendance.createMany({
    data: [1, 2, 3].map((d) => ({
      employee_id: emp2.id, date: new Date(YEAR, MONTH - 1, d), status: 'absent',
    })).concat([
      { employee_id: emp2.id, date: new Date(YEAR, MONTH - 1, 4), status: 'half_day' },
      { employee_id: emp2.id, date: new Date(YEAR, MONTH - 1, 5), status: 'on_leave' },
      { employee_id: emp2.id, date: new Date(YEAR, MONTH - 1, 8), status: 'on_leave' },
      { employee_id: emp2.id, date: new Date(YEAR, MONTH - 1, 9), status: 'on_leave' },
    ]),
  });
  await db.leave_applications.createMany({
    data: [
      {
        employee_id: emp2.id, leave_type_id: unpaidLeaveType.id,
        from_date: new Date(YEAR, MONTH - 1, 5), to_date: new Date(YEAR, MONTH - 1, 5),
        days: 1, status: 'approved',
      },
      {
        employee_id: emp2.id, leave_type_id: paidLeaveType.id,
        from_date: new Date(YEAR, MONTH - 1, 8), to_date: new Date(YEAR, MONTH - 1, 8),
        days: 1, status: 'approved',
      },
    ],
  });

  await db.attendance.create({
    data: {
      employee_id: emp1.id,
      date: new Date(YEAR, MONTH - 1, 10),
      status: 'present',
      overtime_hours: 2,
      ot_status: 'approved',
      ot_type: 'pay',
    },
  });

  // Employee in Company B — must never leak into Company A's payroll run.
  const empB = await db.employees.create({
    data: { company_id: companyB.id, employee_code: 'B-001', first_name: 'Chetan', last_name: 'Nair', status: 'active' },
  });
  const foreignDepartment = await db.departments.create({
    data: { company_id: companyB.id, name: 'Company B Confidential Department' },
  });
  await db.employees.update({
    where: { id: emp1.id },
    data: { department_id: foreignDepartment.id },
  });
  const salaryB = await db.employee_salaries.create({
    data: {
      employee_id: empB.id, salary_structure_id: structB.id,
      ctc_annual: 2400000, basic: 2000000, hra: 0, gross_monthly: 2000000,
      net_monthly: 2000000, effective_from: new Date(YEAR, 0, 1),
    },
  });

  const emp3 = await db.employees.create({
    data: { company_id: companyA.id, employee_code: 'A-003', first_name: 'Dev', last_name: 'Test', status: 'active' },
  });
  // Employee 4 joins mid-month: monthly salary must be prorated from the
  // joining date against the full month's scheduled working days.
  const emp4 = await db.employees.create({
    data: {
      company_id: companyA.id, employee_code: 'A-005', first_name: 'Meera', last_name: 'Joshi',
      status: 'active', date_of_joining: new Date(Date.UTC(YEAR, MONTH - 1, 15, 12)),
    },
  });
  const salary4 = await db.employee_salaries.create({
    data: {
      employee_id: emp4.id, salary_structure_id: structA.id,
      ctc_annual: 1200000, basic: 1000000, hra: 500000, gross_monthly: 1500000,
      net_monthly: 1500000, effective_from: new Date(YEAR, 0, 1),
    },
  });
  const empCorruptSalary = await db.employees.create({
    data: { company_id: companyA.id, employee_code: 'A-004', first_name: 'Corrupt', last_name: 'Salary', status: 'active' },
  });
  const foreignStructureSalary = await db.employee_salaries.create({
    data: {
      employee_id: empCorruptSalary.id, salary_structure_id: structB.id,
      ctc_annual: 1200000, basic: 400000, hra: 0, gross_monthly: 400000,
      net_monthly: 400000, effective_from: new Date(YEAR, 0, 1),
    },
  });

  let softDeletedShift;
  t.after(async () => {
    await db.leave_encashments.deleteMany({ where: { employee_id: { in: [emp1.id, emp2.id, empB.id, emp3.id, emp4.id, empCorruptSalary.id] } } });
    await db.leave_applications.deleteMany({ where: { employee_id: { in: [emp1.id, emp2.id, empB.id, emp3.id, emp4.id, empCorruptSalary.id] } } });
    await db.leave_types.deleteMany({ where: { id: { in: [annualLeaveType.id, foreignLeaveType.id, unpaidLeaveType.id, paidLeaveType.id] } } });
    await db.payroll_publication_deliveries.deleteMany({ where: { company_id: { in: [companyA.id, companyB.id] } } }).catch(() => {});
    await db.payslips.deleteMany({ where: { employee_id: { in: [emp1.id, emp2.id, empB.id, emp3.id, emp4.id, empCorruptSalary.id] } } });
    await db.payroll_bonuses.deleteMany({ where: { employee_id: { in: [emp1.id, emp2.id, empB.id] } } });
    await db.payroll_runs.deleteMany({ where: { company_id: { in: [companyA.id, companyB.id] } } });
    await db.attendance.deleteMany({ where: { employee_id: { in: [emp1.id, emp2.id, empB.id, emp4.id] } } });
    await db.employee_shifts.deleteMany({ where: { employee_id: emp3.id } });
    await db.shifts.deleteMany({ where: { id: { in: [sixDayShift.id, softDeletedShift?.id].filter(Boolean) } } });
    await db.employee_salaries.deleteMany({ where: { employee_id: { in: [emp1.id, emp2.id, empB.id, emp3.id, emp4.id, empCorruptSalary.id] } } });
    await db.employees.deleteMany({ where: { id: { in: [emp1.id, emp2.id, empB.id, emp3.id, emp4.id, empCorruptSalary.id] } } });
    await db.departments.deleteMany({ where: { id: foreignDepartment.id } });
    await db.salary_structures.deleteMany({ where: { id: { in: [structA.id, structB.id] } } });
    await db.companies.deleteMany({ where: { id: { in: [companyA.id, companyB.id] } } });
  });


  await t.test('salary structures reject invalid component templates', async () => {
    await assert.rejects(
      () => payrollService.createSalaryStructure(db, companyA.id, {
        name: 'Invalid Structure',
        components: [{ code: 'basic', value: 150 }],
      }),
      /INVALID_SALARY_COMPONENTS/
    );
  });

  await t.test('salary assignment rejects a foreign-company structure without closing current salary', async () => {
    await assert.rejects(
      () => payrollService.setEmployeeSalary(db, companyA.id, {
        employee_id: emp1.id,
        salary_structure_id: structB.id,
        ctc_annual: 36000000,
        effective_from: new Date(YEAR, 1, 1),
      }),
      /SALARY_STRUCTURE_NOT_FOUND/
    );
    const current = await db.employee_salaries.findFirst({
      where: { employee_id: emp1.id, effective_to: null },
    });
    assert.equal(current.id, futureSalary1.id, 'rejected foreign structure must not close the current salary row');
  });

  await t.test('salary assignment accepts the Salary Setup camelCase payload and derives a valid breakup', async () => {
    const assigned = await payrollService.setEmployeeSalary(db, companyA.id, {
      employeeId: emp3.id,
      salaryStructureId: structA.id,
      ctcAnnual: 24000000,
      effectiveFrom: new Date(YEAR, 0, 1),
      pt_monthly: 20000,
      tds_monthly: 10000,
    });
    assert.equal(assigned.employee_id, emp3.id);
    assert.equal(assigned.salary_structure_id, structA.id);
    assert.ok(assigned.basic > 0);
    assert.equal(assigned.basic, Math.round(Math.round(24000000 / 12) * 0.4));
    assert.equal(assigned.hra, Math.round(assigned.basic * 0.5));
    assert.equal(assigned.da, 10000);
    assert.equal(assigned.ta, 5000);
    assert.equal(assigned.pt_monthly, 20000);
    assert.equal(assigned.tds_monthly, 10000);
    assert.equal(assigned.basic + assigned.hra + assigned.da + assigned.ta + assigned.special_allowance, assigned.gross_monthly);
    assert.equal(assigned.net_monthly, assigned.gross_monthly - assigned.pf_employee - assigned.esi_employee - assigned.pt_monthly - assigned.tds_monthly);

    const corrected = await payrollService.setEmployeeSalary(db, companyA.id, {
      employeeId: emp3.id,
      salaryStructureId: structA.id,
      ctcAnnual: 30000000,
      effectiveFrom: new Date(YEAR, 0, 1),
      pt_monthly: 20000,
      tds_monthly: 10000,
    });
    assert.equal(corrected.id, assigned.id, 'same-day correction updates the current salary row instead of creating overlapping history');
    assert.equal(corrected.ctc_annual, 30000000);
  });

  await t.test('salary structure deletion is blocked while salary history references it', async () => {
    await assert.rejects(
      () => payrollService.deleteSalaryStructure(db, structA.id, companyA.id),
      /STRUCTURE_IN_USE/
    );
    await assert.rejects(
      () => payrollService.updateSalaryStructure(db, structA.id, companyA.id, { name: 'Changed' }),
      /STRUCTURE_IN_USE/
    );
  });

  const sixDayShift = await db.shifts.create({
    data: {
      company_id: companyA.id,
      name: 'Six Day Week',
      start_time: '09:00',
      end_time: '18:00',
      total_hours: 8,
      week_offs: JSON.stringify([0]),
    },
  });
  await db.employee_shifts.create({
    data: { employee_id: emp3.id, shift_id: sixDayShift.id, effective_from: new Date(YEAR, 0, 1) },
  });
  softDeletedShift = await db.shifts.create({
    data: {
      company_id: companyA.id,
      name: 'Soft-deleted all-days-off shift',
      start_time: '00:00',
      end_time: '01:00',
      total_hours: 1,
      week_offs: JSON.stringify([0, 1, 2, 3, 4, 5, 6]),
    },
  });
  await db.employee_shifts.create({
    data: {
      employee_id: emp3.id,
      shift_id: softDeletedShift.id,
      effective_from: new Date(YEAR, 1, 1),
      deleted_at: new Date(YEAR, 1, 2),
    },
  });

  let run;
  await t.test('createRun + processRun computes gross/PF/ESI/net for Company A only', async () => {
    run = await payrollService.createRun(db, companyA.id, MONTH, YEAR);

    // Deliberately seed corrupt cross-company scalar references. A Company B
    // bonus attached to Company A's run must fail closed; an unlinked Company B
    // encashment must remain untouched and outside Company A's payroll.
    const foreignBonus = await db.payroll_bonuses.create({
      data: {
        payroll_run_id: run.id,
        employee_id: empB.id,
        bonus_type: 'cross-company-probe',
        amount: 999999,
        taxable: true,
      },
    });
    const foreignEmployeeEncashment = await db.leave_encashments.create({
      data: {
        employee_id: empB.id,
        leave_type_id: foreignLeaveType.id,
        days: 1,
        per_day_value: 999999,
        total_amount: 999999,
        status: 'approved',
        add_to_payroll: true,
      },
    });

    await assert.rejects(
      () => payrollService.processRun(db, run.id, companyA.id, 'tester'),
      { message: 'INVALID_PAYROLL_BONUS_OWNERSHIP' },
    );
    await db.payroll_bonuses.delete({ where: { id: foreignBonus.id } });

    await assert.rejects(
      () => payrollService.processRun(db, run.id, companyA.id, 'tester'),
      { message: 'INVALID_EMPLOYEE_SALARY_OWNERSHIP' },
    );
    await db.employee_salaries.delete({ where: { id: foreignStructureSalary.id } });

    const result = await payrollService.processRun(db, run.id, companyA.id, 'tester');
    const untouchedForeignEncashment = await db.leave_encashments.findUnique({
      where: { id: foreignEmployeeEncashment.id },
      select: { employee_id: true, status: true, payslip_id: true },
    });
    assert.equal(untouchedForeignEncashment.employee_id, empB.id);
    assert.equal(untouchedForeignEncashment.status, 'approved');
    assert.equal(untouchedForeignEncashment.payslip_id, null);

    assert.equal(result.payslipCount, 4, 'all active Company A employees should be included');

    const payslips = await db.payslips.findMany({ where: { payroll_run_id: run.id }, orderBy: { employee: { employee_code: 'asc' } } });
    assert.equal(payslips.length, 4);

    const [p1, p2] = payslips;

    // Employee 1: no LOP, basic above PF ceiling.
    assert.equal(p1.paid_days, p1.working_days, 'no absences -> full paid days');
    assert.equal(p1.basic, salary1.basic, 'no proration when fully present');
    assert.equal(p1.gross, salary1.basic + salary1.hra);
    assert.equal(p1.pf_employee, Math.round(1500000 * 0.12), 'PF wage capped at statutory ceiling');
    assert.equal(p1.esi_employee, p1.gross > 2100000 ? 0 : Math.round(p1.gross * 0.0075));
    assert.equal(p1.lop_days, 0, 'missing attendance records must not be treated as absence');
    assert.equal(p1.paid_days, p1.working_days);
    assert.equal(p1.net_salary, p1.gross + p1.other_earnings - p1.total_deductions);
    const expectedPaidOvertime = Math.round((salary1.gross_monthly / (p1.working_days * 8)) * 2 * 1.5);
    assert.equal(p1.other_earnings, 50000 + expectedPaidOvertime, 'approved paid overtime and leave encashment are included in other earnings');

    // Employee 2: 3 LOP days -> proration must reduce basic proportionally.
    assert.equal(p2.lop_days, 5.5, 'absent days, half-day attendance, unpaid leave and unapproved on-leave reduce paid days; approved paid leave does not');
    assert.equal(p2.paid_days, p2.working_days - 5.5);
    const expectedRatio = p2.paid_days / p2.working_days;
    assert.equal(p2.basic, Math.round(salary2.basic * expectedRatio), 'basic prorated by LOP ratio');
    assert.equal(p2.pf_employee, Math.round(p2.basic * 0.12), 'basic below PF ceiling -> PF on prorated basic');

    const p3 = payslips.find((slip) => slip.employee_id === emp3.id);
    const expectedSixDayWorkingDays = Array.from({ length: new Date(YEAR, MONTH, 0).getDate() }, (_, index) => new Date(Date.UTC(YEAR, MONTH - 1, index + 1)))
      .filter((date) => date.getUTCDay() !== 0)
      .length;
    assert.equal(p3.working_days, expectedSixDayWorkingDays, 'six-day shift counts Saturdays as scheduled working days');
    assert.equal(p3.lop_days, 0);

    const p4 = payslips.find((slip) => slip.employee_id === emp4.id);
    const joiningDay = 15;
    const daysInPayrollMonth = new Date(YEAR, MONTH, 0).getDate();
    const expectedEligibleDays = Array.from({ length: daysInPayrollMonth - joiningDay + 1 }, (_, index) => (
      new Date(Date.UTC(YEAR, MONTH - 1, joiningDay + index))
    )).filter((date) => date.getUTCDay() !== 0 && date.getUTCDay() !== 6).length;
    assert.equal(p4.paid_days, expectedEligibleDays, 'paid days begin on the joining date');
    assert.equal(p4.lop_days, 0);
    assert.equal(p4.basic, Math.round(salary4.basic * expectedEligibleDays / p4.working_days), 'mid-month joiner basic is prorated against the full month\'s working days');
    assert.equal(p4.hra, Math.round(salary4.hra * expectedEligibleDays / p4.working_days));
    assert.equal(p4.gross, p4.basic + p4.hra);

    // Company B must be completely absent from Company A's run.
    const leaked = payslips.find((p) => p.employee_id === empB.id);
    assert.equal(leaked, undefined, 'Company B employee must not appear in Company A payroll run');
  });

  await t.test('bonus create and delete bind the employee to the payroll company', async () => {
    await assert.rejects(
      () => payrollService.addBonus(db, run.id, companyA.id, {
        employee_id: empB.id,
        amount: 777777,
        bonus_type: 'foreign-company-probe',
      }),
      { message: 'NOT_FOUND' },
    );

    const ownBonus = await payrollService.addBonus(db, run.id, companyA.id, {
      employee_id: emp1.id,
      amount: 12345,
      bonus_type: 'company-a-positive-control',
    });
    assert.equal(ownBonus.employee_id, emp1.id);
    assert.equal(ownBonus.amount, 12345);

    const foreignBonus = await db.payroll_bonuses.create({
      data: {
        payroll_run_id: run.id,
        employee_id: empB.id,
        bonus_type: 'foreign-company-delete-probe',
        amount: 987654,
        taxable: true,
      },
    });
    await assert.rejects(
      () => payrollService.removeBonus(db, foreignBonus.id, run.id, companyA.id),
      { message: 'NOT_FOUND' },
    );
    const unchangedForeignBonus = await db.payroll_bonuses.findUnique({
      where: { id: foreignBonus.id },
      select: { employee_id: true, amount: true },
    });
    assert.deepEqual(unchangedForeignBonus, { employee_id: empB.id, amount: 987654 });
    // Keep the deliberately corrupt fixture isolated to this subtest so later
    // payroll reprocessing assertions exercise only their own test data.
    await db.payroll_bonuses.delete({ where: { id: foreignBonus.id } });

    const removedOwnBonus = await payrollService.removeBonus(db, ownBonus.id, run.id, companyA.id);
    assert.deepEqual(removedOwnBonus, { deleted: true });
    assert.equal(await db.payroll_bonuses.count({ where: { id: ownBonus.id } }), 0);
  });

  await t.test('payslip list, detail and monthly report suppress a foreign-company department reference', async () => {
    const listed = await payrollService.listPayslips(db, run.id, companyA.id);
    const listedEmployee = listed.data.find((row) => row.employee.id === emp1.id).employee;
    assert.equal(listedEmployee.department, null);
    const detailed = await payrollService.getPayslip(db, run.id, emp1.id, companyA.id);
    assert.equal(detailed.employee.department, null);
    const monthly = await payrollService.monthlyReport(db, companyA.id, MONTH, YEAR);
    const monthlyEmployee = monthly.payslips.find((row) => row.employee.employee_code === 'A-001')?.employee;
    assert.equal(monthlyEmployee.department, null);
  });

  await t.test('manual LOP edits reject a corrupted foreign-company salary structure', async () => {
    const corruptSalary = await db.employee_salaries.create({
      data: {
        employee_id: emp2.id, salary_structure_id: structB.id,
        ctc_annual: 1800000, basic: 600000, hra: 0, gross_monthly: 600000,
        net_monthly: 600000, effective_from: new Date(YEAR, 1, 1),
      },
    });
    await assert.rejects(
      () => payrollService.updatePayslip(db, run.id, emp2.id, { lop_days: 4 }, companyA.id),
      { message: 'INVALID_EMPLOYEE_SALARY_OWNERSHIP' },
    );
    await db.employee_salaries.delete({ where: { id: corruptSalary.id } });
  });

  await t.test('manual LOP edits preserve mid-month joining proration', async () => {
    const before = await db.payslips.findFirst({ where: { payroll_run_id: run.id, employee_id: emp4.id } });
    const eligibleDays = before.paid_days + before.lop_days;
    const edited = await payrollService.updatePayslip(db, run.id, emp4.id, { lop_days: 1 }, companyA.id);
    assert.equal(edited.paid_days, eligibleDays - 1);
    assert.equal(edited.basic, Math.round(salary4.basic * (eligibleDays - 1) / edited.working_days));
    await assert.rejects(
      () => payrollService.updatePayslip(db, run.id, emp4.id, { lop_days: eligibleDays + 1 }, companyA.id),
      { message: 'INVALID_PAYSLIP_INPUT' },
    );
  });

  await t.test('manual LOP edits recalculate earnings and keep payroll run totals synchronized', async () => {
    const edited = await payrollService.updatePayslip(db, run.id, emp2.id, { lop_days: 4 }, companyA.id);
    assert.equal(edited.lop_days, 4);
    assert.equal(edited.paid_days, edited.working_days - 4);
    const ratio = edited.paid_days / edited.working_days;
    assert.equal(edited.basic, Math.round(salary2.basic * ratio));
    const totals = await db.payslips.aggregate({
      where: { payroll_run_id: run.id },
      _sum: { gross: true, other_earnings: true, total_deductions: true, net_salary: true },
    });
    const updatedRun = await db.payroll_runs.findUnique({ where: { id: run.id } });
    assert.equal(updatedRun.total_gross, (totals._sum.gross || 0) + (totals._sum.other_earnings || 0));
    assert.equal(updatedRun.total_deductions, totals._sum.total_deductions);
    assert.equal(updatedRun.total_net, totals._sum.net_salary);
  });

  await t.test('leave encashment is linked to its payslip and remains correct after reprocessing', async () => {
    const firstRunPayslip = await db.payslips.findFirst({
      where: { payroll_run_id: run.id, employee_id: emp1.id },
    });
    const expectedOtherEarnings = 50000 + Math.round((salary1.gross_monthly / (firstRunPayslip.working_days * 8)) * 2 * 1.5);
    const firstLink = await db.leave_encashments.findUnique({ where: { id: encashment1.id } });
    const firstPayslipId = firstLink.payslip_id;
    assert.equal(firstLink.status, 'paid');
    assert.ok(firstPayslipId);
    const firstPayslip = await db.payslips.findUnique({ where: { id: firstPayslipId } });
    assert.equal(firstPayslip.employee_id, emp1.id);
    assert.equal(firstPayslip.other_earnings, expectedOtherEarnings);

    await payrollService.processRun(db, run.id, companyA.id, 'tester');
    const relinked = await db.leave_encashments.findUnique({ where: { id: encashment1.id } });
    assert.equal(relinked.status, 'paid');
    assert.ok(relinked.payslip_id);
    assert.notEqual(relinked.payslip_id, firstPayslipId);
    const relinkedPayslip = await db.payslips.findUnique({ where: { id: relinked.payslip_id } });
    assert.equal(relinkedPayslip.other_earnings, expectedOtherEarnings, 'reprocessing must not duplicate leave encashment or overtime');
  });

  await t.test('reprocessing refuses to mutate a Company B encashment linked to a Company A payslip', async () => {
    const companyAPayslip = await db.payslips.findFirst({
      where: { payroll_run_id: run.id, employee_id: emp1.id },
    });
    const foreignLinkedEncashment = await db.leave_encashments.create({
      data: {
        employee_id: empB.id,
        leave_type_id: foreignLeaveType.id,
        days: 1,
        per_day_value: 999999,
        total_amount: 999999,
        status: 'paid',
        add_to_payroll: true,
        payslip_id: companyAPayslip.id,
      },
    });

    await assert.rejects(
      () => payrollService.processRun(db, run.id, companyA.id, 'tester'),
      { message: 'INVALID_LEAVE_ENCASHMENT_OWNERSHIP' },
    );
    const unchanged = await db.leave_encashments.findUnique({
      where: { id: foreignLinkedEncashment.id },
      select: { employee_id: true, status: true, total_amount: true, payslip_id: true },
    });
    assert.equal(unchanged.employee_id, empB.id);
    assert.equal(unchanged.status, 'paid');
    assert.equal(unchanged.total_amount, 999999);
    assert.equal(unchanged.payslip_id, companyAPayslip.id);
  });

  await t.test('new payroll run rejects a Company A encashment that references Company B leave type', async () => {
    const nextRun = await payrollService.createRun(db, companyA.id, MONTH + 1, YEAR);
    const foreignTypeEncashment = await db.leave_encashments.create({
      data: {
        employee_id: emp1.id,
        leave_type_id: foreignLeaveType.id,
        days: 1,
        per_day_value: 999999,
        total_amount: 999999,
        status: 'approved',
        add_to_payroll: true,
      },
    });

    await assert.rejects(
      () => payrollService.processRun(db, nextRun.id, companyA.id, 'tester'),
      { message: 'INVALID_LEAVE_ENCASHMENT_OWNERSHIP' },
    );
    const [unchangedRun, payslipCount, unchangedEncashment] = await Promise.all([
      db.payroll_runs.findUnique({ where: { id: nextRun.id }, select: { status: true } }),
      db.payslips.count({ where: { payroll_run_id: nextRun.id } }),
      db.leave_encashments.findUnique({ where: { id: foreignTypeEncashment.id }, select: { status: true, payslip_id: true } }),
    ]);
    assert.equal(unchangedRun.status, 'draft');
    assert.equal(payslipCount, 0);
    assert.equal(unchangedEncashment.status, 'approved');
    assert.equal(unchangedEncashment.payslip_id, null);

    const foreignBonus = await db.payroll_bonuses.create({
      data: {
        payroll_run_id: nextRun.id,
        employee_id: empB.id,
        bonus_type: 'cross-company-delete-probe',
        amount: 888888,
        taxable: true,
      },
    });
    await assert.rejects(
      () => payrollService.deleteRun(db, nextRun.id, companyA.id),
      { message: 'INVALID_PAYROLL_BONUS_OWNERSHIP' },
    );
    const [unchangedBonus, stillDraft] = await Promise.all([
      db.payroll_bonuses.findUnique({ where: { id: foreignBonus.id }, select: { employee_id: true, amount: true } }),
      db.payroll_runs.findUnique({ where: { id: nextRun.id }, select: { status: true } }),
    ]);
    assert.equal(unchangedBonus.employee_id, empB.id);
    assert.equal(unchangedBonus.amount, 888888);
    assert.equal(stillDraft.status, 'draft');
  });

  await t.test('employee working days honor assigned shift week-offs', async () => {
    const slip = await db.payslips.findFirst({ where: { payroll_run_id: run.id, employee_id: emp3.id } });
    const expected = Array.from({ length: new Date(YEAR, MONTH, 0).getDate() }, (_, index) => new Date(Date.UTC(YEAR, MONTH - 1, index + 1)))
      .filter((date) => date.getUTCDay() !== 0)
      .length;
    assert.equal(slip.working_days, expected, 'six-day shift counts Saturdays as scheduled working days');
    assert.equal(slip.lop_days, 0);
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

  await t.test('lockRun then publishRun succeeds and marks payslips published', async () => {
    const locked = await payrollService.lockRun(db, run.id, companyA.id, 'tester');
    assert.equal(locked.status, 'locked');

    const published = await payrollService.publishRun(db, run.id, companyA.id);
    assert.equal(published.published, true);
    const publishedRun = await db.payroll_runs.findUnique({ where: { id: run.id } });
    assert.equal(publishedRun.status, 'published');
    const duplicatePublish = await payrollService.publishRun(db, run.id, companyA.id);
    assert.equal(duplicatePublish.alreadyPublished, true);
    assert.equal(duplicatePublish.emailsAttempted, 0);

    const payslips = await db.payslips.findMany({ where: { payroll_run_id: run.id } });
    assert.ok(payslips.every((p) => p.is_published === true));
  });

  await t.test('deleteRun refuses to delete a published run', async () => {
    await assert.rejects(() => payrollService.deleteRun(db, run.id, companyA.id), /CANNOT_DELETE_LOCKED/);
  });
});
