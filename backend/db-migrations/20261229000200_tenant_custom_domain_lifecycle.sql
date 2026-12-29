-- Durable tenant custom-domain DNS and SSL lifecycle state.
-- This migration is additive and safe for existing tenants: every existing mapping
-- begins pending and must complete the tenant-bound ownership challenge again.
ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS custom_domain_dns_status TEXT NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS custom_domain_dns_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS custom_domain_dns_provider TEXT,
  ADD COLUMN IF NOT EXISTS custom_domain_ssl_status TEXT NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS custom_domain_ssl_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS custom_domain_last_checked_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tenants_custom_domain_dns_status_check'
      AND conrelid = 'public.tenants'::regclass
  ) THEN
    ALTER TABLE public.tenants
      ADD CONSTRAINT tenants_custom_domain_dns_status_check
      CHECK (custom_domain_dns_status IN ('pending', 'verified', 'failed'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tenants_custom_domain_ssl_status_check'
      AND conrelid = 'public.tenants'::regclass
  ) THEN
    ALTER TABLE public.tenants
      ADD CONSTRAINT tenants_custom_domain_ssl_status_check
      CHECK (custom_domain_ssl_status IN ('pending', 'provisioning', 'active', 'failed'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tenants_custom_domain_dns_provider_check'
      AND conrelid = 'public.tenants'::regclass
  ) THEN
    ALTER TABLE public.tenants
      ADD CONSTRAINT tenants_custom_domain_dns_provider_check
      CHECK (custom_domain_dns_provider IS NULL OR custom_domain_dns_provider IN ('customer', 'cloudflare'));
  END IF;
END $$;
