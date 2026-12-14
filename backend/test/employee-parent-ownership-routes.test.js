'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const routes = fs.readFileSync(path.join(__dirname, '../modules/employees/employees.routes.js'), 'utf8');

test('nested employee profile route groups validate the parent against authenticated company', () => {
  const start = routes.indexOf('const requireCompanyEmployee =');
  const end = routes.indexOf("let extLoaded = true;", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const guard = routes.slice(start, end);

  assert.match(guard, /req\.db\.employees\.findFirst/);
  assert.match(guard, /id:\s*req\.params\.id/);
  assert.match(guard, /company_id:\s*req\.user\.companyId/);
  assert.match(guard, /deleted_at:\s*null/);
  assert.match(guard, /if \(!employee\)/);
  assert.match(guard, /return next\(\)/);

  for (const group of ['addresses', 'education', 'family', 'prev-employment']) {
    assert.match(guard, new RegExp(`router\\.use\\('/:\\id/${group}', requireCompanyEmployee\\)`));
  }
});

test('parent ownership guard is registered after authentication and before nested route handlers', () => {
  const authIndex = routes.indexOf('router.use(auth);');
  const guardIndex = routes.indexOf('const requireCompanyEmployee =');
  const firstNestedRoute = routes.indexOf("router.get('/:id/addresses/:type'");
  assert.ok(authIndex >= 0 && guardIndex > authIndex && firstNestedRoute > guardIndex);
});
