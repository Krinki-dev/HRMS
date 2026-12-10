const { centralPrisma } = require('./centralPrisma');
const { withTenantRLS } = require('./rlsContext'); 
const crypto = require('crypto');

function legacyHashAadhaar(plain) {
  return crypto.createHash('sha256')
    .update((plain || '').replace(/\s/g, ''))
    .digest('hex');
}

// Versioned, tenant-scoped keyed HMAC. Never fall back to a plain Aadhaar hash:
// the 12-digit identifier has too little entropy to resist offline enumeration.
function hashAadhaar(plain, tenantId) {
  const clean = String(plain || '').replace(/\s/g, '');
  const key = process.env.AADHAAR_HMAC_KEY;
  if (!/^\d{12}$/.test(clean)) throw new Error('A valid 12-digit Aadhaar number is required.');
  if (!tenantId) throw new Error('Tenant identity is required for Aadhaar HMAC.');
  if (!key || Buffer.byteLength(key, 'utf8') < 32) {
    throw new Error('AADHAAR_HMAC_KEY must be configured with at least 32 bytes before Aadhaar processing.');
  }
  const digest = crypto.createHmac('sha256', key)
    .update(`hrms-aadhaar:v2:${tenantId}:${clean}`, 'utf8')
    .digest('hex');
  return `v2:${digest}`;
}

async function findKycByHash(tenantId, aadhaarHash) {
  if (!tenantId) throw new Error('Central tenant ID is required for KYC lookup.');
  const rows = await withTenantRLS(centralPrisma, tenantId, (tx) => tx.$queryRaw`
    SELECT id, created_at, method, aadhaar_hash, kyc_timestamp,
           name, dob, gender, careof, mobile_encrypted, email_encrypted,
           house, street, loc, vtc, po, subdist, dist, state, country, pc, pht,
           signature_verified_at, signature_certificate_fingerprint, task_id
    FROM   central_kyc_records
    WHERE  tenant_id = ${tenantId}::uuid AND aadhaar_hash = ${aadhaarHash}
  `);
  return rows[0] || null;
}

async function findKycById(tenantId, id) {
  if (!tenantId) throw new Error('Central tenant ID is required for KYC lookup.');
  const rows = await withTenantRLS(centralPrisma, tenantId, (tx) => tx.$queryRaw`
    SELECT id, created_at, method, aadhaar_hash, kyc_timestamp,
           name, dob, gender, careof, mobile_encrypted, email_encrypted,
           house, street, loc, vtc, po, subdist, dist, state, country, pc, pht,
           signature_verified_at, signature_certificate_fingerprint, task_id
    FROM   central_kyc_records
    WHERE  tenant_id = ${tenantId}::uuid AND id = ${id}::uuid
  `);
  return rows[0] || null;
}

async function findKycByAadhaar(tenantId, plainAadhaar) {
  if (!tenantId) throw new Error('Central tenant ID is required for KYC lookup.');
  const currentHash = hashAadhaar(plainAadhaar, tenantId);
  const current = await findKycByHash(tenantId, currentHash);
  if (current) return current;

  const legacyHash = legacyHashAadhaar(plainAadhaar);
  const legacy = await findKycByHash(tenantId, legacyHash);
  if (!legacy) return null;

  try {
    await withTenantRLS(centralPrisma, tenantId, (tx) => tx.$executeRaw`
      UPDATE central_kyc_records
      SET aadhaar_hash = ${currentHash}
      WHERE tenant_id = ${tenantId}::uuid AND id = ${legacy.id}::uuid
        AND aadhaar_hash = ${legacyHash}
    `);
  } catch (error) {
    const concurrent = await findKycByHash(tenantId, currentHash);
    if (!concurrent) throw error;
    return concurrent;
  }
  return findKycByHash(tenantId, currentHash);
}

async function createKycRecord(tenantId, data) {
  if (!tenantId) throw new Error('Central tenant ID is required to create a KYC record.');
  const {
    aadhaarHash, method = 'otp_based',
    kycTimestamp,
    name, dob, gender, careof, mobile_encrypted, email_encrypted,
    house, street, loc, vtc, po, subdist, dist, state, country, pc, pht,
    signatureVerifiedAt, signatureCertificateFingerprint, taskId,
  } = data;

  await withTenantRLS(centralPrisma, tenantId, (tx) => tx.$executeRaw`
    INSERT INTO central_kyc_records (
      tenant_id, method, aadhaar_hash, kyc_timestamp,
      name, dob, gender, careof, mobile_encrypted, email_encrypted,
      house, street, loc, vtc, po, subdist, dist, state, country, pc, pht,
      signature_verified_at, signature_certificate_fingerprint, task_id
    ) VALUES (
      ${tenantId}::uuid, ${method}, ${aadhaarHash},
      ${kycTimestamp || null},
      ${name || null}, ${dob || null}, ${gender || null}, ${careof || null},
      ${mobile_encrypted || null}, ${email_encrypted || null},
      ${house || null}, ${street || null}, ${loc || null}, ${vtc || null},
      ${po || null}, ${subdist || null}, ${dist || null}, ${state || null},
      ${country || 'India'}, ${pc || null}, ${pht || null},
      ${signatureVerifiedAt || null}, ${signatureCertificateFingerprint || null},
      ${taskId || null}
    )
  `);
  return findKycByHash(tenantId, aadhaarHash);
}

