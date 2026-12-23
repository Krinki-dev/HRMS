'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (relative) => fs.readFileSync(path.join(__dirname, '..', relative), 'utf8');

test('KYC XML upload endpoints scan the original archive before parsing', () => {
  const legacyKyc = read('modules/automation/kyc/kyc.routes.js');
  const automationKyc = read('modules/automation/automation.routes.js');
  for (const source of [legacyKyc, automationKyc]) {
    assert.match(source, /const \{ scanBuffer \} = require\(['"][^'"]*clamavScanner['"]\)/);
    assert.match(source, /async function scanKycUpload\(/);
    assert.match(source, /await scanBuffer\(buffer\)/);
    assert.match(source, /scanKycUpload,\s*async \(req, res\)/);
    assert.match(source, /MALWARE_DETECTED/);
  }
});

test('employee XLSX preview scans the uploaded workbook before parsing', () => {
  const source = read('modules/employees/employees.controller.js');
  const handler = source.slice(source.indexOf('previewWorkbookImport:'), source.indexOf('downloadWorkbookTemplate:'));
  assert.ok(handler.indexOf('clamavScanner.scanBuffer(req.file.buffer)') < handler.indexOf('parseEmployeeWorkbook('));
});

test('candidate ZIP extraction scans the archive and extracted documents', () => {
  const source = read('modules/recruitment/candidate-onboarding.service.js');
  assert.match(source, /const \{ scanBuffer \} = require\(['"][^'"]*clamavScanner['"]\)/);
  assert.ok((source.match(/await scanBuffer\(/g) || []).length >= 2);
});
