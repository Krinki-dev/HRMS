-- GAP-0002: complete default-deny Operational tenant RLS policy set.
-- The release migration runner sets search_path to the selected Operational schema.
-- This file is intentionally schema-relative so it can be applied to a shared or
-- dedicated Operational schema without hard-coding public or a tenant schema name.
-- FORCE RLS is applied to every Prisma model; unresolved global/platform-only tables
-- receive explicit deny policies. Unmapped runtime logins remain fail-closed.
BEGIN;
DO $preflight$
DECLARE target_schema TEXT := current_schema();
DECLARE expected_table TEXT;
DECLARE missing_tables TEXT[] := ARRAY[]::TEXT[];
DECLARE has_invalid_user_role BOOLEAN := FALSE;
DECLARE has_invalid_role_scope BOOLEAN := FALSE;
BEGIN
  IF target_schema IS NULL OR target_schema IN ('pg_catalog', 'information_schema', 'hrms_security') THEN
    RAISE EXCEPTION 'GAP-0002 RLS requires a tenant Operational schema';
  END IF;
  FOREACH expected_table IN ARRAY ARRAY['companies', 'branches', 'departments', 'designations', 'employees', 'employee_photo_consents', 'employee_leave_locks', 'users', 'roles', 'otp_store', 'shifts', 'employee_shifts', 'holidays', 'regularization_requests', 'leave_types', 'leave_balances', 'leave_applications', 'leave_encashments', 'salary_structures', 'employee_salaries', 'payroll_runs', 'payslips', 'payroll_publication_deliveries', 'payroll_bonuses', 'fnf_settlements', 'tds_declarations', 'compliance_filings', 'compliance_files', 'job_requisitions', 'job_postings', 'candidates', 'candidate_onboarding_invites', 'candidate_onboarding_consents', 'candidate_documents', 'appraisal_cycles', 'trainings', 'assets', 'expense_claims', 'expense_policies', 'automation_tasks', 'automation_credentials', 'automation_schedules', 'notification_config', 'accounting_integrations', 'backup_config', 'tenant_db_config', 'tenant_branding', 'audit_logs', 'temp_exports', 'announcements', 'surveys', 'employee_onboarding_draft', 'shift_swap_requests', 'employee_shift_overrides', 'employee_documents', 'employee_bank_accounts', 'password_resets', 'token_blacklist', 'attendance', 'employee_transfers', 'employee_exits', 'exit_checklist_items', 'candidate_stage_history', 'interviews', 'interview_feedback', 'offers', 'performance_goals', 'appraisals', 'training_nominations', 'training_attendance', 'training_feedback', 'training_certificates', 'asset_allocations', 'expense_items', 'automation_logs', 'automation_screenshots', 'announcement_reads', 'survey_questions', 'survey_responses', 'employee_addresses', 'employee_education', 'employee_family', 'employee_prev_employment', 'leave_policy_versions', 'temp_auth_tokens', 'compoff_records', 'pt_slabs', 'lwf_rules', 'portal_urls', 'sync_conflict_logs', 'system_logs'] LOOP
    IF to_regclass(format('%I.%I', target_schema, expected_table)) IS NULL THEN
      missing_tables := array_append(missing_tables, expected_table);
    END IF;
  END LOOP;
  IF cardinality(missing_tables) > 0 THEN
    RAISE EXCEPTION 'GAP-0002 RLS preflight missing Operational tables: %', array_to_string(missing_tables, ', ');
  END IF;
  IF to_regprocedure('hrms_security.current_runtime_company_id()') IS NULL THEN
    RAISE EXCEPTION 'GAP-0002 protected runtime identity function is missing';
  END IF;
  -- Reject pre-existing user/role mismatches before adding database enforcement.
  EXECUTE format(
    'SELECT EXISTS (
       SELECT 1
       FROM %I.users AS assigned_user
       LEFT JOIN %I.roles AS assigned_role ON assigned_role.id = assigned_user.role_id
       WHERE assigned_role.id IS NULL
          OR NOT (
            (assigned_role.company_id = assigned_user.company_id AND assigned_role.company_id IS NOT NULL)
            OR (assigned_role.company_id IS NULL AND assigned_role.is_system IS TRUE)
          )
     )',
    target_schema, target_schema
  ) INTO has_invalid_user_role;
  IF has_invalid_user_role THEN
    RAISE EXCEPTION 'GAP-0002 users.role preflight found missing or cross-company role assignments';
  END IF;

  EXECUTE format(
    'SELECT EXISTS (
       SELECT 1 FROM %I.roles
       WHERE NOT (
         (company_id IS NOT NULL)
         OR (company_id IS NULL AND is_system IS TRUE)
       )
     )',
    target_schema
  ) INTO has_invalid_role_scope;
  IF has_invalid_role_scope THEN
    RAISE EXCEPTION 'GAP-0002 roles preflight found invalid company/global role classification';
  END IF;
