'use strict';

const fs = require('node:fs');
const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const { Client } = require('pg');

function readArgs(argv) {
  const args = { apply: false, confirmDatabase: null };
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === '--apply') args.apply = true;
    else if (value === '--confirm-database') args.confirmDatabase = argv[++index] || null;
    else if (value === '--help' || value === '-h') args.help = true;
    else throw new Error('UNKNOWN_ARGUMENT');
  }
  return args;
}

function usage() {
  console.log([
    'Employee photo-consent schema migration',
    '',
    'Preview target (no database connection):',
    '  npm run migrate:employee-photo-consent',
    '',
    'Apply only after backup and tenant-schema review:',
    '  npm run migrate:employee-photo-consent -- --apply --confirm-database <DATABASE_NAME>',
    '',
    'Requires EMPLOYEE_PHOTO_MIGRATION_DIRECT_URL for exactly one tenant operational PostgreSQL database.',
    'Never point this command at CENTRAL_DATABASE_URL.',
  ].join('\n'));
}

async function main() {
  const args = readArgs(process.argv.slice(2));
  if (args.help) return usage();

  const connectionString = process.env.EMPLOYEE_PHOTO_MIGRATION_DIRECT_URL;
  if (!connectionString) throw new Error('EMPLOYEE_PHOTO_MIGRATION_DIRECT_URL_REQUIRED');

  const parsed = new URL(connectionString);
  const databaseName = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
  if (!databaseName) throw new Error('DATABASE_NAME_MISSING_FROM_CONNECTION_URL');

  console.log('[employee-photo-consent-migration] target database:', databaseName);
  if (!args.apply) {
    console.log('[employee-photo-consent-migration] DRY RUN only; no database connection or changes made.');
    console.log('[employee-photo-consent-migration] To apply, pass --apply --confirm-database ' + databaseName);
    return;
  }
  if (args.confirmDatabase !== databaseName) {
    throw new Error('APPLY_REQUIRES_EXACT_DATABASE_NAME_CONFIRMATION');
  }

  const sqlPath = path.resolve(__dirname, '../db-migrations/20261222_employee_photo_consent.sql');
  const sql = await fs.promises.readFile(sqlPath, 'utf8');
  const client = new Client({ connectionString });

  try {
    await client.connect();
    const identity = await client.query('SELECT current_database() AS database_name');
    if (identity.rows[0]?.database_name !== databaseName) {
      throw new Error('CONNECTED_DATABASE_DOES_NOT_MATCH_CONFIRMED_DATABASE');
    }
    await client.query(sql);
    console.log('[employee-photo-consent-migration] SQL migration applied to:', databaseName);
  } finally {
    await client.end().catch(() => {});
  }
}

main().catch((error) => {
  console.error('[employee-photo-consent-migration] blocked:', error.message);
  usage();
  process.exitCode = 1;
});
