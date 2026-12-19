'use strict';

const dns = require('dns');
const net = require('net');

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
    const normalizedHost = String(hostname || '').trim().toLowerCase().replace(/\.$/, '');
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
 * Build Nodemailer transport options with TLS verification and DNS-level SSRF
 * protection. Private SMTP endpoints require an explicit operator setting for
 * client-owned/on-prem deployments; cloud metadata addresses remain blocked.
 */
function buildSmtpTransportOptions({ host, port, user, pass, secure }) {
  return {
    host,
    port: Number(port),
    secure: Boolean(secure),
    auth: { user, pass },
    tls: { rejectUnauthorized: true },
    lookup: createGuardedLookup(),
  };
}

module.exports = {
  buildSmtpTransportOptions,
  isBlockedAddress,
};
