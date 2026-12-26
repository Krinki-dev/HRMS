'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

function source(relativePath) {
  return fs.readFileSync(path.join(__dirname, '..', relativePath), 'utf8');
}

test('Attendance shift wrappers preserve the Settings service company/id argument order', () => {
  const attendance = source('modules/attendance/attendance.service.js');
  assert.match(attendance, /updateShift: async \(db, id, companyId, data\) => settingsService\.updateShift\(db, companyId, id, normalizeShiftPayload\(data\)\)/);
  assert.match(attendance, /deleteShift: async \(db, id, companyId\) => settingsService\.deleteShift\(db, companyId, id\)/);
});

test('employee verification session and consent UI use the stored subject-specific purpose', () => {
  const service = source('modules/recruitment/candidateVerification.service.js');
  const page = fs.readFileSync(path.join(__dirname, '../../frontend/src/pages/recruitment/CandidateVerificationPage.jsx'), 'utf8');
  assert.match(service, /purpose: session\.purpose \|\| \(session\.subject_type === 'employee' \? EMPLOYEE_CONSENT_PURPOSE : CONSENT_PURPOSE\)/);
  assert.match(page, /session\.subjectType === 'employee' \? 'employee identity-verification' : 'pre-employment identity-verification'/);
});

test('ESS Payslips uses the authenticated employee ID and employee-only CTC endpoint', () => {
  const page = fs.readFileSync(path.join(__dirname, '../../frontend/src/pages/ess/ESSPages.jsx'), 'utf8');
  const routes = source('modules/payroll/payroll.routes.js');
  assert.match(page, /export function ESSPayslips\(\) \{[\s\S]*?const empId = user\?\.employeeId;/);
  assert.match(page, /api\.get\('\/payroll\/my-salary'\)/);
  assert.match(page, /const ctc = salRes\?\.data\?\.ctcAnnual/);
  assert.match(routes, /router\.get\('\/my-salary',[\s\S]*?requireActiveSessionEmployee\(req, res\)/);
  assert.match(routes, /employee_salaries\.findFirst\([\s\S]*?employee_id: empId,[\s\S]*?employee: \{ company_id: req\.user\.companyId, deleted_at: null \}/);
  assert.match(routes, /select: \{ ctc_annual: true \}/);
});

test('employee unmask audits inside its transaction and never uses the fail-open audit helper', () => {
  const service = source('modules/employees/employees.service.js');
  const start = service.indexOf('  unmask: async');
  const end = service.indexOf('  getPhotoSource:', start);
  const unmask = service.slice(start, end);
  assert.match(unmask, /db\.\$transaction\(async \(tx\)/);
  assert.match(unmask, /writeSensitiveAccessAudit\(tx/);
  assert.doesNotMatch(unmask, /writeAuditLog\(/);
});
