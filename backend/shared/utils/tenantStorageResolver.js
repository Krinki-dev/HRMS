'use strict';

const net = require('node:net');

// Resolve an already-classified tenant record to a PostgreSQL target.
// This module is intentionally side-effect free: it does not connect, create,
// alter, or drop schemas. Provisioning is a separate privileged operation.

const {
  STORAGE_TIERS,
  STORAGE_STATUSES,
  assertSchemaName,
  deriveTenantSchemaName,
  validatePostgresUrl,
  customerDatabaseConnectionsEnabled,
} = require('./tenantStorageConfig');

function decryptConfiguredValue(value, decryptValue) {
  if (!value) return value;
  if (typeof decryptValue !== 'function') {
    throw new Error('A decryption function is required for encrypted tenant database URLs.');
  }
  return decryptValue(value);
}

function buildLocalPostgresUrl(tenant, decryptValue) {
  const type = String(tenant.local_db_type || 'postgres').toLowerCase();
  if (!['postgres', 'postgresql'].includes(type)) {
    throw new Error('Only PostgreSQL is supported for customer-hosted/local tenant databases.');
  }
  const read = (value) => {
    if (!value) return value;
    const decrypted = decryptConfiguredValue(value, decryptValue);
    return decrypted || value;
  };
  const host = read(tenant.local_db_host);
  const database = read(tenant.local_db_name);
  const username = read(tenant.local_db_user);
  const password = read(tenant.local_db_pass) || '';
  const port = Number(tenant.local_db_port || 5432);
  if (!host || !database || !username) {
    throw new Error('Local PostgreSQL configuration requires host, database name and username.');
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Local PostgreSQL port must be an integer between 1 and 65535.');
  }
  const url = new URL('postgresql://localhost');
  const normalizedHost = normalizeHost(host);
  url.hostname = net.isIP(normalizedHost) === 6 ? `[${normalizedHost}]` : normalizedHost;
  url.port = String(port);
  url.username = username;
  url.password = password;
  url.pathname = `/${encodeURIComponent(database)}`;
  return url.toString();
}

function normalizeHost(hostname) {
  return String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
}

function ipv4Parts(host) {
  if (net.isIP(host) !== 4) return null;
  return host.split('.').map(Number);
}

function ipv6Parts(host) {
  if (net.isIP(host) !== 6) return null;
  let value = host.toLowerCase();
  if (value.includes('.')) {
    const lastColon = value.lastIndexOf(':');
    const tail = ipv4Parts(value.slice(lastColon + 1));
    if (!tail) return null;
    const high = ((tail[0] << 8) | tail[1]).toString(16);
    const low = ((tail[2] << 8) | tail[3]).toString(16);
    value = value.slice(0, lastColon + 1) + high + ':' + low;
  }
  const halves = value.split('::');
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length > 1 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - left.length - right.length;
  if (missing < 0 || (halves.length === 1 && missing !== 0)) return null;
  const groups = [...left, ...Array(missing).fill('0'), ...right].map((part) => parseInt(part || '0', 16));
  return groups.length === 8 && groups.every((part) => Number.isInteger(part) && part >= 0 && part <= 0xffff) ? groups : null;
}

function isUnsafeMetadataHost(host) {
  const normalized = normalizeHost(host);
  if (['metadata', 'metadata.google.internal', 'metadata.google', 'metadata.azure.internal', 'instance-data.ec2.internal'].includes(normalized)) return true;
  if (normalized === 'fd00:ec2::254') return true;
  const v4 = ipv4Parts(normalized);
  if (v4) return (v4[0] === 169 && v4[1] === 254) || normalized === '100.100.100.200';
  const v6 = ipv6Parts(normalized);
  return !!v6 && (v6[0] & 0xffc0) === 0xfe80;
}

function isPrivateOrReservedHost(host) {
  const parts = ipv4Parts(host);
  if (parts) {
    const [a, b, c] = parts;
    return a === 0 || a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127)
      || (a === 169 && b === 254) || (a === 192 && b === 0 && c === 0)
      || (a === 192 && b === 0 && c === 2) || (a === 192 && b === 88 && c === 99)
      || (a === 198 && (b === 18 || b === 19)) || (a === 198 && b === 51 && c === 100)
      || (a === 203 && b === 0 && c === 113) || a >= 224;
  }
  const v6 = ipv6Parts(host);
  if (!v6) return false;
  const allZero = v6.every((part) => part === 0);
  const loopback = v6.slice(0, 7).every((part) => part === 0) && v6[7] === 1;
  if (allZero || loopback) return true;
  // IPv4-mapped and deprecated IPv4-compatible IPv6 literals inherit IPv4 restrictions.
  const mapped = v6.slice(0, 5).every((part) => part === 0) && v6[5] === 0xffff;
  const compatible = v6.slice(0, 6).every((part) => part === 0);
  if (mapped || compatible) {
    const tail = [v6[6] >> 8, v6[6] & 0xff, v6[7] >> 8, v6[7] & 0xff];
    return isPrivateOrReservedHost(tail.join('.'));
  }
  const first = v6[0];
  // Only global-unicast 2000::/3 is accepted for external customer DB literals.
  if ((first & 0xe000) !== 0x2000) return true;
  // Documentation, benchmarking, discard-only and ORCHID special-purpose ranges.
  return (first === 0x2001 && (v6[1] < 0x0200 || v6[1] === 0x0db8 || (v6[1] & 0xfff0) === 0x0010 || (v6[1] & 0xfff0) === 0x0020))
    || (first === 0x0100 && v6[1] === 0);
}

