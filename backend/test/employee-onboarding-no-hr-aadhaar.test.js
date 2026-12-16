'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const backendRoot = path.resolve(__dirname, '..');
const readBackend = (file) => fs.readFileSync(path.join(backendRoot, file), 'utf8');
const readFrontend = (file) => fs.readFileSync(path.join(backendRoot, '../frontend', file), 'utf8');

const page = readFrontend('src/pages/employees/AddEmployeePage.jsx');
const profile = readFrontend('src/pages/employees/EmployeeProfilePage.jsx');
const api = readFrontend('src/services/employeeApi.js');
const routes = readBackend('modules/employees/employees.routes.js');
const controller = readBackend('modules/employees/employees.extended.controller.js');
const service = readBackend('modules/employees/employees.extended.service.js');
const employeeService = readBackend('modules/employees/employees.service.js');
const migration = readBackend('db-migrations/20261210_remove_legacy_hr_aadhaar_draft_data.sql');

test('HR employee onboarding does not collect Aadhaar or start the legacy KYC flow', () => {
  assert.ok(page.includes('Aadhaar is optional and is not collected on this HR screen'));
  assert.doesNotMatch(page, /aadhaarNumber|aadhaarRaw|formatAadhaar|check-aadhaar|automation\\/kyc/i);
  assert.doesNotMatch(profile, /AadhaarKycModal|Verify via UIDAI/);
  assert.ok(profile.includes(".filter(([v]) => v !== 'aadhaar')"));
});

test('employee APIs reject Aadhaar number fields and remove legacy lookup routes', () => {
  assert.ok(routes.includes('function rejectAadhaarNumberInput'));
  assert.ok((routes.match(/rejectAadhaarNumberInput/g) || []).length >= 5);
  assert.ok(!routes.includes("'/check-aadhaar'"));
  assert.ok(!routes.includes("'/drafts/check-duplicate'"));
  assert.doesNotMatch(controller, /checkAadhaar|checkDuplicate|aadhaarNumber/);
  assert.doesNotMatch(employeeService, /aadhaar_number:\\s*data\\.aadhaarNumber|central_kyc_id:\\s*data\\.kycId|photo_url:\\s*data\\.kycPhoto/);
  assert.match(employeeService, /aadhaar_verification_requested/);
});

test('employee onboarding drafts are created without Aadhaar and sanitize legacy payloads', () => {
  const draftService = service.slice(service.indexOf('const draftService = {'), service.indexOf('const addressService ='));
  assert.ok(draftService.includes('async createDraft(db, companyId, createdBy)'));
  assert.ok(draftService.includes('aadhaar_hash: null'));
  assert.ok(draftService.includes('delete step1.aadhaarRaw'));
  assert.ok(draftService.includes('const { aadhaarRaw, ...safeStepData } = data'));
  assert.doesNotMatch(draftService, /hashAadhaar|legacyHashAadhaar|checkDuplicate/);
  assert.ok(api.includes("createDraft: () => api.post('/employees/drafts', {})"));
  assert.doesNotMatch(api, /checkDuplicate|aadhaarNumber/);
});

test('tenant migration removes legacy draft Aadhaar hashes and strips only the Aadhaar property', () => {
  assert.ok(migration.includes('SET aadhaar_hash = NULL'));
  assert.ok(migration.includes("parsed_step - 'aadhaarRaw'"));
  assert.match(migration, /RAISE EXCEPTION[\\s\\S]*manual review is required/);
  assert.doesNotMatch(migration, /SET step1_data = NULL/);
});
