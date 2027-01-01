'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const DATABASE_URL = process.env.OPERATIONAL_RESTRICTED_TEST_DATABASE_URL;

test('attendance, leave, performance and reports suppress foreign-company employee department references in PostgreSQL', {
  skip: !DATABASE_URL && 'OPERATIONAL_RESTRICTED_TEST_DATABASE_URL is not configured',
}, async (t) => {
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });
  const attendance = require('../modules/attendance/attendance.service');
  const leave = require('../modules/leave/leave.service');
  const performance = require('../modules/performance/performance.service');
  const reports = require('../modules/reports/reports.controller');
  t.after(() => db.$disconnect());

  const companyA = await db.companies.create({ data: { name: 'Nested Read Isolation A' } });
  const companyB = await db.companies.create({ data: { name: 'Nested Read Isolation B' } });
  const departmentB = await db.departments.create({
    data: { company_id: companyB.id, name: 'Company B Confidential Department' },
  });
  const employeeA = await db.employees.create({
    data: {
      company_id: companyA.id,
      department_id: departmentB.id,
      employee_code: 'NEST-READ-A-001',
      first_name: 'Asha',
      last_name: 'Rao',
      work_email: 'nested-read-a@example.test',
      status: 'active',
    },
  });
  const attendanceDate = new Date('2026-12-01T00:00:00.000Z');
  const attendanceRecord = await db.attendance.create({
    data: { employee_id: employeeA.id, date: attendanceDate, status: 'present', working_hours: 8 },
  });
  const leaveType = await db.leave_types.create({
    data: { company_id: companyA.id, name: 'Annual Leave', code: 'NEST-AL' },
  });
  const leaveApplication = await db.leave_applications.create({
    data: {
      company_id: companyA.id,
      employee_id: employeeA.id,
      leave_type_id: leaveType.id,
      from_date: new Date('2026-12-10T00:00:00.000Z'),
      to_date: new Date('2026-12-10T00:00:00.000Z'),
      days: 1,
      status: 'pending',
      reason: 'Ownership projection test',
    },
  });
  const payrollRun = await db.payroll_runs.create({
    data: { company_id: companyA.id, month: 12, year: 2026, status: 'processed' },
  });
  const payslip = await db.payslips.create({
    data: {
      company_id: companyA.id,
      payroll_run_id: payrollRun.id,
      employee_id: employeeA.id,
      month: 12,
      year: 2026,
      working_days: 26,
      present_days: 26,
      paid_days: 26,
      gross: 50000,
      basic: 25000,
      hra: 10000,
      total_deductions: 2000,
      net_salary: 48000,
    },
  });
  const cycle = await db.appraisal_cycles.create({
    data: {
      company_id: companyA.id,
      name: 'Nested Read Review Cycle',
      period_start: new Date('2026-04-01T00:00:00.000Z'),
      period_end: new Date('2027-03-31T23:59:59.000Z'),
      status: 'active',
    },
  });
  const appraisal = await db.appraisals.create({
    data: { employee_id: employeeA.id, cycle_id: cycle.id, type: 'self', status: 'submitted', overall_rating: 4 },
  });

  t.after(async () => {
    await db.appraisals.deleteMany({ where: { id: appraisal.id } });
    await db.appraisal_cycles.deleteMany({ where: { id: cycle.id } });
    await db.payslips.deleteMany({ where: { id: payslip.id } });
    await db.payroll_runs.deleteMany({ where: { id: payrollRun.id } });
    await db.leave_applications.deleteMany({ where: { id: leaveApplication.id } });
    await db.leave_types.deleteMany({ where: { id: leaveType.id } });
    await db.attendance.deleteMany({ where: { id: attendanceRecord.id } });
    await db.employees.update({ where: { id: employeeA.id }, data: { department_id: null } });
    await db.employees.deleteMany({ where: { id: employeeA.id } });
    await db.departments.deleteMany({ where: { id: departmentB.id } });
    await db.companies.deleteMany({ where: { id: { in: [companyA.id, companyB.id] } } });
  });

  await t.test('Attendance dashboard, unmarked list and monthly report hide the foreign Department', async () => {
    const hrActor = { operationalUser: { role: { name: 'HR Admin', is_system: true, deleted_at: null } } };
    const dashboard = await attendance.dashboard(db, companyA.id, '2026-12-01', hrActor);
    assert.equal(dashboard.records[0].employee.department, null);

    const unmarked = await attendance.getUnmarked(db, companyA.id, '2026-12-02', hrActor);
    assert.equal(unmarked[0].department, null);

    const monthly = await attendance.monthlyReport(db, companyA.id, 12, 2026, hrActor);
    assert.equal(monthly.employees[0].employee.department, null);
  });

  await t.test('Leave pending approvals and report hide the foreign Department', async () => {
    const pending = await leave.getPendingApprovals(db, companyA.id, true);
    assert.equal(pending.find((row) => row.id === leaveApplication.id).employee.department, null);

    const report = await leave.report(db, companyA.id, {});
    assert.equal(report.find((row) => row.id === leaveApplication.id).employee.department, null);
  });

  await t.test('Performance team appraisal projection hides the foreign Department', async () => {
    const result = await performance.getTeamAppraisals(db, companyA.id, cycle.id);
    assert.equal(result.find((row) => row.id === appraisal.id).employee.department, null);
  });

  await t.test('Attendance and payroll report endpoints hide the foreign Department', async () => {
    const capture = () => ({
      body: null,
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return body; },
    });

    const attendanceResponse = capture();
    await reports.getMonthlyAttendanceSummary(
      { db, user: { companyId: companyA.id }, operationalUser: { role: { name: 'HR Admin', is_system: true, deleted_at: null } }, query: { month: '12', year: '2026' } },
      attendanceResponse,
    );
    assert.equal(attendanceResponse.body.data.summary[0].department, null);

    const payrollResponse = capture();
    await reports.getPayrollSummary(
      { db, user: { companyId: companyA.id }, query: { month: '12', year: '2026' } },
      payrollResponse,
    );
    assert.equal(payrollResponse.body.data.records[0].department, null);
    assert.equal(payrollResponse.body.data.summary.departmentBreakdown.Unknown.count, 1);
  });
});
