'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { Client } = require('pg');

const databaseUrl = process.env.CENTRAL_DATABASE_URL;
if (!databaseUrl) throw new Error('CENTRAL_DATABASE_URL is required for the fresh Central bootstrap test.');

const sqlPath = path.join(__dirname, '..', '..', 'prisma', 'central_schema.sql');
const sql = fs.readFileSync(sqlPath, 'utf8');

(async () => {
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    // Use PostgreSQL's simple-query protocol so the full bootstrap file can
    // contain multiple statements, explicit transactions and PL/pgSQL DO blocks.
    await client.query(sql);
    process.stdout.write('[CI Central bootstrap] Fresh Central schema applied successfully.\n');
  } finally {
    await client.end();
  }
})().catch((error) => {
  console.error('[CI Central bootstrap] Failed:', error);
  process.exitCode = 1;
});
