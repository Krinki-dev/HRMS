'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { Client } = require('pg');

const databaseUrl = process.env.TENANT_MIGRATION_TEST_DATABASE_URL;

test('Central platform audit migration enforces RLS and append-only history on PostgreSQL', {
  skip: !databaseUrl && 'TENANT_MIGRATION_TEST_DATABASE_URL is not configured',
}, async () => {
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    const migration = await fs.readFile(
      path.join(__dirname, '../db-migrations/20261207_platform_admin_audit_logs.sql'),
      'utf8'
    );
    await client.query(migration);
    await client.query(`
      DO $role$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'hrms_platform_audit_test') THEN
          CREATE ROLE hrms_platform_audit_test NOLOGIN;
        END IF;
      END
      $role$;
    `);
    await client.query('GRANT USAGE ON SCHEMA public TO hrms_platform_audit_test');
    await client.query('GRANT SELECT, INSERT, UPDATE, DELETE ON public.platform_admin_audit_logs TO hrms_platform_audit_test');

    const deniedInsert = await client.connect().catch(() => null);
    if (deniedInsert) throw new Error('Unexpected duplicate client connection handle');

    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE hrms_platform_audit_test');
    await client.query("SELECT set_config('jwt.claims.is_platform_admin', 'false', true)");
    await client.query('SAVEPOINT unauthorized_insert');
    await assert.rejects(
      client.query(`
        INSERT INTO public.platform_admin_audit_logs
          (actor_user_id, actor_email, action, target_type)
        VALUES ('11111111-1111-4111-8111-111111111111', 'test@example.test', 'tenant.updated', 'tenant')
      `),
      /row-level security policy/i
    );
    await client.query('ROLLBACK TO SAVEPOINT unauthorized_insert');
    await client.query('ROLLBACK');

    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE hrms_platform_audit_test');
    await client.query("SELECT set_config('jwt.claims.is_platform_admin', 'true', true)");
    const inserted = await client.query(`
      INSERT INTO public.platform_admin_audit_logs
        (actor_user_id, actor_email, action, target_type, metadata)
      VALUES ('11111111-1111-4111-8111-111111111111', 'test@example.test', 'tenant.updated', 'tenant', '{"changedFields":["plan"]}')
      RETURNING id
    `);
    const auditId = inserted.rows[0].id;
    const visible = await client.query(
      'SELECT id FROM public.platform_admin_audit_logs WHERE id = $1::uuid',
      [auditId]
    );
    assert.equal(visible.rowCount, 1);

    await client.query('SAVEPOINT attempted_update');
    await assert.rejects(
      client.query('UPDATE public.platform_admin_audit_logs SET reason = $1 WHERE id = $2::uuid', ['tamper', auditId]),
      /append-only/i
    );
    await client.query('ROLLBACK TO SAVEPOINT attempted_update');

    await client.query('SAVEPOINT attempted_delete');
    await assert.rejects(
      client.query('DELETE FROM public.platform_admin_audit_logs WHERE id = $1::uuid', [auditId]),
      /append-only/i
    );
    await client.query('ROLLBACK TO SAVEPOINT attempted_delete');
    await client.query('COMMIT');
  } finally {
    await client.end();
  }
});
