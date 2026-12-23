'use strict';

const fs = require('node:fs');
const path = require('node:path');

require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const { PrismaClient } = require('@prisma/client');
const minio = require('../shared/utils/minio');
const { scanBuffer } = require('../shared/utils/clamavScanner');
const {
  validateEmployeePhotoBuffer,
  stripEmployeePhotoMetadata,
} = require('../modules/employees/employeeDocumentValidation');

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const LEGACY_PREFIX = '/uploads/employees/';
const PHOTO_DIR = path.resolve(__dirname, '../../uploads/employees');
const MIME_BY_EXTENSION = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

function readArgs(argv) {
  const args = { apply: false, companyId: null, confirmCompanyId: null, limit: null };
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === '--apply') args.apply = true;
    else if (value === '--company-id') args.companyId = argv[++index] || null;
    else if (value === '--confirm-company-id') args.confirmCompanyId = argv[++index] || null;
    else if (value === '--limit') args.limit = Number(argv[++index]);
    else if (value === '--help' || value === '-h') args.help = true;
    else throw new Error('UNKNOWN_ARGUMENT');
  }
  if (args.limit !== null && (!Number.isSafeInteger(args.limit) || args.limit < 1)) {
    throw new Error('INVALID_LIMIT');
  }
  return args;
}

function usage() {
  console.log([
    'Employee photo legacy-storage migration',
    '',
    'Dry run (default):',
    '  npm run migrate:employee-photos -- --company-id <COMPANY_ID>',
    '',
    'Apply to one explicitly confirmed tenant operational database:',
    '  npm run migrate:employee-photos -- --company-id <COMPANY_ID> --apply --confirm-company-id <COMPANY_ID>',
    '',
    'Optional: --limit <positive integer>',
    '',
    'Requires EMPLOYEE_PHOTO_MIGRATION_DATABASE_URL, MinIO and ClamAV configuration.',
    'Local source files are never deleted. Employees without active consent are skipped.',
  ].join('\n'));
}

function resolveLegacyPhoto(employeeId, storedPath) {
  if (typeof storedPath !== 'string' || !storedPath.startsWith(LEGACY_PREFIX)) {
    throw new Error('NOT_A_LEGACY_PHOTO');
  }
  const filename = storedPath.slice(LEGACY_PREFIX.length);
  if (!filename || filename !== path.basename(filename)
      || !filename.startsWith('photo_' + employeeId + '_')
      || !/\.(?:jpe?g|png|webp|gif)$/i.test(filename)) {
    throw new Error('INVALID_LEGACY_PHOTO_PATH');
  }
  const resolved = path.resolve(PHOTO_DIR, filename);
  if (!resolved.startsWith(PHOTO_DIR + path.sep)) throw new Error('INVALID_LEGACY_PHOTO_PATH');
  return { filename, filePath: resolved };
}

async function migrateOne(db, companyId, employee, apply) {
  const consent = await db.employee_photo_consents.findFirst({
    where: { company_id: companyId, employee_id: employee.id, withdrawn_at: null },
    select: { id: true },
  });
  if (!consent) return { status: 'skipped_no_active_consent' };

  const { filename, filePath } = resolveLegacyPhoto(employee.id, employee.photo_url);
  const stats = await fs.promises.stat(filePath).catch(() => null);
  if (!stats?.isFile() || stats.size <= 0 || stats.size > MAX_PHOTO_BYTES) {
    return { status: 'skipped_missing_or_invalid_file' };
  }

  const extension = path.extname(filename).toLowerCase();
  const mimeType = MIME_BY_EXTENSION[extension];
  if (!mimeType) return { status: 'skipped_unsupported_format' };

  const originalBuffer = await fs.promises.readFile(filePath);
  if (!validateEmployeePhotoBuffer(originalBuffer, mimeType)) {
    return { status: 'skipped_invalid_image_signature' };
  }
  const sanitizedBuffer = stripEmployeePhotoMetadata(originalBuffer, mimeType);
  if (sanitizedBuffer.length > MAX_PHOTO_BYTES) {
    return { status: 'skipped_sanitized_file_too_large' };
  }

  if (!apply) return { status: 'ready_for_copy' };

  await scanBuffer(sanitizedBuffer);
  const objectName = await minio.uploadFile(
    companyId,
    'employee-photos',
    sanitizedBuffer,
    'photo' + extension,
    mimeType
  );

  try {
    await db.$transaction(async (tx) => {
      const rows = await tx.$queryRaw`
        SELECT photo_url
        FROM employees
        WHERE id = ${employee.id}
          AND company_id = ${companyId}
          AND deleted_at IS NULL
        FOR UPDATE
      `;
      if (!rows.length || rows[0].photo_url !== employee.photo_url) {
        throw new Error('PHOTO_SOURCE_CHANGED');
      }

      const activeConsent = await tx.employee_photo_consents.findFirst({
        where: { company_id: companyId, employee_id: employee.id, withdrawn_at: null },
        select: { id: true },
      });
      if (!activeConsent) throw new Error('EMPLOYEE_PHOTO_CONSENT_REQUIRED');

      const updated = await tx.employees.updateMany({
        where: {
          id: employee.id,
          company_id: companyId,
          deleted_at: null,
          photo_url: employee.photo_url,
        },
        data: { photo_url: objectName },
      });
      if (updated.count !== 1) throw new Error('PHOTO_SOURCE_CHANGED');
    });
  } catch (error) {
    await minio.deleteFile(objectName).catch((cleanupError) => {
      console.error('[photo-migration] Orphan object cleanup failed:', {
        employeeId: employee.id,
        error: cleanupError.message,
      });
    });
    throw error;
  }

  return { status: 'migrated', objectName };
}

