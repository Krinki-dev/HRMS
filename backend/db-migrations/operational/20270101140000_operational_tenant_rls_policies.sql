-- GAP-0002: complete default-deny Operational tenant RLS policy set.
-- The migration runner sets search_path to the selected Operational schema.
-- FORCE RLS is applied to every Prisma model; unresolved global/platform-only tables
-- receive explicit deny policies. Shared-schema runtime credentials remain fail-closed
-- until provisioned with a protected session_user mapping.
BEGIN;
DO $rls$
DECLARE target_schema TEXT := current_schema();
DECLARE expected_table TEXT;
DECLARE missing_tables TEXT[] := ARRAY[]::TEXT[];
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
  EXECUTE format($ddl$ALTER TABLE "%1$I"."companies" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."companies" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."companies";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."companies" FOR ALL USING (id = hrms_security.current_runtime_company_id()) WITH CHECK (id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."branches" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."branches" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."branches";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."branches" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."departments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."departments" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."departments";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."departments" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."designations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."designations" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."designations";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."designations" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."employees" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."employees" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."employees";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."employees" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."employee_photo_consents" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."employee_photo_consents" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."employee_photo_consents";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."employee_photo_consents" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."employee_leave_locks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."employee_leave_locks" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."employee_leave_locks";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."employee_leave_locks" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."users" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."users" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."users";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."users" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."roles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."roles" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_read ON "%1$I"."roles";
DROP POLICY IF EXISTS hrms_tenant_insert ON "%1$I"."roles";
DROP POLICY IF EXISTS hrms_tenant_update ON "%1$I"."roles";
DROP POLICY IF EXISTS hrms_tenant_delete ON "%1$I"."roles";
CREATE POLICY hrms_tenant_read ON "%1$I"."roles" FOR SELECT USING (company_id = hrms_security.current_runtime_company_id() OR company_id IS NULL);
CREATE POLICY hrms_tenant_insert ON "%1$I"."roles" FOR INSERT WITH CHECK (company_id = hrms_security.current_runtime_company_id());
CREATE POLICY hrms_tenant_update ON "%1$I"."roles" FOR UPDATE USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());
CREATE POLICY hrms_tenant_delete ON "%1$I"."roles" FOR DELETE USING (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."otp_store" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."otp_store" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."otp_store";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."otp_store" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."shifts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."shifts" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."shifts";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."shifts" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."employee_shifts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."employee_shifts" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."employee_shifts";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."employee_shifts" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."holidays" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."holidays" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."holidays";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."holidays" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."regularization_requests" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."regularization_requests" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."regularization_requests";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."regularization_requests" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."leave_types" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."leave_types" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."leave_types";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."leave_types" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."leave_balances" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."leave_balances" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."leave_balances";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."leave_balances" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."leave_applications" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."leave_applications" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."leave_applications";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."leave_applications" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."leave_encashments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."leave_encashments" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."leave_encashments";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."leave_encashments" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."salary_structures" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."salary_structures" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."salary_structures";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."salary_structures" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."employee_salaries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."employee_salaries" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."employee_salaries";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."employee_salaries" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."payroll_runs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."payroll_runs" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."payroll_runs";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."payroll_runs" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."payslips" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."payslips" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."payslips";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."payslips" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."payroll_publication_deliveries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."payroll_publication_deliveries" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."payroll_publication_deliveries";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."payroll_publication_deliveries" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."payroll_bonuses" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."payroll_bonuses" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."payroll_bonuses";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."payroll_bonuses" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."fnf_settlements" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."fnf_settlements" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."fnf_settlements";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."fnf_settlements" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."tds_declarations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."tds_declarations" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."tds_declarations";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."tds_declarations" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."compliance_filings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."compliance_filings" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."compliance_filings";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."compliance_filings" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."compliance_files" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."compliance_files" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."compliance_files";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."compliance_files" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."job_requisitions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."job_requisitions" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."job_requisitions";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."job_requisitions" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."job_postings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."job_postings" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."job_postings";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."job_postings" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."candidates" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."candidates" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."candidates";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."candidates" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."candidate_onboarding_invites" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."candidate_onboarding_invites" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."candidate_onboarding_invites";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."candidate_onboarding_invites" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."candidate_onboarding_consents" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."candidate_onboarding_consents" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."candidate_onboarding_consents";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."candidate_onboarding_consents" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."candidate_documents" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."candidate_documents" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."candidate_documents";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."candidate_documents" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."appraisal_cycles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."appraisal_cycles" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."appraisal_cycles";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."appraisal_cycles" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."trainings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."trainings" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."trainings";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."trainings" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."assets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."assets" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."assets";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."assets" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."expense_claims" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."expense_claims" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."expense_claims";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."expense_claims" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."expense_policies" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."expense_policies" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."expense_policies";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."expense_policies" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."automation_tasks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."automation_tasks" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."automation_tasks";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."automation_tasks" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."automation_credentials" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."automation_credentials" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."automation_credentials";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."automation_credentials" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."automation_schedules" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."automation_schedules" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."automation_schedules";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."automation_schedules" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."notification_config" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."notification_config" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."notification_config";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."notification_config" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."accounting_integrations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."accounting_integrations" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."accounting_integrations";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."accounting_integrations" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."backup_config" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."backup_config" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."backup_config";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."backup_config" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."tenant_db_config" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."tenant_db_config" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."tenant_db_config";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."tenant_db_config" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."tenant_branding" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."tenant_branding" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."tenant_branding";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."tenant_branding" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."audit_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."audit_logs" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."audit_logs";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."audit_logs" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."temp_exports" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."temp_exports" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."temp_exports";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."temp_exports" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."announcements" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."announcements" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."announcements";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."announcements" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."surveys" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."surveys" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."surveys";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."surveys" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."employee_onboarding_draft" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."employee_onboarding_draft" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."employee_onboarding_draft";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."employee_onboarding_draft" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."shift_swap_requests" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."shift_swap_requests" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."shift_swap_requests";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."shift_swap_requests" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."employee_shift_overrides" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."employee_shift_overrides" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."employee_shift_overrides";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."employee_shift_overrides" FOR ALL USING (company_id = hrms_security.current_runtime_company_id()) WITH CHECK (company_id = hrms_security.current_runtime_company_id());

ALTER TABLE "%1$I"."employee_documents" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."employee_documents" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."employee_documents";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."employee_documents" FOR ALL USING (EXISTS (SELECT 1 FROM "%1$I"."employees" AS p0 WHERE p0."id" = "employee_documents"."employee_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "%1$I"."employees" AS p0 WHERE p0."id" = "employee_documents"."employee_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "%1$I"."employee_bank_accounts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."employee_bank_accounts" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."employee_bank_accounts";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."employee_bank_accounts" FOR ALL USING (EXISTS (SELECT 1 FROM "%1$I"."employees" AS p0 WHERE p0."id" = "employee_bank_accounts"."employee_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "%1$I"."employees" AS p0 WHERE p0."id" = "employee_bank_accounts"."employee_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "%1$I"."password_resets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."password_resets" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."password_resets";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."password_resets" FOR ALL USING (EXISTS (SELECT 1 FROM "%1$I"."users" AS p0 WHERE p0."id" = "password_resets"."user_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "%1$I"."users" AS p0 WHERE p0."id" = "password_resets"."user_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "%1$I"."token_blacklist" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."token_blacklist" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."token_blacklist";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."token_blacklist" FOR ALL USING (EXISTS (SELECT 1 FROM "%1$I"."users" AS p0 WHERE p0."id" = "token_blacklist"."user_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "%1$I"."users" AS p0 WHERE p0."id" = "token_blacklist"."user_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "%1$I"."attendance" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."attendance" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."attendance";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."attendance" FOR ALL USING (EXISTS (SELECT 1 FROM "%1$I"."employees" AS p0 WHERE p0."id" = "attendance"."employee_id" AND p0.company_id = hrms_security.current_runtime_company_id()) AND EXISTS (SELECT 1 FROM "%1$I"."leave_applications" AS p0 WHERE p0."employee_id" = "attendance"."employee_id" AND p0."id" = "attendance"."leave_application_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "%1$I"."employees" AS p0 WHERE p0."id" = "attendance"."employee_id" AND p0.company_id = hrms_security.current_runtime_company_id()) AND EXISTS (SELECT 1 FROM "%1$I"."leave_applications" AS p0 WHERE p0."employee_id" = "attendance"."employee_id" AND p0."id" = "attendance"."leave_application_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "%1$I"."employee_transfers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."employee_transfers" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."employee_transfers";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."employee_transfers" FOR ALL USING (EXISTS (SELECT 1 FROM "%1$I"."employees" AS p0 WHERE p0."id" = "employee_transfers"."employee_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "%1$I"."employees" AS p0 WHERE p0."id" = "employee_transfers"."employee_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "%1$I"."employee_exits" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."employee_exits" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."employee_exits";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."employee_exits" FOR ALL USING (EXISTS (SELECT 1 FROM "%1$I"."employees" AS p0 WHERE p0."id" = "employee_exits"."employee_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "%1$I"."employees" AS p0 WHERE p0."id" = "employee_exits"."employee_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "%1$I"."exit_checklist_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."exit_checklist_items" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."exit_checklist_items";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."exit_checklist_items" FOR ALL USING (EXISTS (SELECT 1 FROM "%1$I"."employee_exits" AS p0 JOIN "%1$I"."employees" AS p1 ON p1."id" = p0."employee_id" WHERE p0."id" = "exit_checklist_items"."exit_id" AND p1.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "%1$I"."employee_exits" AS p0 JOIN "%1$I"."employees" AS p1 ON p1."id" = p0."employee_id" WHERE p0."id" = "exit_checklist_items"."exit_id" AND p1.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "%1$I"."candidate_stage_history" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."candidate_stage_history" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."candidate_stage_history";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."candidate_stage_history" FOR ALL USING (EXISTS (SELECT 1 FROM "%1$I"."candidates" AS p0 WHERE p0."id" = "candidate_stage_history"."candidate_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "%1$I"."candidates" AS p0 WHERE p0."id" = "candidate_stage_history"."candidate_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "%1$I"."interviews" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."interviews" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."interviews";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."interviews" FOR ALL USING (EXISTS (SELECT 1 FROM "%1$I"."candidates" AS p0 WHERE p0."id" = "interviews"."candidate_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "%1$I"."candidates" AS p0 WHERE p0."id" = "interviews"."candidate_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "%1$I"."interview_feedback" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."interview_feedback" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."interview_feedback";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."interview_feedback" FOR ALL USING (EXISTS (SELECT 1 FROM "%1$I"."interviews" AS p0 JOIN "%1$I"."candidates" AS p1 ON p1."id" = p0."candidate_id" WHERE p0."id" = "interview_feedback"."interview_id" AND p1.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "%1$I"."interviews" AS p0 JOIN "%1$I"."candidates" AS p1 ON p1."id" = p0."candidate_id" WHERE p0."id" = "interview_feedback"."interview_id" AND p1.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "%1$I"."offers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."offers" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."offers";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."offers" FOR ALL USING (EXISTS (SELECT 1 FROM "%1$I"."candidates" AS p0 WHERE p0."id" = "offers"."candidate_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "%1$I"."candidates" AS p0 WHERE p0."id" = "offers"."candidate_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "%1$I"."performance_goals" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."performance_goals" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."performance_goals";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."performance_goals" FOR ALL USING (EXISTS (SELECT 1 FROM "%1$I"."appraisal_cycles" AS p0 WHERE p0."id" = "performance_goals"."cycle_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "%1$I"."appraisal_cycles" AS p0 WHERE p0."id" = "performance_goals"."cycle_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "%1$I"."appraisals" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."appraisals" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."appraisals";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."appraisals" FOR ALL USING (EXISTS (SELECT 1 FROM "%1$I"."appraisal_cycles" AS p0 WHERE p0."id" = "appraisals"."cycle_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "%1$I"."appraisal_cycles" AS p0 WHERE p0."id" = "appraisals"."cycle_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "%1$I"."training_nominations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."training_nominations" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."training_nominations";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."training_nominations" FOR ALL USING (EXISTS (SELECT 1 FROM "%1$I"."trainings" AS p0 WHERE p0."id" = "training_nominations"."training_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "%1$I"."trainings" AS p0 WHERE p0."id" = "training_nominations"."training_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "%1$I"."training_attendance" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."training_attendance" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."training_attendance";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."training_attendance" FOR ALL USING (EXISTS (SELECT 1 FROM "%1$I"."trainings" AS p0 WHERE p0."id" = "training_attendance"."training_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "%1$I"."trainings" AS p0 WHERE p0."id" = "training_attendance"."training_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "%1$I"."training_feedback" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."training_feedback" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."training_feedback";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."training_feedback" FOR ALL USING (EXISTS (SELECT 1 FROM "%1$I"."trainings" AS p0 WHERE p0."id" = "training_feedback"."training_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "%1$I"."trainings" AS p0 WHERE p0."id" = "training_feedback"."training_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "%1$I"."training_certificates" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."training_certificates" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."training_certificates";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."training_certificates" FOR ALL USING (EXISTS (SELECT 1 FROM "%1$I"."trainings" AS p0 WHERE p0."id" = "training_certificates"."training_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "%1$I"."trainings" AS p0 WHERE p0."id" = "training_certificates"."training_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "%1$I"."asset_allocations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."asset_allocations" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."asset_allocations";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."asset_allocations" FOR ALL USING (EXISTS (SELECT 1 FROM "%1$I"."assets" AS p0 WHERE p0."id" = "asset_allocations"."asset_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "%1$I"."assets" AS p0 WHERE p0."id" = "asset_allocations"."asset_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "%1$I"."expense_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."expense_items" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."expense_items";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."expense_items" FOR ALL USING (EXISTS (SELECT 1 FROM "%1$I"."expense_claims" AS p0 WHERE p0."id" = "expense_items"."claim_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "%1$I"."expense_claims" AS p0 WHERE p0."id" = "expense_items"."claim_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "%1$I"."automation_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."automation_logs" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."automation_logs";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."automation_logs" FOR ALL USING (EXISTS (SELECT 1 FROM "%1$I"."automation_tasks" AS p0 WHERE p0."id" = "automation_logs"."task_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "%1$I"."automation_tasks" AS p0 WHERE p0."id" = "automation_logs"."task_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "%1$I"."automation_screenshots" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."automation_screenshots" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."automation_screenshots";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."automation_screenshots" FOR ALL USING (EXISTS (SELECT 1 FROM "%1$I"."automation_tasks" AS p0 WHERE p0."id" = "automation_screenshots"."task_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "%1$I"."automation_tasks" AS p0 WHERE p0."id" = "automation_screenshots"."task_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "%1$I"."announcement_reads" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."announcement_reads" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."announcement_reads";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."announcement_reads" FOR ALL USING (EXISTS (SELECT 1 FROM "%1$I"."announcements" AS p0 WHERE p0."id" = "announcement_reads"."announcement_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "%1$I"."announcements" AS p0 WHERE p0."id" = "announcement_reads"."announcement_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "%1$I"."survey_questions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."survey_questions" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."survey_questions";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."survey_questions" FOR ALL USING (EXISTS (SELECT 1 FROM "%1$I"."surveys" AS p0 WHERE p0."id" = "survey_questions"."survey_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "%1$I"."surveys" AS p0 WHERE p0."id" = "survey_questions"."survey_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "%1$I"."survey_responses" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."survey_responses" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."survey_responses";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."survey_responses" FOR ALL USING (EXISTS (SELECT 1 FROM "%1$I"."surveys" AS p0 WHERE p0."id" = "survey_responses"."survey_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "%1$I"."surveys" AS p0 WHERE p0."id" = "survey_responses"."survey_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "%1$I"."employee_addresses" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."employee_addresses" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."employee_addresses";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."employee_addresses" FOR ALL USING (EXISTS (SELECT 1 FROM "%1$I"."employees" AS p0 WHERE p0."id" = "employee_addresses"."employee_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "%1$I"."employees" AS p0 WHERE p0."id" = "employee_addresses"."employee_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "%1$I"."employee_education" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."employee_education" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."employee_education";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."employee_education" FOR ALL USING (EXISTS (SELECT 1 FROM "%1$I"."employees" AS p0 WHERE p0."id" = "employee_education"."employee_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "%1$I"."employees" AS p0 WHERE p0."id" = "employee_education"."employee_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "%1$I"."employee_family" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."employee_family" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."employee_family";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."employee_family" FOR ALL USING (EXISTS (SELECT 1 FROM "%1$I"."employees" AS p0 WHERE p0."id" = "employee_family"."employee_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "%1$I"."employees" AS p0 WHERE p0."id" = "employee_family"."employee_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "%1$I"."employee_prev_employment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."employee_prev_employment" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."employee_prev_employment";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."employee_prev_employment" FOR ALL USING (EXISTS (SELECT 1 FROM "%1$I"."employees" AS p0 WHERE p0."id" = "employee_prev_employment"."employee_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "%1$I"."employees" AS p0 WHERE p0."id" = "employee_prev_employment"."employee_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "%1$I"."leave_policy_versions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."leave_policy_versions" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."leave_policy_versions";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."leave_policy_versions" FOR ALL USING (EXISTS (SELECT 1 FROM "%1$I"."leave_types" AS p0 WHERE p0."id" = "leave_policy_versions"."leave_type_id" AND p0.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "%1$I"."leave_types" AS p0 WHERE p0."id" = "leave_policy_versions"."leave_type_id" AND p0.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "%1$I"."temp_auth_tokens" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."temp_auth_tokens" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."temp_auth_tokens";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."temp_auth_tokens" FOR ALL USING (EXISTS (SELECT 1 FROM "%1$I"."users" AS parent_scope WHERE parent_scope.id = "temp_auth_tokens"."user_id" AND parent_scope.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "%1$I"."users" AS parent_scope WHERE parent_scope.id = "temp_auth_tokens"."user_id" AND parent_scope.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "%1$I"."compoff_records" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."compoff_records" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."compoff_records";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."compoff_records" FOR ALL USING (EXISTS (SELECT 1 FROM "%1$I"."employees" AS parent_scope WHERE parent_scope.id = "compoff_records"."employee_id" AND parent_scope.company_id = hrms_security.current_runtime_company_id())) WITH CHECK (EXISTS (SELECT 1 FROM "%1$I"."employees" AS parent_scope WHERE parent_scope.id = "compoff_records"."employee_id" AND parent_scope.company_id = hrms_security.current_runtime_company_id()));

ALTER TABLE "%1$I"."pt_slabs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."pt_slabs" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."pt_slabs";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."pt_slabs" FOR ALL USING (FALSE) WITH CHECK (FALSE);

ALTER TABLE "%1$I"."lwf_rules" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."lwf_rules" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."lwf_rules";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."lwf_rules" FOR ALL USING (FALSE) WITH CHECK (FALSE);

ALTER TABLE "%1$I"."portal_urls" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."portal_urls" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."portal_urls";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."portal_urls" FOR ALL USING (FALSE) WITH CHECK (FALSE);

ALTER TABLE "%1$I"."sync_conflict_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."sync_conflict_logs" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."sync_conflict_logs";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."sync_conflict_logs" FOR ALL USING (FALSE) WITH CHECK (FALSE);

ALTER TABLE "%1$I"."system_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "%1$I"."system_logs" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hrms_tenant_isolation ON "%1$I"."system_logs";
CREATE POLICY hrms_tenant_isolation ON "%1$I"."system_logs" FOR ALL USING (FALSE) WITH CHECK (FALSE);$ddl$, target_schema);
END
$rls$;
COMMIT;
