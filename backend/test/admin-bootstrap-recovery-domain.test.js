'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildRecoveryPortalUrl } = require('../modules/platform/adminBootstrapRecovery');

test('administrator recovery links always use the platform-owned tenant subdomain', () => {
  assert.equal(
    buildRecoveryPortalUrl({
      subdomain: 'acme-workspace',
      custom_domain: 'attacker-controlled.example',
    }),
    'https://acme-workspace.syntern.in'
  );
});

test('administrator recovery links reject malformed tenant subdomains', () => {
  assert.throws(
    () => buildRecoveryPortalUrl({ subdomain: 'https://attacker.example' }),
    /valid tenant subdomain/
  );
});
