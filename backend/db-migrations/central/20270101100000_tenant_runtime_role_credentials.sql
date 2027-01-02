-- Central tenant runtime-role credential contract.
-- This migration records a distinct managed-runtime identity without reusing
-- customer-managed db_url. It does not create roles or change any connection.
BEGIN;

ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS runtime_db_url_enc TEXT,
  ADD COLUMN IF NOT EXISTS runtime_role_name TEXT,
  ADD COLUMN IF NOT EXISTS runtime_role_status TEXT NOT NULL DEFAULT 'not_configured',
  ADD COLUMN IF NOT EXISTS runtime_role_generation INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS runtime_role_provisioned_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS runtime_role_rotated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS runtime_role_error_code TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.tenants'::regclass
      AND conname = 'tenants_runtime_role_status_check'
  ) THEN
    ALTER TABLE public.tenants
      ADD CONSTRAINT tenants_runtime_role_status_check
      CHECK (runtime_role_status IN ('not_configured', 'pending', 'provisioning', 'ready', 'rotating', 'revoked', 'failed'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.tenants'::regclass
      AND conname = 'tenants_runtime_role_generation_check'
  ) THEN
    ALTER TABLE public.tenants
      ADD CONSTRAINT tenants_runtime_role_generation_check
      CHECK (runtime_role_generation >= 0);
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS tenants_runtime_role_status_idx
  ON public.tenants (runtime_role_status)
  WHERE runtime_role_status <> 'not_configured';

COMMENT ON COLUMN public.tenants.runtime_db_url_enc IS
  'Encrypted managed-tenant runtime PostgreSQL URL. Separate from db_url, which remains customer-managed connection configuration.';
COMMENT ON COLUMN public.tenants.runtime_role_name IS
  'Provisioned least-privilege PostgreSQL runtime role name; never a migration or provisioning-admin identity.';
COMMENT ON COLUMN public.tenants.runtime_role_status IS
  'Lifecycle state for the tenant-specific managed runtime role and encrypted connection credential.';

COMMIT;
