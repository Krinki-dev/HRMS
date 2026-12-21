'use strict';

const dns = require('dns');
const net = require('net');

const DEFAULT_SMTP_PORTS = '25,465,587,2525';
const SMTP_CONNECTION_TIMEOUT_MS = 10000;
const SMTP_GREETING_TIMEOUT_MS = 10000;
const SMTP_SOCKET_TIMEOUT_MS = 30000;

function getAllowedSmtpPorts() {
  const configured = process.env.SMTP_ALLOWED_PORTS || DEFAULT_SMTP_PORTS;
  const ports = configured.split(',').map((value) => Number(value.trim()));
  if (!ports.length || ports.some((port) => !Number.isInteger(port) || port < 1 || port > 65535)) {
    throw new Error('SMTP_ALLOWED_PORTS must contain comma-separated valid TCP ports.');
  }
  return new Set(ports);
}

function validateSmtpDestination({ host, port }) {
  const normalizedHost = String(host || '').trim().toLowerCase().replace(/\\.$/, '');
  const numericPort = Number(port);
  if (!normalizedHost || /[\\s/?#@]/.test(normalizedHost) ||
      /^[a-z][a-z0-9+.-]*:\\/\\//i.test(normalizedHost)) {
    throw new Error('A valid SMTP hostname or IP address is required.');
  }
  if (!Number.isInteger(numericPort) || numericPort < 1 || numericPort > 65535 ||
      !getAllowedSmtpPorts().has(numericPort)) {
    throw new Error('SMTP port is not allowed by the deployment policy.');
  }
  return { host: normalizedHost, port: numericPort };
}

function isPrivateIPv4(address) {
  const [a, b] = address.split('.').map(Number);
  return a === 10 || (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
}

function isAlwaysBlockedIPv4(address) {
  const [a, b, c] = address.split('.').map(Number);
  return a === 0 || a === 127 || a >= 224 ||
    (a === 169 && b === 254) ||
    (a === 192 && b === 0) ||
    (a === 192 && b === 0 && c === 2) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113);
}

function isBlockedIPv6(address) {
  const value = String(address).toLowerCase().split('%')[0];
  if (value === '::' || value === '::1' ||
      value.startsWith('fe8') || value.startsWith('fe9') ||
      value.startsWith('fea') || value.startsWith('feb') ||
      value.startsWith('ff') || value.startsWith('2001:db8:')) return true;
  if (value.startsWith('fc') || value.startsWith('fd')) {
    return process.env.SMTP_ALLOW_PRIVATE_NETWORKS !== 'true';
  }
  if (value.startsWith('::ffff:')) {
    const mapped = value.slice(7);
    return net.isIP(mapped) === 4 ? isBlockedAddress(mapped) : true;
  }
  return false;
}

function isBlockedAddress(address) {
  const family = net.isIP(address);
  if (family === 4) {
    if (address === '169.254.169.254' || address === '100.100.100.200') return true;
    if (isAlwaysBlockedIPv4(address)) return true;
    if (isPrivateIPv4(address)) return process.env.SMTP_ALLOW_PRIVATE_NETWORKS !== 'true';
    return false;
  }
  if (family === 6) return isBlockedIPv6(address);
  return true;
}

function createGuardedLookup() {
  return (hostname, options, callback) => {
    if (typeof options === 'function') {
      callback = options;
      options = {};
    }
    const normalizedHost = String(hostname || '').trim().toLowerCase().replace(/\\.$/, '');
    if (!normalizedHost || normalizedHost === 'localhost' ||
        normalizedHost.endsWith('.localhost') || normalizedHost.endsWith('.local') ||
        normalizedHost.endsWith('.internal') || normalizedHost.endsWith('.lan')) {
      return callback(new Error('SMTP host is not allowed.'));
    }

    const lookupOptions = { all: true, verbatim: true };
    if (options?.family) lookupOptions.family = options.family;
    dns.lookup(normalizedHost, lookupOptions, (error, records) => {
      if (error) return callback(error);
      const addresses = Array.isArray(records) ? records : [records];
      if (!addresses.length || addresses.some((record) => isBlockedAddress(record.address))) {
        return callback(new Error('SMTP host resolves to a private, reserved, or otherwise blocked IP address.'));
      }
      if (options?.all) return callback(null, addresses);
      const selected = addresses[0];
      return callback(null, selected.address, selected.family);
    });
  };
}

/**
 * Build Nodemailer transport options with deployment-controlled port policy,
 * TLS verification, bounded connection timeouts and DNS-level SSRF protection.
 * Private SMTP endpoints require an explicit operator setting for client-owned
 * or on-prem deployments; cloud metadata addresses remain blocked.
 */
function buildSmtpTransportOptions(config) {
  const destination = validateSmtpDestination(config || {});
  return {
    host: destination.host,
    port: destination.port,
    secure: Boolean(config.secure),
    auth: { user: config.user, pass: config.pass },
    tls: { rejectUnauthorized: true },
    connectionTimeout: SMTP_CONNECTION_TIMEOUT_MS,
    greetingTimeout: SMTP_GREETING_TIMEOUT_MS,
    socketTimeout: SMTP_SOCKET_TIMEOUT_MS,
    lookup: createGuardedLookup(),
  };
}

module.exports = {
  buildSmtpTransportOptions,
  isBlockedAddress,
  validateSmtpDestination,
};
