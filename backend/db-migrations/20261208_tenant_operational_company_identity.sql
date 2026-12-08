-- P0-C4: immutable Central-to-operational company identity for secure admin bootstrap recovery.
-- Additive, re-runnable, Central database only. Legacy NULL mappings require audited manual resolution.
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.tenants') IS NULL THEN
    RAISE EXCEPTION 'Central schema prerequisite missing: public.tenants';
  END IF;
END $$;

ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS operational_company_id UUID;

CREATE UNIQUE INDEX IF NOT EXISTS uq_tenants_operational_company_id
  ON public.tenants (operational_company_id)
  WHERE operational_company_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.reject_tenant_operational_company_id_change()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  IF OLD.operational_company_id IS NOT NULL
     AND NEW.operational_company_id IS DISTINCT FROM OLD.operational_company_id THEN
    RAISE EXCEPTION 'tenants.operational_company_id is immutable once assigned';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS tenants_operational_company_id_immutable ON public.tenants;
CREATE TRIGGER tenants_operational_company_id_immutable
  BEFORE UPDATE OF operational_company_id ON public.tenants
  FOR EACH ROW EXECUTE FUNCTION public.reject_tenant_operational_company_id_change();

COMMENT ON COLUMN public.tenants.operational_company_id IS
  'Immutable UUID of the tenant-side companies.id. NULL on legacy tenants until audited manual mapping.';

COMMIT;
