'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const routes = fs.readFileSync(path.join(root, 'modules/automation/automation.routes.js'), 'utf8');
const automationIndex = fs.readFileSync(path.join(root, 'modules/automation/index.js'), 'utf8');
const worker = fs.readFileSync(path.join(root, 'modules/automation/kyc/kyc.worker.js'), 'utf8');
const nestedRoutes = fs.readFileSync(path.join(root, 'modules/automation/kyc/kyc.routes.js'), 'utf8');
const managementRoutes = fs.readFileSync(path.join(root, 'modules/automation/management/management.routes.js'), 'utf8');
const ui = fs.readFileSync(path.join(root, '../frontend/src/pages/automation/AutomationPage.jsx'), 'utf8');

test('root UIDAI routes are hard-disabled', () => {
  assert.ok(routes.includes('const UIDAI_PORTAL_AUTOMATION_RELEASED = false'));
  assert.ok(routes.includes('if (!UIDAI_PORTAL_AUTOMATION_RELEASED)'));
  assert.ok(routes.includes('do not submit CAPTCHA through HRMS'));
  assert.ok(routes.includes('do not submit OTP through HRMS'));
  for (const route of ['/kyc/check-duplicate', '/kyc/start-otp', '/kyc/upload-xml', '/kyc/save-after-review', '/task/:taskId/captcha', '/task/:taskId/otp']) {
    assert.ok(routes.includes(route), 'expected gated route ' + route);
  }
});

test('legacy duplicate KYC router is not mounted', () => {
  assert.ok(!automationIndex.includes("router.use('/kyc', require('./kyc/kyc.routes'))"));
  assert.ok(automationIndex.includes('deliberately not mounted'));
});

test('nested KYC router is gated before any endpoint or upload middleware', () => {
  assert.ok(nestedRoutes.includes('const UIDAI_PORTAL_AUTOMATION_RELEASED = false'));
  assert.ok(nestedRoutes.includes('router.use(requireUidaiPortalRelease)'));
});

test('management routes are HR-only and block KYC task detail and OTP/CAPTCHA inputs', () => {
  assert.ok(managementRoutes.includes('const UIDAI_PORTAL_AUTOMATION_RELEASED = false'));
  assert.ok(managementRoutes.includes('router.use(requireHr)'));
  assert.ok(managementRoutes.includes("router.get('/task/:taskId', requireUidaiPortalRelease"));
  assert.ok(managementRoutes.includes("router.post('/task/:taskId/captcha', requireUidaiPortalRelease"));
  assert.ok(managementRoutes.includes("router.post('/task/:taskId/otp', requireUidaiPortalRelease"));
  assert.ok(managementRoutes.includes("router.post('/task/:taskId/confirm', requireUidaiPortalRelease"));
  assert.ok(managementRoutes.includes("router.post('/task/:taskId/refresh-captcha', requireUidaiPortalRelease"));
});

test('UIDAI worker has an independent hard release gate', () => {
  assert.ok(worker.includes('const UIDAI_PORTAL_AUTOMATION_RELEASED = false'));
  assert.ok(worker.includes('if (!UIDAI_PORTAL_AUTOMATION_RELEASED)'));
  assert.ok(worker.includes('UIDAI portal automation is disabled pending compliance approval'));
});

test('Automation UI provides candidate-led guidance without OTP/CAPTCHA entry controls', () => {
  assert.ok(ui.includes('Aadhaar verification is candidate-led'));
  assert.ok(ui.includes('myaadhaar.uidai.gov.in/en_IN'));
  assert.ok(!ui.includes('Ask the employee for the 6-digit code'));
  assert.ok(!ui.includes('Start UIDAI verification'));
  assert.ok(!ui.includes('A.startOtp'));
  assert.ok(!ui.includes('A.captcha'));
  assert.ok(!ui.includes('ReviewCard'));
  assert.ok(!ui.includes('TaskPanel'));
  assert.ok(!ui.includes('aadhaarNumber'));
  assert.ok(!ui.includes('aadhaarRaw'));
});
