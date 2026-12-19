'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { validateTenantCompanyDocumentObjectKey } = require('../modules/platform/companyDocumentStorage');

const routes = fs.readFileSync(path.join(__dirname, '../modules/platform/brand.routes.js'), 'utf8');

test('Central company document object keys must belong to the row tenant', () => {
  assert.equal(validateTenantCompanyDocumentObjectKey('tenant-a', 'tenant-a/company-documents/doc-1.pdf'), true);
  assert.equal(validateTenantCompanyDocumentObjectKey('tenant-a', 'tenant-b/company-documents/doc-2.pdf'), false);
  assert.equal(validateTenantCompanyDocumentObjectKey('tenant-a', 'company-documents/doc-3.pdf'), false);
  assert.equal(validateTenantCompanyDocumentObjectKey('tenant-a', ''), false);
  assert.equal(validateTenantCompanyDocumentObjectKey('', 'tenant-a/company-documents/doc-1.pdf'), false);
});

test('tenant company-document download validates the tenant prefix before presigning', () => {
  const start = routes.indexOf("router.get('/company-documents/:id/download'");
  const end = routes.indexOf("router.get('/company-documents/review-queue'", start);
  assert.ok(start >= 0 && end > start);
  const route = routes.slice(start, end);
  const guard = route.indexOf('validateTenantCompanyDocumentObjectKey(tenantId, rows[0].object_key)');
  const presign = route.indexOf('minio.getPresignedUrl(rows[0].object_key, 300)');
  assert.ok(guard >= 0 && presign > guard);
});

test('platform-admin review download validates the document row tenant before presigning', () => {
  const start = routes.indexOf("router.get('/company-documents/:id/review-download'");
  const end = routes.indexOf("router.get('/company-documents/:id/reviews'", start);
  assert.ok(start >= 0 && end > start);
  const route = routes.slice(start, end);
  assert.match(route, /SELECT tenant_id, object_key, file_name FROM company_documents/);
  const guard = route.indexOf('validateTenantCompanyDocumentObjectKey(rows[0].tenant_id, rows[0].object_key)');
  const presign = route.indexOf('minio.getPresignedUrl(rows[0].object_key, 300)');
  assert.ok(guard >= 0 && presign > guard);
});
