'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { maskSensitiveSettings, MASK } = require('../modules/platform/adminSettingsSecurity');

test('platform settings mask known and unknown secret-bearing fields recursively', () => {
  const input = {
    smtpPass: 'encrypted-smtp-password',
    smsApiKey: 'sms-secret',
    gstApiKey: 'gst-secret',
    customIntegration: {
      clientSecret: 'client-secret',
      accessToken: 'access-token',
      nested: [{ connectionString: 'postgres://secret', publicName: 'visible' }],
    },
    platformName: 'Syntern HRMS',
  };

  const result = maskSensitiveSettings(input);
  assert.equal(result.smtpPass, MASK);
  assert.equal(result.smsApiKey, MASK);
  assert.equal(result.gstApiKey, MASK);
  assert.equal(result.customIntegration.clientSecret, MASK);
  assert.equal(result.customIntegration.accessToken, MASK);
  assert.equal(result.customIntegration.nested[0].connectionString, MASK);
  assert.equal(result.customIntegration.nested[0].publicName, 'visible');
  assert.equal(result.platformName, 'Syntern HRMS');
  assert.equal(input.smtpPass, 'encrypted-smtp-password', 'input object must not be mutated');
});

test('platform settings preserve empty secret values and bound recursion depth', () => {
  const input = { apiKey: '', nested: { value: { deep: { further: { secret: 'not traversed' } } } } };
  const result = maskSensitiveSettings(input);
  assert.equal(result.apiKey, '');
  assert.equal(result.nested.value.deep.further.secret, 'not traversed');
});
