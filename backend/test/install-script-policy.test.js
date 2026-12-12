'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const backendPackage = require(path.resolve(__dirname, '../package.json'));

test('postinstall generates Prisma clients without downloading browser binaries', () => {
  assert.match(backendPackage.scripts.postinstall, /prisma generate --schema=prisma\/schema\.prisma/);
  assert.match(backendPackage.scripts.postinstall, /prisma generate --schema=prisma\/central\.prisma/);
  assert.doesNotMatch(backendPackage.scripts.postinstall, /playwright install/);
});

test('browser-dependent automation has an explicit opt-in browser installation command', () => {
  assert.equal(backendPackage.scripts['install:browsers'], 'npx playwright install chromium');
});
