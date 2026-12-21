'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildSmtpTransportOptions, validateSmtpDestination } = require('../modules/platform/smtpTransportOptions');

test('platform SMTP transport preserves connection settings and explicitly verifies TLS certificates', () => {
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
  assert.deepEqual(options.tls, { rejectUnauthorized: true });
  assert.equal(options.connectionTimeout, 10000);
  assert.equal(options.greetingTimeout, 10000);
  assert.equal(options.socketTimeout, 30000);
});

test('platform SMTP transport does not coerce STARTTLS or implicit TLS to an insecure mode', () => {
  const startTls = buildSmtpTransportOptions({ host: 'smtp.example.test', port: '587', secure: false, user: 'u', pass: 'p' });
  const implicitTls = buildSmtpTransportOptions({ host: 'smtp.example.test', port: '465', secure: true, user: 'u', pass: 'p' });

  assert.equal(startTls.secure, false);
  assert.equal(implicitTls.secure, true);
  for (const options of [startTls, implicitTls]) {
    assert.equal(options.tls.rejectUnauthorized, true);
  }
});

test('SMTP destination validation rejects malformed hosts and ports outside the deployment allowlist', () => {
  assert.throws(() => validateSmtpDestination({ host: 'https://smtp.example.test', port: 587 }), /valid SMTP hostname/);
  assert.throws(() => validateSmtpDestination({ host: 'smtp.example.test/path', port: 587 }), /valid SMTP hostname/);
  assert.throws(() => validateSmtpDestination({ host: 'smtp.example.test', port: 2526 }), /port is not allowed/);
  assert.throws(() => validateSmtpDestination({ host: 'smtp.example.test', port: 70000 }), /port is not allowed/);
  assert.deepEqual(validateSmtpDestination({ host: ' SMTP.EXAMPLE.TEST. ', port: '587' }), {
    host: 'smtp.example.test',
    port: 587,
  });
});
