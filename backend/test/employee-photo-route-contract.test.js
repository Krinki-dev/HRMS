'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const employeeApi = fs.readFileSync(path.join(root, '../frontend/src/services/employeeApi.js'), 'utf8');
const employeeRoutes = fs.readFileSync(path.join(root, 'modules/employees/employees.routes.js'), 'utf8');

test('employee photo upload frontend contract matches the authenticated backend route', () => {
  assert.match(employeeApi, /uploadPhoto:\s*\(id,\s*file\)\s*=>\s*\{/);
  assert.match(employeeApi, /api\.put\(\`\/employees\/\$\{id\}\/photo\`,\s*fd/);
  assert.doesNotMatch(employeeApi, /api\.post\(\`\/employees\/\$\{id\}\/photo\`,\s*fd/);
  assert.match(employeeApi, /fd\.append\('photo',\s*file\)/);
  assert.match(employeeRoutes, /router\.put\(\s*'\/:id\/photo'/);
});