function assertSafeCustomerDatabaseHost(hostname, { dbMode, configuredDatabase, env = process.env } = {}) {
  const host = normalizeHost(hostname);
  if (!host || isUnsafeMetadataHost(host)) {
    const error = new Error('Customer database host resolves to a blocked metadata or link-local destination.');
    error.code = 'CUSTOMER_DATABASE_HOST_BLOCKED';
    throw error;
  }
  const isCustomTarget = dbMode === 'external_cloud' || (dbMode === 'cloud' && configuredDatabase);
  if (!isCustomTarget) return true;

  if (isPrivateOrReservedHost(host) || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    const error = new Error('External customer PostgreSQL targets must use an allowlisted public host.');
    error.code = 'CUSTOMER_DATABASE_HOST_BLOCKED';
    throw error;
  }
  const allowedHosts = String(env.CUSTOMER_DATABASE_ALLOWED_HOSTS || '')
    .split(',').map((value) => normalizeHost(value.trim())).filter(Boolean);
  if (!allowedHosts.includes(host)) {
    const error = new Error('Customer-managed PostgreSQL host is not in CUSTOMER_DATABASE_ALLOWED_HOSTS.');
    error.code = 'CUSTOMER_DATABASE_HOST_NOT_ALLOWLISTED';
    throw error;
  }
  return true;
}

function enforceCustomerDatabaseTls(parsedUrl, { dbMode, configuredDatabase } = {}) {
  const isCustomerCloudTarget = dbMode === 'external_cloud' || (dbMode === 'cloud' && configuredDatabase);
  if (!isCustomerCloudTarget) return;

  // Customer-managed cloud PostgreSQL must verify both the certificate chain
  // and the hostname. Never permit Prisma's invalid-certificate override.
  // Inspect every occurrence: get() would only see the first value and could
  // allow a later duplicate sslaccept parameter to reach Prisma.
  const sslAcceptValues = parsedUrl.searchParams.getAll('sslaccept')
    .map((value) => String(value || '').toLowerCase())
    .filter(Boolean);
  if (sslAcceptValues.some((value) => value !== 'strict')) {
    const error = new Error('Customer-managed cloud PostgreSQL requires strict TLS certificate verification.');
    error.code = 'CUSTOMER_DATABASE_TLS_INSECURE';
    throw error;
  }
  parsedUrl.searchParams.set('sslmode', 'verify-full');
}

