-- Bounded, recoverable lease for automated tenant runtime-role provisioning.
-- This records lifecycle ownership only; it does not create or alter PostgreSQL roles.
BEGIN;

ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS runtime_role_lease_token UUID,
  ADD COLUMN IF NOT EXISTS runtime_role_lease_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS runtime_role_attempts INTEGER NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.tenants'::regclass
      AND conname = 'tenants_runtime_role_attempts_check'
  ) THEN
    ALTER TABLE public.tenants
      ADD CONSTRAINT tenants_runtime_role_attempts_check
      CHECK (runtime_role_attempts >= 0 AND runtime_role_attempts <= 5);
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS tenants_runtime_role_lease_idx
  ON public.tenants (runtime_role_status, runtime_role_lease_expires_at)
  WHERE runtime_role_status IN ('pending', 'provisioning', 'failed');

COMMENT ON COLUMN public.tenants.runtime_role_lease_token IS
  'Opaque Central lifecycle claim token; never a database credential.';
COMMENT ON COLUMN public.tenants.runtime_role_lease_expires_at IS
  'Short expiry for runtime-role provisioning claims; expired claims may be safely reclaimed.';
COMMENT ON COLUMN public.tenants.runtime_role_attempts IS
  'Bounded runtime-role provisioning attempts; automatic retries stop after five attempts.';

COMMIT;
