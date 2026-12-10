-- P0-C4: one-time administrator bootstrap recovery tokens.
-- Central DB only. Tokens are SHA-256 digests; raw tokens are emailed once and never stored.
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.tenants') IS NULL THEN
    RAISE EXCEPTION 'Central schema prerequisite missing: public.tenants';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema='public' AND table_name='tenants'
       AND column_name='operational_company_id'
  ) THEN
    RAISE EXCEPTION 'Apply 20261208_tenant_operational_company_identity.sql first';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.platform_admin_bootstrap_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  operational_company_id UUID NOT NULL,
  user_id UUID NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_platform_admin_bootstrap_tokens_expiry
  ON public.platform_admin_bootstrap_tokens (expires_at)
  WHERE consumed_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_platform_admin_bootstrap_tokens_tenant
  ON public.platform_admin_bootstrap_tokens (tenant_id, created_at DESC);

-- A tenant may have only one outstanding recovery link at a time.
-- Collapse any legacy/concurrent pending rows before enforcing the invariant.
WITH ranked AS (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY tenant_id ORDER BY created_at DESC, id DESC) AS position
    FROM public.platform_admin_bootstrap_tokens
   WHERE consumed_at IS NULL
)
UPDATE public.platform_admin_bootstrap_tokens AS token
   SET consumed_at = NOW()
  FROM ranked
 WHERE token.id = ranked.id
   AND ranked.position > 1;

CREATE UNIQUE INDEX IF NOT EXISTS uq_platform_admin_bootstrap_tokens_one_pending_per_tenant
  ON public.platform_admin_bootstrap_tokens (tenant_id)
  WHERE consumed_at IS NULL;

COMMENT ON TABLE public.platform_admin_bootstrap_tokens IS
  'One-time short-lived token digests for recovering an existing administrator on an inactive failed-provisioning tenant.';

COMMIT;
