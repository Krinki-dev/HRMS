'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { Client } = require('pg');

const databaseUrl = process.env.CENTRAL_DATABASE_URL;
const enabled = process.env.RUN_CENTRAL_RETENTION_SCHEMA_INTEGRATION === 'true';

test('Central backup-retention migration adds SQL-owned constraints and RLS to Prisma-created tables', {
  skip: !databaseUrl || !enabled,
}, async () => {
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    const migration = await fs.readFile(
      path.join(__dirname, '../db-migrations/central/20261229000100_backup_retention_policy.sql'),
      'utf8'
    );

    // The workflow first creates these tables from central.prisma. This test
    // verifies that the SQL migration still adds its non-Prisma checks and RLS.
    await client.query(migration);
    await client.query(migration);

    const constraints = await client.query(`
      SELECT conname
      FROM pg_constraint
      WHERE conrelid IN (
        'public.backup_retention_holds'::regclass,
        'public.backup_retention_archive_evidence'::regclass
      )
    `);
    const names = new Set(constraints.rows.map((row) => row.conname));
    for (const name of [
      'backup_retention_holds_reason_check',
      'backup_retention_holds_release_fields_check',
      'backup_retention_holds_tenant_fk',
      'backup_retention_archive_year_check',
      'backup_retention_archive_provider_check',
      'backup_retention_archive_sha_check',
      'backup_retention_archive_unique',
      'backup_retention_archive_tenant_fk',
    ]) {
      assert.ok(names.has(name), `missing Central retention constraint: ${name}`);
    }

    const columnTypes = await client.query(`
      SELECT table_name, column_name, data_type, character_maximum_length
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND (
          (table_name = 'backup_retention_holds' AND column_name IN ('placed_by', 'released_by'))
          OR
          (table_name = 'backup_retention_archive_evidence' AND column_name IN ('provider', 'sha256'))
        )
    `);
    const typeByColumn = new Map(columnTypes.rows.map((row) => [`${row.table_name}.${row.column_name}`, row]));
    for (const [key, dataType, length] of [
      ['backup_retention_holds.placed_by', 'character varying', 256],
      ['backup_retention_holds.released_by', 'character varying', 256],
      ['backup_retention_archive_evidence.provider', 'character varying', 16],
      ['backup_retention_archive_evidence.sha256', 'character', 64],
    ]) {
      const column = typeByColumn.get(key);
      assert.ok(column, `missing Central retention column: ${key}`);
      assert.equal(column.data_type, dataType, `wrong SQL type for ${key}`);
      assert.equal(column.character_maximum_length, length, `wrong SQL length for ${key}`);
    }

    const rls = await client.query(`
      SELECT c.relname, c.relrowsecurity, p.policyname
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      LEFT JOIN pg_policies p ON p.schemaname = n.nspname AND p.tablename = c.relname
      WHERE n.nspname = 'public'
        AND c.relname IN ('backup_retention_holds', 'backup_retention_archive_evidence')
    `);
    assert.ok(rls.rows.length > 0);
    for (const table of ['backup_retention_holds', 'backup_retention_archive_evidence']) {
      const rows = rls.rows.filter((row) => row.relname === table);
      assert.ok(rows.length > 0, `missing RLS catalog row for ${table}`);
      assert.equal(rows[0].relrowsecurity, true, `RLS must be enabled for ${table}`);
      assert.ok(rows[0].policyname, `RLS policy must exist for ${table}`);
    }

    const activeIndex = await client.query(`
      SELECT indexdef
      FROM pg_indexes
      WHERE schemaname = 'public' AND indexname = 'idx_backup_retention_holds_active'
    `);
    assert.equal(activeIndex.rowCount, 1);
    assert.match(activeIndex.rows[0].indexdef, /WHERE \(released_at IS NULL\)/i);
  } finally {
    await client.end();
  }
});
