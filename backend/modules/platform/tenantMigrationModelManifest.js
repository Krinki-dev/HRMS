'use strict';

// Snapshot sources: Operational 87-model verification matrix and current Central
// Prisma schema. This is a static completeness ledger, not runtime verification.
const OPERATIONAL_MODEL_MANIFEST = Object.freeze([
  {
    name: "branches",
    expectedScope: "direct",
    status: "NEEDS_RECHECK"
  },
  {
    name: "departments",
    expectedScope: "direct",
    status: "NEEDS_RECHECK"
  },
  {
    name: "designations",
    expectedScope: "direct",
    status: "NEEDS_RECHECK"
  },
  {
    name: "employees",
    expectedScope: "direct",
    status: "NEEDS_RECHECK"
  },
  {
    name: "employee_leave_locks",
    expectedScope: "direct",
    status: "NEEDS_RECHECK"
  },
  {
    name: "users",
    expectedScope: "direct",
    status: "NEEDS_RECHECK"
  },
  {
    name: "roles",
    expectedScope: "direct",
    status: "NEEDS_RECHECK"
  },
  {
    name: "shifts",
    expectedScope: "direct",
    status: "NEEDS_RECHECK"
  },
  {
    name: "holidays",
    expectedScope: "direct",
    status: "NEEDS_RECHECK"
  },
  {
    name: "leave_types",
    expectedScope: "direct",
    status: "NEEDS_RECHECK"
  },
  {
    name: "salary_structures",
    expectedScope: "direct",
    status: "NEEDS_RECHECK"
  },
  {
    name: "payroll_runs",
    expectedScope: "direct",
    status: "NEEDS_RECHECK"
  },
  {
    name: "payroll_publication_deliveries",
    expectedScope: "direct",
    status: "NEEDS_RECHECK"
  },
  {
    name: "compliance_filings",
    expectedScope: "direct",
    status: "NEEDS_RECHECK"
  },
  {
    name: "compliance_files",
    expectedScope: "direct",
    status: "NOT_ASSESSED"
  },
  {
    name: "job_requisitions",
    expectedScope: "direct",
    status: "NEEDS_RECHECK"
  },
  {
    name: "job_postings",
    expectedScope: "direct",
    status: "NEEDS_RECHECK"
  },
  {
    name: "candidates",
    expectedScope: "direct",
    status: "NEEDS_RECHECK"
  },
  {
    name: "candidate_onboarding_invites",
    expectedScope: "direct",
    status: "NEEDS_RECHECK"
  },
  {
    name: "candidate_onboarding_consents",
    expectedScope: "direct",
    status: "NEEDS_RECHECK"
  },
  {
    name: "candidate_documents",
    expectedScope: "direct",
    status: "NEEDS_RECHECK"
  },
  {
    name: "appraisal_cycles",
    expectedScope: "direct",
    status: "NEEDS_RECHECK"
  },
  {
    name: "trainings",
    expectedScope: "direct",
    status: "NEEDS_RECHECK"
  },
  {
    name: "assets",
    expectedScope: "direct",
    status: "NEEDS_RECHECK"
  },
  {
    name: "expense_policies",
    expectedScope: "direct",
    status: "NEEDS_RECHECK"
  },
  {
    name: "automation_tasks",
    expectedScope: "direct",
    status: "NEEDS_RECHECK"
  },
  {
    name: "automation_credentials",
    expectedScope: "direct",
    status: "NOT_ASSESSED"
  },
  {
    name: "automation_schedules",
    expectedScope: "direct",
    status: "NOT_ASSESSED"
  },
  {
    name: "notification_config",
    expectedScope: "direct",
    status: "NEEDS_RECHECK"
  },
  {
    name: "accounting_integrations",
    expectedScope: "direct",
    status: "NOT_ASSESSED"
  },
  {
    name: "backup_config",
    expectedScope: "direct",
    status: "NOT_ASSESSED"
  },
  {
    name: "tenant_db_config",
    expectedScope: "direct",
    status: "NOT_ASSESSED"
  },
  {
    name: "tenant_branding",
    expectedScope: "direct",
    status: "NOT_ASSESSED"
  },
  {
    name: "audit_logs",
    expectedScope: "direct",
    status: "NEEDS_RECHECK"
  },
  {
    name: "temp_exports",
    expectedScope: "direct",
    status: "NOT_ASSESSED"
  },
  {
    name: "announcements",
    expectedScope: "direct",
    status: "NEEDS_RECHECK"
  },
  {
    name: "surveys",
    expectedScope: "direct",
    status: "NOT_ASSESSED"
  },
  {
    name: "employee_onboarding_draft",
    expectedScope: "direct",
    status: "NEEDS_RECHECK"
  },
  {
    name: "employee_documents",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK"
  },
  {
    name: "employee_bank_accounts",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK"
  },
  {
    name: "password_resets",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK"
  },
  {
    name: "token_blacklist",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK"
  },
  {
    name: "employee_shifts",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK"
  },
  {
    name: "attendance",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK"
  },
  {
    name: "leave_balances",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK"
  },
  {
    name: "leave_applications",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK"
  },
  {
    name: "employee_salaries",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK"
  },
  {
    name: "payslips",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK"
  },
  {
    name: "employee_transfers",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK"
  },
  {
    name: "employee_exits",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK"
  },
  {
    name: "exit_checklist_items",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK"
  },
  {
    name: "candidate_stage_history",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK"
  },
  {
    name: "interviews",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK"
  },
  {
    name: "interview_feedback",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK"
  },
  {
    name: "offers",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK"
  },
  {
    name: "performance_goals",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK"
  },
  {
    name: "appraisals",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK"
  },
  {
    name: "training_nominations",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK"
  },
  {
    name: "training_attendance",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK"
  },
  {
    name: "training_feedback",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK"
  },
  {
    name: "training_certificates",
    expectedScope: "dependent",
    status: "NOT_ASSESSED"
  },
  {
    name: "asset_allocations",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK"
  },
  {
    name: "expense_items",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK"
  },
  {
    name: "automation_logs",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK"
  },
  {
    name: "automation_screenshots",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK"
  },
  {
    name: "announcement_reads",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK"
  },
  {
    name: "survey_questions",
    expectedScope: "dependent",
    status: "NOT_ASSESSED"
  },
  {
    name: "survey_responses",
    expectedScope: "dependent",
    status: "NOT_ASSESSED"
  },
  {
    name: "employee_addresses",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK"
  },
  {
    name: "employee_education",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK"
  },
  {
    name: "employee_family",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK"
  },
  {
    name: "employee_prev_employment",
    expectedScope: "dependent",
    status: "NEEDS_RECHECK"
  },
  {
    name: "companies",
    expectedScope: "root",
    status: "NEEDS_RECHECK"
  },
  {
    name: "otp_store",
    expectedScope: "schema_unlinked",
    status: "NEEDS_RECHECK"
  },
  {
    name: "temp_auth_tokens",
    expectedScope: "schema_unlinked",
    status: "NOT_ASSESSED"
  },
  {
    name: "regularization_requests",
    expectedScope: "schema_unlinked",
    status: "NEEDS_RECHECK"
  },
  {
    name: "compoff_records",
    expectedScope: "schema_unlinked",
    status: "NOT_ASSESSED"
  },
  {
    name: "leave_encashments",
    expectedScope: "schema_unlinked",
    status: "NEEDS_RECHECK"
  },
  {
    name: "payroll_bonuses",
    expectedScope: "schema_unlinked",
    status: "NEEDS_RECHECK"
  },
  {
    name: "fnf_settlements",
    expectedScope: "schema_unlinked",
    status: "NEEDS_RECHECK"
  },
  {
    name: "tds_declarations",
    expectedScope: "schema_unlinked",
    status: "NEEDS_RECHECK"
  },
  {
    name: "pt_slabs",
    expectedScope: "schema_unlinked",
    status: "NEEDS_RECHECK"
  },
  {
    name: "lwf_rules",
    expectedScope: "schema_unlinked",
    status: "NEEDS_RECHECK"
  },
  {
    name: "expense_claims",
    expectedScope: "schema_unlinked",
    status: "NEEDS_RECHECK"
  },
  {
    name: "portal_urls",
    expectedScope: "schema_unlinked",
    status: "NOT_ASSESSED"
  },
  {
    name: "sync_conflict_logs",
    expectedScope: "schema_unlinked",
    status: "NOT_ASSESSED"
  },
  {
    name: "system_logs",
    expectedScope: "schema_unlinked",
    status: "NOT_ASSESSED"
  }
]);

