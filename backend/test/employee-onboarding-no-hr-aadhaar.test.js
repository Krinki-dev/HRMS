'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const backendRoot = path.resolve(__dirname, '..');
const readBackend = (file) => fs.readFileSync(path.join(backendRoot, file), 'utf8');
const readFrontend = (file) => fs.readFileSync(path.join(backendRoot, '../frontend', file), 'utf8');

const page = readFrontend('src/pages/employees/AddEmployeePage.jsx');
const api = readFrontend('src/services/employeeApi.js');
const profile = readFrontend('src/pages/employees/EmployeeProfilePage.jsx');
const routes = readBackend('modules/employees/employees.routes.js');
const controller = readBackend('modules/employees/employees.extended.controller.js');
const service = readBackend('modules/employees/employees.extended.service.js');
const migration = readBackend('db-migrations/20261210_remove_legacy_hr_aadhaar_draft_data.sql');

test('HR employee onboarding does not collect Aadhaar or start the legacy HR KYC automation', () => {
  assert.match(page, /Aadhaar is optional and is not collected on this HR screen/);
  assert.doesNotMatch(page, /aadhaarNumber|aadhaarRaw|formatAadhaar|check-aadhaar|automation\/kyc/i);
  assert.doesNotMatch(page, /label="Aadhaar Number"|placeholder="XXXX XXXX XXXX"|onClick=\{checkAadhaar\}/i);
  assert.doesNotMatch(profile, /AadhaarKycModal|setKycOpen|Verify via UIDAI/i);
  assert.equal(fs.existsSync(path.join(backendRoot, '../frontend/src/components/employees/AadhaarKycModal.jsx')), false);
  assert.match(profile, /filter\(\(\[v\]\) => v !== 'aadhaar'\)/);
});

test('employee APIs reject Aadhaar number fields and remove legacy lookup routes', () => {
  assert.match(routes, /function rejectAadhaarNumberInput/);
  assert.ok((routes.match(/rejectAadhaarNumberInput/g) || []).length >= 4);
  assert.doesNotMatch(routes, /check-aadhaar|drafts\/check-duplicate/);
  assert.doesNotMatch(controller, /checkAadhaar|checkDuplicate|aadhaarNumber/);
});

test('employee onboarding drafts are created without Aadhaar and sanitize legacy payloads', () => {
  const draftService = service.slice(service.indexOf('const draftService = {'), service.indexOf('const addressService ='));
  assert.match(draftService, /async createDraft\(db, companyId, createdBy\)/);
  assert.match(draftService, /aadhaar_hash: null/);
  assert.match(draftService, /delete step1\.aadhaarRaw/);
  assert.match(draftService, /const \{ aadhaarRaw, \.\.\.safeStepData \} = data/);
  assert.doesNotMatch(draftService, /hashAadhaar|legacyHashAadhaar|checkDuplicate/);
  assert.match(api, /createDraft: \(\) => api\.post\('\/employees\/drafts', \{\}\)/);
  assert.doesNotMatch(api, /checkDuplicate|aadhaarNumber/);
});

test('tenant migration clears legacy draft Aadhaar hashes and raw Aadhaar field', () => {
  assert.match(migration, /SET aadhaar_hash = NULL/);
  assert.match(migration, /parsed_step - 'aadhaarRaw'/);
  assert.match(migration, /SET step1_data = NULL/);
});
