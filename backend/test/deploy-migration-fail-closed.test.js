'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const script = fs.readFileSync(
  path.join(__dirname, '../scripts/apply_canonical_schema_migration.js'),
  'utf8'
);

test('required Central schema migration failure makes the deployment command fail', () => {
  const catchStart = script.indexOf(".catch((error) => {");
  const catchEnd = script.indexOf("})\n  .finally", catchStart);
  assert.ok(catchStart >= 0 && catchEnd > catchStart);
  const failureHandler = script.slice(catchStart, catchEnd);
  assert.match(failureHandler, /process\.exitCode\s*=\s*1/);
  assert.match(failureHandler, /aborting startup/i);
  assert.doesNotMatch(failureHandler, /continuing to start server/i);
});

test('canonical schema migration executes on one Prisma transaction connection', () => {
  assert.match(script, /centralPrisma\.\$transaction\(async \(tx\) =>/);
  assert.match(script, /tx\.\$executeRawUnsafe\(statement\)/);
  assert.doesNotMatch(script, /centralPrisma\.\$executeRawUnsafe\(statement\)/);
  assert.match(script, /return !\/\^\(BEGIN\|COMMIT\)/);
});
