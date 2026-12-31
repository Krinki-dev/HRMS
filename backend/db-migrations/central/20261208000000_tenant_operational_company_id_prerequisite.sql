-- Prerequisite for the one-time tenant administrator recovery-token table.
-- Keep this migration before 20261208000100_platform_admin_bootstrap_tokens.sql.
-- The later identity migration adds the uniqueness and immutability protections.
-- This is additive and safe when the canonical Central baseline already has the column.
BEGIN;

DO $prerequisite$
BEGIN
  IF to_regclass('public.tenants') IS NULL THEN
    RAISE EXCEPTION 'Central schema prerequisite missing: public.tenants';
  END IF;
END;
$prerequisite$;

ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS operational_company_id UUID;

COMMENT ON COLUMN public.tenants.operational_company_id IS
  'Immutable UUID of the tenant-side companies.id; uniqueness and immutability are installed by the following identity migration.';

COMMIT;
