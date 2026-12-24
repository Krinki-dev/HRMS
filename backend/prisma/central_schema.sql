-- ================================================================
-- SYNTERN HRMS — CENTRAL DATABASE SCHEMA
-- Database: hrms_central (separate from tenant DB)
-- Provider: PostgreSQL (Supabase / Neon / self-hosted)
--
-- Run this file ONCE on your central PostgreSQL database:
--   psql -h HOST -U USER -d hrms_central -f central_schema.sql
--   OR paste into Supabase → SQL Editor → Run
--
-- This creates the platform's canonical baseline tables, including tenant
-- registry, tenant routing, billing, platform settings, KYC/GST and document metadata.
-- Existing installations should use the additive files in backend/db-migrations/,
-- not rerun this full bootstrap script.
-- ================================================================

-- ── Enable UUID generation ─────────────────────────────────────────
-- Supabase/most PG setups already have this. Safe to run again.
CREATE EXTENSION IF NOT EXISTS "pgcrypto";


-- ================================================================
-- TABLE 1: tenants
-- One row per registered company.
-- Referenced by: tenant middleware, auth lookup, registration
-- ================================================================
CREATE TABLE IF NOT EXISTS tenants (

  -- Identity
  id                  UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  operational_company_id UUID,
  name                TEXT          NOT NULL,                          -- "Pro Caryingway Enterprise Pvt Ltd"
  legal_name          TEXT,                                            -- as per MCA/GST
  subdomain           TEXT          NOT NULL UNIQUE,                   -- "pcepl" → pcepl.syntern.in
  custom_domain       TEXT          UNIQUE,                            -- "hr.pcepl.com" (optional)
  logo_url            TEXT,
  primary_color       TEXT          DEFAULT '#2563eb',
  background_color    TEXT          DEFAULT '#f8fafc',
  background_url      TEXT,
  sitemap_url         TEXT,

  -- Plan / billing
  plan                TEXT          NOT NULL DEFAULT 'free',           -- 'free' | 'starter' | 'pro' | 'enterprise'
  plan_expires_at     TIMESTAMPTZ,
  max_employees       INT           NOT NULL DEFAULT 50,

  -- Storage lifecycle (new allocations only; legacy rows stay unclassified)
  storage_tier           TEXT          NOT NULL DEFAULT 'legacy_unclassified',
  storage_status         TEXT          NOT NULL DEFAULT 'legacy_unclassified',
  storage_provisioned_at TIMESTAMPTZ,
  storage_verified_at    TIMESTAMPTZ,
  storage_error_code     TEXT,
  storage_lease_token       UUID,
  storage_lease_expires_at  TIMESTAMPTZ,
  provisioning_attempts     INTEGER     NOT NULL DEFAULT 0,

  -- Database configuration
  -- db_mode controls which connection fields are used:
  --   cloud         → Syntern provisions DB (db_url set by ops)
  --   external_cloud→ db_url = client's own Supabase/Neon URL
  --   local         → local_db_* fields = client's on-premise server
  --   hybrid        → legacy-only value; new allocations reject hybrid mode
  db_mode             TEXT          NOT NULL DEFAULT 'cloud',          -- 'cloud' | 'external_cloud' | 'local' (PostgreSQL only)
  db_url              TEXT,                                            -- encrypted cloud/external URL
  schema_name         TEXT,                                            -- for shared DB: schema name (e.g., 'tenant_abc')
  local_db_type       TEXT,                                            -- 'postgres' | 'mysql' | 'mssql'
  local_db_host       TEXT,                                            -- encrypted host
  local_db_port       INT           DEFAULT 5432,
  local_db_name       TEXT,
  local_db_user       TEXT,                                            -- encrypted
  local_db_pass       TEXT,                                            -- encrypted
  sync_interval_min   INT           DEFAULT 60,                        -- legacy-only field; current PostgreSQL modes do not sync databases

  -- Company info (from GST auto-fill on registration)
  gstin               TEXT,
  pan                 TEXT,
  city                TEXT,
  state               TEXT,
  address             TEXT,
  pincode             TEXT,
  gst_status          TEXT,                                            -- 'Active' | 'Cancelled'
  gst_reg_date        TEXT,                                            -- dd/mm/yyyy
  taxpayer_type       TEXT,                                            -- 'Regular' | 'Composition'
  constitution        TEXT,                                            -- 'Private Limited Company' etc.
  e_invoice_enabled   BOOLEAN       DEFAULT FALSE,
  business_nature     JSONB         DEFAULT '[]',                      -- ["Retail Business", ...]

  -- Admin contact (first user who registered)
  admin_name          TEXT,
  admin_email         TEXT,                                            -- used as login lookup fallback
  admin_phone         TEXT,

  -- Status
  is_active           BOOLEAN       NOT NULL DEFAULT TRUE,
  is_setup_complete   BOOLEAN       NOT NULL DEFAULT FALSE,
  onboarding_progress JSONB         NOT NULL DEFAULT '{}'::jsonb,
  suspended_at        TIMESTAMPTZ,
  suspension_reason   TEXT,
  payout_config_enc   TEXT,                            -- Encrypted JSON: { provider, key, secret, account_no }

  -- Timestamps
  created_at          TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  deleted_at          TIMESTAMPTZ                                      -- soft delete
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='tenants_storage_tier_check' AND conrelid='public.tenants'::regclass) THEN
    ALTER TABLE public.tenants ADD CONSTRAINT tenants_storage_tier_check
      CHECK (storage_tier IN ('shared','dedicated_schema','dedicated_database','legacy_unclassified'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='tenants_storage_status_check' AND conrelid='public.tenants'::regclass) THEN
    ALTER TABLE public.tenants ADD CONSTRAINT tenants_storage_status_check
      CHECK (storage_status IN ('pending','provisioning','ready','failed','legacy_unclassified'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='tenants_provisioning_attempts_nonnegative' AND conrelid='public.tenants'::regclass) THEN
    ALTER TABLE public.tenants ADD CONSTRAINT tenants_provisioning_attempts_nonnegative
      CHECK (provisioning_attempts >= 0);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_tenants_storage_lifecycle
  ON public.tenants (storage_tier, storage_status)
  WHERE deleted_at IS NULL;

-- Immutable identity between this Central tenant and its operational companies.id.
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

CREATE UNIQUE INDEX IF NOT EXISTS uq_platform_admin_bootstrap_tokens_one_pending_per_tenant
  ON public.platform_admin_bootstrap_tokens (tenant_id)
  WHERE consumed_at IS NULL;


-- Indexes for hot-path queries (tenant middleware runs on every request)
CREATE INDEX IF NOT EXISTS idx_tenants_subdomain      ON tenants (subdomain)    WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_tenants_custom_domain  ON tenants (custom_domain) WHERE deleted_at IS NULL AND custom_domain IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_tenants_admin_email    ON tenants (admin_email)  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_tenants_admin_phone    ON tenants (admin_phone)  WHERE deleted_at IS NULL AND admin_phone IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_tenants_is_active      ON tenants (is_active);


-- ================================================================
-- TABLE 2: tenant_modules
-- Which HRMS modules are enabled per tenant.
-- Referenced by: tenant middleware (enabledModules array)
-- ================================================================
CREATE TABLE IF NOT EXISTS tenant_modules (

  id            UUID    PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID    NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  module_name   TEXT    NOT NULL,   -- 'employees' | 'attendance' | 'leave' | 'payroll' |
                                    -- 'compliance' | 'recruitment' | 'performance' |
                                    -- 'training' | 'assets' | 'expenses' | 'reports' |
                                    -- 'automation' | 'documents' | 'notifications' | 'settings'
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  custom_price_paise INT,           -- Per-tenant price override for this specific module
  enabled_at    TIMESTAMPTZ       DEFAULT NOW(),
  disabled_at   TIMESTAMPTZ,

  CONSTRAINT uq_tenant_module UNIQUE (tenant_id, module_name)
);

CREATE INDEX IF NOT EXISTS idx_tenant_modules_tenant  ON tenant_modules (tenant_id);
CREATE INDEX IF NOT EXISTS idx_tenant_modules_active  ON tenant_modules (tenant_id, is_active);


-- ================================================================
-- TABLE 3: central_user_index
-- Maps email / mobile → which tenant the user belongs to.
-- This is what powers the SmartLoginPage 2-step flow:
--   Step 1: POST /auth/lookup with email → finds subdomain here
--   Step 2: POST /auth/login → goes to that tenant's DB
--
-- One user can belong to multiple tenants (multi-company support).
-- ================================================================
CREATE TABLE IF NOT EXISTS public.central_user_index (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  email TEXT NOT NULL,
  subdomain TEXT NOT NULL,
  company_id UUID NOT NULL,
  user_id UUID NULL,
  is_platform_admin BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  CONSTRAINT central_user_index_pkey PRIMARY KEY (id),
  CONSTRAINT uq_email_company UNIQUE (email, company_id),
  CONSTRAINT central_user_index_company_id_fkey FOREIGN KEY (company_id) REFERENCES tenants (id) ON DELETE CASCADE
) TABLESPACE pg_default;

CREATE INDEX IF NOT EXISTS idx_cui_email ON public.central_user_index USING btree (email) TABLESPACE pg_default WHERE (is_active = TRUE);
CREATE INDEX IF NOT EXISTS idx_cui_company ON public.central_user_index USING btree (company_id) TABLESPACE pg_default;
CREATE INDEX IF NOT EXISTS idx_cui_subdomain ON public.central_user_index USING btree (subdomain) TABLESPACE pg_default;


-- ================================================================
-- TABLE 4: tenant_branch_links
-- Records branch GSTINs that should be linked to an existing tenant.
-- This supports multi-GST/multi-branch accounts without creating duplicate tenant rows.
-- ================================================================
CREATE TABLE IF NOT EXISTS tenant_branch_links (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  gstin         TEXT        NOT NULL UNIQUE,
  pan           TEXT        NOT NULL,
  branch_name   TEXT,
  branch_no     TEXT,
  address       TEXT,
  city          TEXT,
  state         TEXT,
  pincode       TEXT,
  status        TEXT        NOT NULL DEFAULT 'pending',
  requested_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  approved_at   TIMESTAMPTZ,
  note          TEXT
);

CREATE INDEX IF NOT EXISTS idx_branch_links_tenant ON tenant_branch_links (tenant_id);


-- ================================================================
-- TABLE 5: central_kyc_records
-- Aadhaar KYC data stored centrally with tenant-scoped deduplication.
-- Referenced by: centralDb.js (automation module / Aadhaar KYC worker)
-- Prevents duplicate KYC records for the same Aadhaar within one tenant.
-- ================================================================
CREATE TABLE IF NOT EXISTS central_kyc_records (

  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID,
  -- Employee UUID belongs to the tenant database; intentionally no Central FK.
  employee_id     UUID,
  aadhaar_hash    TEXT NOT NULL,                 -- Versioned tenant-scoped keyed HMAC; unique within tenant
  method          TEXT NOT NULL,                 -- 'otp_based' or 'xml_upload'
  kyc_timestamp   TIMESTAMPTZ,                   -- from XML attribute 'ts' (optional)
  
  -- Personal data (encrypted)
  name            TEXT,
  dob             TEXT,
  gender          TEXT,
  careof          TEXT,
  
  -- Contact details (encrypted original values, NOT hashes)
  mobile_encrypted TEXT,                         -- actual mobile number, encrypted
  email_encrypted  TEXT,                         -- actual email address, encrypted
  
  -- Address fields (plain text – not sensitive for your use)
  house           TEXT,
  street          TEXT,
  loc             TEXT,
  vtc             TEXT,
  po              TEXT,
  subdist         TEXT,
  dist            TEXT,
  state           TEXT,
  country         TEXT DEFAULT 'India',
  pc              TEXT,
  
  -- Photo (base64 data URL)
  pht             TEXT,
  signature_verified_at TIMESTAMPTZ,
  signature_certificate_fingerprint TEXT,
  
  -- Optional debugging
  task_id         TEXT,
  
  -- Minimal timestamps (only created_at)
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS central_kyc_records_tenant_id_aadhaar_hash_key
  ON public.central_kyc_records (tenant_id, aadhaar_hash);
CREATE INDEX IF NOT EXISTS idx_kyc_aadhaar_hash   ON central_kyc_records (aadhaar_hash);

CREATE TABLE IF NOT EXISTS central_gst_records (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  gstin             TEXT NOT NULL UNIQUE,
  pan               TEXT,
  company_name      TEXT,
  legal_name        TEXT,
  trade_name        TEXT,
  state             TEXT,
  state_code        TEXT,
  gst_status        TEXT,
  gst_reg_date      TEXT,
  taxpayer_type     TEXT,
  constitution      TEXT,
  business_nature   JSONB DEFAULT '[]',
  dealing_in        JSONB DEFAULT '[]',
  address           TEXT,
  city              TEXT,
  pincode           TEXT,
  location          TEXT,
  district          TEXT,
  branch_no         TEXT,
  branch_name       TEXT,
  flat_no           TEXT,
  street            TEXT,
  centre_jurisdiction TEXT,
  centre_code       TEXT,
  state_jurisdiction  TEXT,
  cancellation_date   TEXT,
  data_source       TEXT,
  raw_data          JSONB,
  verification_status TEXT DEFAULT 'verified',
  lookup_error_message TEXT,
  last_verified_at  TIMESTAMPTZ DEFAULT NOW(),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_central_gst_gstin ON central_gst_records (gstin);

CREATE TABLE IF NOT EXISTS backup_config (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id                  UUID NOT NULL UNIQUE REFERENCES tenants(id) ON DELETE CASCADE,
  enabled                     BOOLEAN NOT NULL DEFAULT FALSE,
  provider                    TEXT NOT NULL DEFAULT 'none',
  schedule                    TEXT NOT NULL DEFAULT 'daily',
  schedule_time               TEXT NOT NULL DEFAULT '02:00',
  retention_days              INTEGER NOT NULL DEFAULT 30,
  include_files               BOOLEAN NOT NULL DEFAULT FALSE,
  gdrive_client_id_enc        TEXT,
  gdrive_client_secret_enc    TEXT,
  gdrive_refresh_token_enc    TEXT,
  gdrive_folder_id            TEXT,
  gdrive_folder_name          TEXT,
  onedrive_client_id_enc      TEXT,
  onedrive_tenant_id          TEXT,
  onedrive_client_secret_enc  TEXT,
  onedrive_folder_path        TEXT,
  last_backup_at              TIMESTAMPTZ,
  last_backup_status          TEXT,
  last_backup_size_bytes      BIGINT,
  last_backup_file_url        TEXT,
  last_error                  TEXT,
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tenant_db_config (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id        UUID NOT NULL UNIQUE REFERENCES tenants(id) ON DELETE CASCADE,
  db_mode           TEXT NOT NULL DEFAULT 'cloud',
  local_db_type     TEXT,
  local_db_host     TEXT,
  local_db_port     INTEGER,
  local_db_name     TEXT,
  local_db_user     TEXT,
  local_db_pass     TEXT,
  cloud_db_url      TEXT,
  sync_interval_min INTEGER NOT NULL DEFAULT 5,
  sync_last_at      TIMESTAMPTZ,
  sync_status       TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ================================================================
-- TABLE 7: platform_settings
-- Stores global configuration for the entire platform.
-- ================================================================
CREATE TABLE IF NOT EXISTS platform_settings (
  id          TEXT PRIMARY KEY,
  values      JSONB NOT NULL DEFAULT '{}',
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ================================================================
-- TABLE: platform_admin_audit_logs
-- Immutable Central audit stream for cross-tenant platform-owner actions.
-- ================================================================
CREATE TABLE IF NOT EXISTS platform_admin_audit_logs (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID NOT NULL,
  actor_email   TEXT NOT NULL,
  action        TEXT NOT NULL,
  target_type   TEXT NOT NULL,
  target_id     UUID,
  reason        TEXT,
  metadata      JSONB NOT NULL DEFAULT '{}',
  ip_address    TEXT,
  user_agent    TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_platform_admin_audit_created_at
  ON platform_admin_audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_platform_admin_audit_actor_created
  ON platform_admin_audit_logs (actor_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_platform_admin_audit_target_created
  ON platform_admin_audit_logs (target_type, target_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.reject_platform_admin_audit_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $platform_admin_audit_trigger$
BEGIN
  RAISE EXCEPTION 'platform_admin_audit_logs is append-only';
END;
$platform_admin_audit_trigger$;

DROP TRIGGER IF EXISTS platform_admin_audit_logs_append_only ON public.platform_admin_audit_logs;
CREATE TRIGGER platform_admin_audit_logs_append_only
  BEFORE UPDATE OR DELETE ON public.platform_admin_audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.reject_platform_admin_audit_mutation();
DROP TRIGGER IF EXISTS platform_admin_audit_logs_no_truncate ON public.platform_admin_audit_logs;
CREATE TRIGGER platform_admin_audit_logs_no_truncate
  BEFORE TRUNCATE ON public.platform_admin_audit_logs
  FOR EACH STATEMENT EXECUTE FUNCTION public.reject_platform_admin_audit_mutation();

-- ================================================================
-- TABLE 8: tenant_pricing_configs
-- Stores the dynamic pricing engine rules for each client.
-- ================================================================
CREATE TABLE IF NOT EXISTS tenant_pricing_configs (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id               UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  
  -- Base Price Rules (In Paise)
  base_price_paise        INT NOT NULL DEFAULT 149900, -- ₹1,499.00
  employee_cap            INT DEFAULT 25,              -- NULL for unlimited
  per_employee_excess_paise INT DEFAULT 5000,          -- ₹50.00 per emp above cap
  
  -- Discount Engine (Percentages are 0.00 to 100.00)
  discount_base_pct       DECIMAL(5,2) DEFAULT 0.00,
  discount_module_pct     JSONB DEFAULT '{}',          -- e.g. {"payroll": 10.0}
  discount_bundle_pct     DECIMAL(5,2) DEFAULT 0.00,
  bundle_trigger_count    INT DEFAULT 3,
  discount_tenure_pct     DECIMAL(5,2) DEFAULT 0.00,   -- For annual/long-term
  tenure_months           INT DEFAULT 1,               -- 1, 6, 12, 24
  
  -- Offer Rules
  offer_flat_paise        INT DEFAULT 0,
  offer_expiry_date       TIMESTAMPTZ,
  is_stackable            BOOLEAN DEFAULT FALSE,
  final_override_paise    INT DEFAULT NULL,            -- Manual enterprise deal
  
  billing_cycle           TEXT DEFAULT 'monthly',      -- 'monthly', 'quarterly', 'annual'
  updated_at              TIMESTAMPTZ DEFAULT NOW(),

  CONSTRAINT uq_tenant_pricing UNIQUE (tenant_id)
);

CREATE INDEX IF NOT EXISTS idx_pricing_tenant ON tenant_pricing_configs (tenant_id);

-- ================================================================
-- TABLE 9: invoices
-- Stores monthly billing records generated by the pricing engine.
-- ================================================================
CREATE TABLE IF NOT EXISTS invoices (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  invoice_no        TEXT NOT NULL UNIQUE,
  period_start      DATE NOT NULL,
  period_end        DATE NOT NULL,
  issue_date        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  due_date          TIMESTAMPTZ NOT NULL,
  
  -- Calculated Amounts (in Paise)
  base_amount_paise     INT NOT NULL,
  module_amount_paise   INT NOT NULL,
  excess_amount_paise   INT NOT NULL,
  discount_amount_paise INT NOT NULL,
  tax_amount_paise      INT NOT NULL DEFAULT 0,
  total_paise           INT NOT NULL,
  
  currency          TEXT NOT NULL DEFAULT 'INR',
  status            TEXT NOT NULL DEFAULT 'unpaid', -- unpaid, paid, cancelled, overdue
  breakdown         JSONB, -- full snapshot from calculator.js
  
  pdf_url           TEXT,
  payment_id        TEXT, -- Razorpay payment ID
  
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_invoices_tenant ON invoices (tenant_id);
CREATE INDEX IF NOT EXISTS idx_invoices_status ON invoices (status);

CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_invoices_updated_at ON invoices;
CREATE TRIGGER trg_invoices_updated_at
  BEFORE UPDATE ON invoices
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ================================================================
-- AUTO-UPDATE updated_at on tenants and central_user_index
-- ================================================================
DROP TRIGGER IF EXISTS trg_tenants_updated_at ON tenants;
CREATE TRIGGER trg_tenants_updated_at
  BEFORE UPDATE ON tenants
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS trg_cui_updated_at ON central_user_index;
CREATE TRIGGER trg_cui_updated_at
  BEFORE UPDATE ON central_user_index
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS trg_pricing_updated_at ON tenant_pricing_configs;
CREATE TRIGGER trg_pricing_updated_at
  BEFORE UPDATE ON tenant_pricing_configs
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();



-- ================================================================
-- BACKFILL: Populate central_user_index with admin emails from tenants
-- Ensures login works for tenants created before central_user_index existed
-- ================================================================
INSERT INTO central_user_index (id, email, subdomain, company_id, is_active, created_at, updated_at)
SELECT 
  gen_random_uuid(),
  admin_email,
  subdomain,
  id,
  is_active,
  NOW(),
  NOW()
FROM tenants
WHERE admin_email IS NOT NULL 
  AND admin_email NOT IN (SELECT email FROM central_user_index WHERE company_id = tenants.id)
ON CONFLICT (email, company_id) DO NOTHING;


-- ================================================================

-- ================================================================
-- COMPANY DOCUMENTS — private object storage metadata and review queue
-- Actual bytes remain in the private MinIO/S3 bucket.
-- ================================================================
CREATE TABLE IF NOT EXISTS company_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  document_type TEXT NOT NULL CHECK (document_type IN (
    'gst_certificate', 'pan_card', 'incorporation_certificate',
    'address_proof', 'bank_proof', 'other'
  )),
  file_name TEXT NOT NULL,
  object_key TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL CHECK (mime_type IN ('application/pdf', 'image/jpeg', 'image/png')),
  size_bytes BIGINT NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 10485760),
  sha256 TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted', 'under_review', 'approved', 'rejected', 'resubmission_required')),
  reviewer_id UUID,
  reviewer_note TEXT,
  reviewed_at TIMESTAMPTZ,
  uploaded_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_company_documents_tenant_status
  ON company_documents (tenant_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_company_documents_review_queue
  ON company_documents (status, created_at)
  WHERE status IN ('submitted', 'under_review', 'resubmission_required');



CREATE TABLE IF NOT EXISTS company_document_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES company_documents(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  reviewer_id UUID,
  from_status TEXT,
  to_status TEXT NOT NULL,
  reviewer_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_company_document_reviews_document
  ON company_document_reviews (document_id, created_at DESC);


-- ================================================================
-- PLATFORM BILLING LEDGERS (kept in sync with central.prisma)
-- ================================================================
CREATE TABLE IF NOT EXISTS public.payment_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  invoice_id UUID REFERENCES public.invoices(id) ON DELETE RESTRICT,
  purpose TEXT NOT NULL DEFAULT 'invoice' CHECK (purpose IN ('invoice', 'subscription')),
  gateway TEXT NOT NULL DEFAULT 'razorpay',
  gateway_order_id TEXT NOT NULL UNIQUE,
  gateway_payment_id TEXT UNIQUE,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL DEFAULT 'created'
    CHECK (status IN ('created', 'captured', 'failed', 'expired')),
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_payment_orders_tenant_invoice_status
  ON public.payment_orders (tenant_id, invoice_id, status);
CREATE INDEX IF NOT EXISTS idx_payment_orders_tenant_purpose_status
  ON public.payment_orders (tenant_id, purpose, status);
CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_orders_one_open_per_invoice
  ON public.payment_orders (invoice_id)
  WHERE gateway = 'razorpay' AND status = 'created';
CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_orders_one_open_subscription
  ON public.payment_orders (tenant_id)
  WHERE purpose = 'subscription' AND gateway = 'razorpay' AND status = 'created';

CREATE TABLE IF NOT EXISTS public.payment_webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  gateway TEXT NOT NULL,
  gateway_event_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload_sha256 TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'received'
    CHECK (status IN ('received', 'processing', 'processed', 'ignored', 'failed')),
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processing_started_at TIMESTAMPTZ,
  processed_at TIMESTAMPTZ,
  last_error TEXT,
  CONSTRAINT uq_payment_webhook_gateway_event UNIQUE (gateway, gateway_event_id)
);
CREATE INDEX IF NOT EXISTS idx_payment_webhook_status_received
  ON public.payment_webhook_events (gateway, status, received_at);

CREATE TABLE IF NOT EXISTS public.billing_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE SET NULL,
  gateway TEXT NOT NULL,
  event_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'info',
  reference_id TEXT,
  amount_paise INTEGER,
  message TEXT,
  metadata JSONB,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_billing_events_tenant ON public.billing_events (tenant_id);
CREATE INDEX IF NOT EXISTS idx_billing_events_event_type ON public.billing_events (event_type);
CREATE INDEX IF NOT EXISTS idx_billing_events_status ON public.billing_events (status);
CREATE INDEX IF NOT EXISTS idx_billing_events_created_at ON public.billing_events (created_at);



-- Tenant migration inventory audit trail. The corresponding RLS policy is
-- installed by db-migrations/20261125_tenant_migration_jobs.sql.
CREATE TABLE IF NOT EXISTS public.tenant_migration_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN (
    'inventory_only', 'blocked', 'copying', 'verifying',
    'completed', 'failed', 'rolled_back'
  )),
  source_schema TEXT NOT NULL,
  destination_schema TEXT NOT NULL,
  source_storage_tier TEXT NOT NULL,
  target_storage_tier TEXT NOT NULL,
  inventory JSONB NOT NULL,
  blockers JSONB NOT NULL DEFAULT '[]'::jsonb,
  requested_by_email TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_tenant_migration_jobs_tenant_created
  ON public.tenant_migration_jobs (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tenant_migration_jobs_status_created
  ON public.tenant_migration_jobs (status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.tenant_migration_job_state (
  job_id UUID PRIMARY KEY REFERENCES public.tenant_migration_jobs(id) ON DELETE CASCADE,
  phase VARCHAR(32) NOT NULL DEFAULT 'queued',
  lease_owner VARCHAR(128),
  lease_token_hash VARCHAR(64),
  lease_expires_at TIMESTAMPTZ,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  heartbeat_at TIMESTAMPTZ,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  last_error_code VARCHAR(128),
  last_error_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT tenant_migration_job_state_phase_check
    CHECK (phase IN ('queued', 'copying', 'verifying', 'cutover_ready', 'completed', 'failed', 'cancelled')),
  CONSTRAINT tenant_migration_job_state_attempt_count_check CHECK (attempt_count >= 0),
  CONSTRAINT tenant_migration_job_state_lease_fields_check
    CHECK (
      (lease_owner IS NULL AND lease_token_hash IS NULL AND lease_expires_at IS NULL)
      OR (lease_owner IS NOT NULL AND lease_token_hash IS NOT NULL AND lease_expires_at IS NOT NULL)
    ),
  CONSTRAINT tenant_migration_job_state_active_phase_lease_check
    CHECK ((phase IN ('copying', 'verifying')) = (lease_owner IS NOT NULL)),
  CONSTRAINT tenant_migration_job_state_token_hash_check
    CHECK (lease_token_hash IS NULL OR lease_token_hash ~ '^[0-9a-f]{64}
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Tenant migration inventory audit records are immutable';
END;
$$;
DROP TRIGGER IF EXISTS trg_tenant_migration_jobs_immutable
  ON public.tenant_migration_jobs;
CREATE TRIGGER trg_tenant_migration_jobs_immutable
  BEFORE UPDATE OR DELETE ON public.tenant_migration_jobs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_tenant_migration_job_mutation();


-- Central PostgreSQL RLS policy completion.
-- Fresh-install policy set; tables above are created by this bootstrap.
-- This file is a migration artifact; do not execute it against production
-- until a DBA has verified the application role, table ownership and backup.
BEGIN;

-- Tenant-scoped tables: current tenant OR an explicitly scoped platform job.
ALTER TABLE public.backup_config ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS backup_config_tenant_access ON public.backup_config;
CREATE POLICY backup_config_tenant_access ON public.backup_config
  FOR ALL
  USING (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR company_id::text = current_setting('app.current_tenant', true)
  )
  WITH CHECK (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR company_id::text = current_setting('app.current_tenant', true)
  );

ALTER TABLE public.tenant_db_config ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_db_config_tenant_access ON public.tenant_db_config;
CREATE POLICY tenant_db_config_tenant_access ON public.tenant_db_config
  FOR ALL
  USING (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR company_id::text = current_setting('app.current_tenant', true)
  )
  WITH CHECK (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR company_id::text = current_setting('app.current_tenant', true)
  );

ALTER TABLE public.tenant_modules ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_modules_select ON public.tenant_modules;
DROP POLICY IF EXISTS tenant_modules_insert ON public.tenant_modules;
DROP POLICY IF EXISTS tenant_modules_modify ON public.tenant_modules;
DROP POLICY IF EXISTS tenant_modules_access ON public.tenant_modules;
CREATE POLICY tenant_modules_access ON public.tenant_modules
  FOR ALL
  USING (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR tenant_id::text = current_setting('app.current_tenant', true)
  )
  WITH CHECK (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR tenant_id::text = current_setting('app.current_tenant', true)
  );

ALTER TABLE public.tenant_pricing_configs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_pricing_select ON public.tenant_pricing_configs;
DROP POLICY IF EXISTS tenant_pricing_insert ON public.tenant_pricing_configs;
DROP POLICY IF EXISTS tenant_pricing_modify ON public.tenant_pricing_configs;
DROP POLICY IF EXISTS tenant_pricing_configs_access ON public.tenant_pricing_configs;
CREATE POLICY tenant_pricing_configs_access ON public.tenant_pricing_configs
  FOR ALL
  USING (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR tenant_id::text = current_setting('app.current_tenant', true)
  )
  WITH CHECK (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR tenant_id::text = current_setting('app.current_tenant', true)
  );

ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS invoices_select ON public.invoices;
DROP POLICY IF EXISTS invoices_insert ON public.invoices;
DROP POLICY IF EXISTS invoices_modify ON public.invoices;
DROP POLICY IF EXISTS invoices_tenant_access ON public.invoices;
CREATE POLICY invoices_tenant_access ON public.invoices
  FOR ALL
  USING (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR tenant_id::text = current_setting('app.current_tenant', true)
  )
  WITH CHECK (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR tenant_id::text = current_setting('app.current_tenant', true)
  );

ALTER TABLE public.tenant_branch_links ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_branch_links_select ON public.tenant_branch_links;
DROP POLICY IF EXISTS tenant_branch_links_insert ON public.tenant_branch_links;
DROP POLICY IF EXISTS tenant_branch_links_modify ON public.tenant_branch_links;
DROP POLICY IF EXISTS tenant_branch_links_access ON public.tenant_branch_links;
CREATE POLICY tenant_branch_links_access ON public.tenant_branch_links
  FOR ALL
  USING (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR tenant_id::text = current_setting('app.current_tenant', true)
  )
  WITH CHECK (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR tenant_id::text = current_setting('app.current_tenant', true)
  );

ALTER TABLE public.central_user_index ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS central_user_index_policy ON public.central_user_index;
DROP POLICY IF EXISTS central_user_index_access ON public.central_user_index;
CREATE POLICY central_user_index_access ON public.central_user_index
  FOR ALL
  USING (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR company_id::text = current_setting('app.current_tenant', true)
  )
  WITH CHECK (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR company_id::text = current_setting('app.current_tenant', true)
  );

ALTER TABLE public.payment_orders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS payment_orders_tenant_access ON public.payment_orders;
CREATE POLICY payment_orders_tenant_access ON public.payment_orders
  FOR ALL
  USING (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR tenant_id::text = current_setting('app.current_tenant', true)
  )
  WITH CHECK (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR tenant_id::text = current_setting('app.current_tenant', true)
  );

ALTER TABLE public.billing_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS billing_events_tenant_access ON public.billing_events;
CREATE POLICY billing_events_tenant_access ON public.billing_events
  FOR ALL
  USING (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR (
      tenant_id IS NOT NULL
      AND tenant_id::text = current_setting('app.current_tenant', true)
    )
  )
  WITH CHECK (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR (
      tenant_id IS NOT NULL
      AND tenant_id::text = current_setting('app.current_tenant', true)
    )
  );

ALTER TABLE public.company_documents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS company_documents_select ON public.company_documents;
DROP POLICY IF EXISTS company_documents_insert ON public.company_documents;
DROP POLICY IF EXISTS company_documents_update ON public.company_documents;
DROP POLICY IF EXISTS company_documents_tenant_access ON public.company_documents;
CREATE POLICY company_documents_tenant_access ON public.company_documents
  FOR ALL
  USING (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR tenant_id::text = current_setting('app.current_tenant', true)
  )
  WITH CHECK (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR tenant_id::text = current_setting('app.current_tenant', true)
  );

-- Global/platform-only tables: no tenant may query these by guessing IDs.
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenants_platform_admin ON public.tenants;
DROP POLICY IF EXISTS tenants_platform_admin_access ON public.tenants;
CREATE POLICY tenants_platform_admin_access ON public.tenants
  FOR ALL
  USING (current_setting('jwt.claims.is_platform_admin', true) = 'true')
  WITH CHECK (current_setting('jwt.claims.is_platform_admin', true) = 'true');

ALTER TABLE public.central_kyc_records ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS central_kyc_records_policy ON public.central_kyc_records;
DROP POLICY IF EXISTS central_kyc_records_tenant_policy ON public.central_kyc_records;
DROP POLICY IF EXISTS central_kyc_records_platform_admin ON public.central_kyc_records;
CREATE POLICY central_kyc_records_tenant_policy ON public.central_kyc_records
  FOR ALL
  USING (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR tenant_id::text = current_setting('app.current_tenant', true)
  )
  WITH CHECK (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR tenant_id::text = current_setting('app.current_tenant', true)
  );

ALTER TABLE public.central_gst_records ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS central_gst_records_policy ON public.central_gst_records;
DROP POLICY IF EXISTS central_gst_records_platform_admin ON public.central_gst_records;
CREATE POLICY central_gst_records_platform_admin ON public.central_gst_records
  FOR ALL
  USING (current_setting('jwt.claims.is_platform_admin', true) = 'true')
  WITH CHECK (current_setting('jwt.claims.is_platform_admin', true) = 'true');

ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS platform_settings_admin ON public.platform_settings;
DROP POLICY IF EXISTS platform_settings_platform_admin ON public.platform_settings;
CREATE POLICY platform_settings_platform_admin ON public.platform_settings
  FOR ALL
  USING (current_setting('jwt.claims.is_platform_admin', true) = 'true')
  WITH CHECK (current_setting('jwt.claims.is_platform_admin', true) = 'true');

ALTER TABLE public.platform_admin_audit_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS platform_admin_audit_logs_platform_admin ON public.platform_admin_audit_logs;
CREATE POLICY platform_admin_audit_logs_platform_admin ON public.platform_admin_audit_logs
  FOR ALL
  USING (current_setting('jwt.claims.is_platform_admin', true) = 'true')
  WITH CHECK (current_setting('jwt.claims.is_platform_admin', true) = 'true');

ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS payment_webhook_events_platform_admin ON public.payment_webhook_events;
CREATE POLICY payment_webhook_events_platform_admin ON public.payment_webhook_events
  FOR ALL
  USING (current_setting('jwt.claims.is_platform_admin', true) = 'true')
  WITH CHECK (current_setting('jwt.claims.is_platform_admin', true) = 'true');

ALTER TABLE public.company_document_reviews ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS company_document_reviews_admin ON public.company_document_reviews;
DROP POLICY IF EXISTS company_document_reviews_platform_admin ON public.company_document_reviews;
CREATE POLICY company_document_reviews_platform_admin ON public.company_document_reviews
  FOR ALL
  USING (current_setting('jwt.claims.is_platform_admin', true) = 'true')
  WITH CHECK (current_setting('jwt.claims.is_platform_admin', true) = 'true');

ALTER TABLE public.tenant_migration_jobs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_migration_jobs_platform_admin ON public.tenant_migration_jobs;
CREATE POLICY tenant_migration_jobs_platform_admin ON public.tenant_migration_jobs
  FOR ALL
  USING (current_setting('jwt.claims.is_platform_admin', true) = 'true')
  WITH CHECK (current_setting('jwt.claims.is_platform_admin', true) = 'true');

ALTER TABLE public.tenant_migration_job_state ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_migration_job_state_platform_admin ON public.tenant_migration_job_state;
CREATE POLICY tenant_migration_job_state_platform_admin ON public.tenant_migration_job_state
  FOR ALL
  USING (current_setting('jwt.claims.is_platform_admin', true) = 'true')
  WITH CHECK (current_setting('jwt.claims.is_platform_admin', true) = 'true');

-- Do not FORCE RLS here until the deployed Central application role and
-- migration-owner behavior have been verified. The app role must not own
-- these tables or have BYPASSRLS; verify that separately before release.

COMMIT;


-- VERIFY: List created tables
-- ================================================================
SELECT
  table_name,
  (SELECT COUNT(*) FROM information_schema.columns
   WHERE table_name = t.table_name
   AND table_schema = 'public') AS column_count
FROM information_schema.tables t
WHERE table_schema = 'public'
  AND table_name IN ('tenants','tenant_modules','central_user_index','central_kyc_records','tenant_migration_jobs','tenant_migration_job_state')
ORDER BY table_name;

-- Expected output:
--  table_name             | column_count
-- ------------------------+--------------
--  central_kyc_records    |     25
--  central_user_index     |      8
--  tenant_modules         |      7
--  tenants                |     37


-- Candidate-led verification session and consent ledger (fresh-install parity).
-- Candidate-led identity verification link and immutable consent evidence.
-- Run against the CENTRAL database. No Aadhaar files, OTPs, share phrases or
-- demographic payloads are stored by this workflow.
BEGIN;

CREATE TABLE IF NOT EXISTS public.candidate_verification_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  company_id UUID NOT NULL,
  candidate_id UUID NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'issued'
    CHECK (status IN ('issued', 'consented', 'alternative_requested', 'consent_withdrawn', 'revoked', 'expired')),
  purpose TEXT NOT NULL DEFAULT 'pre_employment_identity_verification',
  consent_version TEXT,
  consent_accepted BOOLEAN NOT NULL DEFAULT FALSE,
  consent_accepted_at TIMESTAMPTZ,
  selected_method TEXT
    CHECK (selected_method IS NULL OR selected_method IN ('uidai_portal_download', 'existing_zip', 'alternative_id')),
  created_by UUID,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT candidate_verification_consent_consistency CHECK (
    (selected_method IN ('uidai_portal_download', 'existing_zip')
      AND consent_accepted = TRUE AND consent_accepted_at IS NOT NULL AND consent_version IS NOT NULL)
    OR (selected_method = 'alternative_id' AND consent_accepted = FALSE)
    OR selected_method IS NULL
  )
);


CREATE INDEX IF NOT EXISTS candidate_verification_sessions_tenant_candidate_idx
  ON public.candidate_verification_sessions (tenant_id, company_id, candidate_id, created_at DESC);
CREATE INDEX IF NOT EXISTS candidate_verification_sessions_expiry_idx
  ON public.candidate_verification_sessions (expires_at)
  WHERE status = 'issued';

CREATE TABLE IF NOT EXISTS public.candidate_verification_consent_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  session_id UUID NOT NULL REFERENCES public.candidate_verification_sessions(id) ON DELETE RESTRICT,
  candidate_id UUID NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('consent_granted', 'alternative_requested', 'consent_withdrawn')),
  purpose TEXT NOT NULL,
  consent_version TEXT,
  selected_method TEXT NOT NULL
    CHECK (selected_method IN ('uidai_portal_download', 'existing_zip', 'alternative_id')),
  accepted BOOLEAN NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT candidate_verification_event_consent_consistency CHECK (
    (event_type = 'consent_granted' AND accepted = TRUE
      AND selected_method IN ('uidai_portal_download', 'existing_zip')
      AND consent_version IS NOT NULL)
    OR (event_type = 'alternative_requested' AND accepted = FALSE
      AND selected_method = 'alternative_id')
    OR (event_type = 'consent_withdrawn' AND accepted = FALSE
      AND selected_method IN ('uidai_portal_download', 'existing_zip'))
  )
);

-- Keep the migration correct when Prisma db push has already created the
-- structural tables in CI or a controlled deployment. Prisma schema models do
-- not express these CHECK constraints or the append-only event FK.
DO $candidate_verification$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'candidate_verification_sessions_status_check' AND conrelid = 'public.candidate_verification_sessions'::regclass) THEN
    ALTER TABLE public.candidate_verification_sessions
      ADD CONSTRAINT candidate_verification_sessions_status_check
      CHECK (status IN ('issued', 'consented', 'alternative_requested', 'consent_withdrawn', 'revoked', 'expired'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'candidate_verification_sessions_selected_method_check' AND conrelid = 'public.candidate_verification_sessions'::regclass) THEN
    ALTER TABLE public.candidate_verification_sessions
      ADD CONSTRAINT candidate_verification_sessions_selected_method_check
      CHECK (selected_method IS NULL OR selected_method IN ('uidai_portal_download', 'existing_zip', 'alternative_id'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'candidate_verification_consent_consistency' AND conrelid = 'public.candidate_verification_sessions'::regclass) THEN
    ALTER TABLE public.candidate_verification_sessions
      ADD CONSTRAINT candidate_verification_consent_consistency CHECK (
        (selected_method IN ('uidai_portal_download', 'existing_zip')
          AND consent_accepted = TRUE AND consent_accepted_at IS NOT NULL AND consent_version IS NOT NULL)
        OR (selected_method = 'alternative_id' AND consent_accepted = FALSE)
        OR selected_method IS NULL
      );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'candidate_verification_consent_events_event_type_check' AND conrelid = 'public.candidate_verification_consent_events'::regclass) THEN
    ALTER TABLE public.candidate_verification_consent_events
      ADD CONSTRAINT candidate_verification_consent_events_event_type_check
      CHECK (event_type IN ('consent_granted', 'alternative_requested', 'consent_withdrawn'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'candidate_verification_consent_events_selected_method_check' AND conrelid = 'public.candidate_verification_consent_events'::regclass) THEN
    ALTER TABLE public.candidate_verification_consent_events
      ADD CONSTRAINT candidate_verification_consent_events_selected_method_check
      CHECK (selected_method IN ('uidai_portal_download', 'existing_zip', 'alternative_id'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'candidate_verification_event_consent_consistency' AND conrelid = 'public.candidate_verification_consent_events'::regclass) THEN
    ALTER TABLE public.candidate_verification_consent_events
      ADD CONSTRAINT candidate_verification_event_consent_consistency CHECK (
        (event_type = 'consent_granted' AND accepted = TRUE
          AND selected_method IN ('uidai_portal_download', 'existing_zip')
          AND consent_version IS NOT NULL)
        OR (event_type = 'alternative_requested' AND accepted = FALSE
          AND selected_method = 'alternative_id')
        OR (event_type = 'consent_withdrawn' AND accepted = FALSE
          AND selected_method IN ('uidai_portal_download', 'existing_zip'))
      );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'candidate_verification_consent_events_session_id_fkey' AND conrelid = 'public.candidate_verification_consent_events'::regclass) THEN
    ALTER TABLE public.candidate_verification_consent_events
      ADD CONSTRAINT candidate_verification_consent_events_session_id_fkey
      FOREIGN KEY (session_id) REFERENCES public.candidate_verification_sessions(id) ON DELETE RESTRICT;
  END IF;
END $candidate_verification$;

CREATE INDEX IF NOT EXISTS candidate_verification_consent_events_tenant_session_idx
  ON public.candidate_verification_consent_events (tenant_id, session_id, occurred_at);

ALTER TABLE public.candidate_verification_sessions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS candidate_verification_sessions_tenant_access
  ON public.candidate_verification_sessions;
CREATE POLICY candidate_verification_sessions_tenant_access ON public.candidate_verification_sessions
  FOR ALL
  USING (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR tenant_id::text = current_setting('app.current_tenant', true)
  )
  WITH CHECK (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR tenant_id::text = current_setting('app.current_tenant', true)
  );

ALTER TABLE public.candidate_verification_consent_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS candidate_verification_consent_events_select
  ON public.candidate_verification_consent_events;
DROP POLICY IF EXISTS candidate_verification_consent_events_insert
  ON public.candidate_verification_consent_events;
CREATE POLICY candidate_verification_consent_events_select ON public.candidate_verification_consent_events
  FOR SELECT
  USING (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR tenant_id::text = current_setting('app.current_tenant', true)
  );
CREATE POLICY candidate_verification_consent_events_insert ON public.candidate_verification_consent_events
  FOR INSERT
  WITH CHECK (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR tenant_id::text = current_setting('app.current_tenant', true)
  );

COMMIT;

),
  CONSTRAINT tenant_migration_job_state_worker_id_check
    CHECK (lease_owner IS NULL OR length(btrim(lease_owner)) BETWEEN 1 AND 128),
  CONSTRAINT tenant_migration_job_state_error_code_check
    CHECK (last_error_code IS NULL OR length(btrim(last_error_code)) BETWEEN 1 AND 128),
  CONSTRAINT tenant_migration_job_state_completed_at_check
    CHECK ((phase = 'completed') = (completed_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS idx_tenant_migration_job_state_claim
  ON public.tenant_migration_job_state (phase, lease_expires_at, job_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_tenant_migration_job_state_lease_token_hash
  ON public.tenant_migration_job_state (lease_token_hash)
  WHERE lease_token_hash IS NOT NULL;

CREATE OR REPLACE FUNCTION public.prevent_tenant_migration_job_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Tenant migration inventory audit records are immutable';
END;
$$;
DROP TRIGGER IF EXISTS trg_tenant_migration_jobs_immutable
  ON public.tenant_migration_jobs;
CREATE TRIGGER trg_tenant_migration_jobs_immutable
  BEFORE UPDATE OR DELETE ON public.tenant_migration_jobs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_tenant_migration_job_mutation();


-- Central PostgreSQL RLS policy completion.
-- Fresh-install policy set; tables above are created by this bootstrap.
-- This file is a migration artifact; do not execute it against production
-- until a DBA has verified the application role, table ownership and backup.
BEGIN;

-- Tenant-scoped tables: current tenant OR an explicitly scoped platform job.
ALTER TABLE public.backup_config ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS backup_config_tenant_access ON public.backup_config;
CREATE POLICY backup_config_tenant_access ON public.backup_config
  FOR ALL
  USING (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR company_id::text = current_setting('app.current_tenant', true)
  )
  WITH CHECK (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR company_id::text = current_setting('app.current_tenant', true)
  );

ALTER TABLE public.tenant_db_config ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_db_config_tenant_access ON public.tenant_db_config;
CREATE POLICY tenant_db_config_tenant_access ON public.tenant_db_config
  FOR ALL
  USING (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR company_id::text = current_setting('app.current_tenant', true)
  )
  WITH CHECK (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR company_id::text = current_setting('app.current_tenant', true)
  );

ALTER TABLE public.tenant_modules ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_modules_select ON public.tenant_modules;
DROP POLICY IF EXISTS tenant_modules_insert ON public.tenant_modules;
DROP POLICY IF EXISTS tenant_modules_modify ON public.tenant_modules;
DROP POLICY IF EXISTS tenant_modules_access ON public.tenant_modules;
CREATE POLICY tenant_modules_access ON public.tenant_modules
  FOR ALL
  USING (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR tenant_id::text = current_setting('app.current_tenant', true)
  )
  WITH CHECK (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR tenant_id::text = current_setting('app.current_tenant', true)
  );

ALTER TABLE public.tenant_pricing_configs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_pricing_select ON public.tenant_pricing_configs;
DROP POLICY IF EXISTS tenant_pricing_insert ON public.tenant_pricing_configs;
DROP POLICY IF EXISTS tenant_pricing_modify ON public.tenant_pricing_configs;
DROP POLICY IF EXISTS tenant_pricing_configs_access ON public.tenant_pricing_configs;
CREATE POLICY tenant_pricing_configs_access ON public.tenant_pricing_configs
  FOR ALL
  USING (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR tenant_id::text = current_setting('app.current_tenant', true)
  )
  WITH CHECK (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR tenant_id::text = current_setting('app.current_tenant', true)
  );

ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS invoices_select ON public.invoices;
DROP POLICY IF EXISTS invoices_insert ON public.invoices;
DROP POLICY IF EXISTS invoices_modify ON public.invoices;
DROP POLICY IF EXISTS invoices_tenant_access ON public.invoices;
CREATE POLICY invoices_tenant_access ON public.invoices
  FOR ALL
  USING (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR tenant_id::text = current_setting('app.current_tenant', true)
  )
  WITH CHECK (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR tenant_id::text = current_setting('app.current_tenant', true)
  );

ALTER TABLE public.tenant_branch_links ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_branch_links_select ON public.tenant_branch_links;
DROP POLICY IF EXISTS tenant_branch_links_insert ON public.tenant_branch_links;
DROP POLICY IF EXISTS tenant_branch_links_modify ON public.tenant_branch_links;
DROP POLICY IF EXISTS tenant_branch_links_access ON public.tenant_branch_links;
CREATE POLICY tenant_branch_links_access ON public.tenant_branch_links
  FOR ALL
  USING (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR tenant_id::text = current_setting('app.current_tenant', true)
  )
  WITH CHECK (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR tenant_id::text = current_setting('app.current_tenant', true)
  );

ALTER TABLE public.central_user_index ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS central_user_index_policy ON public.central_user_index;
DROP POLICY IF EXISTS central_user_index_access ON public.central_user_index;
CREATE POLICY central_user_index_access ON public.central_user_index
  FOR ALL
  USING (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR company_id::text = current_setting('app.current_tenant', true)
  )
  WITH CHECK (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR company_id::text = current_setting('app.current_tenant', true)
  );

ALTER TABLE public.payment_orders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS payment_orders_tenant_access ON public.payment_orders;
CREATE POLICY payment_orders_tenant_access ON public.payment_orders
  FOR ALL
  USING (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR tenant_id::text = current_setting('app.current_tenant', true)
  )
  WITH CHECK (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR tenant_id::text = current_setting('app.current_tenant', true)
  );

ALTER TABLE public.billing_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS billing_events_tenant_access ON public.billing_events;
CREATE POLICY billing_events_tenant_access ON public.billing_events
  FOR ALL
  USING (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR (
      tenant_id IS NOT NULL
      AND tenant_id::text = current_setting('app.current_tenant', true)
    )
  )
  WITH CHECK (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR (
      tenant_id IS NOT NULL
      AND tenant_id::text = current_setting('app.current_tenant', true)
    )
  );

ALTER TABLE public.company_documents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS company_documents_select ON public.company_documents;
DROP POLICY IF EXISTS company_documents_insert ON public.company_documents;
DROP POLICY IF EXISTS company_documents_update ON public.company_documents;
DROP POLICY IF EXISTS company_documents_tenant_access ON public.company_documents;
CREATE POLICY company_documents_tenant_access ON public.company_documents
  FOR ALL
  USING (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR tenant_id::text = current_setting('app.current_tenant', true)
  )
  WITH CHECK (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR tenant_id::text = current_setting('app.current_tenant', true)
  );

-- Global/platform-only tables: no tenant may query these by guessing IDs.
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenants_platform_admin ON public.tenants;
DROP POLICY IF EXISTS tenants_platform_admin_access ON public.tenants;
CREATE POLICY tenants_platform_admin_access ON public.tenants
  FOR ALL
  USING (current_setting('jwt.claims.is_platform_admin', true) = 'true')
  WITH CHECK (current_setting('jwt.claims.is_platform_admin', true) = 'true');

ALTER TABLE public.central_kyc_records ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS central_kyc_records_policy ON public.central_kyc_records;
DROP POLICY IF EXISTS central_kyc_records_tenant_policy ON public.central_kyc_records;
DROP POLICY IF EXISTS central_kyc_records_platform_admin ON public.central_kyc_records;
CREATE POLICY central_kyc_records_tenant_policy ON public.central_kyc_records
  FOR ALL
  USING (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR tenant_id::text = current_setting('app.current_tenant', true)
  )
  WITH CHECK (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR tenant_id::text = current_setting('app.current_tenant', true)
  );

ALTER TABLE public.central_gst_records ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS central_gst_records_policy ON public.central_gst_records;
DROP POLICY IF EXISTS central_gst_records_platform_admin ON public.central_gst_records;
CREATE POLICY central_gst_records_platform_admin ON public.central_gst_records
  FOR ALL
  USING (current_setting('jwt.claims.is_platform_admin', true) = 'true')
  WITH CHECK (current_setting('jwt.claims.is_platform_admin', true) = 'true');

ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS platform_settings_admin ON public.platform_settings;
DROP POLICY IF EXISTS platform_settings_platform_admin ON public.platform_settings;
CREATE POLICY platform_settings_platform_admin ON public.platform_settings
  FOR ALL
  USING (current_setting('jwt.claims.is_platform_admin', true) = 'true')
  WITH CHECK (current_setting('jwt.claims.is_platform_admin', true) = 'true');

ALTER TABLE public.platform_admin_audit_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS platform_admin_audit_logs_platform_admin ON public.platform_admin_audit_logs;
CREATE POLICY platform_admin_audit_logs_platform_admin ON public.platform_admin_audit_logs
  FOR ALL
  USING (current_setting('jwt.claims.is_platform_admin', true) = 'true')
  WITH CHECK (current_setting('jwt.claims.is_platform_admin', true) = 'true');

ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS payment_webhook_events_platform_admin ON public.payment_webhook_events;
CREATE POLICY payment_webhook_events_platform_admin ON public.payment_webhook_events
  FOR ALL
  USING (current_setting('jwt.claims.is_platform_admin', true) = 'true')
  WITH CHECK (current_setting('jwt.claims.is_platform_admin', true) = 'true');

ALTER TABLE public.company_document_reviews ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS company_document_reviews_admin ON public.company_document_reviews;
DROP POLICY IF EXISTS company_document_reviews_platform_admin ON public.company_document_reviews;
CREATE POLICY company_document_reviews_platform_admin ON public.company_document_reviews
  FOR ALL
  USING (current_setting('jwt.claims.is_platform_admin', true) = 'true')
  WITH CHECK (current_setting('jwt.claims.is_platform_admin', true) = 'true');

ALTER TABLE public.tenant_migration_jobs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_migration_jobs_platform_admin ON public.tenant_migration_jobs;
CREATE POLICY tenant_migration_jobs_platform_admin ON public.tenant_migration_jobs
  FOR ALL
  USING (current_setting('jwt.claims.is_platform_admin', true) = 'true')
  WITH CHECK (current_setting('jwt.claims.is_platform_admin', true) = 'true');

-- Do not FORCE RLS here until the deployed Central application role and
-- migration-owner behavior have been verified. The app role must not own
-- these tables or have BYPASSRLS; verify that separately before release.

COMMIT;


-- VERIFY: List created tables
-- ================================================================
SELECT
  table_name,
  (SELECT COUNT(*) FROM information_schema.columns
   WHERE table_name = t.table_name
   AND table_schema = 'public') AS column_count
FROM information_schema.tables t
WHERE table_schema = 'public'
  AND table_name IN ('tenants','tenant_modules','central_user_index','central_kyc_records','tenant_migration_jobs')
ORDER BY table_name;

-- Expected output:
--  table_name             | column_count
-- ------------------------+--------------
--  central_kyc_records    |     25
--  central_user_index     |      8
--  tenant_modules         |      7
--  tenants                |     37


-- Candidate-led verification session and consent ledger (fresh-install parity).
-- Candidate-led identity verification link and immutable consent evidence.
-- Run against the CENTRAL database. No Aadhaar files, OTPs, share phrases or
-- demographic payloads are stored by this workflow.
BEGIN;

CREATE TABLE IF NOT EXISTS public.candidate_verification_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  company_id UUID NOT NULL,
  candidate_id UUID NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'issued'
    CHECK (status IN ('issued', 'consented', 'alternative_requested', 'consent_withdrawn', 'revoked', 'expired')),
  purpose TEXT NOT NULL DEFAULT 'pre_employment_identity_verification',
  consent_version TEXT,
  consent_accepted BOOLEAN NOT NULL DEFAULT FALSE,
  consent_accepted_at TIMESTAMPTZ,
  selected_method TEXT
    CHECK (selected_method IS NULL OR selected_method IN ('uidai_portal_download', 'existing_zip', 'alternative_id')),
  created_by UUID,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT candidate_verification_consent_consistency CHECK (
    (selected_method IN ('uidai_portal_download', 'existing_zip')
      AND consent_accepted = TRUE AND consent_accepted_at IS NOT NULL AND consent_version IS NOT NULL)
    OR (selected_method = 'alternative_id' AND consent_accepted = FALSE)
    OR selected_method IS NULL
  )
);


CREATE INDEX IF NOT EXISTS candidate_verification_sessions_tenant_candidate_idx
  ON public.candidate_verification_sessions (tenant_id, company_id, candidate_id, created_at DESC);
CREATE INDEX IF NOT EXISTS candidate_verification_sessions_expiry_idx
  ON public.candidate_verification_sessions (expires_at)
  WHERE status = 'issued';

CREATE TABLE IF NOT EXISTS public.candidate_verification_consent_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  session_id UUID NOT NULL REFERENCES public.candidate_verification_sessions(id) ON DELETE RESTRICT,
  candidate_id UUID NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('consent_granted', 'alternative_requested', 'consent_withdrawn')),
  purpose TEXT NOT NULL,
  consent_version TEXT,
  selected_method TEXT NOT NULL
    CHECK (selected_method IN ('uidai_portal_download', 'existing_zip', 'alternative_id')),
  accepted BOOLEAN NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT candidate_verification_event_consent_consistency CHECK (
    (event_type = 'consent_granted' AND accepted = TRUE
      AND selected_method IN ('uidai_portal_download', 'existing_zip')
      AND consent_version IS NOT NULL)
    OR (event_type = 'alternative_requested' AND accepted = FALSE
      AND selected_method = 'alternative_id')
    OR (event_type = 'consent_withdrawn' AND accepted = FALSE
      AND selected_method IN ('uidai_portal_download', 'existing_zip'))
  )
);

-- Keep the migration correct when Prisma db push has already created the
-- structural tables in CI or a controlled deployment. Prisma schema models do
-- not express these CHECK constraints or the append-only event FK.
DO $candidate_verification$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'candidate_verification_sessions_status_check' AND conrelid = 'public.candidate_verification_sessions'::regclass) THEN
    ALTER TABLE public.candidate_verification_sessions
      ADD CONSTRAINT candidate_verification_sessions_status_check
      CHECK (status IN ('issued', 'consented', 'alternative_requested', 'consent_withdrawn', 'revoked', 'expired'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'candidate_verification_sessions_selected_method_check' AND conrelid = 'public.candidate_verification_sessions'::regclass) THEN
    ALTER TABLE public.candidate_verification_sessions
      ADD CONSTRAINT candidate_verification_sessions_selected_method_check
      CHECK (selected_method IS NULL OR selected_method IN ('uidai_portal_download', 'existing_zip', 'alternative_id'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'candidate_verification_consent_consistency' AND conrelid = 'public.candidate_verification_sessions'::regclass) THEN
    ALTER TABLE public.candidate_verification_sessions
      ADD CONSTRAINT candidate_verification_consent_consistency CHECK (
        (selected_method IN ('uidai_portal_download', 'existing_zip')
          AND consent_accepted = TRUE AND consent_accepted_at IS NOT NULL AND consent_version IS NOT NULL)
        OR (selected_method = 'alternative_id' AND consent_accepted = FALSE)
        OR selected_method IS NULL
      );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'candidate_verification_consent_events_event_type_check' AND conrelid = 'public.candidate_verification_consent_events'::regclass) THEN
    ALTER TABLE public.candidate_verification_consent_events
      ADD CONSTRAINT candidate_verification_consent_events_event_type_check
      CHECK (event_type IN ('consent_granted', 'alternative_requested', 'consent_withdrawn'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'candidate_verification_consent_events_selected_method_check' AND conrelid = 'public.candidate_verification_consent_events'::regclass) THEN
    ALTER TABLE public.candidate_verification_consent_events
      ADD CONSTRAINT candidate_verification_consent_events_selected_method_check
      CHECK (selected_method IN ('uidai_portal_download', 'existing_zip', 'alternative_id'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'candidate_verification_event_consent_consistency' AND conrelid = 'public.candidate_verification_consent_events'::regclass) THEN
    ALTER TABLE public.candidate_verification_consent_events
      ADD CONSTRAINT candidate_verification_event_consent_consistency CHECK (
        (event_type = 'consent_granted' AND accepted = TRUE
          AND selected_method IN ('uidai_portal_download', 'existing_zip')
          AND consent_version IS NOT NULL)
        OR (event_type = 'alternative_requested' AND accepted = FALSE
          AND selected_method = 'alternative_id')
        OR (event_type = 'consent_withdrawn' AND accepted = FALSE
          AND selected_method IN ('uidai_portal_download', 'existing_zip'))
      );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'candidate_verification_consent_events_session_id_fkey' AND conrelid = 'public.candidate_verification_consent_events'::regclass) THEN
    ALTER TABLE public.candidate_verification_consent_events
      ADD CONSTRAINT candidate_verification_consent_events_session_id_fkey
      FOREIGN KEY (session_id) REFERENCES public.candidate_verification_sessions(id) ON DELETE RESTRICT;
  END IF;
END $candidate_verification$;

CREATE INDEX IF NOT EXISTS candidate_verification_consent_events_tenant_session_idx
  ON public.candidate_verification_consent_events (tenant_id, session_id, occurred_at);

ALTER TABLE public.candidate_verification_sessions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS candidate_verification_sessions_tenant_access
  ON public.candidate_verification_sessions;
CREATE POLICY candidate_verification_sessions_tenant_access ON public.candidate_verification_sessions
  FOR ALL
  USING (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR tenant_id::text = current_setting('app.current_tenant', true)
  )
  WITH CHECK (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR tenant_id::text = current_setting('app.current_tenant', true)
  );

ALTER TABLE public.candidate_verification_consent_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS candidate_verification_consent_events_select
  ON public.candidate_verification_consent_events;
DROP POLICY IF EXISTS candidate_verification_consent_events_insert
  ON public.candidate_verification_consent_events;
CREATE POLICY candidate_verification_consent_events_select ON public.candidate_verification_consent_events
  FOR SELECT
  USING (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR tenant_id::text = current_setting('app.current_tenant', true)
  );
CREATE POLICY candidate_verification_consent_events_insert ON public.candidate_verification_consent_events
  FOR INSERT
  WITH CHECK (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR tenant_id::text = current_setting('app.current_tenant', true)
  );

COMMIT;

