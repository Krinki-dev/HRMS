'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { Client } = require('pg');

const ADMIN_URL = process.env.CI_POSTGRES_ADMIN_URL;
const TENANT_ID = '11111111-1111-1111-1111-111111111111';

test('Central tenant migration inventory records reject update and delete in PostgreSQL', {
  skip: !ADMIN_URL && 'CI_POSTGRES_ADMIN_URL not set — disposable PostgreSQL required',
}, async (t) => {
  const databaseUrl = new URL(ADMIN_URL);
  databaseUrl.pathname = '/hrms_central_test';
  const client = new Client({ connectionString: databaseUrl.toString() });
  await client.connect();
  t.after(() => client.end());

  await client.query('BEGIN');
  try {
    const inserted = await client.query(
      `INSERT INTO public.tenant_migration_jobs (
         tenant_id, status, source_schema, destination_schema,
         source_storage_tier, target_storage_tier, inventory
       ) VALUES ($1::uuid, 'inventory_only', 'public', 'tenant_test',
                 'shared', 'dedicated_schema', '{}'::jsonb)
       RETURNING id`,
      [TENANT_ID]
    );
    const id = inserted.rows[0].id;

    const expectImmutableRejection = async (statement) => {
      await client.query('SAVEPOINT immutable_guard');
      await assert.rejects(
        statement(),
        (error) => error.code === 'P0001' && /immutable/.test(error.message)
      );
      await client.query('ROLLBACK TO SAVEPOINT immutable_guard');
    };
    await expectImmutableRejection(() =>
      client.query('UPDATE public.tenant_migration_jobs SET status = $2 WHERE id = $1', [id, 'completed'])
    );
    await expectImmutableRejection(() =>
      client.query('DELETE FROM public.tenant_migration_jobs WHERE id = $1', [id])
    );
  } finally {
    await client.query('ROLLBACK');
  }
});
