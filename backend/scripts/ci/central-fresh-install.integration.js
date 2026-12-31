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
