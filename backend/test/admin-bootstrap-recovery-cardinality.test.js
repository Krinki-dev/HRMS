'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { hasExactlyOneMatch } = require('../modules/platform/adminBootstrapRecovery');

test('administrator bootstrap recovery requires exactly one matching identity', () => {
  assert.equal(hasExactlyOneMatch([]), false);
  assert.equal(hasExactlyOneMatch([{ id: 'one' }]), true);
  assert.equal(hasExactlyOneMatch([{ id: 'one' }, { id: 'two' }]), false);
  assert.equal(hasExactlyOneMatch(null), false);
});