async function main() {
  const args = readArgs(process.argv.slice(2));
  if (args.help) {
    usage();
    return;
  }
  if (!args.companyId) throw new Error('COMPANY_ID_REQUIRED');

  const migrationDatabaseUrl = process.env.EMPLOYEE_PHOTO_MIGRATION_DATABASE_URL;
  if (!migrationDatabaseUrl) throw new Error('EMPLOYEE_PHOTO_MIGRATION_DATABASE_URL_REQUIRED');

  let migrationTarget;
  try {
    migrationTarget = new URL(migrationDatabaseUrl);
  } catch {
    throw new Error('INVALID_EMPLOYEE_PHOTO_MIGRATION_DATABASE_URL');
  }
  if (!['postgres:', 'postgresql:'].includes(migrationTarget.protocol)) {
    throw new Error('EMPLOYEE_PHOTO_MIGRATION_DATABASE_URL_MUST_BE_POSTGRESQL');
  }

  const centralUrls = [process.env.CENTRAL_DATABASE_URL, process.env.CENTRAL_DATABASE_DIRECT_URL]
    .filter(Boolean);
  const isCentralTarget = centralUrls.some((centralUrl) => {
    try {
      const centralTarget = new URL(centralUrl);
      return migrationTarget.hostname.toLowerCase() === centralTarget.hostname.toLowerCase()
        && migrationTarget.port === centralTarget.port
        && migrationTarget.pathname === centralTarget.pathname;
    } catch {
      return false;
    }
  });
  if (isCentralTarget) throw new Error('EMPLOYEE_PHOTO_MIGRATION_TARGET_MUST_NOT_BE_CENTRAL');

  if (args.apply && args.confirmCompanyId !== args.companyId) {
    throw new Error('APPLY_REQUIRES_MATCHING_CONFIRM_COMPANY_ID');
  }
  if (!args.apply && args.confirmCompanyId) throw new Error('CONFIRM_FLAG_ONLY_VALID_WITH_APPLY');

  const db = new PrismaClient({
    datasources: { db: { url: migrationDatabaseUrl } },
  });

  const summary = {
    mode: args.apply ? 'APPLY' : 'DRY_RUN',
    companyId: args.companyId,
    examined: 0,
    readyForCopy: 0,
    migrated: 0,
    skippedNoConsent: 0,
    skippedInvalid: 0,
    failed: 0,
  };

  try {
    const employees = await db.employees.findMany({
      where: {
        company_id: args.companyId,
        deleted_at: null,
        photo_url: { startsWith: LEGACY_PREFIX },
      },
      select: { id: true, photo_url: true },
      orderBy: { id: 'asc' },
      ...(args.limit ? { take: args.limit } : {}),
    });

    if (args.apply) await minio.ensureBucket();

    for (const employee of employees) {
      summary.examined += 1;
      try {
        const result = await migrateOne(db, args.companyId, employee, args.apply);
        if (result.status === 'migrated') {
          summary.migrated += 1;
          console.log('[photo-migration] migrated', employee.id);
        } else if (result.status === 'ready_for_copy') {
          summary.readyForCopy += 1;
          console.log('[photo-migration] ready', employee.id);
        } else if (result.status === 'skipped_no_active_consent') {
          summary.skippedNoConsent += 1;
          console.log('[photo-migration] skipped (no active consent)', employee.id);
        } else {
          summary.skippedInvalid += 1;
          console.warn('[photo-migration] skipped (' + result.status + ')', employee.id);
        }
      } catch (error) {
        summary.failed += 1;
        console.error('[photo-migration] failed', employee.id, error.message);
      }
    }
  } finally {
    await db.$disconnect();
  }

  console.log('[photo-migration] summary', JSON.stringify(summary, null, 2));
  if (summary.failed > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error('[photo-migration] blocked:', error.message);
  usage();
  process.exitCode = 1;
});
