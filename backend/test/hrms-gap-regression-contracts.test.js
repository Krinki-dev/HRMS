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


test('approved Employee profile requests apply address, education, family and experience sections transactionally', async () => {
  const { applyEmployeeProfileUpdateRequest } = require('../modules/employees/employees.extended.service');
  const calls = [];
  const tx = {
    $queryRaw: async () => [{ id: 'employee-a' }],
    employee_addresses: {
      findFirst: async ({ where }) => { calls.push(['address-find', where.address_type]); return null; },
      create: async ({ data }) => { calls.push(['address-create', data.address_type]); return { id: 'address-a' }; },
    },
    employee_education: {
      updateMany: async () => { calls.push(['education-clear']); return { count: 0 }; },
      create: async ({ data }) => { calls.push(['education-create', data.edu_level]); return { id: 'education-a' }; },
    },
    employee_family: {
      updateMany: async () => { calls.push(['family-clear']); return { count: 0 }; },
      create: async ({ data }) => { calls.push(['family-create', data.name, Object.hasOwn(data, 'aadhaar_number')]); return { id: 'family-a' }; },
    },
    employee_prev_employment: {
      updateMany: async () => { calls.push(['experience-clear']); return { count: 0 }; },
      create: async ({ data }) => { calls.push(['experience-create', data.organization_name]); return { id: 'experience-a' }; },
    },
  };

  await applyEmployeeProfileUpdateRequest(tx, 'company-a', 'employee-a', {
    localAddr: { houseNo: '1', country: 'India' },
    permAddr: { houseNo: '2', country: 'India' },
    education: [{ eduLevel: 'graduate', courseName: 'BCom' }],
    family: [{ name: 'Parent', relationship: 'father', aadhaarNumber: 'must-not-be-stored' }],
    prevEmp: [{ organizationName: 'Previous employer', designation: 'Analyst' }],
  });

  assert.deepEqual(calls.filter(x => x[0] === 'address-create'), [['address-create', 'local'], ['address-create', 'permanent']]);
  assert.ok(calls.some(x => x[0] === 'education-create' && x[1] === 'graduate'));
  assert.ok(calls.some(x => x[0] === 'family-create' && x[1] === 'Parent' && x[2] === false));
  assert.ok(calls.some(x => x[0] === 'experience-create' && x[1] === 'Previous employer'));
});

