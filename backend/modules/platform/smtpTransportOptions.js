'use strict';

/**
 * Build Nodemailer transport options for platform SMTP.
 *
 * Do not override TLS certificate verification. Nodemailer/Node defaults
 * reject invalid certificates; callers must not opt out of verification.
 */
function buildSmtpTransportOptions({ host, port, user, pass, secure }) {
  return {
    host,
    port: Number(port),
    secure: Boolean(secure),
    auth: { user, pass },
    tls: { rejectUnauthorized: true },
  };
}

module.exports = { buildSmtpTransportOptions };
