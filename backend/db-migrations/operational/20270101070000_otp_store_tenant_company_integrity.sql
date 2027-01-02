-- Give OTP records explicit immutable Central-tenant and Operational-company ownership.
-- Legacy identifiers are parsed only when they match the exact generated namespace.
-- Malformed, orphaned or mismatched records fail closed; no ownership is guessed.
BEGIN;

ALTER TABLE otp_store
  ADD COLUMN IF NOT EXISTS tenant_id TEXT,
  ADD COLUMN IF NOT EXISTS company_id TEXT;

DO $$
DECLARE invalid_count BIGINT;
BEGIN
  SELECT COUNT(*) INTO invalid_count
  FROM otp_store
  WHERE regexp_match(
    identifier,
    '^tenant:([0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}):company:([0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}):email:(.+)$'
  ) IS NULL;
  IF invalid_count > 0 THEN
    RAISE EXCEPTION 'otp_store contains % records without a valid tenant/company namespace; manual review is required', invalid_count;
  END IF;
END; $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM otp_store
    WHERE (tenant_id IS NOT NULL AND tenant_id <> lower(split_part(identifier, ':', 2)))
       OR (company_id IS NOT NULL AND company_id <> lower(split_part(identifier, ':', 4)))
  ) THEN
    RAISE EXCEPTION 'otp_store contains pre-existing tenant/company columns that conflict with the identifier namespace';
  END IF;
END; $$;

UPDATE otp_store
SET tenant_id = lower(split_part(identifier, ':', 2)),
    company_id = lower(split_part(identifier, ':', 4))
WHERE tenant_id IS NULL OR company_id IS NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM otp_store o
    LEFT JOIN companies c ON c.id = o.company_id
    WHERE c.id IS NULL
  ) THEN
    RAISE EXCEPTION 'otp_store contains company namespaces without a matching Operational company';
  END IF;
  IF EXISTS (
    SELECT 1 FROM otp_store
    WHERE identifier NOT LIKE ('tenant:' || tenant_id || ':company:' || company_id || ':email:%')
  ) THEN
    RAISE EXCEPTION 'otp_store explicit ownership does not match its legacy identifier namespace';
  END IF;
END; $$;

ALTER TABLE otp_store
  ALTER COLUMN tenant_id SET NOT NULL,
  ALTER COLUMN company_id SET NOT NULL;

CREATE INDEX IF NOT EXISTS otp_store_identifier_idx ON otp_store (identifier);
CREATE INDEX IF NOT EXISTS otp_store_tenant_company_identifier_purpose_idx
  ON otp_store (tenant_id, company_id, identifier, purpose);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'otp_store_company_fk' AND conrelid = 'otp_store'::regclass) THEN
    ALTER TABLE otp_store ADD CONSTRAINT otp_store_company_fk
      FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'otp_store_tenant_company_identifier_ck' AND conrelid = 'otp_store'::regclass) THEN
    ALTER TABLE otp_store ADD CONSTRAINT otp_store_tenant_company_identifier_ck
      CHECK (identifier LIKE ('tenant:' || tenant_id || ':company:' || company_id || ':email:%'));
  END IF;
END; $$;

COMMIT;
