'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Pool } = require('pg');
const { inspectTenantMigration } = require('../modules/platform/tenantMigrationInventory');

const databaseUrl = process.env.TENANT_MIGRATION_TEST_DATABASE_URL;
const quoteIdentifier = (value) => '"' + String(value).replace(/"/g, '""') + '"';

test('checks employee-mediated attendance, FNF, leave and expense references in PostgreSQL', {
  skip: !databaseUrl && 'TENANT_MIGRATION_TEST_DATABASE_URL is not configured',
}, async () => {
  const suffix = randomUUID().replace(/-/g, '').slice(0, 12);
  const sourceSchema = `mh_src_${suffix}`;
  const destinationSchema = `mh_dst_${suffix}`;
  const centralSchema = `mh_central_${suffix}`;
  const tenantId = randomUUID();
  const companyId = randomUUID();
  const otherCompanyId = randomUUID();
  const otherTenantId = randomUUID();
  const employeeId = randomUUID();
  const otherEmployeeId = randomUUID();
  const thirdEmployeeId = randomUUID();
  const fourthEmployeeId = randomUUID();
  const employeeInOtherCompanyId = randomUUID();
  const validKycId = randomUUID();
  const otherTenantKycId = randomUUID();
  const missingKycId = randomUUID();
  const crossCompanyKycId = randomUUID();
  const missingEmployeeKycId = randomUUID();
  const leaveApplicationId = randomUUID();
  const leaveTypeId = randomUUID();
  const leaveBalanceId = randomUUID();
  const exitId = randomUUID();
  const payslipId = randomUUID();
  const missingId = randomUUID();
  const candidateId = randomUUID();
  const interviewId = randomUUID();
  const malformedInterviewId = randomUUID();
  const ownedInterviewerId = randomUUID();
  const otherInterviewerId = randomUUID();
  const otherDocumentId = randomUUID();
  const validDocumentId = randomUUID();
  const crossUploadedDocumentId = randomUUID();
  const missingUploadedDocumentId = randomUUID();
  const employeeDocumentId = randomUUID();
  const crossEmployeeDocumentId = randomUUID();
  const inviteId = randomUUID();
  const validInvoiceId = randomUUID();
  const otherInvoiceId = randomUUID();
  const candidateSessionId = randomUUID();
  const employeeSessionId = randomUUID();
  const invalidCandidateSessionId = randomUUID();
  const consentMissingSessionId = randomUUID();
  const pool = new Pool({ connectionString: databaseUrl });

  try {
    await pool.query(`CREATE SCHEMA ${quoteIdentifier(sourceSchema)}`);
    await pool.query(`CREATE SCHEMA ${quoteIdentifier(destinationSchema)}`);
    await pool.query(`CREATE SCHEMA ${quoteIdentifier(centralSchema)}`);
    await pool.query(`
      CREATE TABLE ${quoteIdentifier(sourceSchema)}.companies (
        id UUID PRIMARY KEY, gstin TEXT, pan TEXT
      );
      CREATE TABLE ${quoteIdentifier(sourceSchema)}.employees (
        id UUID PRIMARY KEY, company_id UUID NOT NULL REFERENCES ${quoteIdentifier(sourceSchema)}.companies(id), central_kyc_id UUID
      );
      CREATE TABLE ${quoteIdentifier(sourceSchema)}.users (
        id UUID PRIMARY KEY, company_id UUID NOT NULL
      );
      CREATE TABLE ${quoteIdentifier(sourceSchema)}.candidates (
        id UUID PRIMARY KEY, company_id UUID NOT NULL
      );
      CREATE TABLE ${quoteIdentifier(sourceSchema)}.interviews (
        id UUID PRIMARY KEY, candidate_id UUID NOT NULL, interviewer_ids TEXT NOT NULL
      );
      CREATE TABLE ${quoteIdentifier(sourceSchema)}.interview_feedback (
        id UUID PRIMARY KEY, interview_id UUID NOT NULL, interviewer_id UUID NOT NULL
      );

      CREATE TABLE ${quoteIdentifier(centralSchema)}.tenants (id UUID PRIMARY KEY);
      CREATE TABLE ${quoteIdentifier(centralSchema)}.central_kyc_records (id UUID PRIMARY KEY, tenant_id UUID, employee_id UUID);
      CREATE TABLE ${quoteIdentifier(centralSchema)}.central_user_index (id UUID PRIMARY KEY, company_id UUID, user_id UUID, is_platform_admin BOOLEAN NOT NULL DEFAULT FALSE);
      CREATE TABLE ${quoteIdentifier(centralSchema)}.backup_config (id UUID PRIMARY KEY, company_id UUID NOT NULL);
      CREATE TABLE ${quoteIdentifier(centralSchema)}.tenant_db_config (id UUID PRIMARY KEY, company_id UUID NOT NULL);
      CREATE TABLE ${quoteIdentifier(centralSchema)}.backup_retention_holds (
        id UUID PRIMARY KEY, tenant_id UUID, placed_by UUID, released_by UUID
      );
      CREATE TABLE ${quoteIdentifier(centralSchema)}.backup_retention_archive_evidence (
        id UUID PRIMARY KEY, tenant_id UUID, backup_year INTEGER, provider TEXT, sha256 TEXT
      );
      CREATE TABLE ${quoteIdentifier(centralSchema)}.tenant_migration_jobs (
        id UUID PRIMARY KEY, tenant_id UUID
      );
      CREATE TABLE ${quoteIdentifier(centralSchema)}.tenant_migration_job_state (
        job_id UUID, phase TEXT, lease_token_hash TEXT, lease_expires_at TIMESTAMPTZ
      );
      CREATE TABLE ${quoteIdentifier(centralSchema)}.candidate_verification_sessions (
        id UUID PRIMARY KEY, tenant_id UUID NOT NULL, company_id UUID NOT NULL,
        candidate_id UUID, employee_id UUID, subject_type TEXT NOT NULL, created_by UUID
      );
      CREATE TABLE ${quoteIdentifier(centralSchema)}.candidate_verification_consent_events (
        id UUID PRIMARY KEY, tenant_id UUID NOT NULL, session_id UUID NOT NULL,
        candidate_id UUID, employee_id UUID, subject_type TEXT NOT NULL
      );
      CREATE TABLE ${quoteIdentifier(centralSchema)}.company_documents (id UUID PRIMARY KEY, tenant_id UUID NOT NULL, uploaded_by UUID);
      CREATE TABLE ${quoteIdentifier(centralSchema)}.company_document_reviews (id UUID PRIMARY KEY, document_id UUID NOT NULL, tenant_id UUID NOT NULL);
      CREATE TABLE ${quoteIdentifier(centralSchema)}.invoices (id UUID PRIMARY KEY, tenant_id UUID NOT NULL);
      CREATE TABLE ${quoteIdentifier(centralSchema)}.payment_orders (id UUID PRIMARY KEY, tenant_id UUID NOT NULL, invoice_id UUID);
      CREATE TABLE ${quoteIdentifier(sourceSchema)}.candidate_onboarding_invites (
        id UUID PRIMARY KEY, company_id UUID NOT NULL, candidate_id UUID NOT NULL
      );
      CREATE TABLE ${quoteIdentifier(sourceSchema)}.employee_documents (
        id UUID PRIMARY KEY, employee_id UUID NOT NULL
      );
      CREATE TABLE ${quoteIdentifier(sourceSchema)}.announcements (
        id UUID PRIMARY KEY, company_id UUID NOT NULL, audience_type TEXT NOT NULL, audience_ids TEXT NOT NULL
      );
      CREATE TABLE ${quoteIdentifier(sourceSchema)}.audit_logs (
        id UUID PRIMARY KEY, company_id UUID, user_id UUID, record_type TEXT, record_id TEXT
      );
      CREATE TABLE ${quoteIdentifier(sourceSchema)}.attendance (
        id UUID PRIMARY KEY, employee_id UUID NOT NULL, leave_application_id UUID
      );
      CREATE TABLE ${quoteIdentifier(sourceSchema)}.leave_types (
        id UUID PRIMARY KEY, company_id UUID NOT NULL
      );
      CREATE TABLE ${quoteIdentifier(sourceSchema)}.leave_policy_versions (
        id UUID PRIMARY KEY, leave_type_id UUID NOT NULL
      );
      CREATE TABLE ${quoteIdentifier(sourceSchema)}.leave_balances (
        id UUID PRIMARY KEY, company_id UUID NOT NULL, employee_id UUID NOT NULL, leave_type_id UUID NOT NULL
      );
      CREATE TABLE ${quoteIdentifier(sourceSchema)}.leave_applications (
        id UUID PRIMARY KEY, company_id UUID NOT NULL, employee_id UUID NOT NULL, leave_type_id UUID NOT NULL, policy_version_id UUID
      );
      CREATE TABLE ${quoteIdentifier(sourceSchema)}.employee_exits (
        id UUID PRIMARY KEY, employee_id UUID NOT NULL
      );
      CREATE TABLE ${quoteIdentifier(sourceSchema)}.payslips (
        id UUID PRIMARY KEY, company_id UUID NOT NULL, employee_id UUID NOT NULL
      );
      CREATE TABLE ${quoteIdentifier(sourceSchema)}.fnf_settlements (
        id UUID PRIMARY KEY, company_id UUID NOT NULL, employee_id UUID NOT NULL, exit_id UUID NOT NULL, payslip_id UUID
      );
      CREATE TABLE ${quoteIdentifier(sourceSchema)}.leave_encashments (
        id UUID PRIMARY KEY, company_id UUID NOT NULL, employee_id UUID NOT NULL, payslip_id UUID
      );
      CREATE TABLE ${quoteIdentifier(sourceSchema)}.expense_claims (
        id UUID PRIMARY KEY, company_id UUID NOT NULL, employee_id UUID NOT NULL, payslip_id UUID
      );
    `);
    await pool.query(
      `INSERT INTO ${quoteIdentifier(sourceSchema)}.companies (id, gstin, pan)
       VALUES ($1, '29ABCDE1234F1Z5', 'ABCDE1234F'), ($2, '27FGHIJ5678K1Z5', 'FGHIJ5678K')`,
      [companyId, otherCompanyId]
    );
    await pool.query(
      `INSERT INTO ${quoteIdentifier(sourceSchema)}.employees (id, company_id, central_kyc_id)
       VALUES ($1, $2, $3), ($4, $2, $3), ($5, $2, $6), ($7, $2, $8), ($9, $10, NULL)`,
      [employeeId, companyId, validKycId, otherEmployeeId, thirdEmployeeId, missingKycId,
       fourthEmployeeId, otherTenantKycId, employeeInOtherCompanyId, otherCompanyId]
    );
    await pool.query(
      `INSERT INTO ${quoteIdentifier(sourceSchema)}.users (id, company_id) VALUES ($1, $3), ($2, $4)`,
      [ownedInterviewerId, otherInterviewerId, companyId, otherCompanyId]
    );
    await pool.query(
      `INSERT INTO ${quoteIdentifier(sourceSchema)}.candidates (id, company_id) VALUES ($1, $2)`,
      [candidateId, companyId]
    );
    await pool.query(
      `INSERT INTO ${quoteIdentifier(sourceSchema)}.interviews (id, candidate_id, interviewer_ids) VALUES ($1, $2, $3), ($4, $2, $5)`,
      [interviewId, candidateId, JSON.stringify([ownedInterviewerId, missingId]), malformedInterviewId, '{invalid-json']
    );
    await pool.query(
      `INSERT INTO ${quoteIdentifier(sourceSchema)}.interview_feedback (id, interview_id, interviewer_id) VALUES ($1, $2, $3), ($4, $2, $5)`,
      [randomUUID(), interviewId, ownedInterviewerId, randomUUID(), otherInterviewerId]
    );
    await pool.query(
      `INSERT INTO ${quoteIdentifier(sourceSchema)}.candidate_onboarding_invites (id, company_id, candidate_id) VALUES ($1, $2, $3)`,
      [inviteId, companyId, candidateId]
    );
    await pool.query(
      `INSERT INTO ${quoteIdentifier(sourceSchema)}.employee_documents (id, employee_id) VALUES ($1, $2), ($3, $4)`,
      [employeeDocumentId, employeeId, crossEmployeeDocumentId, employeeInOtherCompanyId]
    );
    await pool.query(
      `INSERT INTO ${quoteIdentifier(sourceSchema)}.announcements (id, company_id, audience_type, audience_ids)
       VALUES ($1, $2, 'all', '[]'), ($3, $2, 'specific', $4), ($5, $2, 'specific', $6),
              ($7, $2, 'specific', $8), ($9, $2, 'specific', '{invalid-json'),
              ($10, $2, 'department', '[]'), ($11, $2, 'specific', '[]'), ($12, $2, 'all', $13)`,
      [randomUUID(), companyId, randomUUID(), JSON.stringify([ownedInterviewerId]),
       randomUUID(), JSON.stringify([missingId]), randomUUID(), JSON.stringify([otherInterviewerId]),
       randomUUID(), randomUUID(), randomUUID(), randomUUID(), JSON.stringify([ownedInterviewerId])]
    );
    await pool.query(
      `INSERT INTO ${quoteIdentifier(sourceSchema)}.audit_logs (id, company_id, user_id, record_type, record_id)
       VALUES ($1, $2, $3, 'employee', $4), ($5, $2, $3, 'employee', $6),
              ($7, $2, $3, 'candidate_documents', $8), ($9, $2, $3, 'candidate_documents', $10),
              ($11, $2, $3, 'candidate_onboarding_invite', $12),
              ($13, $2, $3, 'employee_document', $14), ($15, $2, $3, 'employee_document', $16),
              ($17, $2, $3, 'attendance', '2026-12-24'), ($18, $2, $3, 'leave_balances', '2026'),
              ($19, $2, $3, 'unknown_model', 'opaque-id')`,
      [randomUUID(), companyId, ownedInterviewerId, employeeId, randomUUID(), employeeInOtherCompanyId,
       randomUUID(), candidateId, randomUUID(), missingId, randomUUID(), inviteId,
       randomUUID(), employeeDocumentId, randomUUID(), crossEmployeeDocumentId,
       randomUUID(), randomUUID(), randomUUID()]
    );
    await pool.query(
      `INSERT INTO ${quoteIdentifier(sourceSchema)}.audit_logs (id, company_id, user_id, record_type, record_id) VALUES ($1, NULL, NULL, 'employee', $2)`,
      [randomUUID(), employeeId]
    );
    await pool.query(
      `INSERT INTO ${quoteIdentifier(sourceSchema)}.leave_types (id, company_id) VALUES ($1, $2)`,
      [leaveTypeId, companyId]
    );
    await pool.query(
      `INSERT INTO ${quoteIdentifier(sourceSchema)}.leave_balances (id, company_id, employee_id, leave_type_id) VALUES ($1, $2, $3, $4)`,
      [leaveBalanceId, companyId, employeeId, leaveTypeId]
    );
    await pool.query(
      `INSERT INTO ${quoteIdentifier(sourceSchema)}.leave_applications (id, company_id, employee_id, leave_type_id, policy_version_id) VALUES ($1, $2, $3, $4, NULL)`,
      [leaveApplicationId, companyId, otherEmployeeId, leaveTypeId]
    );
    await pool.query(
      `INSERT INTO ${quoteIdentifier(sourceSchema)}.attendance (id, employee_id, leave_application_id)
       VALUES ($1, $2, $3), ($4, $2, $5)`,
      [randomUUID(), employeeId, leaveApplicationId, randomUUID(), missingId]
    );
    await pool.query(
      `INSERT INTO ${quoteIdentifier(sourceSchema)}.employee_exits (id, employee_id) VALUES ($1, $2)`,
      [exitId, otherEmployeeId]
    );
    await pool.query(
      `INSERT INTO ${quoteIdentifier(sourceSchema)}.payslips (id, company_id, employee_id) VALUES ($1, $2, $3)`,
      [payslipId, otherCompanyId, otherEmployeeId]
    );
    await pool.query(
      `INSERT INTO ${quoteIdentifier(sourceSchema)}.fnf_settlements (id, company_id, employee_id, exit_id, payslip_id)
       VALUES ($1, $2, $3, $4, $5)`,
      [randomUUID(), companyId, employeeId, exitId, payslipId]
    );
    await pool.query(
      `INSERT INTO ${quoteIdentifier(sourceSchema)}.leave_encashments (id, company_id, employee_id, payslip_id) VALUES ($1, $2, $3, $4)`,
      [randomUUID(), companyId, employeeId, payslipId]
    );
    await pool.query(
      `INSERT INTO ${quoteIdentifier(sourceSchema)}.expense_claims (id, company_id, employee_id, payslip_id) VALUES ($1, $2, $3, $4)`,
      [randomUUID(), companyId, employeeId, missingId]
    );


    await pool.query(`INSERT INTO ${quoteIdentifier(centralSchema)}.tenants (id) VALUES ($1), ($2)`, [tenantId, otherTenantId]);
    await pool.query(
      `INSERT INTO ${quoteIdentifier(centralSchema)}.central_kyc_records (id, tenant_id, employee_id)
       VALUES ($1, $4, $2), ($3, $4, $5), ($6, $4, $7), ($8, $9, $2), ($10, NULL, NULL)`,
      [validKycId, employeeId, crossCompanyKycId, tenantId, employeeInOtherCompanyId, missingEmployeeKycId, missingId,
       otherTenantKycId, otherTenantId, randomUUID()]
    );
    await pool.query(
      `INSERT INTO ${quoteIdentifier(centralSchema)}.central_user_index (id, company_id, user_id, is_platform_admin)
       VALUES ($1, $3, $2, FALSE), ($4, $3, $5, FALSE), ($6, $3, $7, FALSE), ($8, $3, $9, TRUE)`,
      [randomUUID(), ownedInterviewerId, tenantId, randomUUID(), otherInterviewerId, randomUUID(), missingId, randomUUID(), randomUUID()]
    );
    await pool.query(`INSERT INTO ${quoteIdentifier(centralSchema)}.backup_config (id, company_id) VALUES ($1, $2)`, [randomUUID(), tenantId]);
    await pool.query(`INSERT INTO ${quoteIdentifier(centralSchema)}.tenant_db_config (id, company_id) VALUES ($1, $2)`, [randomUUID(), tenantId]);
    await pool.query(
      `INSERT INTO ${quoteIdentifier(centralSchema)}.candidate_verification_sessions
       (id, tenant_id, company_id, candidate_id, employee_id, subject_type, created_by)
       VALUES ($1, $4, $5, $2, NULL, 'candidate', $6), ($3, $4, $5, NULL, $7, 'employee', $8),
              ($9, $4, $5, $10, NULL, 'candidate', NULL)`,
      [candidateSessionId, candidateId, employeeSessionId, tenantId, companyId, ownedInterviewerId,
       employeeId, otherInterviewerId, invalidCandidateSessionId, missingId]
    );
    await pool.query(
      `INSERT INTO ${quoteIdentifier(centralSchema)}.candidate_verification_consent_events
       (id, tenant_id, session_id, candidate_id, employee_id, subject_type)
       VALUES ($1, $4, $2, $5, NULL, 'candidate'), ($3, $4, $2, $6, NULL, 'candidate'),
              ($7, $4, $8, $5, NULL, 'candidate')`,
      [randomUUID(), candidateSessionId, randomUUID(), tenantId, candidateId, missingId,
       randomUUID(), consentMissingSessionId]
    );
    await pool.query(
      `INSERT INTO ${quoteIdentifier(centralSchema)}.company_documents (id, tenant_id, uploaded_by)
       VALUES ($1, $3, $5), ($2, $4, $6), ($7, $3, $6), ($8, $3, $9)`,
      [validDocumentId, otherDocumentId, tenantId, otherCompanyId, ownedInterviewerId, otherInterviewerId, crossUploadedDocumentId, missingUploadedDocumentId, missingId]
    );
    await pool.query(
      `INSERT INTO ${quoteIdentifier(centralSchema)}.company_document_reviews (id, document_id, tenant_id)
       VALUES ($1, $2, $4), ($3, $5, $4), ($6, $7, $4)`,
      [randomUUID(), validDocumentId, randomUUID(), tenantId, otherDocumentId, randomUUID(), missingId]
    );
    await pool.query(
      `INSERT INTO ${quoteIdentifier(centralSchema)}.invoices (id, tenant_id) VALUES ($1, $3), ($2, $4)`,
      [validInvoiceId, otherInvoiceId, tenantId, otherCompanyId]
    );
    await pool.query(
      `INSERT INTO ${quoteIdentifier(centralSchema)}.payment_orders (id, tenant_id, invoice_id)
       VALUES ($1, $3, $2), ($4, $3, $5), ($6, $3, $7)`,
      [randomUUID(), validInvoiceId, tenantId, randomUUID(), otherInvoiceId, randomUUID(), missingId]
    );

    const result = await inspectTenantMigration({
      databaseUrl,
      centralDatabaseUrl: databaseUrl,
      centralSchema,
      tenantId,
      gstin: '29ABCDE1234F1Z5',
      pan: 'ABCDE1234F',
      sourceSchema,
      destinationSchema,
    });
    const checks = new Map(result.multiHopLogicalReferences.map((item) => [item.id, item]));
    assert.equal(checks.get('attendance.leave_application_id->leave_applications.employee_id').crossEmployeeReferenceRows, 1);
    assert.equal(checks.get('attendance.leave_application_id->leave_applications.employee_id').missingReferenceRows, 1);
    assert.equal(checks.get('fnf_settlements.exit_id->employee_exits.employee_id').crossEmployeeReferenceRows, 1);
    assert.equal(checks.get('fnf_settlements.payslip_id->payslips.employee_id').crossEmployeeReferenceRows, 1);
    assert.equal(checks.get('leave_encashments.payslip_id->payslips.employee_id').crossEmployeeReferenceRows, 1);
    assert.equal(checks.get('expense_claims.payslip_id->payslips.employee_id').missingReferenceRows, 1);
    const announcementAudience = result.announcementAudienceReferences[0];
    assert.equal(announcementAudience.malformedAudienceRows, 1);
    assert.equal(announcementAudience.invalidAudienceTypeRows, 1);
    assert.equal(announcementAudience.allAudienceWithIdsRows, 1);
    assert.equal(announcementAudience.specificAudienceEmptyRows, 1);
    assert.equal(announcementAudience.missingUserRows, 1);
    assert.equal(announcementAudience.crossCompanyUserRows, 1);
    assert.equal(result.summary.announcementAudienceReferenceViolationCount, 6);
    assert.equal(result.summary.deferredLogicalReferenceCount, 1);
    const auditChecks = new Map(result.auditLogRecordReferences.map((item) => [item.recordType, item]));
    assert.equal(auditChecks.get('employee').crossCompanyTargetRows, 1);
    assert.equal(auditChecks.get('candidate_documents').missingTargetRows, 1);
    assert.equal(auditChecks.get('candidate_onboarding_invite').missingTargetRows, 0);
    assert.equal(auditChecks.get('employee_document').crossCompanyTargetRows, 1);
    assert.equal(result.auditLogNonRelationalLabelRows, 2);
    assert.equal(result.auditLogUnscopedRows, 1);
    assert.ok(result.auditLogRecordUnresolved.some((item) => item.recordType === 'unknown_model'));
    const actorChecks = new Map(result.interviewActorReferences.map((item) => [item.id, item]));
    assert.equal(actorChecks.get('interviews.interviewer_ids->users.id').malformedCollectionRows, 1);
    assert.equal(actorChecks.get('interviews.interviewer_ids->users.id').missingInterviewerRows, 1);
    assert.equal(actorChecks.get('interview_feedback.interviewer_id->users.id+interviews.interviewer_ids').crossTenantInterviewerRows, 1);
    assert.equal(actorChecks.get('interview_feedback.interviewer_id->users.id+interviews.interviewer_ids').unassignedFeedbackRows, 1);
    assert.equal(result.summary.logicalReferenceViolationCount >= 6, true);
    const centralChecks = new Map(result.centralReferences.map((item) => [item.id, item]));
    assert.deepEqual(centralChecks.get('Central central_kyc_records.employee_id'), { id: 'Central central_kyc_records.employee_id', missingRows: 1, crossCompanyRows: 1 });
    assert.deepEqual(centralChecks.get('employees.central_kyc_id->Central central_kyc_records.id'), { id: 'employees.central_kyc_id->Central central_kyc_records.id', missingKycRows: 1, crossTenantKycRows: 1, employeeMismatchRows: 1 });
    assert.deepEqual(centralChecks.get('Central central_user_index.user_id'), { id: 'Central central_user_index.user_id', missingRows: 1, crossCompanyRows: 1 });
    assert.deepEqual(centralChecks.get('Central company_documents.uploaded_by'), { id: 'Central company_documents.uploaded_by', missingRows: 1, crossCompanyRows: 1 });
    assert.equal(centralChecks.get('Central candidate_verification_sessions').missingCandidateRows, 1);
    assert.equal(centralChecks.get('Central candidate_verification_sessions').crossCompanyCreatorRows, 1);
    assert.equal(centralChecks.get('Central candidate_verification_consent_events').missingSessionRows, 1);
    assert.equal(centralChecks.get('Central candidate_verification_consent_events').mismatchedSubjectRows, 1);
    assert.equal(centralChecks.get('Central company_document_reviews.document_id/tenant_id').missingRows, 1);
    assert.equal(centralChecks.get('Central company_document_reviews.document_id/tenant_id').crossTenantRows, 1);
    assert.equal(centralChecks.get('Central payment_orders.invoice_id/tenant_id').missingRows, 1);
    assert.equal(centralChecks.get('Central payment_orders.invoice_id/tenant_id').crossTenantRows, 1);
    assert.equal(centralChecks.get('Central backup_config.company_id').missingTenantRows, 0);
    assert.equal(centralChecks.get('Central tenant_db_config.company_id').missingTenantRows, 0);
    assert.equal(result.summary.centralReferenceUnresolvedCount, 0);
    assert.equal(result.legacyUnscopedKycRows, 1);
    assert.equal(result.copyAllowed, false);
    assert.ok(result.blockers.some((item) => item.includes('missing parents, cross-company links or cross-employee links')));
  } finally {
    await pool.query(`DROP SCHEMA IF EXISTS ${quoteIdentifier(sourceSchema)} CASCADE`);
    await pool.query(`DROP SCHEMA IF EXISTS ${quoteIdentifier(destinationSchema)} CASCADE`);
    await pool.query(`DROP SCHEMA IF EXISTS ${quoteIdentifier(centralSchema)} CASCADE`);
    await pool.end();
  }
});
