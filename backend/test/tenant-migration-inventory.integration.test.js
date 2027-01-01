'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Pool } = require('pg');
const { inspectTenantMigration, buildDependentInventoryQuery } = require('../modules/platform/tenantMigrationInventory');

const databaseUrl = process.env.TENANT_MIGRATION_TEST_DATABASE_URL;

function quoteIdentifier(value) {
  return '"' + String(value).replace(/"/g, '""') + '"';
}

test('inspects real PostgreSQL FK ownership, cross-tenant links and orphan rows', {
  skip: !databaseUrl && 'TENANT_MIGRATION_TEST_DATABASE_URL is not configured',
}, async () => {
  const suffix = randomUUID().replace(/-/g, '').slice(0, 10);
  const sourceSchema = `src_${suffix}`;
  const sharedSchema = `shared_${suffix}`;
  const destinationSchema = `tenant_${randomUUID().replace(/-/g, '')}`;
  const tenantId = randomUUID();
  const companyId = randomUUID();
  const otherCompanyId = randomUUID();
  const employeeId = randomUUID();
  const otherEmployeeId = randomUUID();
  const attendanceOne = randomUUID();
  const attendanceTwo = randomUUID();
  const nullableAttendance = randomUUID();
  const noteId = randomUUID();
  const setupPool = new Pool({ connectionString: databaseUrl });

  try {
    await setupPool.query(`CREATE SCHEMA ${quoteIdentifier(sourceSchema)}`);
    await setupPool.query(`CREATE SCHEMA ${quoteIdentifier(sharedSchema)}`);
    await setupPool.query(`
      CREATE TABLE ${quoteIdentifier(sourceSchema)}.companies (
        id UUID PRIMARY KEY, gstin TEXT, pan TEXT
      );
      CREATE TABLE ${quoteIdentifier(sourceSchema)}.employees (
        id UUID PRIMARY KEY,
        company_id UUID NOT NULL REFERENCES ${quoteIdentifier(sourceSchema)}.companies(id)
      );
      CREATE TABLE ${quoteIdentifier(sourceSchema)}.attendance (
        id UUID PRIMARY KEY,
        employee_id UUID REFERENCES ${quoteIdentifier(sourceSchema)}.employees(id)
      );
      CREATE TABLE ${quoteIdentifier(sourceSchema)}.dangling_attendance (
        id UUID PRIMARY KEY,
        employee_id UUID NOT NULL
      );
      CREATE TABLE ${quoteIdentifier(sourceSchema)}.employee_notes (
        id UUID PRIMARY KEY,
        company_id UUID NOT NULL,
        employee_id UUID NOT NULL REFERENCES ${quoteIdentifier(sourceSchema)}.employees(id)
      );
      CREATE TABLE ${quoteIdentifier(sourceSchema)}.employee_onboarding_draft (
        id UUID PRIMARY KEY,
        company_id UUID NOT NULL,
        employee_id UUID REFERENCES ${quoteIdentifier(sourceSchema)}.employees(id)
      );
      CREATE TABLE ${quoteIdentifier(sourceSchema)}.lookup_values (
        id UUID PRIMARY KEY, code TEXT NOT NULL
      );
      CREATE TABLE ${quoteIdentifier(sourceSchema)}.otp_store (
        id UUID PRIMARY KEY, tenant_id UUID, company_id UUID,
        identifier TEXT NOT NULL, otp_hash TEXT NOT NULL,
        CONSTRAINT otp_store_company_fk FOREIGN KEY (company_id)
          REFERENCES ${quoteIdentifier(sourceSchema)}.companies(id)
      );
      CREATE TABLE ${quoteIdentifier(sourceSchema)}.pt_slabs (
        id UUID PRIMARY KEY, state TEXT NOT NULL
      );
      CREATE TABLE ${quoteIdentifier(sourceSchema)}.lwf_rules (
        id UUID PRIMARY KEY, state TEXT NOT NULL
      );
      CREATE TABLE ${quoteIdentifier(sourceSchema)}.portal_urls (
        id UUID PRIMARY KEY, portal TEXT NOT NULL
      );
      CREATE TABLE ${quoteIdentifier(sourceSchema)}.system_logs (
        id UUID PRIMARY KEY, event_type TEXT NOT NULL
      );
      CREATE TABLE ${quoteIdentifier(sourceSchema)}.sync_conflict_logs (
        id UUID PRIMARY KEY, record_id TEXT NOT NULL
      );
      CREATE TABLE ${quoteIdentifier(sharedSchema)}.global_codes (
        id UUID PRIMARY KEY
      );
      CREATE TABLE ${quoteIdentifier(sourceSchema)}.audit_outbox (
        id UUID PRIMARY KEY,
        code_id UUID REFERENCES ${quoteIdentifier(sharedSchema)}.global_codes(id)
      );
      CREATE TABLE ${quoteIdentifier(sourceSchema)}.unvalidated_refs (
        id UUID PRIMARY KEY,
        employee_id UUID
      );
      ALTER TABLE ${quoteIdentifier(sourceSchema)}.unvalidated_refs
        ADD CONSTRAINT unvalidated_employee_fk
        FOREIGN KEY (employee_id)
        REFERENCES ${quoteIdentifier(sourceSchema)}.employees(id)
        NOT VALID;
    `);

    await setupPool.query(
      `INSERT INTO ${quoteIdentifier(sourceSchema)}.companies (id, gstin, pan)
       VALUES ($1, '29ABCDE1234F1Z5', 'ABCDE1234F'), ($2, '27ABCDE1234F1Z5', 'FGHIJ5678K')`,
      [companyId, otherCompanyId]
    );
    await setupPool.query(
      `INSERT INTO ${quoteIdentifier(sourceSchema)}.otp_store (id, tenant_id, company_id, identifier, otp_hash)
       VALUES
         ($1, $2, $3, $4, 'tenant-otp'),
         ($5, $2, $6, $7, 'other-company-otp'),
         ($8, $2, NULL, 'legacy-email:alice@example.test', 'legacy-otp')`,
      [
        randomUUID(),
        tenantId,
        companyId,
        `tenant:${tenantId.toLowerCase()}:company:${companyId.toLowerCase()}:email:alice@example.test`,
        randomUUID(),
        otherCompanyId,
        `tenant:${tenantId.toLowerCase()}:company:${otherCompanyId.toLowerCase()}:email:bob@example.test`,
        randomUUID(),
      ]
    );
    await setupPool.query(
      `INSERT INTO ${quoteIdentifier(sourceSchema)}.pt_slabs (id, state) VALUES ($1, 'Haryana')`,
      [randomUUID()]
    );
    await setupPool.query(
      `INSERT INTO ${quoteIdentifier(sourceSchema)}.lwf_rules (id, state) VALUES ($1, 'Haryana')`,
      [randomUUID()]
    );
    await setupPool.query(
      `INSERT INTO ${quoteIdentifier(sourceSchema)}.portal_urls (id, portal) VALUES ($1, 'EPFO')`,
      [randomUUID()]
    );
    await setupPool.query(
      `INSERT INTO ${quoteIdentifier(sourceSchema)}.system_logs (id, event_type) VALUES ($1, 'global.test')`,
      [randomUUID()]
    );
    await setupPool.query(
      `INSERT INTO ${quoteIdentifier(sourceSchema)}.sync_conflict_logs (id, record_id) VALUES ($1, 'legacy-record')`,
      [randomUUID()]
    );
    await setupPool.query(
      `INSERT INTO ${quoteIdentifier(sourceSchema)}.employees (id, company_id)
       VALUES ($1, $2), ($3, $4)`,
      [employeeId, companyId, otherEmployeeId, otherCompanyId]
    );
    await setupPool.query(
      `INSERT INTO ${quoteIdentifier(sourceSchema)}.attendance (id, employee_id)
       VALUES ($1, $2), ($3, $4), ($5, NULL)`,
      [attendanceOne, employeeId, attendanceTwo, employeeId, nullableAttendance]
    );
    await setupPool.query(
      `INSERT INTO ${quoteIdentifier(sourceSchema)}.dangling_attendance (id, employee_id)
       VALUES ($1, $2)`,
      [randomUUID(), randomUUID()]
    );
    await setupPool.query(
      `INSERT INTO ${quoteIdentifier(sourceSchema)}.employee_notes (id, company_id, employee_id)
       VALUES ($1, $2, $3)`,
      [noteId, companyId, otherEmployeeId]
    );
    await setupPool.query(
      `INSERT INTO ${quoteIdentifier(sourceSchema)}.employee_onboarding_draft (id, company_id, employee_id)
       VALUES ($1, $2, $3)`,
      [randomUUID(), companyId, otherEmployeeId]
    );

    const result = await inspectTenantMigration({
      databaseUrl,
      tenantId,
      gstin: '29ABCDE1234F1Z5',
      pan: 'ABCDE1234F',
      sourceSchema,
      destinationSchema,
    });

    assert.equal(result.copyAllowed, false);
    assert.equal(result.inventoryOnly, true);
    assert.equal(result.summary.destinationSchemaExists, false);
    assert.equal(result.summary.crossSchemaForeignKeyCount, 1);
    assert.equal(result.summary.crossTenantReferenceCount, 2);
    assert.ok(result.blockers.some((item) => item.includes('NOT VALID')));
    assert.ok(result.blockers.some((item) => item.includes('cross the source schema boundary')));
    assert.ok(result.blockers.some((item) => item.includes('another tenant')));

    const attendance = result.tables.find((item) => item.name === 'attendance');
    assert.equal(attendance.scope, 'dependent');
    assert.equal(attendance.sourceRows, 2);
    assert.equal(attendance.orphanRows, 0, 'NULL foreign keys are nullable references, not orphan rows');
    assert.equal(attendance.nullableReferenceRows, 1);

    const danglingQuery = buildDependentInventoryQuery({
      sourceSchema,
      table: 'dangling_attendance',
      relations: [{
        toTable: 'employees',
        childColumns: ['employee_id'],
        parentColumns: ['id'],
        validated: true,
      }],
      rootTable: 'employees',
    });
    const danglingCounts = await setupPool.query(danglingQuery.sql, [companyId]);
    assert.equal(Number(danglingCounts.rows[0].orphan_rows), 1, 'a non-null missing parent is a true orphan');
    assert.equal(Number(danglingCounts.rows[0].nullable_reference_rows), 0);

    const employeeNotes = result.tables.find((item) => item.name === 'employee_notes');
    assert.equal(employeeNotes.scope, 'direct');
    assert.equal(employeeNotes.sourceRows, 1);
    assert.equal(employeeNotes.unownedRows, 0);

    assert.equal(result.tables.find((item) => item.name === 'lookup_values').scope, 'unclassified');
    const otpStore = result.tables.find((item) => item.name === 'otp_store');
    assert.equal(otpStore.scope, 'direct');
    assert.equal(otpStore.sourceRows, 1);
    assert.equal(otpStore.unownedRows, 1);
    assert.equal(result.summary.keyedOwnershipViolationCount, 0);
    assert.ok(!result.blockers.some((item) => item.includes('Keyed tenant records')));
    for (const table of ['pt_slabs', 'lwf_rules', 'portal_urls']) {
      const reference = result.tables.find((item) => item.name === table);
      assert.equal(reference.scope, 'global_reference');
      assert.equal(reference.sourceRows, 1);
      assert.equal(reference.copyDisposition.copyMode, 'seed_all_rows');
    }
    for (const table of ['system_logs', 'sync_conflict_logs']) {
      const retained = result.tables.find((item) => item.name === table);
      assert.equal(retained.scope, 'retained_shared');
      assert.equal(retained.sourceRows, 1);
      assert.equal(retained.copyDisposition.disposition, 'retain_in_shared_source');
    }
    assert.ok(result.foreignKeys.some((fk) => fk.constraint === 'unvalidated_employee_fk' && !fk.validated));
    assert.ok(result.crossTenantReferences.some((item) => item.constraint === 'employee_notes_employee_id_fkey' && item.rows === 1));
    assert.ok(result.crossTenantReferences.some((item) => item.constraint === 'employee_onboarding_draft_employee_id_fkey' && item.rows === 1));
  } finally {
    await setupPool.query(`DROP SCHEMA IF EXISTS ${quoteIdentifier(sourceSchema)} CASCADE`);
    await setupPool.query(`DROP SCHEMA IF EXISTS ${quoteIdentifier(sharedSchema)} CASCADE`);
    await setupPool.query(`DROP SCHEMA IF EXISTS ${quoteIdentifier(destinationSchema)} CASCADE`);
    await setupPool.end();
  }
});