const CENTRAL_MODEL_MANIFEST = Object.freeze([
  {
    name: "tenants",
    expectedScope: "tenant_root",
    queryableByOperationalInventory: false
  },
  {
    name: "backup_config",
    expectedScope: "tenant_owned_legacy_config",
    queryableByOperationalInventory: false
  },
  {
    name: "tenant_db_config",
    expectedScope: "tenant_owned_legacy_config",
    queryableByOperationalInventory: false
  },
  {
    name: "tenant_modules",
    expectedScope: "tenant_owned",
    queryableByOperationalInventory: false
  },
  {
    name: "central_user_index",
    expectedScope: "tenant_owned_identity_index",
    queryableByOperationalInventory: false
  },
  {
    name: "tenant_branch_links",
    expectedScope: "tenant_owned",
    queryableByOperationalInventory: false
  },
  {
    name: "central_kyc_records",
    expectedScope: "tenant_owned_nullable_cross_database_employee",
    queryableByOperationalInventory: false
  },
  {
    name: "central_gst_records",
    expectedScope: "global_gstin_reference",
    queryableByOperationalInventory: false
  },
  {
    name: "platform_settings",
    expectedScope: "platform_global",
    queryableByOperationalInventory: false
  },
  {
    name: "platform_admin_audit_logs",
    expectedScope: "platform_global_actor_reference",
    queryableByOperationalInventory: false
  },
  {
    name: "tenant_pricing_configs",
    expectedScope: "tenant_owned",
    queryableByOperationalInventory: false
  },
  {
    name: "invoices",
    expectedScope: "tenant_owned",
    queryableByOperationalInventory: false
  },
  {
    name: "payment_orders",
    expectedScope: "tenant_owned_invoice_pair",
    queryableByOperationalInventory: false
  },
  {
    name: "payment_webhook_events",
    expectedScope: "global_provider_inbox",
    queryableByOperationalInventory: false
  },
  {
    name: "billing_events",
    expectedScope: "tenant_owned",
    queryableByOperationalInventory: false
  },
  {
    name: "company_documents",
    expectedScope: "tenant_owned",
    queryableByOperationalInventory: false
  },
  {
    name: "company_document_reviews",
    expectedScope: "tenant_owned_document_tenant_pair",
    queryableByOperationalInventory: false
  },
  {
    name: "tenant_migration_jobs",
    expectedScope: "tenant_owned_actor_email",
    queryableByOperationalInventory: false
  },
  {
    name: "candidate_verification_sessions",
    expectedScope: "tenant_owned_company_scoped_candidate_or_employee",
    queryableByOperationalInventory: false
  },
  {
    name: "candidate_verification_consent_events",
    expectedScope: "tenant_owned_session_event_candidate_or_employee",
    queryableByOperationalInventory: false
  }
]);

const MODEL_MANIFEST_SNAPSHOT = Object.freeze({
  operationalSchemaBlob: 'b8e822ecca1947786cf07513f20e67835e2415f9',
  operationalMatrixBlob: '394e97ab43c2face36ec59c16ac47234ed9e74f4',
  centralSchemaBlob: '8dfc045665b204abb6952f1567fb2ee2fc7e5ebe',
  operationalModelCount: 87,
  centralModelCount: 20,
  operationalStatusCounts: Object.freeze({ NEEDS_RECHECK: 70, NOT_ASSESSED: 17 }),
});

module.exports = { OPERATIONAL_MODEL_MANIFEST, CENTRAL_MODEL_MANIFEST, MODEL_MANIFEST_SNAPSHOT };
