'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const backendRoot = path.resolve(__dirname, '..');
const prismaSchema = fs.readFileSync(path.join(backendRoot, 'prisma/central.prisma'), 'utf8');
const freshBootstrap = fs.readFileSync(path.join(backendRoot, 'prisma/central_schema.sql'), 'utf8');
const manifest = JSON.parse(fs.readFileSync(path.join(backendRoot, 'db-migrations/central/manifest.json'), 'utf8'));
const migration = fs.readFileSync(path.join(backendRoot, 'db-migrations/20261229000200_tenant_custom_domain_lifecycle.sql'), 'utf8');

const columns = [
  'custom_domain_dns_status',
  'custom_domain_dns_verified_at',
  'custom_domain_dns_provider',
  'custom_domain_ssl_status',
  'custom_domain_ssl_verified_at',
  'custom_domain_last_checked_at',
];

test('custom-domain lifecycle columns are aligned across Prisma, fresh bootstrap and upgrade migration', () => {
  for (const column of columns) {
    assert.match(prismaSchema, new RegExp('\\b' + column + '\\b'));
    assert.match(freshBootstrap, new RegExp('\\b' + column + '\\b'));
    assert.match(migration, new RegExp('\\b' + column + '\\b'));
  }
});

test('custom-domain lifecycle migration is registered to the actual SQL file and has fail-closed status constraints', () => {
  assert.equal(manifest.target, 'central');
  const entry = manifest.migrations.find((item) => item.name === '20261229000200_tenant_custom_domain_lifecycle.sql');
  assert.ok(entry);
  const resolved = path.resolve(backendRoot, 'db-migrations/central', entry.file);
  assert.equal(resolved, path.join(backendRoot, 'db-migrations/20261229000200_tenant_custom_domain_lifecycle.sql'));
  assert.match(migration, /custom_domain_dns_status IN \\('pending', 'verified', 'failed'\\)/);
  assert.match(migration, /custom_domain_ssl_status IN \\('pending', 'provisioning', 'active', 'failed'\\)/);
});
