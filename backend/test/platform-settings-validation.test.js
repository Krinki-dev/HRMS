'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validatePlatformSettingsUpdate } = require('../modules/platform/platformSettingsValidation');

test('platform settings validation accepts known platform and SMTP fields', () => {
  assert.deepEqual(
    validatePlatformSettingsUpdate('Platform', {
      platformName: 'Syntern HRMS',
      primaryDomain: 'syntern.in',
      supportEmail: 'support@syntern.in',
      trialDays: '14',
    }).changedFields,
    ['platformName', 'primaryDomain', 'supportEmail', 'trialDays']
  );
  assert.deepEqual(
    validatePlatformSettingsUpdate('Email / SMTP', {
      smtpHost: 'smtp.example.test',
      smtpPort: '587',
      smtpSecure: 'false',
      smtpPass: 'new-secret',
    }).changedFields,
    ['smtpHost', 'smtpPort', 'smtpSecure', 'smtpPass']
  );
});

test('platform settings validation accepts Theme, Security, SMS, GST and Marketing sections', () => {
  assert.doesNotThrow(() => validatePlatformSettingsUpdate('Theme', { primaryColor: '#2563eb' }));
  assert.doesNotThrow(() => validatePlatformSettingsUpdate('Security', { jwtExpiry: '15m', maxLoginAttempts: '5', rateLimit: '100' }));
  assert.doesNotThrow(() => validatePlatformSettingsUpdate('SMS gateway', { smsProvider: 'msg91', smsSenderId: 'SYNTRN' }));
  assert.doesNotThrow(() => validatePlatformSettingsUpdate('GST settings', { gstScrapeMode: 'playwright', gstCacheDays: '30' }));
  assert.doesNotThrow(() => validatePlatformSettingsUpdate('Marketing', {
    heroHeading: 'HRMS for teams',
    ctaUrl: '/register',
    features: [{ icon: '✓', title: 'Payroll', desc: 'Payroll tools' }],
    testimonials: [],
  }));
});

test('platform settings validation rejects unknown sections, keys and unsafe URLs', () => {
  assert.throws(() => validatePlatformSettingsUpdate('Unknown', { apiKey: 'secret' }), /Unsupported platform settings section/);
  assert.throws(() => validatePlatformSettingsUpdate('Platform', { databaseUrl: 'postgres://secret' }), /Unsupported field/);
  assert.throws(() => validatePlatformSettingsUpdate('Marketing', { ctaUrl: 'javascript:alert(1)' }), /relative path or HTTPS URL/);
  assert.throws(() => validatePlatformSettingsUpdate('Platform', { primaryDomain: 'https://syntern.in' }), /valid hostname/);
  assert.throws(() => validatePlatformSettingsUpdate('Theme', { primaryColor: 'red' }), /valid hex color/);
});

test('platform settings validation bounds nested payload size and complexity', () => {
  assert.throws(() => validatePlatformSettingsUpdate('Marketing', {
    features: Array.from({ length: 51 }, () => ({ title: 'Feature' })),
  }), /at most 50 entries/);
  assert.throws(() => validatePlatformSettingsUpdate('Marketing', {
    heroHeading: 'x'.repeat(2001),
  }), /2000 characters or fewer/);
});
