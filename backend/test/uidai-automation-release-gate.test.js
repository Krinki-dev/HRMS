'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const routes = fs.readFileSync(path.join(root, 'modules/automation/automation.routes.js'), 'utf8');
const worker = fs.readFileSync(path.join(root, 'modules/automation/kyc/kyc.worker.js'), 'utf8');
const automationUi = fs.readFileSync(path.join(root, '../frontend/src/pages/automation/AutomationPage.jsx'), 'utf8');

test('UIDAI portal automation is hard-disabled in the route layer', () => {
  assert.match(routes, /const UIDAI_PORTAL_AUTOMATION_RELEASED = false/);
  assert.match(routes, /if \(!UIDAI_PORTAL_AUTOMATION_RELEASED\)/);
  assert.match(routes, /do not submit CAPTCHA through HRMS/);
  assert.match(routes, /do not submit OTP through HRMS/);
});

test('UIDAI portal automation is independently hard-disabled in the worker', () => {
  assert.match(worker, /const UIDAI_PORTAL_AUTOMATION_RELEASED = false/);
  assert.match(worker, /if \(!UIDAI_PORTAL_AUTOMATION_RELEASED\)/);
  assert.doesNotMatch(worker, /UIDAI_AUTOMATION_ENABLED/);
});

test('HR automation UI no longer solicits candidate OTP or CAPTCHA', () => {
  assert.match(automationUi, /Aadhaar verification is candidate-led/);
  assert.match(automationUi, /myaadhaar\.uidai\.gov\.in\/en_IN/);
  assert.doesNotMatch(automationUi, /Ask the employee for the 6-digit code/);
  assert.doesNotMatch(automationUi, /Start UIDAI verification/);
  assert.doesNotMatch(automationUi, /A\.otp|A\.captcha|A\.startOtp|ReviewCard|TaskPanel/);
  assert.doesNotMatch(automationUi, /aadhaarNumber|aadhaarRaw|checkDup|startOtp/);
});
