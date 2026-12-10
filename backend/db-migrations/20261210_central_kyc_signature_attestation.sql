-- Persist cryptographic verification evidence for accepted UIDAI offline e-KYC XML.
-- Existing rows remain unverified; do not backfill these columns from parser status.
BEGIN;
ALTER TABLE public.central_kyc_records
  ADD COLUMN IF NOT EXISTS signature_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS signature_certificate_fingerprint TEXT;
COMMIT;
