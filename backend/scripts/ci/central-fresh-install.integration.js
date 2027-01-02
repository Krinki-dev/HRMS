'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { Client } = require('pg');
const { PrismaClient, Prisma } = require('../../shared/generated/central-client');
const { assertPrismaCatalogParity } = require('./assert-prisma-catalog-parity');

const databaseUrl = process.env.CENTRAL_FRESH_INSTALL_DATABASE_URL;
if (!databaseUrl) throw new Error('CENTRAL_FRESH_INSTALL_DATABASE_URL is required.');

async function main() {
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    const bootstrapPath = path.join(__dirname, '../../prisma/central_schema.sql');
    const bootstrapSql = await fs.readFile(bootstrapPath, 'utf8');
    await client.query(bootstrapSql);

    const manifestPath = path.join(__dirname, '../../db-migrations/central/manifest.json');
    const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
    for (const migration of manifest.migrations) {
      const migrationPath = path.resolve(__dirname, '../../db-migrations/central', migration.file);
      const sql = await fs.readFile(migrationPath, 'utf8');
      await client.query(sql);
    }

    const central = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
    try {
      const models = Prisma.dmmf.datamodel.models;
      for (const model of models) {
        const delegateName = model.name[0].toLowerCase() + model.name.slice(1);
        const delegate = central[delegateName];
        if (!delegate || typeof delegate.findMany !== 'function') {
          throw new Error(`Central Prisma delegate is missing for model ${model.name}`);
        }
        const select = Object.fromEntries(
          model.fields
            .filter((field) => field.kind === 'scalar' && field.type !== 'Unsupported')
            .map((field) => [field.name, true])
        );
        await delegate.findMany({ take: 1, select });
      }
    } finally {
      await central.$disconnect();
    }

    const parity = await assertPrismaCatalogParity(client, Prisma.dmmf.datamodel.models, 'public');
    console.log(`[Central fresh install] Catalog parity passed: models=${parity.modelCount}, fields=${parity.checkedFields}, relations=${parity.checkedRelations}.`);

    const sqlOnly = await client.query(`
      SELECT to_regclass('public.platform_admin_bootstrap_tokens') AS table_name
    `);
    if (!sqlOnly.rows[0]?.table_name) {
      throw new Error('SQL-owned platform_admin_bootstrap_tokens table is missing after fresh install.');
    }

    // Recreate the pre-identity upgrade state on this disposable database.
    // The original baseline may not yet contain operational_company_id, while
    // the following migration adds it before the recovery-token table requires it.
    await client.query(`
      DROP TABLE IF EXISTS public.platform_admin_bootstrap_tokens;
      DROP TRIGGER IF EXISTS tenants_operational_company_id_immutable ON public.tenants;
      DROP INDEX IF EXISTS public.uq_tenants_operational_company_id;
      ALTER TABLE public.tenants DROP COLUMN IF EXISTS operational_company_id;
    `);

    const dependencyNames = [
      '20261208000000_tenant_operational_company_id_prerequisite.sql',
      '20261208000100_platform_admin_bootstrap_tokens.sql',
      '20261208000200_tenant_operational_company_identity.sql',
      '20261208000300_platform_admin_bootstrap_tokens_rls.sql',
    ];
    const dependencyMigrations = dependencyNames.map((name) => {
      const entry = manifest.migrations.find((migration) => migration.name === name);
      if (!entry) throw new Error(`Central migration manifest is missing dependency test entry ${name}`);
      return entry;
    });
    for (const migration of dependencyMigrations) {
      const migrationPath = path.resolve(__dirname, '../../db-migrations/central', migration.file);
      await client.query(await fs.readFile(migrationPath, 'utf8'));
    }
    for (const migration of dependencyMigrations) {
      const migrationPath = path.resolve(__dirname, '../../db-migrations/central', migration.file);
      await client.query(await fs.readFile(migrationPath, 'utf8'));
    }

    const dependencyState = await client.query(`
      SELECT
        EXISTS (
          SELECT 1 FROM information_schema.columns
           WHERE table_schema = 'public' AND table_name = 'tenants'
             AND column_name = 'operational_company_id' AND udt_name = 'uuid'
        ) AS has_company_identity,
        to_regclass('public.platform_admin_bootstrap_tokens') IS NOT NULL AS has_bootstrap_tokens,
        to_regclass('public.uq_tenants_operational_company_id') IS NOT NULL AS has_company_identity_unique_index,
        EXISTS (
          SELECT 1 FROM pg_trigger
           WHERE tgrelid = 'public.tenants'::regclass
             AND tgname = 'tenants_operational_company_id_immutable'
             AND NOT tgisinternal
        ) AS has_company_identity_immutable_trigger,
        (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.platform_admin_bootstrap_tokens'::regclass) AS bootstrap_tokens_rls_enabled,
        EXISTS (
          SELECT 1 FROM pg_policy
           WHERE polrelid = 'public.platform_admin_bootstrap_tokens'::regclass
             AND polname = 'platform_admin_bootstrap_tokens_platform_admin'
        ) AS has_bootstrap_tokens_platform_admin_policy
    `);
    const dependency = dependencyState.rows[0];
    if (!dependency?.has_company_identity || !dependency?.has_bootstrap_tokens
        || !dependency?.has_company_identity_unique_index || !dependency?.has_company_identity_immutable_trigger
        || !dependency?.bootstrap_tokens_rls_enabled || !dependency?.has_bootstrap_tokens_platform_admin_policy) {
      throw new Error('Central pre-identity upgrade dependency integration failed.');
    }

    const tokenColumns = await client.query(`
      SELECT column_name, data_type, is_nullable, character_maximum_length
        FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'platform_admin_bootstrap_tokens'
    `);
    const tokenColumnByName = new Map(tokenColumns.rows.map((column) => [column.column_name, column]));
    for (const [name, dataType, nullable, length] of [
      ['tenant_id', 'uuid', 'NO', null],
      ['operational_company_id', 'uuid', 'NO', null],
      ['user_id', 'uuid', 'NO', null],
      ['token_hash', 'character', 'NO', 64],
      ['expires_at', 'timestamp with time zone', 'NO', null],
      ['consumed_at', 'timestamp with time zone', 'YES', null],
    ]) {
      const column = tokenColumnByName.get(name);
      if (!column || column.data_type !== dataType || column.is_nullable !== nullable
          || (length !== null && column.character_maximum_length !== length)) {
        throw new Error(`SQL-owned bootstrap-token column contract mismatch: ${name}`);
      }
    }
    const tokenIndexes = await client.query(`
      SELECT indexdef FROM pg_indexes
       WHERE schemaname = 'public'
         AND indexname = 'uq_platform_admin_bootstrap_tokens_one_pending_per_tenant'
    `);
    if (tokenIndexes.rowCount !== 1 || !/WHERE \(consumed_at IS NULL\)/i.test(tokenIndexes.rows[0].indexdef)) {
      throw new Error('SQL-owned bootstrap-token one-pending-per-tenant index is missing or malformed.');
    }

    const migrationCount = manifest.migrations.length;
    console.log(`[Central fresh install] bootstrap + ${migrationCount} migrations applied; ${Prisma.dmmf.datamodel.models.length} Prisma models queried successfully.`);
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error('[Central fresh install] Failed:', error);
  process.exitCode = 1;
});
