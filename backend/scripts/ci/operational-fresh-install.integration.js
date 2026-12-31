'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { Client } = require('pg');
const { PrismaClient, Prisma } = require('@prisma/client');
const { assertPrismaCatalogParity } = require('./assert-prisma-catalog-parity');

const databaseUrl = process.env.OPERATIONAL_FRESH_INSTALL_DATABASE_URL;
if (!databaseUrl) throw new Error('OPERATIONAL_FRESH_INSTALL_DATABASE_URL is required.');

async function main() {
  const backendRoot = path.resolve(__dirname, '../..');
  const baselineSql = execFileSync(
    'npx',
    ['prisma', 'migrate', 'diff', '--from-empty', '--to-schema-datamodel', 'prisma/schema.prisma', '--script'],
    { cwd: backendRoot, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }
  );
  if (!baselineSql.trim()) throw new Error('Generated Operational Prisma baseline is empty.');

  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query(baselineSql);

    const manifestPath = path.join(backendRoot, 'db-migrations/operational/manifest.json');
    const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
    for (const migration of manifest.migrations) {
      const migrationPath = path.resolve(backendRoot, 'db-migrations/operational', migration.file);
      const sql = await fs.readFile(migrationPath, 'utf8');
      await client.query(sql);
    }

    const operational = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
    try {
      const models = Prisma.dmmf.datamodel.models;
      for (const model of models) {
        const delegateName = model.name[0].toLowerCase() + model.name.slice(1);
        const delegate = operational[delegateName];
        if (!delegate || typeof delegate.findMany !== 'function') {
          throw new Error(`Operational Prisma delegate is missing for model ${model.name}`);
        }
        const select = Object.fromEntries(
          model.fields
            .filter((field) => field.kind === 'scalar' && field.type !== 'Unsupported')
            .map((field) => [field.name, true])
        );
        await delegate.findMany({ take: 1, select });
      }
    } finally {
      await operational.$disconnect();
    }

    const parity = await assertPrismaCatalogParity(client, Prisma.dmmf.datamodel.models, 'public');
    console.log(`[Operational fresh install] Catalog parity passed: models=${parity.modelCount}, fields=${parity.checkedFields}, relations=${parity.checkedRelations}.`);
    console.log(`[Operational fresh install] Prisma baseline + ${manifest.migrations.length} migrations applied; ${Prisma.dmmf.datamodel.models.length} Prisma models queried successfully.`);
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error('[Operational fresh install] Failed:', error);
  process.exitCode = 1;
});
