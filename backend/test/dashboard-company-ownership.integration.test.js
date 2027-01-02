'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const DATABASE_URL = process.env.OPERATIONAL_RESTRICTED_TEST_DATABASE_URL;
const requireSettingsAdminRole = require('../shared/middleware/requireSettingsAdminRole');
const { checkPermission } = require('../shared/middleware/permission');
const dashboardRoutesSource = require('node:fs').readFileSync(require('node:path').join(__dirname, '../modules/dashboard/dashboard.routes.js'), 'utf8');

function responseRecorder() {
  return {
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}


test('dashboard routes require protected HR-admin identity and reports.view permission', () => {
  assert.match(dashboardRoutesSource, /router\.use\(requireSettingsAdminRole, checkPermission\('reports', 'view'\)\)/);
  const invoke = (roleName, isSystem) => {
    const req = {
      user: { id: 'dashboard-actor', role: roleName, permissions: { reports: { view: true } } },
      operationalUser: { role: { name: roleName, is_system: isSystem } },
    };
    const res = responseRecorder();
    let nextCalled = false;
    requireSettingsAdminRole(req, res, () => {
      checkPermission('reports', 'view')(req, res, () => { nextCalled = true; });
    });
    return { req, res, nextCalled };
  };
  assert.equal(invoke('Employee', true).nextCalled, false);
  assert.equal(invoke('HR Admin', false).nextCalled, false);
  assert.equal(invoke('HR Admin', true).nextCalled, true);
});

test('dashboard statistics and activity are isolated by authenticated company', {
  skip: !DATABASE_URL && 'OPERATIONAL_RESTRICTED_TEST_DATABASE_URL is not configured',
}, async (t) => {
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });
  const router = require('../modules/dashboard/dashboard.routes');
  const reportsController = require('../modules/reports/reports.controller');
  const statsHandler = router.stack.find((layer) => layer.route?.path === '/stats')?.route?.stack?.[0]?.handle;
  const activityHandler = router.stack.find((layer) => layer.route?.path === '/activity')?.route?.stack?.[0]?.handle;
  assert.equal(typeof statsHandler, 'function');
  assert.equal(typeof activityHandler, 'function');
  t.after(() => db.$disconnect());

  const companyA = await db.companies.create({ data: { name: 'Dashboard Isolation A' } });
  const companyB = await db.companies.create({ data: { name: 'Dashboard Isolation B' } });
  const today = new Date();
  const todayDate = today.toISOString().split('T')[0];
  const attendanceDate = new Date(todayDate + 'T12:00:00.000Z');
  const pendingLeaveDate = new Date(attendanceDate.getTime() + 24 * 60 * 60 * 1000);
  const birthdayTarget = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  const birthDate = new Date(1990, birthdayTarget.getMonth(), birthdayTarget.getDate());

  const employeeA = await db.employees.create({
    data: {
      company_id: companyA.id, employee_code: 'DASH-A-001', first_name: 'Asha', last_name: 'Rao',
      status: 'active', date_of_birth: birthDate,
    },
  });
  const employeeA2 = await db.employees.create({
    data: {
      company_id: companyA.id, employee_code: 'DASH-A-002', first_name: 'Anaya', last_name: 'Rao',
      status: 'active',
    },
  });
  const employeeB = await db.employees.create({
    data: {
      company_id: companyB.id, employee_code: 'DASH-B-001', first_name: 'Bilal', last_name: 'Khan',
      status: 'active', date_of_birth: birthDate,
    },
  });
  const employeeB2 = await db.employees.create({
    data: {
      company_id: companyB.id, employee_code: 'DASH-B-002', first_name: 'Bina', last_name: 'Khan',
      status: 'active',
    },
  });
  const leaveTypeA = await db.leave_types.create({ data: { company_id: companyA.id, name: 'Annual A', code: 'DA' } });
  const leaveTypeB = await db.leave_types.create({ data: { company_id: companyB.id, name: 'Annual B', code: 'DB' } });

  await db.attendance.create({ data: { employee_id: employeeA.id, date: attendanceDate, status: 'present' } });
  await db.attendance.create({ data: { employee_id: employeeB.id, date: attendanceDate, status: 'present' } });
  await db.leave_applications.create({
    data: { company_id: companyA.id, employee_id: employeeA.id, leave_type_id: leaveTypeA.id, from_date: attendanceDate, to_date: attendanceDate, days: 1, status: 'approved' },
  });
  await db.leave_applications.create({
    data: { company_id: companyB.id, employee_id: employeeB.id, leave_type_id: leaveTypeB.id, from_date: attendanceDate, to_date: attendanceDate, days: 1, status: 'approved' },
  });
  await db.leave_applications.create({
    data: { company_id: companyA.id, employee_id: employeeA.id, leave_type_id: leaveTypeA.id, from_date: pendingLeaveDate, to_date: pendingLeaveDate, days: 1, status: 'pending' },
  });
  await db.leave_applications.create({
    data: { company_id: companyB.id, employee_id: employeeB.id, leave_type_id: leaveTypeB.id, from_date: pendingLeaveDate, to_date: pendingLeaveDate, days: 1, status: 'pending' },
  });
  // Company B's second employee provides valid foreign-tenant leave rows.
  const foreignTypeApproved = await db.leave_applications.create({
    data: { company_id: companyB.id, employee_id: employeeB2.id, leave_type_id: leaveTypeB.id, from_date: attendanceDate, to_date: attendanceDate, days: 1, status: 'approved' },
  });
  const foreignTypePending = await db.leave_applications.create({
    data: { company_id: companyB.id, employee_id: employeeB2.id, leave_type_id: leaveTypeB.id, from_date: pendingLeaveDate, to_date: pendingLeaveDate, days: 1, status: 'pending' },
  });
  await db.job_requisitions.create({ data: { company_id: companyA.id, job_title: 'A open role', status: 'open' } });
  await db.job_requisitions.create({ data: { company_id: companyB.id, job_title: 'B open role', status: 'open' } });
  await db.audit_logs.create({ data: { company_id: companyA.id, module: 'dashboard-test', action: 'company_a_activity' } });
  await db.audit_logs.create({ data: { company_id: companyB.id, module: 'dashboard-test', action: 'company_b_activity' } });

  t.after(async () => {
    await db.audit_logs.deleteMany({ where: { company_id: { in: [companyA.id, companyB.id] } } });
    await db.job_requisitions.deleteMany({ where: { company_id: { in: [companyA.id, companyB.id] } } });
    await db.attendance.deleteMany({ where: { employee_id: { in: [employeeA.id, employeeB.id] } } });
    await db.leave_applications.deleteMany({ where: { id: { in: [foreignTypeApproved.id, foreignTypePending.id] } } });
    await db.leave_applications.deleteMany({ where: { employee_id: { in: [employeeA.id, employeeA2.id, employeeB.id, employeeB2.id] } } });
    await db.leave_types.deleteMany({ where: { id: { in: [leaveTypeA.id, leaveTypeB.id] } } });
    await db.employees.deleteMany({ where: { id: { in: [employeeA.id, employeeA2.id, employeeB.id, employeeB2.id] } } });
    await db.companies.deleteMany({ where: { id: { in: [companyA.id, companyB.id] } } });
  });

  await t.test('stats return only the authenticated company employees, attendance, leave and requisitions', async () => {
    const res = responseRecorder();
    await statsHandler({ db, user: { companyId: companyA.id } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.totalEmployees, 2);
    assert.equal(res.body.data.presentToday, 1);
    assert.equal(res.body.data.onLeaveToday, 1);
    assert.equal(res.body.data.openPositions, 1);
    assert.equal(res.body.data.pendingLeaves, 1);
    assert.deepEqual(res.body.data.upcomingBirthdays, [{ id: employeeA.id, name: 'Asha Rao' }]);
  });

  await t.test('activity feed returns only audit rows and actors from the authenticated company', async () => {
    const res = responseRecorder();
    await activityHandler({ db, user: { companyId: companyA.id } }, res);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body.data.logs.map((log) => log.action), ['company_a_activity']);
  });

  await t.test('attendance report returns only the authenticated company attendance records', async () => {
    const res = responseRecorder();
    const req = {
      db,
      user: { companyId: companyA.id },
      operationalUser: { role: { name: 'HR Admin', is_system: true, deleted_at: null } },
      query: { month: String(today.getMonth() + 1), year: String(today.getFullYear()) },
    };
    await reportsController.getMonthlyAttendanceSummary(req, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.totalEmployees, 1);
    assert.deepEqual(res.body.data.summary.map((row) => row.employeeId), [employeeA.id]);
  });
});
