'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const files = [
  'shared/utils/emailService.js',
  'modules/notifications/notification.config.service.js',
  'modules/notifications/notifications.routes.js',
  'modules/platform/admin.routes.js',
];

test('all SMTP transport entry points retain certificate verification defaults', () => {
  for (const relativePath of files) {
    const source = fs.readFileSync(path.join(__dirname, '..', relativePath), 'utf8');
    assert.doesNotMatch(source, /rejectUnauthorized\s*:\s*false/, `${relativePath} must not disable TLS certificate verification`);
    assert.match(source, /buildSmtpTransportOptions/, `${relativePath} must use the shared secure transport options`);
  }
});

test('billing email notifications use the shared email service', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'shared/utils/billingEmailer.js'), 'utf8');
  assert.match(source, /require\('\.\/emailService'\)/);
  assert.match(source, /emailService\.sendCustom/);
  assert.doesNotMatch(source, /nodemailer\.createTransport/);
});
