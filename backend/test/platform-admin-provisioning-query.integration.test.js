'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { Client } = require('pg');
const { randomUUID } = require('node:crypto');
const { buildProvisioningQueueQuery } = require('../modules/platform/adminProvisioningQuery');

const databaseUrl = process.env.TENANT_MIGRATION_TEST_DATABASE_URL;

test('provisioning queue query returns only failed and expired inactive tenant rows', {
  skip: !databaseUrl && 'TENANT_MIGRATION_TEST_DATABASE_URL is not configured',
}, async () => {
  const client = new Client({ connectionString: databaseUrl });
  const failedId = randomUUID();
  const expiredId = randomUUID();
  const activeId = randomUUID();
  const readyId = randomUUID();

  await client.connect();
  try {
    await client.query(`
      CREATE TEMP TABLE tenants (
        id UUID PRIMARY KEY,
        name TEXT NOT NULL,
        subdomain TEXT NOT NULL,
        admin_email TEXT,
        storage_status TEXT NOT NULL,
        storage_error_code TEXT,
        storage_lease_token UUID,
        storage_lease_expires_at TIMESTAMPTZ,
        provisioning_attempts INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL,
        deleted_at TIMESTAMPTZ,
        is_active BOOLEAN NOT NULL DEFAULT false
      ) ON COMMIT PRESERVE ROWS
    `);

    await client.query(`
      INSERT INTO tenants
        (id, name, subdomain, admin_email, storage_status, storage_error_code,
         storage_lease_token, storage_lease_expires_at, provisioning_attempts, created_at, updated_at, is_active)
      VALUES
        ($1, 'Failed Co', 'failed-co', 'failed@example.test', 'failed', 'SEED_FAILED', NULL, NOW() - INTERVAL '1 day', 2, NOW() - INTERVAL '4 days', NOW() - INTERVAL '1 hour', false),
        ($2, 'Expired Co', 'expired-co', 'expired@example.test', 'provisioning', NULL, gen_random_uuid(), NOW() - INTERVAL '1 hour', 1, NOW() - INTERVAL '3 days', NOW() - INTERVAL '2 hours', false),
        ($3, 'Active Co', 'active-co', 'active@example.test', 'failed', 'STALE', NULL, NOW() - INTERVAL '1 day', 2, NOW() - INTERVAL '2 days', NOW() - INTERVAL '1 hour', true),
        ($4, 'Ready Co', 'ready-co', 'ready@example.test', 'ready', NULL, NULL, NULL, 1, NOW() - INTERVAL '1 day', NOW(), false)
    `, [failedId, expiredId, activeId, readyId]);

    const allQuery = buildProvisioningQueueQuery({ limit: 10 });
    const all = await client.query(allQuery.sql, allQuery.params);
    assert.deepEqual(all.rows.map((row) => row.id), [failedId, expiredId]);
    assert.deepEqual(all.rows.map((row) => row.recovery_state), ['failed', 'lease_expired']);

    const failedQuery = buildProvisioningQueueQuery({ status: 'failed' });
    const failed = await client.query(failedQuery.sql, failedQuery.params);
    assert.deepEqual(failed.rows.map((row) => row.id), [failedId]);

    const expiredQuery = buildProvisioningQueueQuery({ status: 'expired' });
    const expired = await client.query(expiredQuery.sql, expiredQuery.params);
    assert.deepEqual(expired.rows.map((row) => row.id), [expiredId]);

    const cursorQuery = buildProvisioningQueueQuery({ limit: 1 });
    const firstPage = await client.query(cursorQuery.sql, cursorQuery.params);
    assert.equal(firstPage.rows.length, 2, 'query fetches one extra row to detect the next page');
    const nextPageQuery = buildProvisioningQueueQuery({ limit: 1, cursor: firstPage.rows[0].id });
    const nextPage = await client.query(nextPageQuery.sql, nextPageQuery.params);
    assert.deepEqual(nextPage.rows.map((row) => row.id), [expiredId]);
  } finally {
    await client.end();
  }
});
