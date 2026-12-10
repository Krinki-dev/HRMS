'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');

const databaseUrl = process.env.AUTH_TEST_CENTRAL_DATABASE_URL || process.env.CENTRAL_DATABASE_URL;

test('Central operational company identity is unique and immutable after assignment', {
  skip: !databaseUrl,
}, async () => {
  const client = new Client({ connectionString: databaseUrl });
  const tenantId = randomUUID();
  const duplicateTenantId = randomUUID();
  const operationalCompanyId = randomUUID();
  const replacementCompanyId = randomUUID();
  const suffix = randomUUID().replace(/-/g, '').slice(0, 18);

  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      'INSERT INTO public.tenants (id, name, subdomain, operational_company_id) VALUES ($1::uuid, $2, $3, $4::uuid)',
      [tenantId, 'Identity mapping integration tenant', `identity-${suffix}`, operationalCompanyId]
    );

    await client.query('SAVEPOINT duplicate_identity');
    await assert.rejects(
      client.query(
        'INSERT INTO public.tenants (id, name, subdomain, operational_company_id) VALUES ($1::uuid, $2, $3, $4::uuid)',
        [duplicateTenantId, 'Duplicate identity integration tenant', `identity2-${suffix}`, operationalCompanyId]
      ),
      (error) => error.code === '23505'
    );
    await client.query('ROLLBACK TO SAVEPOINT duplicate_identity');

    await client.query('SAVEPOINT immutable_identity');
    await assert.rejects(
      client.query(
        'UPDATE public.tenants SET operational_company_id = $2::uuid WHERE id = $1::uuid',
        [tenantId, replacementCompanyId]
      ),
      (error) => error.code === 'P0001' && /immutable once assigned/.test(error.message)
    );
    await client.query('ROLLBACK TO SAVEPOINT immutable_identity');

    const unchanged = await client.query(
      'SELECT operational_company_id FROM public.tenants WHERE id = $1::uuid',
      [tenantId]
    );
    assert.equal(unchanged.rows[0].operational_company_id, operationalCompanyId);
  } finally {
    await client.query('ROLLBACK').catch(() => {});
    await client.end();
  }
});