function resolveTenantStorageTarget(tenant, {
  cloudDatabaseUrl,
  decryptValue,
  env = process.env,
} = {}) {
  if (!tenant || typeof tenant !== 'object' || !tenant.id) {
    throw new Error('A tenant record with an ID is required.');
  }

  const tier = tenant.storage_tier;
  const status = tenant.storage_status;

  if (tier === STORAGE_TIERS.LEGACY || status === STORAGE_STATUSES.LEGACY || !tier || !status) {
    const error = new Error('Tenant storage is not classified. Complete the audited legacy classification before routing.');
    error.code = 'TENANT_STORAGE_UNCLASSIFIED';
    throw error;
  }
  if (status !== STORAGE_STATUSES.READY) {
    const error = new Error(`Tenant storage is not ready (status: ${status}).`);
    error.code = 'TENANT_STORAGE_NOT_READY';
    throw error;
  }

  const usesConfiguredDatabaseTarget = ['external_cloud', 'local'].includes(tenant.db_mode)
    || (tenant.db_mode === 'cloud' && Boolean(tenant.db_url));
  if (usesConfiguredDatabaseTarget && !customerDatabaseConnectionsEnabled(env)) {
    const error = new Error('Customer-managed PostgreSQL connections are disabled until the deployment outbound network security policy is approved.');
    error.code = 'CUSTOMER_DATABASE_CONNECTIONS_DISABLED';
    throw error;
  }

  let rawUrl;
  let managedRuntimeCredential = false;
  switch (tenant.db_mode) {
    case 'cloud':
      if (tenant.db_url) {
        // Configured cloud URLs are customer-managed storage; retain their
        // separate allowlist/TLS contract and never substitute platform roles.
        rawUrl = decryptConfiguredValue(tenant.db_url, decryptValue);
      } else {
        if (tenant.runtime_role_status !== 'ready') {
          const error = new Error('Managed tenant runtime role is not ready; refusing privileged fallback routing.');
          error.code = 'TENANT_RUNTIME_ROLE_NOT_READY';
          throw error;
        }
        if (!tenant.runtime_db_url_enc || !tenant.runtime_role_name) {
          const error = new Error('Managed tenant runtime-role credentials are incomplete.');
          error.code = 'TENANT_RUNTIME_ROLE_CREDENTIAL_MISSING';
          throw error;
        }
        if (!/^[a-z_][a-z0-9_]{0,62}$/.test(String(tenant.runtime_role_name))) {
          const error = new Error('Managed tenant runtime-role name is invalid.');
          error.code = 'TENANT_RUNTIME_ROLE_NAME_INVALID';
          throw error;
        }
        // The role identity is deterministic from the immutable Central tenant UUID.
        // Matching only the URL username to a mutable Central role-name field is
        // insufficient: a misbound pair could otherwise route one tenant through
        // another tenant's PostgreSQL login.
        const expectedRuntimeRoleName = `hrms_rt_${deriveTenantSchemaName(tenant.id).slice('tenant_'.length)}`;
        if (tenant.runtime_role_name !== expectedRuntimeRoleName) {
          const error = new Error('Managed tenant runtime role does not belong to the immutable tenant identity.');
          error.code = 'TENANT_RUNTIME_ROLE_TENANT_MISMATCH';
          throw error;
        }
        rawUrl = decryptConfiguredValue(tenant.runtime_db_url_enc, decryptValue);
        managedRuntimeCredential = true;
      }
      if (!rawUrl) throw new Error(tenant.db_url
        ? 'Customer-managed cloud PostgreSQL connection is not configured.'
        : 'Managed tenant runtime PostgreSQL connection is not configured.');
      break;
    case 'external_cloud':
      rawUrl = decryptConfiguredValue(tenant.db_url, decryptValue);
      if (!rawUrl) throw new Error('External PostgreSQL connection is not configured for this tenant.');
      break;
    case 'local':
      rawUrl = buildLocalPostgresUrl(tenant, decryptValue);
      break;
    default:
      throw new Error(`Unsupported database mode "${tenant.db_mode}" for classified tenant storage.`);
  }

  const parsed = validatePostgresUrl(rawUrl);
  if (managedRuntimeCredential) {
    let credentialRoleName;
    try {
      credentialRoleName = decodeURIComponent(parsed.username);
    } catch {
      const error = new Error('Managed tenant runtime credential has an invalid username encoding.');
      error.code = 'TENANT_RUNTIME_ROLE_CREDENTIAL_INVALID';
      throw error;
    }
    if (credentialRoleName !== tenant.runtime_role_name) {
      const error = new Error('Managed tenant runtime credential does not match its recorded role identity.');
      error.code = 'TENANT_RUNTIME_ROLE_IDENTITY_MISMATCH';
      throw error;
    }
  }
  assertSafeCustomerDatabaseHost(parsed.hostname, {
    dbMode: tenant.db_mode,
    configuredDatabase: tenant.db_mode === 'external_cloud' || Boolean(tenant.db_url),
    env,
  });
  enforceCustomerDatabaseTls(parsed, {
    dbMode: tenant.db_mode,
    configuredDatabase: tenant.db_mode === 'external_cloud' || Boolean(tenant.db_url),
  });
  let schemaName = null;

  if (tier === STORAGE_TIERS.SHARED || tier === STORAGE_TIERS.DEDICATED_SCHEMA) {
    schemaName = assertSchemaName(tenant.schema_name);
    if (tier === STORAGE_TIERS.SHARED && schemaName !== 'public') {
      throw new Error('Free and Trial storage must use the public schema.');
    }
    if (tier === STORAGE_TIERS.DEDICATED_SCHEMA && schemaName !== deriveTenantSchemaName(tenant.id)) {
      throw new Error('Dedicated schema must match the immutable tenant UUID.');
    }
    parsed.searchParams.set('schema', schemaName);
  } else if (tier === STORAGE_TIERS.DEDICATED_DATABASE) {
    if (tenant.plan !== 'enterprise' && !usesConfiguredDatabaseTarget) {
      throw new Error('Platform-managed dedicated database storage requires an Enterprise plan. Customer-managed PostgreSQL databases are dedicated by design.');
    }
    if (tenant.schema_name) {
      throw new Error('Dedicated database storage must not specify a schema override.');
    }
    parsed.searchParams.delete('schema');
  } else {
    throw new Error(`Unsupported storage tier "${tier}".`);
  }

  return Object.freeze({
    tenantId: tenant.id,
    engine: 'postgresql',
    storageTier: tier,
    storageStatus: status,
    dbMode: tenant.db_mode,
    schemaName,
    databaseUrl: parsed.toString(),
  });
}

module.exports = { resolveTenantStorageTarget, buildLocalPostgresUrl, assertSafeCustomerDatabaseHost };
