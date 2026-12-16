'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { stripSensitiveAadhaarFields } = require('../modules/employees/employees.extended.service');
const root = path.resolve(__dirname, '..');
const rb = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const rf = (file) => fs.readFileSync(path.join(root, '../frontend', file), 'utf8');
const page = rf('src/pages/employees/AddEmployeePage.jsx');
const profile = rf('src/pages/employees/EmployeeProfilePage.jsx');
const api = rf('src/services/employeeApi.js');
const routes = rb('modules/employees/employees.routes.js');
const controller = rb('modules/employees/employees.extended.controller.js');
const draftService = rb('modules/employees/employees.extended.service.js');
const employeeService = rb('modules/employees/employees.service.js');
const migration = rb('db-migrations/20261210_remove_legacy_hr_aadhaar_draft_data.sql');
const { stripSensitiveAadhaarFields } = require('../modules/employees/employees.extended.service');

test('HR employee onboarding does not collect Aadhaar or start legacy KYC', () => {
  assert.ok(page.includes('Aadhaar is optional and is not collected on this HR screen'));
  assert.ok(!page.includes('aadhaarNumber'));
  assert.ok(!page.includes('aadhaarRaw'));
  assert.ok(!page.includes('formatAadhaar'));
  assert.ok(!page.includes('automation/kyc'));
  assert.ok(!profile.includes('AadhaarKycModal'));
  assert.ok(!profile.includes('Verify via UIDAI'));
  assert.ok(profile.includes("!['aadhaar', 'aadhar'].includes(String(v).toLowerCase())"));
});

test('employee APIs reject Aadhaar and client-supplied KYC references', () => {
  assert.ok(routes.includes('function rejectAadhaarNumberInput'));
  assert.ok(routes.includes('function rejectAadhaarDocumentType'));
  const uploadRoute = routes.slice(routes.indexOf("'/:id/documents/upload'"), routes.indexOf('ctrl.uploadDocument'));
  assert.ok(uploadRoute.includes('rejectAadhaarDocumentType'));
  assert.ok(uploadRoute.indexOf('documentUpload.single') < uploadRoute.indexOf('rejectAadhaarDocumentType'));
  assert.ok(routes.includes('fs.unlinkSync(req.file.path)'));
  assert.ok((routes.match(/rejectAadhaarNumberInput/g) || []).length >= 5);
  assert.ok(!routes.includes("'/check-aadhaar'"));
  assert.ok(!routes.includes("'/drafts/check-duplicate'"));
  assert.ok(controller.includes('draftService.createDraft(req.db, req.user.companyId, req.user.id)'));
  assert.ok(!controller.includes('checkAadhaar'));
  assert.ok(!controller.includes('checkDuplicate'));
  assert.ok(!employeeService.includes('aadhaar_number: data.aadhaarNumber'));
  assert.ok(!employeeService.includes('central_kyc_id: data.kycId'));
  assert.ok(!employeeService.includes('photo_url: data.kycPhoto'));
  assert.ok(employeeService.includes('aadhaar_verification_requested'));
});

test('onboarding drafts are Aadhaar-free and sanitize legacy payloads', () => {
  const draft = draftService.slice(draftService.indexOf('const draftService = {'), draftService.indexOf('const addressService ='));
  assert.ok(draft.includes('async createDraft(db, companyId, createdBy)'));
  assert.ok(draft.includes('aadhaar_hash: null'));
  assert.ok(draft.includes('stripSensitiveAadhaarFields(safeJson(d.step1_data, {}))'));
  assert.ok(draft.includes('stripSensitiveAadhaarFields(safeJson(d.step2_data, {}))'));
  assert.ok(draft.includes('data = stripSensitiveAadhaarFields(data)'));
  assert.ok(draft.includes('INVALID_DRAFT_DATA'));
  assert.ok(!draft.includes('hashAadhaar'));
  assert.ok(api.includes("createDraft: () => api.post('/employees/drafts', {})"));
  assert.ok(!api.includes('checkDuplicate'));
  assert.ok(!api.includes('aadhaarNumber'));
});

test('legacy cleanup clears only Aadhaar identifiers and fails closed on malformed JSON', () => {
  assert.ok(migration.includes('SET aadhaar_hash = NULL'));
  assert.ok(migration.includes("parsed_step - 'aadhaarRaw'"));
  assert.ok(migration.includes('RAISE EXCEPTION'));
  assert.ok(migration.includes('manual review is required'));
  assert.ok(!migration.includes('SET step1_data = NULL'));
});


test('legacy Aadhaar draft sanitizer removes case-insensitive identifiers recursively', () => {
  const input = {
    personal: { firstName: 'Asha', aadhaarRaw: '123456789012', AadhaarNumber: '123456789012' },
    aadhaar_number: 'legacy',
    identity: { aadharHash: 'legacy-hash', kycId: 'legacy-id', safeField: 'keep' },
    children: [{ centralKycId: 'legacy-central-id', name: 'Child' }],
  };
  assert.deepEqual(stripSensitiveAadhaarFields(input), {
    personal: { firstName: 'Asha' },
    identity: { safeField: 'keep' },
    children: [{ name: 'Child' }],
  });
});