END
$preflight$;

-- Serialize user-role assignment and role-scope mutation on the role identifier.
-- SECURITY INVOKER is intentional: RLS still constrains the rows visible to the caller.
CREATE OR REPLACE FUNCTION hrms_security.enforce_runtime_user_role_scope()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, hrms_security
AS $role_guard$
DECLARE
  role_company_id TEXT;
  role_is_system BOOLEAN;
  affected_rows BIGINT := 0;
  has_conflicting_assignments BOOLEAN := FALSE;
BEGIN
  IF TG_TABLE_NAME = 'users' THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(NEW.role_id, 0));
    EXECUTE format(
      'SELECT company_id, is_system FROM %I.roles WHERE id = $1 FOR KEY SHARE',
      TG_TABLE_SCHEMA
    ) INTO role_company_id, role_is_system USING NEW.role_id;
    GET DIAGNOSTICS affected_rows = ROW_COUNT;
    IF affected_rows <> 1 OR NOT (
      (role_company_id = NEW.company_id AND role_company_id IS NOT NULL)
      OR (role_company_id IS NULL AND role_is_system IS TRUE)
    ) THEN
      RAISE EXCEPTION 'User role must be company-owned by the same company or a global system role'
        USING ERRCODE = '23514', CONSTRAINT = 'users_role_company_scope_guard';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME = 'roles' THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(NEW.id, 0));
    IF NOT (
      (NEW.company_id IS NOT NULL)
      OR (NEW.company_id IS NULL AND NEW.is_system IS TRUE)
    ) THEN
      RAISE EXCEPTION 'Role must be company-owned (system or custom) or global and system'
        USING ERRCODE = '23514', CONSTRAINT = 'roles_company_system_scope_guard';
    END IF;
    IF NEW.company_id IS NOT NULL THEN
      EXECUTE format(
        'SELECT EXISTS (
           SELECT 1 FROM %I.users
           WHERE role_id = $1 AND company_id IS DISTINCT FROM $2
         )',
        TG_TABLE_SCHEMA
      ) INTO has_conflicting_assignments USING NEW.id, NEW.company_id;
      IF has_conflicting_assignments THEN
        RAISE EXCEPTION 'Role company cannot change while users from another company are assigned'
          USING ERRCODE = '23514', CONSTRAINT = 'roles_assigned_user_company_guard';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Unexpected table for runtime user-role scope guard';
END
$role_guard$;

DO $role_triggers$
DECLARE target_schema TEXT := current_schema();
BEGIN
  EXECUTE format('DROP TRIGGER IF EXISTS users_runtime_role_scope_guard ON %I.users', target_schema);
  EXECUTE format(
    'CREATE TRIGGER users_runtime_role_scope_guard
       BEFORE INSERT OR UPDATE OF company_id, role_id ON %I.users
       FOR EACH ROW EXECUTE FUNCTION hrms_security.enforce_runtime_user_role_scope()',
    target_schema
  );
  EXECUTE format('DROP TRIGGER IF EXISTS roles_runtime_user_scope_guard ON %I.roles', target_schema);
  EXECUTE format(
    'CREATE TRIGGER roles_runtime_user_scope_guard
       BEFORE INSERT OR UPDATE OF company_id, is_system ON %I.roles
       FOR EACH ROW EXECUTE FUNCTION hrms_security.enforce_runtime_user_role_scope()',
    target_schema
  );
END
$role_triggers$;

REVOKE ALL ON FUNCTION hrms_security.enforce_runtime_user_role_scope() FROM PUBLIC;


ALTER TABLE "companies" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "companies" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "companies";
CREATE POLICY hrms_tenant_isolation ON "companies" FOR ALL USING (id = hrms_security.current_runtime_company_id()) WITH CHECK (id = hrms_security.current_runtime_company_id());

