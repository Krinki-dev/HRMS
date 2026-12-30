'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { validatePostgresMigrationDirectory } = require('../scripts/migrate-deploy');

function withTempDir(run) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hrms-migrate-'));
  try { run(root); } finally { fs.rmSync(root, { recursive: true, force: true }); }
}

test('migration deploy guard blocks a missing canonical migration directory', () => {
  withTempDir((root) => {
    const result = validatePostgresMigrationDirectory(root);
    assert.equal(result.ok, false);
    assert.match(result.reason, /migration_lock\.toml is missing/);
  });
});

test('migration deploy guard blocks a non-PostgreSQL provider', () => {
  withTempDir((root) => {
    fs.writeFileSync(path.join(root, 'migration_lock.toml'), 'provider = "mssql"\n');
    const result = validatePostgresMigrationDirectory(root);
    assert.equal(result.ok, false);
    assert.match(result.reason, /exactly one PostgreSQL provider/);
  });
});

test('migration deploy guard blocks an empty migration history', () => {
  withTempDir((root) => {
    fs.writeFileSync(path.join(root, 'migration_lock.toml'), 'provider = "postgresql"\n');
    const result = validatePostgresMigrationDirectory(root);
    assert.equal(result.ok, false);
    assert.match(result.reason, /No canonical migration\.sql/);
  });
});

test('migration deploy guard accepts a non-empty PostgreSQL migration history', () => {
  withTempDir((root) => {
    fs.writeFileSync(path.join(root, 'migration_lock.toml'), 'provider = "postgresql"\n');
    const migrationDir = path.join(root, '20261207000000_baseline');
    fs.mkdirSync(migrationDir);
    fs.writeFileSync(path.join(migrationDir, 'migration.sql'), 'CREATE TABLE example (id UUID PRIMARY KEY);\n');
    const result = validatePostgresMigrationDirectory(root);
    assert.deepEqual(result, { ok: true, migrationCount: 1 });
  });
});

test('migration deploy guard rejects SQL Server syntax in PostgreSQL history', () => {
  withTempDir((root) => {
    fs.writeFileSync(path.join(root, 'migration_lock.toml'), 'provider = "postgresql"\n');
    const migrationDir = path.join(root, '20261207000000_bad');
    fs.mkdirSync(migrationDir);
    fs.writeFileSync(path.join(migrationDir, 'migration.sql'), 'CREATE TABLE [dbo].[example] ([id] NVARCHAR(100));\n');
    const result = validatePostgresMigrationDirectory(root);
    assert.equal(result.ok, false);
    assert.match(result.reason, /SQL Server syntax detected/);
  });
});

test('migration deploy guard rejects duplicate or conflicting provider declarations', () => {
  withTempDir((root) => {
    fs.writeFileSync(
      path.join(root, 'migration_lock.toml'),
      'provider = "postgresql"\nprovider = "mssql"\n'
    );
    const result = validatePostgresMigrationDirectory(root);
    assert.equal(result.ok, false);
    assert.match(result.reason, /exactly one PostgreSQL provider/);
  });
});

test('migration deploy guard rejects malformed PostgreSQL provider declarations', () => {
  withTempDir((root) => {
    fs.writeFileSync(path.join(root, 'migration_lock.toml'), 'provider = postgresql\n');
    const result = validatePostgresMigrationDirectory(root);
    assert.equal(result.ok, false);
    assert.match(result.reason, /exactly one PostgreSQL provider/);
  });
});

test('migration deploy guard rejects noncanonical timestamped migration directories', () => {
  withTempDir((root) => {
    fs.writeFileSync(path.join(root, 'migration_lock.toml'), 'provider = "postgresql"\n');
    const migrationDir = path.join(root, 'migrations     11223');
    fs.mkdirSync(migrationDir);
    fs.writeFileSync(path.join(migrationDir, 'migration.sql'), 'CREATE TABLE example (id UUID PRIMARY KEY);\n');
    const result = validatePostgresMigrationDirectory(root);
    assert.equal(result.ok, false);
    assert.match(result.reason, /Invalid Prisma migration directory name/);
  });
});

test('migration deploy guard rejects empty canonical migration SQL', () => {
  withTempDir((root) => {
    fs.writeFileSync(path.join(root, 'migration_lock.toml'), 'provider = "postgresql"\n');
    const migrationDir = path.join(root, '20261207000000_empty');
    fs.mkdirSync(migrationDir);
    fs.writeFileSync(path.join(migrationDir, 'migration.sql'), '   \n');
    const result = validatePostgresMigrationDirectory(root);
    assert.equal(result.ok, false);
    assert.match(result.reason, /Empty PostgreSQL migration is not allowed/);
  });
});

test('migration deploy guard rejects an incomplete migration directory', () => {
  withTempDir((root) => {
    fs.writeFileSync(path.join(root, 'migration_lock.toml'), 'provider = "postgresql"\n');
    fs.mkdirSync(path.join(root, '20261207000000_missing_sql'));
    const result = validatePostgresMigrationDirectory(root);
    assert.equal(result.ok, false);
    assert.match(result.reason, /missing migration.sql/);
  });
});
