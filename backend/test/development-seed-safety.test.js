'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

test('development seed is explicitly opt-in, requires externally supplied credentials, and fails closed', async () => {
  const source = await fs.readFile(path.join(__dirname, '../prisma/seed.js'), 'utf8');

  assert.match(source, /process\.env\.NODE_ENV !== 'development'/);
  assert.match(source, /HRMS_ENABLE_DEVELOPMENT_SEED !== 'true'/);
  assert.match(source, /DEV_PLATFORM_ADMIN_EMAIL/);
  assert.match(source, /DEV_PLATFORM_ADMIN_PASSWORD/);
  assert.match(source, /ADMIN_PASSWORD\.length < 16/);
  assert.match(source, /const CENTRAL_URL = process\.env\.CENTRAL_DATABASE_URL/);
  assert.match(source, /throw err;/, 'Central bootstrap errors must stop the seed');
  assert.doesNotMatch(source, /Admin@1234/);
  assert.match(source, /const operationalCompanyId = '[0-9a-f-]{36}'/i);
  assert.match(source, /where:\s*\{ id: operationalCompanyId \}/);
  assert.match(source, /operational_company_id = \$\{company\.id\}::uuid/);
  assert.match(source, /storage_status = 'ready'/);
  assert.doesNotMatch(source, /password:\s*['"][^'"]+['"]/i);
  assert.doesNotMatch(source, /prisma db push/i);
  assert.doesNotMatch(source, /Password:\s*Admin/i);
});
