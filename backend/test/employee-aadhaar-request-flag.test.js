'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const schema = fs.readFileSync(path.join(root, 'prisma/schema.prisma'), 'utf8');
const migration = fs.readFileSync(path.join(root, 'db-migrations/20261210_add_aadhaar_verification_requested_flag.sql'), 'utf8');
const employeeService = fs.readFileSync(path.join(root, 'modules/employees/employees.service.js'), 'utf8');

test('employee Aadhaar request flag is a request signal, never verification evidence', () => {
  assert.ok(schema.includes('aadhaar_verification_requested Boolean @default(false)'));
  assert.ok(migration.includes('ADD COLUMN IF NOT EXISTS aadhaar_verification_requested BOOLEAN NOT NULL DEFAULT FALSE'));
  assert.ok(!migration.includes('aadhaar_verified'));
  assert.ok(!migration.includes('verified_at'));
  assert.ok(!migration.includes('signature'));
  assert.ok(employeeService.includes('aadhaar_verification_requested: data.aadhaarVerificationRequested === true'));
});
