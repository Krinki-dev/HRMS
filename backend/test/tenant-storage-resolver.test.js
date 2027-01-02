'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {STORAGE_TIERS,STORAGE_STATUSES,buildStorageDescriptor}=require('../shared/utils/tenantStorageConfig');
const {resolveTenantStorageTarget: resolveTenantStorageTargetRaw,buildLocalPostgresUrl}=require('../shared/utils/tenantStorageResolver');

const tenantId='2c6b9b7a-8d52-4b2f-9d47-8c1e6b8b1a10';
const cloudUrl='postgresql://hrms:secret@db.example.test:5432/hrms';
const runtimeRoleName='hrms_rt_2c6b9b7a8d524b2f9d478c1e6b8b1a10';
const runtimeUrl='postgresql://' + runtimeRoleName + ':runtime-secret@db.example.test:5432/hrms';
const decryptValue=(value)=>value.replace('enc:','');
const resolveTenantStorageTarget=(value,options={})=>resolveTenantStorageTargetRaw(value,{decryptValue,...options});

function tenant(overrides={}) {
  return {
    id:tenantId,
    plan:'pro',
    db_mode:'cloud',
    db_url:null,
    runtime_db_url_enc:'enc:' + runtimeUrl,
    runtime_role_name:runtimeRoleName,
    runtime_role_status:'ready',
    schema_name:'tenant_2c6b9b7a8d524b2f9d478c1e6b8b1a10',
    storage_tier:STORAGE_TIERS.DEDICATED_SCHEMA,
    storage_status:STORAGE_STATUSES.READY,
    ...overrides,
  };
}


test('customer-managed cloud PostgreSQL always uses strict TLS verification', () => {
  const env = { CUSTOMER_DATABASE_CONNECTIONS_ENABLED: 'true', CUSTOMER_DATABASE_ALLOWED_HOSTS: 'db.client.test' };
  const external = resolveTenantStorageTarget(tenant({
    db_mode: 'external_cloud',
    db_url: 'enc:postgresql://client:pw@db.client.test:5432/hrms?sslmode=disable',
    storage_tier: STORAGE_TIERS.DEDICATED_DATABASE,
    schema_name: null,
  }), { decryptValue, env });
  assert.equal(new URL(external.databaseUrl).searchParams.get('sslmode'), 'verify-full');

  const configuredCloud = resolveTenantStorageTarget(tenant({
    db_mode: 'cloud',
    db_url: 'enc:postgresql://client:pw@db.client.test:5432/hrms?sslmode=require',
    storage_tier: STORAGE_TIERS.DEDICATED_DATABASE,
    schema_name: null,
  }), { decryptValue, env, cloudDatabaseUrl: cloudUrl });
  assert.equal(new URL(configuredCloud.databaseUrl).searchParams.get('sslmode'), 'verify-full');
});

test('customer-managed cloud PostgreSQL rejects Prisma invalid-certificate overrides', () => {
  const env = { CUSTOMER_DATABASE_CONNECTIONS_ENABLED: 'true', CUSTOMER_DATABASE_ALLOWED_HOSTS: 'db.client.test' };
  for (const sslaccept of ['accept_invalid_certs', 'accept_invalid_hostnames', 'false']) {
    assert.throws(() => resolveTenantStorageTarget(tenant({
      db_mode: 'external_cloud',
      db_url: `enc:postgresql://client:pw@db.client.test:5432/hrms?sslaccept=${sslaccept}`,
      storage_tier: STORAGE_TIERS.DEDICATED_DATABASE,
      schema_name: null,
    }), { decryptValue, env }), { code: 'CUSTOMER_DATABASE_TLS_INSECURE' }, sslaccept);
  }
});

test('customer-managed cloud PostgreSQL rejects insecure duplicate sslaccept parameters in any order', () => {
  const env = { CUSTOMER_DATABASE_CONNECTIONS_ENABLED: 'true', CUSTOMER_DATABASE_ALLOWED_HOSTS: 'db.client.test' };
  for (const query of [
    'sslaccept=strict&sslaccept=accept_invalid_certs',
    'sslaccept=accept_invalid_hostnames&sslaccept=strict',
  ]) {
    assert.throws(() => resolveTenantStorageTarget(tenant({
      db_mode: 'external_cloud',
      db_url: `enc:postgresql://client:pw@db.client.test:5432/hrms?${query}`,
      storage_tier: STORAGE_TIERS.DEDICATED_DATABASE,
      schema_name: null,
    }), { decryptValue, env }), { code: 'CUSTOMER_DATABASE_TLS_INSECURE' }, query);
  }
});

