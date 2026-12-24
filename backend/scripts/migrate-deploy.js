'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

function validatePostgresMigrationDirectory(migrationRoot) {
  const lockPath = path.join(migrationRoot, 'migration_lock.toml');
  if (!fs.existsSync(lockPath)) {
    return { ok: false, reason: 'Canonical PostgreSQL migration_lock.toml is missing.' };
  }

  const lock = fs.readFileSync(lockPath, 'utf8');
  const providerDeclarations = lock
    .split(/\r?\n/)
    .filter((line) => /^\s*provider\s*=/.test(line));

  if (
    providerDeclarations.length !== 1 ||
    !/^\s*provider\s*=\s*"postgresql"\s*(?:#.*)?$/.test(providerDeclarations[0] || '')
  ) {
    return { ok: false, reason: 'Migration lock must declare exactly one PostgreSQL provider.' };
  }

  const entries = fs.readdirSync(migrationRoot, { withFileTypes: true });
  const migrationDirectories = entries.filter((entry) => entry.isDirectory());
  const migrationFiles = [];
  for (const entry of migrationDirectories) {
    const file = path.join(migrationRoot, entry.name, 'migration.sql');
    if (!fs.existsSync(file)) {
      return { ok: false, reason: 'Prisma migration directory is missing migration.sql: ' + entry.name };
    }
    if (!/^\d{14}_[a-z0-9_]+$/.test(entry.name)) {
      return { ok: false, reason: 'Invalid Prisma migration directory name: ' + entry.name };
    }
    migrationFiles.push(file);
  }

  if (migrationFiles.length === 0) {
    return { ok: false, reason: 'No canonical migration.sql exists; refusing to report a successful no-op deploy.' };
  }

  for (const file of migrationFiles) {
    const sql = fs.readFileSync(file, 'utf8');
    if (!sql.trim()) {
      return { ok: false, reason: 'Empty PostgreSQL migration is not allowed: ' + path.basename(path.dirname(file)) };
    }
    if (/\bBEGIN\s+TRY\b|\bEND\s+TRY\b|\bNVARCHAR\b|\bDATETIME2\b|\[dbo\]/i.test(sql)) {
      return { ok: false, reason: 'SQL Server syntax detected in a PostgreSQL migration: ' + path.basename(path.dirname(file)) };
    }
  }

  return { ok: true, migrationCount: migrationFiles.length };
}

if (require.main === module) {
  const migrationRoot = path.resolve(__dirname, '../prisma/migrations');
  const validation = validatePostgresMigrationDirectory(migrationRoot);
  if (!validation.ok) {
    console.error('[migrate] BLOCKED: ' + validation.reason);
    process.exitCode = 1;
  } else {
    console.log('[migrate] Validated ' + validation.migrationCount + ' PostgreSQL migration(s).');
    const result = spawnSync('npx', ['prisma', 'migrate', 'deploy', '--schema=prisma/schema.prisma'], {
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });
    if (result.error) {
      console.error('[migrate] Failed to start Prisma CLI:', result.error.message);
      process.exitCode = 1;
    } else {
      process.exitCode = result.status === null ? 1 : result.status;
    }
  }
}

module.exports = { validatePostgresMigrationDirectory };
