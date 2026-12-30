'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const routes = fs.readFileSync(path.join(root, 'modules/expenses/expenses.routes.js'), 'utf8');
const controller = fs.readFileSync(path.join(root, 'modules/expenses/expenses.controller.js'), 'utf8');
const service = fs.readFileSync(path.join(root, 'modules/expenses/expenses.service.js'), 'utf8');
const frontendApi = fs.readFileSync(path.join(root, '../frontend/src/services/moduleApis.js'), 'utf8');
const {
  validateExpenseReceiptBuffer,
  validateExpenseReceiptObjectKey,
} = require('../modules/expenses/expenseReceiptValidation');

test('Expenses receipt validation checks actual PDF and image signatures and a bounded size', () => {
  assert.equal(validateExpenseReceiptBuffer(Buffer.from('%PDF-1.7 sample'), 'application/pdf'), true);
  assert.equal(validateExpenseReceiptBuffer(Buffer.from([0xff, 0xd8, 0xff, 0x00]), 'image/jpeg'), true);
  assert.equal(validateExpenseReceiptBuffer(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), 'image/png'), true);
  assert.equal(validateExpenseReceiptBuffer(Buffer.from('not a PDF'), 'application/pdf'), false);
  assert.equal(validateExpenseReceiptBuffer(Buffer.from('%PDF-1.7'), 'image/png'), false);
  assert.equal(validateExpenseReceiptBuffer(Buffer.alloc(0), 'image/jpeg'), false);
  assert.equal(validateExpenseReceiptBuffer(Buffer.alloc(5 * 1024 * 1024 + 1), 'image/jpeg'), false);
});

test('Expenses receipt object keys must be UUID files under the authenticated company prefix', () => {
  const companyA = 'company-a';
  const validKey = companyA + '/expenses/550e8400-e29b-41d4-a716-446655440000.pdf';
  assert.equal(validateExpenseReceiptObjectKey(companyA, validKey), true);
  assert.equal(validateExpenseReceiptObjectKey('company-b', validKey), false);
  assert.equal(validateExpenseReceiptObjectKey(companyA, 'https://evil.invalid/receipt.pdf'), false);
  assert.equal(validateExpenseReceiptObjectKey(companyA, companyA + '/expenses/../receipt.pdf'), false);
  assert.equal(validateExpenseReceiptObjectKey(companyA, companyA + '/expenses/folder/550e8400-e29b-41d4-a716-446655440000.pdf'), false);
  assert.equal(validateExpenseReceiptObjectKey(companyA, companyA + '/expenses/550e8400-e29b-41d4-a716-446655440000.exe'), false);
});

test('Expenses receipt upload is permissioned, bounded, content-validated and malware-scanned before storage', () => {
  assert.match(routes, /router\.use\(auth\);[\s\S]*router\.use\(requireCompanyContext\);[\s\S]*checkModuleEnabled\('expenses'\)/);
  assert.match(routes, /limits:\s*\{\s*fileSize:\s*5\s*\*\s*1024\s*\*\s*1024,\s*files:\s*1\s*\}/);
  assert.match(routes, /upload\.single\('file'\)/);
  assert.match(routes, /router\.post\('\/upload',\s*can\('create'\),\s*uploadReceiptFile,\s*ctrl\.uploadReceipt\)/);
  assert.match(controller, /if\s*\(!req\.file\)/);
  assert.match(controller, /validateExpenseReceiptBuffer\(req\.file\.buffer,\s*req\.file\.mimetype\)/);
  assert.ok(controller.indexOf('clamavScanner.scanBuffer(req.file.buffer)') < controller.indexOf('svc.uploadReceipt(req.db'));
});

test('Expense receipt URLs are company- and claim-bound and signed only on authorized reads', () => {
  assert.match(routes, /router\.get\('\/claims\/:id\/items\/:itemId\/receipt',\s*can\('view'\),\s*ctrl\.getReceipt\)/);
  assert.match(service, /validateExpenseReceiptObjectKey\(companyId, item\.receiptUrl\)/);
  assert.match(service, /minio\.minioClient\.statObject\(minio\.BUCKET_NAME, item\.receiptUrl\)/);
  assert.match(service, /getReceiptUrl:\s*async\s*\(db, companyId, claimId, itemId, actor = \{\}\)/);
  assert.match(service, /getPresignedUrl\(item\.receipt_url, expiresInSeconds\)/);
  assert.match(frontendApi, /fd\.append\('file', file\)/);
  assert.match(frontendApi, /api\.post\('\/expenses\/upload', fd\)/);
  assert.match(frontendApi, /getReceiptUrl:\s*\(claimId, itemId\)/);
  assert.doesNotMatch(frontendApi, /claims\/upload-receipt/);
});
