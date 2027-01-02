'use strict';

const fs = require('node:fs');
const path = require('node:path');

function validateManifestDirectory(directory, expectedTarget) {
  if (!fs.existsSync(directory) || !fs.statSync(directory).isDirectory()) {
    throw new Error('MIGRATION_DIRECTORY_MISSING:' + expectedTarget);
  }
  const rootDirectory = path.resolve(directory, '..');
  const manifestPath = path.join(directory, 'manifest.json');
  let entries;
  if (fs.existsSync(manifestPath)) {
    let manifest;
    try { manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')); }
    catch { throw new Error('INVALID_MIGRATION_MANIFEST_JSON:' + expectedTarget); }
    if (!manifest || !Array.isArray(manifest.migrations)) throw new Error('INVALID_MIGRATION_MANIFEST:' + expectedTarget);
    if (manifest.target !== expectedTarget) throw new Error('MIGRATION_MANIFEST_TARGET_MISMATCH:' + expectedTarget);
    entries = manifest.migrations;
  } else {
    entries = fs.readdirSync(directory).filter((name) => name.endsWith('.sql')).sort()
      .map((name) => ({ name, file: name }));
  }
  if (!entries.length) throw new Error('NO_VERSIONED_MIGRATIONS:' + expectedTarget);

  const seen = new Set();
  const seenFiles = new Set();
  let previous = null;
  for (const entry of entries) {
    const name = entry?.name;
    const relativeFile = entry?.file;
    if (typeof name !== 'string' || !/^\d{14}_[a-z0-9_]+\.sql$/.test(name)) {
      throw new Error('INVALID_MIGRATION_FILENAME:' + expectedTarget);
    }
    if (seen.has(name) || (previous && previous >= name)) throw new Error('MIGRATION_MANIFEST_ORDER_INVALID:' + name);
    seen.add(name);
    previous = name;
    if (typeof relativeFile !== 'string' || !relativeFile || path.isAbsolute(relativeFile)) {
      throw new Error('INVALID_MIGRATION_PATH:' + name);
    }
    const filePath = path.resolve(directory, relativeFile);
    const normalizedRelativeFile = path.relative(rootDirectory, filePath);
    if (seenFiles.has(normalizedRelativeFile)) throw new Error('DUPLICATE_MIGRATION_FILE:' + relativeFile);
    seenFiles.add(normalizedRelativeFile);
    const relativeToRoot = path.relative(rootDirectory, filePath);
    if (relativeToRoot.startsWith('..') || path.isAbsolute(relativeToRoot) || path.extname(filePath) !== '.sql') {
      throw new Error('MIGRATION_PATH_OUTSIDE_ROOT:' + name);
    }
    const realRoot = fs.realpathSync(rootDirectory);
    const realFile = fs.realpathSync(filePath);
    const realRelative = path.relative(realRoot, realFile);
    if (realRelative.startsWith('..') || path.isAbsolute(realRelative) || !fs.statSync(realFile).isFile()) {
      throw new Error('MIGRATION_FILE_OUTSIDE_ROOT:' + name);
    }
    const sql = fs.readFileSync(realFile, 'utf8')
      .replace(/--[^\r\n]*/g, '')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .trim();
    if (!sql) throw new Error('EMPTY_MIGRATION:' + name);
  }
  return entries.length;
}

function validateReleaseMigrationEnvironment(env = process.env) {
  const hasValue = (...keys) => keys.some((key) => typeof env[key] === 'string' && env[key].trim());
  if (env.NODE_ENV === 'production') {
    if (!hasValue('CENTRAL_DATABASE_DIRECT_URL', 'CENTRAL_DIRECT_URL')) {
      throw new Error('CENTRAL_MIGRATION_DIRECT_URL_REQUIRED');
    }
    if (!hasValue('OPERATIONAL_DIRECT_URL')) throw new Error('OPERATIONAL_MIGRATION_DIRECT_URL_REQUIRED');
    if (!hasValue('OPERATIONAL_MIGRATION_SCHEMA')) throw new Error('OPERATIONAL_MIGRATION_SCHEMA_REQUIRED');
    const assertSameDatabase = (directValue, runtimeValue, code) => {
      if (!hasValue(runtimeValue)) return;
      let direct;
      let runtime;
      try { direct = new URL(env[directValue]); runtime = new URL(env[runtimeValue]); }
      catch { throw new Error(code); }
      if (direct.pathname !== runtime.pathname) throw new Error(code);
    };
    const centralDirectKey = hasValue('CENTRAL_DATABASE_DIRECT_URL') ? 'CENTRAL_DATABASE_DIRECT_URL' : 'CENTRAL_DIRECT_URL';
    assertSameDatabase(centralDirectKey, 'CENTRAL_DATABASE_URL', 'CENTRAL_MIGRATION_DIRECT_URL_DATABASE_MISMATCH');
    assertSameDatabase('OPERATIONAL_DIRECT_URL', 'CLOUD_TENANT_DATABASE_URL', 'OPERATIONAL_DIRECT_URL_DATABASE_MISMATCH');
  }
  return true;
}

function validateReleaseMigrationManifests(root = path.resolve(__dirname, '../db-migrations')) {
  // This preflight intentionally imports no migration runner, Prisma client or
  // database driver: both release manifests and every SQL file are checked
  // before any database connection can be constructed.
  const centralCount = validateManifestDirectory(path.join(root, 'central'), 'central');
  const operationalCount = validateManifestDirectory(path.join(root, 'operational'), 'operational');
  return { centralCount, operationalCount };
}

if (require.main === module) {
  try {
    validateReleaseMigrationEnvironment();
    const result = validateReleaseMigrationManifests();
    console.log('[Migration] Release manifest preflight passed: central=' + result.centralCount + ', operational=' + result.operationalCount);
  } catch (error) {
    console.error('[Migration] RELEASE PREFLIGHT BLOCKED: ' + error.message);
    process.exitCode = 1;
  }
}

module.exports = { validateManifestDirectory, validateReleaseMigrationEnvironment, validateReleaseMigrationManifests };
