'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildSmtpTransportOptions } = require('../modules/platform/smtpTransportOptions');

test('platform SMTP transport preserves connection settings without disabling TLS verification', () => {
  const options = buildSmtpTransportOptions({
    host: 'smtp.example.test',
    port: 587,
    secure: false,
    user: 'mailer@example.test',
    pass: 'test-only-secret',
  });

  assert.equal(options.host, 'smtp.example.test');
  assert.equal(options.port, 587);
  assert.equal(options.secure, false);
  assert.deepEqual(options.auth, {
    user: 'mailer@example.test',
    pass: 'test-only-secret',
  });
  assert.equal(options.tls, undefined, 'must retain Nodemailer default certificate verification');
});

test('platform SMTP transport does not coerce STARTTLS or implicit TLS to an insecure mode', () => {
  const startTls = buildSmtpTransportOptions({ host: 'smtp.example.test', port: '587', secure: false, user: 'u', pass: 'p' });
  const implicitTls = buildSmtpTransportOptions({ host: 'smtp.example.test', port: '465', secure: true, user: 'u', pass: 'p' });

  assert.equal(startTls.secure, false);
  assert.equal(implicitTls.secure, true);
  for (const options of [startTls, implicitTls]) {
    assert.notEqual(options.tls?.rejectUnauthorized, false);
  }
});