ALTER TABLE "branches" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "branches" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "branches";
CREATE POLICY hrms_tenant_isolation ON "branches" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "departments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "departments" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "departments";
CREATE POLICY hrms_tenant_isolation ON "departments" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "designations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "designations" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "designations";
CREATE POLICY hrms_tenant_isolation ON "designations" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "employees" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "employees" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "employees";
CREATE POLICY hrms_tenant_isolation ON "employees" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "employee_photo_consents" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "employee_photo_consents" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "employee_photo_consents";
CREATE POLICY hrms_tenant_isolation ON "employee_photo_consents" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "employee_leave_locks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "employee_leave_locks" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "employee_leave_locks";
CREATE POLICY hrms_tenant_isolation ON "employee_leave_locks" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "users" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "users";
CREATE POLICY hrms_tenant_isolation ON "users" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "roles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "roles" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_read ON "roles";
DROP POLICY IF EXISTS hrms_tenant_insert ON "roles";
DROP POLICY IF EXISTS hrms_tenant_update ON "roles";
DROP POLICY IF EXISTS hrms_tenant_delete ON "roles";
CREATE POLICY hrms_tenant_read ON "roles" FOR SELECT USING (company_id = hrms_security.current_runtime_company_id() OR company_id IS NULL);
CREATE POLICY hrms_tenant_insert ON "roles" FOR INSERT WITH CHECK (company_id = hrms_security.current_runtime_company_id());
CREATE POLICY hrms_tenant_update ON "roles" FOR UPDATE USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());
CREATE POLICY hrms_tenant_delete ON "roles" FOR DELETE USING (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "otp_store" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "otp_store" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "otp_store";
CREATE POLICY hrms_tenant_isolation ON "otp_store" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "shifts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "shifts" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "shifts";
CREATE POLICY hrms_tenant_isolation ON "shifts" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "employee_shifts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "employee_shifts" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "employee_shifts";
CREATE POLICY hrms_tenant_isolation ON "employee_shifts" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "holidays" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "holidays" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "holidays";
CREATE POLICY hrms_tenant_isolation ON "holidays" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "regularization_requests" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "regularization_requests" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "regularization_requests";
CREATE POLICY hrms_tenant_isolation ON "regularization_requests" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "leave_types" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "leave_types" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "leave_types";
CREATE POLICY hrms_tenant_isolation ON "leave_types" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "leave_balances" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "leave_balances" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "leave_balances";
CREATE POLICY hrms_tenant_isolation ON "leave_balances" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "leave_applications" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "leave_applications" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "leave_applications";
CREATE POLICY hrms_tenant_isolation ON "leave_applications" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "leave_encashments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "leave_encashments" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "leave_encashments";
CREATE POLICY hrms_tenant_isolation ON "leave_encashments" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "salary_structures" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "salary_structures" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "salary_structures";
CREATE POLICY hrms_tenant_isolation ON "salary_structures" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "employee_salaries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "employee_salaries" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "employee_salaries";
CREATE POLICY hrms_tenant_isolation ON "employee_salaries" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "payroll_runs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "payroll_runs" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "payroll_runs";
CREATE POLICY hrms_tenant_isolation ON "payroll_runs" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "payslips" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "payslips" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "payslips";
CREATE POLICY hrms_tenant_isolation ON "payslips" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "payroll_publication_deliveries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "payroll_publication_deliveries" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "payroll_publication_deliveries";
CREATE POLICY hrms_tenant_isolation ON "payroll_publication_deliveries" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "payroll_bonuses" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "payroll_bonuses" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "payroll_bonuses";
CREATE POLICY hrms_tenant_isolation ON "payroll_bonuses" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "fnf_settlements" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "fnf_settlements" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "fnf_settlements";
CREATE POLICY hrms_tenant_isolation ON "fnf_settlements" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "tds_declarations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tds_declarations" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "tds_declarations";
CREATE POLICY hrms_tenant_isolation ON "tds_declarations" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "compliance_filings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "compliance_filings" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "compliance_filings";
CREATE POLICY hrms_tenant_isolation ON "compliance_filings" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "compliance_files" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "compliance_files" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "compliance_files";
CREATE POLICY hrms_tenant_isolation ON "compliance_files" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "job_requisitions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "job_requisitions" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "job_requisitions";
CREATE POLICY hrms_tenant_isolation ON "job_requisitions" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "job_postings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "job_postings" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "job_postings";
CREATE POLICY hrms_tenant_isolation ON "job_postings" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "candidates" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "candidates" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "candidates";
CREATE POLICY hrms_tenant_isolation ON "candidates" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "candidate_onboarding_invites" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "candidate_onboarding_invites" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "candidate_onboarding_invites";
CREATE POLICY hrms_tenant_isolation ON "candidate_onboarding_invites" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "candidate_onboarding_consents" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "candidate_onboarding_consents" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "candidate_onboarding_consents";
CREATE POLICY hrms_tenant_isolation ON "candidate_onboarding_consents" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "candidate_documents" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "candidate_documents" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "candidate_documents";
CREATE POLICY hrms_tenant_isolation ON "candidate_documents" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "appraisal_cycles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "appraisal_cycles" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "appraisal_cycles";
CREATE POLICY hrms_tenant_isolation ON "appraisal_cycles" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "trainings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "trainings" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "trainings";
CREATE POLICY hrms_tenant_isolation ON "trainings" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "assets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "assets" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "assets";
CREATE POLICY hrms_tenant_isolation ON "assets" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "expense_claims" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "expense_claims" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "expense_claims";
CREATE POLICY hrms_tenant_isolation ON "expense_claims" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "expense_policies" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "expense_policies" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "expense_policies";
CREATE POLICY hrms_tenant_isolation ON "expense_policies" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "automation_tasks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "automation_tasks" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "automation_tasks";
CREATE POLICY hrms_tenant_isolation ON "automation_tasks" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "automation_credentials" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "automation_credentials" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "automation_credentials";
CREATE POLICY hrms_tenant_isolation ON "automation_credentials" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "automation_schedules" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "automation_schedules" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "automation_schedules";
CREATE POLICY hrms_tenant_isolation ON "automation_schedules" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "notification_config" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "notification_config" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "notification_config";
CREATE POLICY hrms_tenant_isolation ON "notification_config" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "accounting_integrations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "accounting_integrations" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "accounting_integrations";
CREATE POLICY hrms_tenant_isolation ON "accounting_integrations" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "backup_config" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "backup_config" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "backup_config";
CREATE POLICY hrms_tenant_isolation ON "backup_config" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "tenant_db_config" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tenant_db_config" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "tenant_db_config";
CREATE POLICY hrms_tenant_isolation ON "tenant_db_config" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "tenant_branding" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tenant_branding" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "tenant_branding";
CREATE POLICY hrms_tenant_isolation ON "tenant_branding" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "audit_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "audit_logs" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "audit_logs";
CREATE POLICY hrms_tenant_isolation ON "audit_logs" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "temp_exports" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "temp_exports" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "temp_exports";
CREATE POLICY hrms_tenant_isolation ON "temp_exports" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "announcements" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "announcements" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "announcements";
CREATE POLICY hrms_tenant_isolation ON "announcements" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "surveys" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "surveys" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "surveys";
CREATE POLICY hrms_tenant_isolation ON "surveys" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "employee_onboarding_draft" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "employee_onboarding_draft" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "employee_onboarding_draft";
CREATE POLICY hrms_tenant_isolation ON "employee_onboarding_draft" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "shift_swap_requests" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "shift_swap_requests" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "shift_swap_requests";
CREATE POLICY hrms_tenant_isolation ON "shift_swap_requests" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "employee_shift_overrides" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "employee_shift_overrides" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "employee_shift_overrides";
CREATE POLICY hrms_tenant_isolation ON "employee_shift_overrides" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "employee_documents" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "employee_documents" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "employee_documents";
CREATE POLICY hrms_tenant_isolation ON "employee_documents" FOR ALL USING (EXISTS (SELECT 1 FROM "employees" AS p0 WHERE p0."id" = "employee_documents"."employee_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "employees" AS p0 WHERE p0."id" = "employee_documents"."employee_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "employee_bank_accounts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "employee_bank_accounts" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "employee_bank_accounts";
CREATE POLICY hrms_tenant_isolation ON "employee_bank_accounts" FOR ALL USING (EXISTS (SELECT 1 FROM "employees" AS p0 WHERE p0."id" = "employee_bank_accounts"."employee_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "employees" AS p0 WHERE p0."id" = "employee_bank_accounts"."employee_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "password_resets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "password_resets" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "password_resets";
CREATE POLICY hrms_tenant_isolation ON "password_resets" FOR ALL USING (EXISTS (SELECT 1 FROM "users" AS p0 WHERE p0."id" = "password_resets"."user_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "users" AS p0 WHERE p0."id" = "password_resets"."user_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "token_blacklist" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "token_blacklist" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "token_blacklist";
CREATE POLICY hrms_tenant_isolation ON "token_blacklist" FOR ALL USING (EXISTS (SELECT 1 FROM "users" AS p0 WHERE p0."id" = "token_blacklist"."user_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "users" AS p0 WHERE p0."id" = "token_blacklist"."user_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "attendance" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "attendance" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "attendance";
CREATE POLICY hrms_tenant_isolation ON "attendance" FOR ALL USING (EXISTS (SELECT 1 FROM "employees" AS p0 WHERE p0."id" = "attendance"."employee_id" AND p0.company_id = hrms_security.current_runtime_company_id()) AND EXISTS (SELECT 1 FROM "leave_applications" AS p0 WHERE p0."employee_id" = "attendance"."employee_id" AND p0."id" = "attendance"."leave_application_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "employees" AS p0 WHERE p0."id" = "attendance"."employee_id" AND p0.company_id = hrms_security.current_runtime_company_id()) AND EXISTS (SELECT 1 FROM "leave_applications" AS p0 WHERE p0."employee_id" = "attendance"."employee_id" AND p0."id" = "attendance"."leave_application_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "employee_transfers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "employee_transfers" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "employee_transfers";
CREATE POLICY hrms_tenant_isolation ON "employee_transfers" FOR ALL USING (EXISTS (SELECT 1 FROM "employees" AS p0 WHERE p0."id" = "employee_transfers"."employee_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "employees" AS p0 WHERE p0."id" = "employee_transfers"."employee_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "employee_exits" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "employee_exits" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "employee_exits";
CREATE POLICY hrms_tenant_isolation ON "employee_exits" FOR ALL USING (EXISTS (SELECT 1 FROM "employees" AS p0 WHERE p0."id" = "employee_exits"."employee_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "employees" AS p0 WHERE p0."id" = "employee_exits"."employee_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "exit_checklist_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "exit_checklist_items" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "exit_checklist_items";
CREATE POLICY hrms_tenant_isolation ON "exit_checklist_items" FOR ALL USING (EXISTS (SELECT 1 FROM "employee_exits" AS p0 JOIN "employees" AS p1 ON p1."id" = p0."employee_id" WHERE p0."id" = "exit_checklist_items"."exit_id" AND p1.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "employee_exits" AS p0 JOIN "employees" AS p1 ON p1."id" = p0."employee_id" WHERE p0."id" = "exit_checklist_items"."exit_id" AND p1.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "candidate_stage_history" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "candidate_stage_history" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "candidate_stage_history";
CREATE POLICY hrms_tenant_isolation ON "candidate_stage_history" FOR ALL USING (EXISTS (SELECT 1 FROM "candidates" AS p0 WHERE p0."id" = "candidate_stage_history"."candidate_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "candidates" AS p0 WHERE p0."id" = "candidate_stage_history"."candidate_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "interviews" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "interviews" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "interviews";
CREATE POLICY hrms_tenant_isolation ON "interviews" FOR ALL USING (EXISTS (SELECT 1 FROM "candidates" AS p0 WHERE p0."id" = "interviews"."candidate_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "candidates" AS p0 WHERE p0."id" = "interviews"."candidate_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "interview_feedback" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "interview_feedback" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "interview_feedback";
CREATE POLICY hrms_tenant_isolation ON "interview_feedback" FOR ALL USING (EXISTS (SELECT 1 FROM "interviews" AS p0 JOIN "candidates" AS p1 ON p1."id" = p0."candidate_id" WHERE p0."id" = "interview_feedback"."interview_id" AND p1.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "interviews" AS p0 JOIN "candidates" AS p1 ON p1."id" = p0."candidate_id" WHERE p0."id" = "interview_feedback"."interview_id" AND p1.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "offers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "offers" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "offers";
CREATE POLICY hrms_tenant_isolation ON "offers" FOR ALL USING (EXISTS (SELECT 1 FROM "candidates" AS p0 WHERE p0."id" = "offers"."candidate_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "candidates" AS p0 WHERE p0."id" = "offers"."candidate_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "performance_goals" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "performance_goals" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "performance_goals";
CREATE POLICY hrms_tenant_isolation ON "performance_goals" FOR ALL USING (EXISTS (SELECT 1 FROM "appraisal_cycles" AS p0 WHERE p0."id" = "performance_goals"."cycle_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "appraisal_cycles" AS p0 WHERE p0."id" = "performance_goals"."cycle_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "appraisals" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "appraisals" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "appraisals";
CREATE POLICY hrms_tenant_isolation ON "appraisals" FOR ALL USING (EXISTS (SELECT 1 FROM "appraisal_cycles" AS p0 WHERE p0."id" = "appraisals"."cycle_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "appraisal_cycles" AS p0 WHERE p0."id" = "appraisals"."cycle_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "training_nominations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "training_nominations" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "training_nominations";
CREATE POLICY hrms_tenant_isolation ON "training_nominations" FOR ALL USING (EXISTS (SELECT 1 FROM "trainings" AS p0 WHERE p0."id" = "training_nominations"."training_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "trainings" AS p0 WHERE p0."id" = "training_nominations"."training_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "training_attendance" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "training_attendance" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "training_attendance";
CREATE POLICY hrms_tenant_isolation ON "training_attendance" FOR ALL USING (EXISTS (SELECT 1 FROM "trainings" AS p0 WHERE p0."id" = "training_attendance"."training_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "trainings" AS p0 WHERE p0."id" = "training_attendance"."training_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "training_feedback" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "training_feedback" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "training_feedback";
CREATE POLICY hrms_tenant_isolation ON "training_feedback" FOR ALL USING (EXISTS (SELECT 1 FROM "trainings" AS p0 WHERE p0."id" = "training_feedback"."training_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "trainings" AS p0 WHERE p0."id" = "training_feedback"."training_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "training_certificates" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "training_certificates" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "training_certificates";
CREATE POLICY hrms_tenant_isolation ON "training_certificates" FOR ALL USING (EXISTS (SELECT 1 FROM "trainings" AS p0 WHERE p0."id" = "training_certificates"."training_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "trainings" AS p0 WHERE p0."id" = "training_certificates"."training_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "asset_allocations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "asset_allocations" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "asset_allocations";
CREATE POLICY hrms_tenant_isolation ON "asset_allocations" FOR ALL USING (EXISTS (SELECT 1 FROM "assets" AS p0 WHERE p0."id" = "asset_allocations"."asset_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "assets" AS p0 WHERE p0."id" = "asset_allocations"."asset_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "expense_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "expense_items" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "expense_items";
CREATE POLICY hrms_tenant_isolation ON "expense_items" FOR ALL USING (EXISTS (SELECT 1 FROM "expense_claims" AS p0 WHERE p0."id" = "expense_items"."claim_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "expense_claims" AS p0 WHERE p0."id" = "expense_items"."claim_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "automation_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "automation_logs" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "automation_logs";
CREATE POLICY hrms_tenant_isolation ON "automation_logs" FOR ALL USING (EXISTS (SELECT 1 FROM "automation_tasks" AS p0 WHERE p0."id" = "automation_logs"."task_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "automation_tasks" AS p0 WHERE p0."id" = "automation_logs"."task_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "automation_screenshots" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "automation_screenshots" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "automation_screenshots";
CREATE POLICY hrms_tenant_isolation ON "automation_screenshots" FOR ALL USING (EXISTS (SELECT 1 FROM "automation_tasks" AS p0 WHERE p0."id" = "automation_screenshots"."task_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "automation_tasks" AS p0 WHERE p0."id" = "automation_screenshots"."task_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "announcement_reads" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "announcement_reads" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "announcement_reads";
CREATE POLICY hrms_tenant_isolation ON "announcement_reads" FOR ALL USING (EXISTS (SELECT 1 FROM "announcements" AS p0 WHERE p0."id" = "announcement_reads"."announcement_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "announcements" AS p0 WHERE p0."id" = "announcement_reads"."announcement_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "survey_questions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "survey_questions" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "survey_questions";
CREATE POLICY hrms_tenant_isolation ON "survey_questions" FOR ALL USING (EXISTS (SELECT 1 FROM "surveys" AS p0 WHERE p0."id" = "survey_questions"."survey_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "surveys" AS p0 WHERE p0."id" = "survey_questions"."survey_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "survey_responses" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "survey_responses" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "survey_responses";
CREATE POLICY hrms_tenant_isolation ON "survey_responses" FOR ALL USING (EXISTS (SELECT 1 FROM "surveys" AS p0 WHERE p0."id" = "survey_responses"."survey_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "surveys" AS p0 WHERE p0."id" = "survey_responses"."survey_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "employee_addresses" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "employee_addresses" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "employee_addresses";
CREATE POLICY hrms_tenant_isolation ON "employee_addresses" FOR ALL USING (EXISTS (SELECT 1 FROM "employees" AS p0 WHERE p0."id" = "employee_addresses"."employee_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "employees" AS p0 WHERE p0."id" = "employee_addresses"."employee_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "employee_education" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "employee_education" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "employee_education";
CREATE POLICY hrms_tenant_isolation ON "employee_education" FOR ALL USING (EXISTS (SELECT 1 FROM "employees" AS p0 WHERE p0."id" = "employee_education"."employee_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "employees" AS p0 WHERE p0."id" = "employee_education"."employee_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "employee_family" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "employee_family" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "employee_family";
CREATE POLICY hrms_tenant_isolation ON "employee_family" FOR ALL USING (EXISTS (SELECT 1 FROM "employees" AS p0 WHERE p0."id" = "employee_family"."employee_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "employees" AS p0 WHERE p0."id" = "employee_family"."employee_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "employee_prev_employment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "employee_prev_employment" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "employee_prev_employment";
CREATE POLICY hrms_tenant_isolation ON "employee_prev_employment" FOR ALL USING (EXISTS (SELECT 1 FROM "employees" AS p0 WHERE p0."id" = "employee_prev_employment"."employee_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "employees" AS p0 WHERE p0."id" = "employee_prev_employment"."employee_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "leave_policy_versions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "leave_policy_versions" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "leave_policy_versions";
CREATE POLICY hrms_tenant_isolation ON "leave_policy_versions" FOR ALL USING (EXISTS (SELECT 1 FROM "leave_types" AS p0 WHERE p0."id" = "leave_policy_versions"."leave_type_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "leave_types" AS p0 WHERE p0."id" = "leave_policy_versions"."leave_type_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "temp_auth_tokens" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "temp_auth_tokens" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "temp_auth_tokens";
CREATE POLICY hrms_tenant_isolation ON "temp_auth_tokens" FOR ALL USING (EXISTS (SELECT 1 FROM "users" AS parent_scope WHERE parent_scope.id = "temp_auth_tokens"."user_id" AND parent_scope.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "users" AS parent_scope WHERE parent_scope.id = "temp_auth_tokens"."user_id" AND parent_scope.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "compoff_records" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "compoff_records" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "compoff_records";
CREATE POLICY hrms_tenant_isolation ON "compoff_records" FOR ALL USING (EXISTS (SELECT 1 FROM "employees" AS parent_scope WHERE parent_scope.id = "compoff_records"."employee_id" AND parent_scope.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "employees" AS parent_scope WHERE parent_scope.id = "compoff_records"."employee_id" AND parent_scope.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "pt_slabs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pt_slabs" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "pt_slabs";
CREATE POLICY hrms_tenant_isolation ON "pt_slabs" FOR ALL USING (FALSE) WITH CHECK (FALSE);

ALTER TABLE "lwf_rules" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "lwf_rules" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "lwf_rules";
CREATE POLICY hrms_tenant_isolation ON "lwf_rules" FOR ALL USING (FALSE) WITH CHECK (FALSE);

ALTER TABLE "portal_urls" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "portal_urls" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "portal_urls";
CREATE POLICY hrms_tenant_isolation ON "portal_urls" FOR ALL USING (FALSE) WITH CHECK (FALSE);

ALTER TABLE "sync_conflict_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "sync_conflict_logs" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "sync_conflict_logs";
CREATE POLICY hrms_tenant_isolation ON "sync_conflict_logs" FOR ALL USING (FALSE) WITH CHECK (FALSE);

ALTER TABLE "system_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "system_logs" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "system_logs";
CREATE POLICY hrms_tenant_isolation ON "system_logs" FOR ALL USING (FALSE) WITH CHECK (FALSE);

DO $postflight$
DECLARE
  target_schema TEXT := current_schema();
  incomplete_tables TEXT[] := ARRAY[]::TEXT[];
  runtime_guard_count INTEGER := 0;
  function_is_definer BOOLEAN := FALSE;
  function_owner TEXT;
BEGIN
  SELECT array_agg(expected.table_name ORDER BY expected.table_name)
    INTO incomplete_tables
  FROM unnest(ARRAY['companies', 'branches', 'departments', 'designations', 'employees', 'employee_photo_consents', 'employee_leave_locks', 'users', 'roles', 'otp_store', 'shifts', 'employee_shifts', 'holidays', 'regularization_requests', 'leave_types', 'leave_balances', 'leave_applications', 'leave_encashments', 'salary_structures', 'employee_salaries', 'payroll_runs', 'payslips', 'payroll_publication_deliveries', 'payroll_bonuses', 'fnf_settlements', 'tds_declarations', 'compliance_filings', 'compliance_files', 'job_requisitions', 'job_postings', 'candidates', 'candidate_onboarding_invites', 'candidate_onboarding_consents', 'candidate_documents', 'appraisal_cycles', 'trainings', 'assets', 'expense_claims', 'expense_policies', 'automation_tasks', 'automation_credentials', 'automation_schedules', 'notification_config', 'accounting_integrations', 'backup_config', 'tenant_db_config', 'tenant_branding', 'audit_logs', 'temp_exports', 'announcements', 'surveys', 'employee_onboarding_draft', 'shift_swap_requests', 'employee_shift_overrides', 'employee_documents', 'employee_bank_accounts', 'password_resets', 'token_blacklist', 'attendance', 'employee_transfers', 'employee_exits', 'exit_checklist_items', 'candidate_stage_history', 'interviews', 'interview_feedback', 'offers', 'performance_goals', 'appraisals', 'training_nominations', 'training_attendance', 'training_feedback', 'training_certificates', 'asset_allocations', 'expense_items', 'automation_logs', 'automation_screenshots', 'announcement_reads', 'survey_questions', 'survey_responses', 'employee_addresses', 'employee_education', 'employee_family', 'employee_prev_employment', 'leave_policy_versions', 'temp_auth_tokens', 'compoff_records', 'pt_slabs', 'lwf_rules', 'portal_urls', 'sync_conflict_logs', 'system_logs']) AS expected(table_name)
  LEFT JOIN pg_class AS table_catalog
    ON table_catalog.oid = to_regclass(format('%I.%I', target_schema, expected.table_name))
  WHERE table_catalog.oid IS NULL
     OR table_catalog.relrowsecurity IS NOT TRUE
     OR table_catalog.relforcerowsecurity IS NOT TRUE
     OR NOT EXISTS (
       SELECT 1 FROM pg_policy AS policy_catalog
       WHERE policy_catalog.polrelid = table_catalog.oid
     );
  IF cardinality(incomplete_tables) > 0 THEN
    RAISE EXCEPTION 'GAP-0002 RLS postflight incomplete tables: %', array_to_string(incomplete_tables, ', ');
  END IF;

  SELECT COUNT(*) INTO runtime_guard_count
  FROM pg_trigger AS trigger_catalog
  JOIN pg_class AS table_catalog ON table_catalog.oid = trigger_catalog.tgrelid
  JOIN pg_namespace AS namespace_catalog ON namespace_catalog.oid = table_catalog.relnamespace
  WHERE namespace_catalog.nspname = target_schema
    AND NOT trigger_catalog.tgisinternal
    AND trigger_catalog.tgname IN ('users_runtime_role_scope_guard', 'roles_runtime_user_scope_guard');
  IF runtime_guard_count <> 2 THEN
    RAISE EXCEPTION 'GAP-0002 users.role database guard triggers are incomplete';
  END IF;

  SELECT procedure.prosecdef, pg_get_userbyid(procedure.proowner)
    INTO function_is_definer, function_owner
  FROM pg_proc AS procedure
  WHERE procedure.oid = to_regprocedure('hrms_security.current_runtime_company_id()');
  IF function_is_definer IS NOT TRUE OR function_owner LIKE 'hrms_rt_%' THEN
    RAISE EXCEPTION 'GAP-0002 protected runtime identity function owner/security contract is invalid';
  END IF;
END
$postflight$;


COMMIT;
