'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { Client } = require('pg');
const { spawnSync } = require('node:child_process');
const { gzipSync } = require('node:zlib');
const { encryptBackupFile } = require('../shared/utils/backupService');
const { restoreBackupToIsolatedDatabase } = require('../shared/utils/backupRestoreService');

const adminUrl = process.env.CI_POSTGRES_ADMIN_URL;

function quoteIdentifier(value) {
  return '"' + String(value).replace(/"/g, '""') + '"';
}

test('encrypted PostgreSQL backup restores transactionally into an empty isolated database', {
  skip: !adminUrl && 'CI_POSTGRES_ADMIN_URL is not configured',
}, async (t) => {
  const psql = spawnSync('psql', ['--version'], { encoding: 'utf8' });
  if (psql.error || psql.status !== 0) {
    t.skip('psql client is not installed in this test environment');
    return;
  }

  const dbName = `hrms_restore_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
  const companyId = crypto.randomUUID();
  const employeeId = crypto.randomUUID();
  const admin = new Client({ connectionString: adminUrl });
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hrms-backup-restore-pg-'));
  const gzipPath = path.join(root, 'tenant.sql.gz');
  let encryptedPath = null;
  const previousKey = process.env.BACKUP_ENCRYPTION_KEY;

  try {
    await admin.connect();
    await admin.query(`CREATE DATABASE ${quoteIdentifier(dbName)}`);
    process.env.BACKUP_ENCRYPTION_KEY = 'ci-only-backup-encryption-key-for-restore-tests';

    const sql = `CREATE SCHEMA IF NOT EXISTS "public";
CREATE TABLE "companies" (
  "id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  CONSTRAINT "companies_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "employees" (
  "id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  CONSTRAINT "employees_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "employees_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id")
);
INSERT INTO "companies" ("id", "name") VALUES ('${companyId}', 'Restore Drill Company');
INSERT INTO "employees" ("id", "company_id", "name") VALUES ('${employeeId}', '${companyId}', 'Restore Drill Employee');
`;
    fs.writeFileSync(gzipPath, gzipSync(sql), { mode: 0o600 });
    const encrypted = await encryptBackupFile(gzipPath, companyId);
    encryptedPath = encrypted.filePath;

    const targetDatabaseUrl = new URL(adminUrl);
    targetDatabaseUrl.pathname = `/${dbName}`;
    targetDatabaseUrl.searchParams.delete('schema');
    const result = await restoreBackupToIsolatedDatabase({
      encryptedPath,
      companyId,
      targetDatabaseUrl: targetDatabaseUrl.toString(),
      expectedTargetDatabaseName: dbName,
    });

    assert.equal(result.restored, true);
    assert.equal(result.targetDatabase, dbName);
    assert.equal(result.tableCount, 2);
    assert.equal(result.unvalidatedForeignKeyCount, 0);

    const restored = new Client({ connectionString: targetDatabaseUrl.toString() });
    await restored.connect();
    try {
      const rows = await restored.query(
        'SELECT e.id, e.name, c.name AS company_name FROM employees e JOIN companies c ON c.id = e.company_id WHERE e.id = $1::uuid',
        [employeeId],
      );
      assert.deepEqual(rows.rows, [{
        id: employeeId,
        name: 'Restore Drill Employee',
        company_name: 'Restore Drill Company',
      }]);
    } finally {
      await restored.end();
    }
  } finally {
    if (previousKey === undefined) delete process.env.BACKUP_ENCRYPTION_KEY;
    else process.env.BACKUP_ENCRYPTION_KEY = previousKey;
    if (encryptedPath) await fs.promises.unlink(encryptedPath).catch(() => {});
    await fs.promises.rm(root, { recursive: true, force: true }).catch(() => {});
    if (admin._connected) {
      await admin.query(`DROP DATABASE IF EXISTS ${quoteIdentifier(dbName)} WITH (FORCE)`).catch(() => {});
      await admin.end();
    }
  }
});