test('Employee update request approval wires nested profile application inside the decision transaction', () => {
  const approval = source('modules/employees/employees.update-request.js');
  assert.match(approval, /await applyEmployeeProfileUpdateRequest\(tx, companyId, employeeId, \{\s*localAddr, permAddr, education, family, prevEmp,/);
  assert.match(approval, /await tx\.audit_logs\.updateMany\([\s\S]*action: 'update_approved'/);
});


test('Attendance shift update and delete forward companyId before shiftId', async () => {
  const attendance = require('../modules/attendance/attendance.service');
  const settings = require('../modules/settings/settings.service');
  const originalUpdate = settings.updateShift;
  const originalDelete = settings.deleteShift;
  const calls = [];
  settings.updateShift = async (...args) => { calls.push(['update', ...args]); return { updated: true }; };
  settings.deleteShift = async (...args) => { calls.push(['delete', ...args]); return { deleted: true }; };
  const db = {};
  try {
    await attendance.updateShift(db, 'shift-a', 'company-a', { name: 'Day' });
    await attendance.deleteShift(db, 'shift-b', 'company-b');
  } finally {
    settings.updateShift = originalUpdate;
    settings.deleteShift = originalDelete;
  }
  assert.deepEqual(calls.map(x => x.slice(0, 3)), [
    ['update', db, 'company-a'],
    ['delete', db, 'company-b'],
  ]);
  assert.equal(calls[0][3], 'shift-a');
  assert.equal(calls[1][3], 'shift-b');
});


test('new tenant bootstrap seeds a least-privilege system Employee role alongside Super Admin', () => {
  const platform = source('modules/platform/platform.service.js');
  const roles = source('modules/roles/roles.service.js');
  assert.match(platform, /rolesService\.getTemplates\(\)\.find\(\(template\) => template\.name === 'Employee'\)/);
  assert.match(platform, /INSERT INTO roles[\s\S]*?\$\{employeeRoleId\}[\s\S]*?'Employee'[\s\S]*?\$\{employeePermissions\}[\s\S]*?true/);
  assert.match(platform, /INSERT INTO users[\s\S]*?\$\{roleId\}/);
  assert.match(roles, /name: 'Employee',[\s\S]*?description: 'Self-service only — own records'/);
});

 
test('ESS profile uses the token-linked employee and does not request company-wide employee.view', () => {
  const routes = source('modules/employees/employees.routes.js');
  const controller = source('modules/employees/employees.controller.js');
  const dashboard = fs.readFileSync(path.join(__dirname, '../../frontend/src/pages/ess/ESSPages.jsx'), 'utf8');
  const app = fs.readFileSync(path.join(__dirname, '../../frontend/src/App.jsx'), 'utf8');
  assert.ok(routes.includes("router.get('/me', ctrl.getSelf)"));
  assert.ok(controller.includes('req.user.employeeId'));
  assert.ok(controller.includes('svc.getOne(req.db, req.user.companyId, req.user.employeeId)'));
  assert.ok(dashboard.includes("api.get('/employees/me')"));
  assert.ok(dashboard.includes('<Link to="/ess/profile"'));
  assert.ok(app.includes('<Route path="profile"      element={<ESSProfile />} />'));
});

test('HR employee profile loads Documents and Bank tabs through their audited endpoints', () => {
  const page = fs.readFileSync(path.join(__dirname, '../../frontend/src/pages/employees/EmployeeProfilePage.jsx'), 'utf8');
  const api = fs.readFileSync(path.join(__dirname, '../../frontend/src/services/employeeApi.js'), 'utf8');
  assert.ok(api.includes('getDocuments: (id) => api.get'));
  assert.ok(api.includes('getBankAccounts: (id) => api.get'));
  assert.ok(page.includes('employeeApi.getDocuments(id)'));
  assert.ok(page.includes('employeeApi.getBankAccounts(id)'));
  assert.ok(page.includes('documents.map(doc =>'));
  assert.ok(page.includes('bankAccounts.map(b =>'));
});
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


test('approved Employee profile requests apply address, education, family and experience sections transactionally', async () => {
  const { applyEmployeeProfileUpdateRequest } = require('../modules/employees/employees.extended.service');
  const calls = [];
  const tx = {
    $queryRaw: async () => [{ id: 'employee-a' }],
    employee_addresses: {
      findFirst: async ({ where }) => { calls.push(['address-find', where.address_type]); return null; },
      create: async ({ data }) => { calls.push(['address-create', data.address_type]); return { id: 'address-a' }; },
    },
    employee_education: {
      updateMany: async () => { calls.push(['education-clear']); return { count: 0 }; },
      create: async ({ data }) => { calls.push(['education-create', data.edu_level]); return { id: 'education-a' }; },
    },
    employee_family: {
      updateMany: async () => { calls.push(['family-clear']); return { count: 0 }; },
      create: async ({ data }) => { calls.push(['family-create', data.name, Object.hasOwn(data, 'aadhaar_number')]); return { id: 'family-a' }; },
    },
    employee_prev_employment: {
      updateMany: async () => { calls.push(['experience-clear']); return { count: 0 }; },
      create: async ({ data }) => { calls.push(['experience-create', data.organization_name]); return { id: 'experience-a' }; },
    },
  };

  await applyEmployeeProfileUpdateRequest(tx, 'company-a', 'employee-a', {
    localAddr: { houseNo: '1', country: 'India' },
    permAddr: { houseNo: '2', country: 'India' },
    education: [{ eduLevel: 'graduate', courseName: 'BCom' }],
    family: [{ name: 'Parent', relationship: 'father', aadhaarNumber: 'must-not-be-stored' }],
    prevEmp: [{ organizationName: 'Previous employer', designation: 'Analyst' }],
  });

  assert.deepEqual(calls.filter(x => x[0] === 'address-create'), [['address-create', 'local'], ['address-create', 'permanent']]);
  assert.ok(calls.some(x => x[0] === 'education-create' && x[1] === 'graduate'));
  assert.ok(calls.some(x => x[0] === 'family-create' && x[1] === 'Parent' && x[2] === false));
  assert.ok(calls.some(x => x[0] === 'experience-create' && x[1] === 'Previous employer'));
});

test('Employee update request approval wires nested profile application inside the decision transaction', () => {
  const approval = source('modules/employees/employees.update-request.js');
  assert.match(approval, /await applyEmployeeProfileUpdateRequest\(tx, companyId, employeeId, \{\s*localAddr, permAddr, education, family, prevEmp,/);
  assert.match(approval, /await tx\.audit_logs\.updateMany\([\s\S]*action: 'update_approved'/);
});


test('Attendance shift update and delete forward companyId before shiftId', async () => {
  const attendance = require('../modules/attendance/attendance.service');
  const settings = require('../modules/settings/settings.service');
  const originalUpdate = settings.updateShift;
  const originalDelete = settings.deleteShift;
  const calls = [];
  settings.updateShift = async (...args) => { calls.push(['update', ...args]); return { updated: true }; };
  settings.deleteShift = async (...args) => { calls.push(['delete', ...args]); return { deleted: true }; };
  const db = {};
  try {
    await attendance.updateShift(db, 'shift-a', 'company-a', { name: 'Day' });
    await attendance.deleteShift(db, 'shift-b', 'company-b');
  } finally {
    settings.updateShift = originalUpdate;
    settings.deleteShift = originalDelete;
  }
  assert.deepEqual(calls.map(x => x.slice(0, 3)), [
    ['update', db, 'company-a'],
    ['delete', db, 'company-b'],
  ]);
  assert.equal(calls[0][3], 'shift-a');
  assert.equal(calls[1][3], 'shift-b');
});


test('new tenant bootstrap seeds a least-privilege system Employee role alongside Super Admin', () => {
  const platform = source('modules/platform/platform.service.js');
  const roles = source('modules/roles/roles.service.js');
  assert.match(platform, /rolesService\.getTemplates\(\)\.find\(\(template\) => template\.name === 'Employee'\)/);
  assert.match(platform, /INSERT INTO roles[\s\S]*?\$\{employeeRoleId\}[\s\S]*?'Employee'[\s\S]*?\$\{employeePermissions\}[\s\S]*?true/);
  assert.match(platform, /INSERT INTO users[\s\S]*?\$\{roleId\}/);
  assert.match(roles, /name: 'Employee',[\s\S]*?description: 'Self-service only — own records'/);
});

 
test('ESS profile uses the token-linked employee and does not request company-wide employee.view', () => {
  const routes = source('modules/employees/employees.routes.js');
  const controller = source('modules/employees/employees.controller.js');
  const dashboard = fs.readFileSync(path.join(__dirname, '../../frontend/src/pages/ess/ESSPages.jsx'), 'utf8');
  const app = fs.readFileSync(path.join(__dirname, '../../frontend/src/App.jsx'), 'utf8');
  assert.ok(routes.includes("router.get('/me', ctrl.getSelf)"));
  assert.ok(controller.includes('req.user.employeeId'));
  assert.ok(controller.includes('svc.getOne(req.db, req.user.companyId, req.user.employeeId)'));
  assert.ok(dashboard.includes("api.get('/employees/me')"));
  assert.ok(dashboard.includes('<Link to="/ess/profile"'));
  assert.ok(app.includes('<Route path="profile"      element={<ESSProfile />} />'));
});

test('HR employee profile loads Documents and Bank tabs through their audited endpoints', () => {
  const page = fs.readFileSync(path.join(__dirname, '../../frontend/src/pages/employees/EmployeeProfilePage.jsx'), 'utf8');
  const api = fs.readFileSync(path.join(__dirname, '../../frontend/src/services/employeeApi.js'), 'utf8');
  assert.ok(api.includes('getDocuments: (id) => api.get'));
  assert.ok(api.includes('getBankAccounts: (id) => api.get'));
  assert.ok(page.includes('employeeApi.getDocuments(id)'));
  assert.ok(page.includes('employeeApi.getBankAccounts(id)'));
  assert.ok(page.includes('documents.map(doc =>'));
  assert.ok(page.includes('bankAccounts.map(b =>'));
});


test('ESS and HR profile pages accept the API client normalized payload shape', () => {
  const ess = fs.readFileSync(path.join(__dirname, '../../frontend/src/pages/ess/ESSPages.jsx'), 'utf8');
  const profile = fs.readFileSync(path.join(__dirname, '../../frontend/src/pages/employees/EmployeeProfilePage.jsx'), 'utf8');
  assert.ok(ess.includes('const asArray = (value) => Array.isArray(value)'));
  assert.ok(ess.includes('const payslips = asArray(slipsRes)'));
  assert.ok(ess.includes('const employee = response?.data || response'));
  assert.ok(ess.includes('const ctc = salRes?.ctcAnnual ?? salRes?.data?.ctcAnnual'));
  assert.ok(profile.includes('const emp = res?.data || res'));
  assert.ok(profile.includes('const documents = documentsQuery.data?.data || documentsQuery.data || []'));
  assert.ok(profile.includes('const bankAccounts = bankAccountsQuery.data?.data || bankAccountsQuery.data || []'));
  assert.ok(profile.includes('setUnmasked(r?.data || r)'));
});
