'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const backendRoot = path.resolve(__dirname, '..');
const packageJson = require(path.join(backendRoot, 'package.json'));
const {
  SUPPORTED_DB_MODES,
  validatePostgresUrl,
} = require('../shared/utils/tenantStorageConfig');

function readDatasourceProvider(schemaFile) {
  const source = fs.readFileSync(path.join(backendRoot, 'prisma', schemaFile), 'utf8');
  const datasource = source.match(/datasource\s+db\s*\{([\s\S]*?)\}/);
  assert.ok(datasource, `Datasource block missing in ${schemaFile}`);
  const provider = datasource[1].match(/provider\s*=\s*"([^"]+)"/);
  assert.ok(provider, `Datasource provider missing in ${schemaFile}`);
  return provider[1];
}

test('Central and Operational Prisma datasources remain PostgreSQL-only', () => {
  assert.equal(readDatasourceProvider('schema.prisma'), 'postgresql');
  assert.equal(readDatasourceProvider('central.prisma'), 'postgresql');
});

test('backend does not add direct drivers for unsupported database engines', () => {
  const dependencies = {
    ...packageJson.dependencies,
    ...packageJson.devDependencies,
  };
  const unsupportedDrivers = [
    'mysql',
    'mysql2',
    'mssql',
    'tedious',
    'sqlite3',
    'better-sqlite3',
    '@prisma/adapter-mysql',
    '@prisma/adapter-sqlite',
    '@prisma/adapter-mssql',
  ];
  for (const driver of unsupportedDrivers) {
    assert.equal(
      Object.hasOwn(dependencies, driver),
      false,
      `Unsupported database driver must not be installed: ${driver}`
    );
  }
});

test('new tenant storage modes describe PostgreSQL deployment topology, not engine choice', () => {
  assert.deepEqual([...SUPPORTED_DB_MODES].sort(), ['cloud', 'external_cloud', 'local']);
  assert.equal(validatePostgresUrl('postgresql://hrms:secret@localhost:5432/hrms').protocol, 'postgresql:');
  for (const url of [
    'mysql://localhost/hrms',
    'mssql://localhost/hrms',
    'sqlite://localhost/hrms.db',
  ]) {
    assert.throws(() => validatePostgresUrl(url), /Only PostgreSQL/);
  }
});
