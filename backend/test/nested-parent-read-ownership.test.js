'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const attendance = require('../modules/attendance/attendance.service');
const leave = require('../modules/leave/leave.service');
const performance = require('../modules/performance/performance.service');
const reports = require('../modules/reports/reports.controller');

const companyA = 'company-a';
const foreignDepartment = { name: 'Company B Confidential', company_id: 'company-b' };
const foreignDesignation = { name: 'Company B Confidential Role', company_id: 'company-b' };
const employee = {
  id: 'employee-a',
  first_name: 'Asha',
  last_name: 'Rao',
  employee_code: 'A-001',
  work_email: 'asha@example.test',
  department: foreignDepartment,
  designation: foreignDesignation,
};
const attendanceRecord = {
  id: 'attendance-a',
  employee_id: employee.id,
  employee,
  date: new Date('2026-12-01T00:00:00.000Z'),
  check_in: null,
  check_out: null,
  status: 'present',
  working_hours: 8,
  overtime_hours: 0,
  late_arrival: false,
  early_departure: false,
  regularized: false,
  ot_status: null,
  ot_type: null,
};

function responseCapture() {
  return {
    statusCode: null,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return body; },
  };
}

test('attendance dashboard, unmarked list and monthly report suppress foreign department/designation references', async () => {
  const db = {
    employees: {
      count: async () => 1,
      findMany: async () => [{ ...employee }],
    },
    attendance: {
      findMany: async () => [{ ...attendanceRecord, employee: { ...employee } }],
    },
  };

  const dashboard = await attendance.dashboard(db, companyA, '2026-12-01');
  assert.equal(dashboard.records[0].employee.department, null);
  assert.equal(dashboard.notMarked[0].department, null);

  const unmarked = await attendance.getUnmarked(db, companyA, '2026-12-01');
  assert.equal(unmarked[0].department, null);
  assert.equal(unmarked[0].designation, null);

  const monthly = await attendance.monthlyReport(db, companyA, 12, 2026);
  assert.equal(monthly.employees[0].employee.department, null);
});

test('leave pending approvals and report suppress a foreign department reference', async () => {
  const application = {
    id: 'leave-a',
    employee: { ...employee },
    leave_type: { name: 'Annual Leave', code: 'AL', is_paid: true },
  };
  const db = {
    leave_applications: { findMany: async () => [{ ...application, employee: { ...employee } }] },
  };

  const pending = await leave.getPendingApprovals(db, companyA, true);
  assert.equal(pending[0].employee.department, null);

  const result = await leave.report(db, companyA, {});
  assert.equal(result[0].employee.department, null);
});

test('performance team appraisal projection suppresses a foreign department reference', async () => {
  let employeeLookupCount = 0;
  const db = {
    appraisal_cycles: {
      findFirst: async () => ({ id: 'cycle-a', company_id: companyA }),
    },
    employees: {
      findMany: async () => {
        employeeLookupCount += 1;
        if (employeeLookupCount === 1) return [{ id: employee.id }];
        return [{ ...employee }];
      },
    },
    appraisals: {
      findMany: async () => [{ id: 'appraisal-a', employee_id: employee.id, cycle_id: 'cycle-a', type: 'self' }],
    },
  };

  const result = await performance.getTeamAppraisals(db, companyA, 'cycle-a');
  assert.equal(result[0].employee.department, null);
});

test('reports attendance and payroll summaries suppress a foreign department reference', async () => {
  const attendanceDb = {
    attendance: { findMany: async () => [{ ...attendanceRecord, employee: { ...employee } }] },
  };
  const attendanceRes = responseCapture();
  await reports.getMonthlyAttendanceSummary(
    { db: attendanceDb, user: { companyId: companyA }, query: { month: '12', year: '2026' } },
    attendanceRes,
  );
  assert.equal(attendanceRes.body.data.summary[0].department, null);

  const payrollDb = {
    payroll_runs: {
      findFirst: async () => ({
        id: 'run-a', status: 'processed', month: 12, year: 2026,
      }),
    },
    payslips: {
      findMany: async () => [{
        id: 'payslip-a',
        employee_id: employee.id,
        employee: { ...employee },
        gross: 50000,
        net_salary: 40000,
        tds: 1000,
        pf_employee: 1000,
        pf_employer: 1000,
        esi_employee: 0,
        esi_employer: 0,
        pt: 200,
        created_at: new Date('2026-12-01T00:00:00.000Z'),
      }],
    },
  };
  const payrollRes = responseCapture();
  await reports.getPayrollSummary(
    { db: payrollDb, user: { companyId: companyA }, query: { month: '12', year: '2026' } },
    payrollRes,
  );
  assert.equal(payrollRes.body.data.records[0].department, null);
  assert.equal(payrollRes.body.data.summary.departmentBreakdown.Unknown.count, 1);
});