async function upsertKycRecord(tenantId, aadhaarHash, data) {
  if (!tenantId) throw new Error('Central tenant ID is required to upsert a KYC record.');
  let existing = await findKycByHash(tenantId, aadhaarHash);

  // One-time, tenant-scoped migration for legacy unkeyed SHA-256 rows. The
  // original Aadhaar is present only in this request; it is never persisted.
  if (!existing && data.legacyAadhaarHash) {
    const legacy = await findKycByHash(tenantId, data.legacyAadhaarHash);
    if (legacy) {
      try {
        await withTenantRLS(centralPrisma, tenantId, (tx) => tx.$executeRaw`
          UPDATE central_kyc_records
          SET aadhaar_hash = ${aadhaarHash}
          WHERE tenant_id = ${tenantId}::uuid AND id = ${legacy.id}::uuid
            AND aadhaar_hash = ${data.legacyAadhaarHash}
        `);
      } catch (error) {
        // A concurrent request may already have upgraded/created the HMAC row.
        existing = await findKycByHash(tenantId, aadhaarHash);
        if (!existing) throw error;
      }
      existing = existing || await findKycByHash(tenantId, aadhaarHash);
    }
  }

  if (existing) {
    const v = (newVal, oldVal) => (newVal !== undefined && newVal !== null) ? newVal : oldVal;
    await withTenantRLS(centralPrisma, tenantId, (tx) => tx.$executeRaw`
      UPDATE central_kyc_records SET
        method            = ${v(data.method,            existing.method)},
        kyc_timestamp     = ${v(data.kycTimestamp,     existing.kyc_timestamp)},
        name              = ${v(data.name,              existing.name)},
        dob               = ${v(data.dob,               existing.dob)},
        gender            = ${v(data.gender,            existing.gender)},
        careof            = ${v(data.careof,            existing.careof)},
        mobile_encrypted  = ${v(data.mobile_encrypted, existing.mobile_encrypted)},
        email_encrypted   = ${v(data.email_encrypted,  existing.email_encrypted)},
        house             = ${v(data.house,             existing.house)},
        street            = ${v(data.street,            existing.street)},
        loc               = ${v(data.loc,               existing.loc)},
        vtc               = ${v(data.vtc,               existing.vtc)},
        po                = ${v(data.po,                existing.po)},
        subdist           = ${v(data.subdist,           existing.subdist)},
        dist              = ${v(data.dist,              existing.dist)},
        state             = ${v(data.state,             existing.state)},
        country           = ${v(data.country,           existing.country)},
        pc                = ${v(data.pc,                existing.pc)},
        pht               = ${v(data.pht,               existing.pht)},
        signature_verified_at = ${v(data.signatureVerifiedAt, existing.signature_verified_at)},
        signature_certificate_fingerprint = ${v(data.signatureCertificateFingerprint, existing.signature_certificate_fingerprint)},
        task_id           = ${v(data.taskId,            existing.task_id)}
      WHERE tenant_id = ${tenantId}::uuid AND id = ${existing.id}::uuid
    `);
    return findKycById(tenantId, existing.id);
  }
  const { legacyAadhaarHash, ...safeData } = data;
  return createKycRecord(tenantId, { aadhaarHash, ...safeData });
}

async function linkKycToEmployee(tenantId, kycId, employeeId) {
  if (!tenantId) throw new Error('Central tenant ID is required to link a KYC record.');
  const updated = await withTenantRLS(centralPrisma, tenantId, (tx) => tx.$executeRaw`
    UPDATE central_kyc_records
    SET    employee_id = ${employeeId}::uuid
    WHERE  tenant_id = ${tenantId}::uuid AND id = ${kycId}::uuid
  `);
  if (updated !== 1) throw new Error('KYC record was not linked: record not found for this tenant.');
}

function getOptionalCentralDB() {
  if (!process.env.CENTRAL_DATABASE_URL) {
    return null;
  }
  return centralPrisma;
}

module.exports = {
  hashAadhaar,
  legacyHashAadhaar,
  findKycByHash,
  findKycByAadhaar,
  findKycById,
  createKycRecord,
  upsertKycRecord,
  linkKycToEmployee,
  getOptionalCentralDB,
};