test('customer-local PostgreSQL preserves its customer-managed private-network TLS policy', () => {
  const result = resolveTenantStorageTarget(tenant({
    db_mode: 'local', db_url: null, local_db_type: 'postgres',
    local_db_host: '192.168.1.20', local_db_port: 5432, local_db_name: 'hrms',
    local_db_user: 'client', local_db_pass: 'pw',
    storage_tier: STORAGE_TIERS.DEDICATED_DATABASE, schema_name: null,
  }), { decryptValue, env: { CUSTOMER_DATABASE_CONNECTIONS_ENABLED: 'true' } });
  assert.equal(new URL(result.databaseUrl).searchParams.has('sslmode'), false);
});

test('resolves a ready dedicated-schema tenant with its own least-privileged runtime credential',()=>{
  const result=resolveTenantStorageTarget(tenant(),{cloudDatabaseUrl:cloudUrl});
  const parsed=new URL(result.databaseUrl);
  assert.equal(result.schemaName,tenant().schema_name);
  assert.equal(parsed.searchParams.get('schema'),tenant().schema_name);
  assert.equal(decodeURIComponent(parsed.username),runtimeRoleName);
  assert.equal(parsed.password,'runtime-secret');
});
test('resolves Free and Trial tenants only to public',()=>{
  for (const plan of ['free','trial']) {
    const result=resolveTenantStorageTarget(tenant({
      plan,
      storage_tier:STORAGE_TIERS.SHARED,
      schema_name:'public',
    }),{cloudDatabaseUrl:cloudUrl});
    assert.equal(result.schemaName,'public');
    assert.equal(new URL(result.databaseUrl).searchParams.get('schema'),'public');
  }
});
test('builds public storage for Free/Trial and UUID-owned schemas for paid plans',()=>{
  for (const plan of ['free','trial']) {
    const shared=buildStorageDescriptor({tenantId,plan,dbMode:'cloud'});
    assert.equal(shared.schemaName,'public');
    assert.equal(shared.storageTier,STORAGE_TIERS.SHARED);
  }
  const paid=buildStorageDescriptor({tenantId,plan:'pro',dbMode:'cloud'});
  assert.equal(paid.schemaName,'tenant_2c6b9b7a8d524b2f9d478c1e6b8b1a10');
  assert.equal(paid.storageTier,STORAGE_TIERS.DEDICATED_SCHEMA);
});
test('requires explicit audited classification for legacy rows',()=>{
  assert.throws(()=>resolveTenantStorageTarget(tenant({
    storage_tier:STORAGE_TIERS.LEGACY,
    storage_status:STORAGE_STATUSES.LEGACY,
  }),{cloudDatabaseUrl:cloudUrl}),{code:'TENANT_STORAGE_UNCLASSIFIED'});
});
test('refuses to route while provisioning or failed',()=>{
  for(const status of [STORAGE_STATUSES.PENDING,STORAGE_STATUSES.PROVISIONING,STORAGE_STATUSES.FAILED]){
    assert.throws(()=>resolveTenantStorageTarget(tenant({storage_status:status}),{cloudDatabaseUrl:cloudUrl}),{code:'TENANT_STORAGE_NOT_READY'});
  }
});
test('Free and Trial shared-schema routing also requires its own ready runtime role identity', () => {
  const shared = tenant({
    plan: 'free',
    storage_tier: STORAGE_TIERS.SHARED,
    schema_name: 'public',
  });
  assert.throws(() => resolveTenantStorageTarget({
    ...shared,
    runtime_role_status: 'pending',
  }, { cloudDatabaseUrl: cloudUrl }), { code: 'TENANT_RUNTIME_ROLE_NOT_READY' });
  assert.throws(() => resolveTenantStorageTarget({
    ...shared,
    runtime_db_url_enc: null,
  }, { cloudDatabaseUrl: cloudUrl }), { code: 'TENANT_RUNTIME_ROLE_CREDENTIAL_MISSING' });
  assert.throws(() => resolveTenantStorageTarget({
    ...shared,
    runtime_role_name: 'hrms_rt_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  }, { cloudDatabaseUrl: cloudUrl }), { code: 'TENANT_RUNTIME_ROLE_IDENTITY_MISMATCH' });
});

test('does not fall back to a shared platform credential when the runtime role credential is missing',()=>{
  assert.throws(()=>resolveTenantStorageTarget(tenant({runtime_db_url_enc:null}),{cloudDatabaseUrl:cloudUrl}),{code:'TENANT_RUNTIME_ROLE_CREDENTIAL_MISSING'});
});

test('managed cloud routing fails closed until its tenant runtime role is ready',()=>{
  for(const status of ['not_configured','pending','provisioning','rotating','revoked','failed']){
    assert.throws(()=>resolveTenantStorageTarget(tenant({runtime_role_status:status}),{cloudDatabaseUrl:cloudUrl}),{code:'TENANT_RUNTIME_ROLE_NOT_READY'});
  }
});

test('managed runtime credential must match the recorded PostgreSQL role identity',()=>{
  assert.throws(()=>resolveTenantStorageTarget(tenant({
    runtime_db_url_enc:'enc:postgresql://another_role:runtime-secret@db.example.test:5432/hrms',
  }),{cloudDatabaseUrl:cloudUrl}),{code:'TENANT_RUNTIME_ROLE_IDENTITY_MISMATCH'});
});

test('managed runtime role must be deterministically bound to the immutable Central tenant UUID', () => {
  const otherRole = 'hrms_rt_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
  assert.throws(() => resolveTenantStorageTarget(tenant({
    runtime_role_name: otherRole,
    runtime_db_url_enc: 'enc:postgresql://' + otherRole + ':runtime-secret@db.example.test:5432/hrms',
  }), { cloudDatabaseUrl: cloudUrl }), { code: 'TENANT_RUNTIME_ROLE_TENANT_MISMATCH' });
});

test('managed runtime role names must be safe PostgreSQL identifiers',()=>{
  assert.throws(()=>resolveTenantStorageTarget(tenant({runtime_role_name:'bad-role'}),{cloudDatabaseUrl:cloudUrl}),{code:'TENANT_RUNTIME_ROLE_NAME_INVALID'});
});
test('decrypts a configured external PostgreSQL URL using injected decryption',()=>{
  const result=resolveTenantStorageTarget(tenant({
    db_mode:'external_cloud',
    db_url:'enc:postgresql://client:pw@db.client.test:5432/hrms',
  }),{decryptValue,cloudDatabaseUrl:cloudUrl,env:{CUSTOMER_DATABASE_CONNECTIONS_ENABLED:'true',CUSTOMER_DATABASE_ALLOWED_HOSTS:'db.client.test'}});
  assert.equal(new URL(result.databaseUrl).hostname,'db.client.test');
});
test('external customer database targets require an exact host allowlist and reject private/metadata destinations', () => {
  const base = {
    db_mode: 'external_cloud',
    db_url: 'enc:postgresql://client:pw@db.client.test:5432/hrms',
    storage_tier: STORAGE_TIERS.DEDICATED_DATABASE,
    schema_name: null,
  };
  const env = { CUSTOMER_DATABASE_CONNECTIONS_ENABLED: 'true', CUSTOMER_DATABASE_ALLOWED_HOSTS: 'db.client.test' };
  const allowed = resolveTenantStorageTarget(tenant(base), { decryptValue, env });
  assert.equal(new URL(allowed.databaseUrl).hostname, 'db.client.test');

  assert.throws(() => resolveTenantStorageTarget(tenant({ ...base, db_url: 'enc:postgresql://client:pw@other.client.test:5432/hrms' }), {
    decryptValue, env,
  }), { code: 'CUSTOMER_DATABASE_HOST_NOT_ALLOWLISTED' });
  assert.throws(() => resolveTenantStorageTarget(tenant({ ...base, db_url: 'enc:postgresql://client:pw@169.254.169.254:5432/latest' }), {
    decryptValue, env: { ...env, CUSTOMER_DATABASE_ALLOWED_HOSTS: '169.254.169.254' },
  }), { code: 'CUSTOMER_DATABASE_HOST_BLOCKED' });
  assert.throws(() => resolveTenantStorageTarget(tenant({ ...base, db_url: 'enc:postgresql://client:pw@10.20.30.40:5432/hrms' }), {
    decryptValue, env: { ...env, CUSTOMER_DATABASE_ALLOWED_HOSTS: '10.20.30.40' },
  }), { code: 'CUSTOMER_DATABASE_HOST_BLOCKED' });
});

test('external customer database targets reject IPv4-mapped, private, link-local, multicast and special-purpose IPv6 literals', () => {
  const base = {
    db_mode: 'external_cloud',
    db_url: 'enc:postgresql://client:pw@[2001:4860:4860::8888]:5432/hrms',
    storage_tier: STORAGE_TIERS.DEDICATED_DATABASE,
    schema_name: null,
  };
  const env = {
    CUSTOMER_DATABASE_CONNECTIONS_ENABLED: 'true',
    CUSTOMER_DATABASE_ALLOWED_HOSTS: '2001:4860:4860::8888,::ffff:127.0.0.1,fc00::1,fe90::1,ff02::1,2001:db8::1',
  };
  const allowed = resolveTenantStorageTarget(tenant(base), { decryptValue, env });
  assert.equal(new URL(allowed.databaseUrl).hostname, '[2001:4860:4860::8888]');

  for (const host of ['::ffff:127.0.0.1', 'fc00::1', 'fe90::1', 'ff02::1', '2001:db8::1']) {
    assert.throws(() => resolveTenantStorageTarget(tenant({ ...base, db_url: `enc:postgresql://client:pw/[${host}]:5432/hrms`.replace('/[', '@[') }), {
      decryptValue, env,
    }), { code: 'CUSTOMER_DATABASE_HOST_BLOCKED' }, host);
  }
});

test('customer local PostgreSQL URL preserves IPv6 ULA host literals', () => {
  const url = buildLocalPostgresUrl({
    local_db_type: 'postgres', local_db_host: 'fd12:3456::10', local_db_port: 5432,
    local_db_name: 'hrms', local_db_user: 'client', local_db_pass: 'pw',
  }, (value) => value);
  assert.equal(new URL(url).hostname, '[fd12:3456::10]');
});

test('customer local mode blocks AWS IPv6 metadata and the full link-local prefix', () => {
  for (const host of ['fd00:ec2::254', 'fe90::1']) {
    assert.throws(() => resolveTenantStorageTarget(tenant({
      db_mode: 'local',
      db_url: null,
      local_db_type: 'postgres',
      local_db_host: host,
      local_db_port: 5432,
      local_db_name: 'hrms',
      local_db_user: 'client',
      local_db_pass: 'pw',
      storage_tier: STORAGE_TIERS.DEDICATED_DATABASE,
      schema_name: null,
    }), { decryptValue: (value) => value, env: { CUSTOMER_DATABASE_CONNECTIONS_ENABLED: 'true' } }), { code: 'CUSTOMER_DATABASE_HOST_BLOCKED' }, host);
  }
});

test('requires a decryptor for encrypted tenant URLs',()=>{
  assert.throws(()=>resolveTenantStorageTarget(tenant({
    db_mode:'external_cloud',
    db_url:'encrypted-value',
  }),{env:{CUSTOMER_DATABASE_CONNECTIONS_ENABLED:'true'}}),/decryption function is required/);
});
test('rejects non-PostgreSQL and unsupported legacy hybrid routing',()=>{
  assert.throws(()=>resolveTenantStorageTarget(tenant({
    db_mode:'external_cloud',
    db_url:'mysql://client:pw@db.client.test/hrms',
  }),{decryptValue:()=> 'mysql://client:pw@db.client.test/hrms',env:{CUSTOMER_DATABASE_CONNECTIONS_ENABLED:'true'}}),/Only PostgreSQL/);
  assert.throws(()=>resolveTenantStorageTarget(tenant({db_mode:'hybrid'}),{cloudDatabaseUrl:cloudUrl}),/Unsupported database mode/);
});
test('dedicated database tier requires enterprise and no schema override',()=>{
  assert.throws(()=>resolveTenantStorageTarget(tenant({
    storage_tier:STORAGE_TIERS.DEDICATED_DATABASE,
    schema_name:null,
  }),{cloudDatabaseUrl:cloudUrl}),/requires an Enterprise plan/);
  const result=resolveTenantStorageTarget(tenant({
    plan:'enterprise',
    storage_tier:STORAGE_TIERS.DEDICATED_DATABASE,
    schema_name:null,
  }),{cloudDatabaseUrl:cloudUrl});
  assert.equal(result.schemaName,null);
  assert.equal(new URL(result.databaseUrl).searchParams.has('schema'),false);
});
test('rejects schema-tier mismatch instead of selecting another schema',()=>{
  assert.throws(()=>resolveTenantStorageTarget(tenant({
    storage_tier:STORAGE_TIERS.SHARED,
    schema_name:'tenant_wrong',
  }),{cloudDatabaseUrl:cloudUrl}),/Free and Trial storage must use the public schema/);
});

test('rejects another tenant schema even when it has a valid identifier',()=>{
  assert.throws(()=>resolveTenantStorageTarget(tenant({
    schema_name:'tenant_other',
  }),{cloudDatabaseUrl:cloudUrl}),/immutable tenant UUID/);
});


test('builds a customer-hosted PostgreSQL URL from explicit local settings', () => {
  const result = buildLocalPostgresUrl({
    local_db_type: 'postgres',
    local_db_host: '127.0.0.1',
    local_db_port: 5433,
    local_db_name: 'customer hrms',
    local_db_user: 'hr user',
    local_db_pass: 'p@ss word',
  }, decryptValue);
  const parsed = new URL(result);
  assert.equal(parsed.protocol, 'postgresql:');
  assert.equal(parsed.hostname, '127.0.0.1');
  assert.equal(parsed.port, '5433');
  assert.equal(parsed.pathname, '/customer%20hrms');
  assert.equal(parsed.username, 'hr%20user');
  assert.equal(parsed.password, 'p%40ss%20word');
});

test('routes a ready customer-managed local PostgreSQL database without a schema override', () => {
  const result = resolveTenantStorageTarget(tenant({
    plan: 'trial',
    db_mode: 'local',
    storage_tier: STORAGE_TIERS.DEDICATED_DATABASE,
    schema_name: null,
    local_db_type: 'postgresql',
    local_db_host: '192.168.1.20',
    local_db_port: 5432,
    local_db_name: 'hrms',
    local_db_user: 'hrms_app',
    local_db_pass: 'enc:secret',
  }), { decryptValue: (value) => value.replace('enc:', ''), env: { CUSTOMER_DATABASE_CONNECTIONS_ENABLED: 'true' } });
  assert.equal(new URL(result.databaseUrl).hostname, '192.168.1.20');
  assert.equal(new URL(result.databaseUrl).searchParams.has('schema'), false);
});

test('rejects non-PostgreSQL local database types and incomplete local credentials', () => {
  assert.throws(() => buildLocalPostgresUrl({
    local_db_type: 'mysql', local_db_host: 'localhost',
    local_db_name: 'hrms', local_db_user: 'hrms',
  }), /Only PostgreSQL/);
  assert.throws(() => buildLocalPostgresUrl({
    local_db_type: 'postgres', local_db_host: 'localhost',
    local_db_name: 'hrms',
  }, decryptValue), /requires host, database name and username/);
});


test('resolves a trial customer-managed database without a schema override', () => {
  const result = resolveTenantStorageTarget(tenant({
    plan: 'trial',
    db_mode: 'local',
    storage_tier: STORAGE_TIERS.DEDICATED_DATABASE,
    schema_name: null,
    local_db_type: 'postgres',
    local_db_host: '127.0.0.1',
    local_db_port: 5432,
    local_db_name: 'customer_hrms',
    local_db_user: 'hrms_app',
    local_db_pass: 'secret',
  }), { decryptValue, env: { CUSTOMER_DATABASE_CONNECTIONS_ENABLED: 'true' } });
  assert.equal(result.storageTier, STORAGE_TIERS.DEDICATED_DATABASE);
  assert.equal(result.schemaName, null);
  assert.equal(new URL(result.databaseUrl).searchParams.has('schema'), false);
});

test('blocks customer-managed database routing when the deployment feature flag is disabled', () => {
  assert.throws(() => resolveTenantStorageTarget(tenant({
    db_mode: 'external_cloud',
    db_url: 'enc:postgresql://client:pw@db.client.test:5432/hrms',
    storage_tier: STORAGE_TIERS.DEDICATED_DATABASE,
    schema_name: null,
  }), { decryptValue }), { code: 'CUSTOMER_DATABASE_CONNECTIONS_DISABLED' });

  assert.throws(() => resolveTenantStorageTarget(tenant({
    db_mode: 'local',
    storage_tier: STORAGE_TIERS.DEDICATED_DATABASE,
    schema_name: null,
    local_db_type: 'postgres',
    local_db_host: '127.0.0.1',
    local_db_port: 5432,
    local_db_name: 'hrms',
    local_db_user: 'hrms_app',
  }), { decryptValue }), { code: 'CUSTOMER_DATABASE_CONNECTIONS_DISABLED' });

  assert.throws(() => resolveTenantStorageTarget(tenant({
    db_mode: 'cloud',
    db_url: 'enc:postgresql://configured-host:5432/hrms',
    storage_tier: STORAGE_TIERS.DEDICATED_DATABASE,
    schema_name: null,
    plan: 'enterprise',
  }), { decryptValue, cloudDatabaseUrl: cloudUrl }), { code: 'CUSTOMER_DATABASE_CONNECTIONS_DISABLED' });
});
