-- Protected database identity mapping foundation for shared-schema tenant RLS.
-- This migration intentionally does not enable policies until complete table coverage is ready.
BEGIN;

CREATE SCHEMA IF NOT EXISTS hrms_security;
REVOKE ALL ON SCHEMA hrms_security FROM PUBLIC;

CREATE TABLE IF NOT EXISTS hrms_security.tenant_runtime_role_map (
  role_name TEXT PRIMARY KEY,
  tenant_id UUID NOT NULL UNIQUE,
  company_id TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT tenant_runtime_role_map_role_name_check
    CHECK (role_name ~ '^hrms_rt_[a-f0-9]{32}$'),
  CONSTRAINT tenant_runtime_role_map_company_id_check
    CHECK (length(company_id) BETWEEN 1 AND 128)
);

CREATE INDEX IF NOT EXISTS tenant_runtime_role_map_company_idx
  ON hrms_security.tenant_runtime_role_map (company_id)
  WHERE is_active = TRUE;

COMMENT ON TABLE hrms_security.tenant_runtime_role_map IS
  'Protected mapping from a PostgreSQL login role (session_user) to one immutable HRMS tenant and Operational company. Runtime roles must never receive table access.';
COMMENT ON COLUMN hrms_security.tenant_runtime_role_map.role_name IS
  'Exact PostgreSQL login role name; used as session_user identity, never as a caller-supplied GUC.';
COMMENT ON COLUMN hrms_security.tenant_runtime_role_map.company_id IS
  'Immutable Operational companies.id bound to this tenant runtime login. Company existence is checked in the resolved tenant schema by the privileged provisioner; a fixed-schema FK is invalid across dedicated tenant schemas.';

CREATE OR REPLACE FUNCTION hrms_security.current_runtime_company_id()
RETURNS TEXT
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, hrms_security
AS $function$
  SELECT mapping.company_id
  FROM hrms_security.tenant_runtime_role_map AS mapping
  WHERE mapping.role_name = session_user
    AND mapping.is_active = TRUE
  LIMIT 1
$function$;

REVOKE ALL ON TABLE hrms_security.tenant_runtime_role_map FROM PUBLIC;
REVOKE ALL ON FUNCTION hrms_security.current_runtime_company_id() FROM PUBLIC;
GRANT USAGE ON SCHEMA hrms_security TO PUBLIC;
GRANT EXECUTE ON FUNCTION hrms_security.current_runtime_company_id() TO PUBLIC;

COMMIT;
