-- Tenant operational database migration.
-- Apply ONLY after the canonical PostgreSQL tenant baseline and schema have
-- been verified. Do not run against the legacy SQL Server migration history.
BEGIN;

ALTER TABLE candidates
  ADD COLUMN IF NOT EXISTS converted_employee_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS candidates_converted_employee_id_key
  ON candidates (converted_employee_id);
CREATE UNIQUE INDEX IF NOT EXISTS candidates_company_id_converted_employee_id_key
  ON candidates (company_id, converted_employee_id);
CREATE UNIQUE INDEX IF NOT EXISTS employees_company_id_id_key
  ON employees (company_id, id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'candidates_company_id_converted_employee_id_fkey'
      AND conrelid = 'candidates'::regclass
  ) THEN
    ALTER TABLE candidates
      ADD CONSTRAINT candidates_company_id_converted_employee_id_fkey
      FOREIGN KEY (company_id, converted_employee_id)
      REFERENCES employees(company_id, id)
      ON DELETE RESTRICT
      ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS candidate_onboarding_invites (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  candidate_id TEXT NOT NULL REFERENCES candidates(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  last_accessed_at TIMESTAMPTZ,
  selected_method TEXT,
  method_selected_at TIMESTAMPTZ,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS candidate_onboarding_invites_company_candidate_idx
  ON candidate_onboarding_invites(company_id, candidate_id);
CREATE INDEX IF NOT EXISTS candidate_onboarding_invites_expires_idx
  ON candidate_onboarding_invites(expires_at);

CREATE TABLE IF NOT EXISTS candidate_onboarding_consents (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  candidate_id TEXT NOT NULL REFERENCES candidates(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  invite_id TEXT NOT NULL REFERENCES candidate_onboarding_invites(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  method TEXT NOT NULL,
  scope_summary TEXT,
  notice_version TEXT NOT NULL,
  consented_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  withdrawn_at TIMESTAMPTZ,
  ip_address TEXT,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS candidate_onboarding_consents_company_candidate_idx
  ON candidate_onboarding_consents(company_id, candidate_id, consented_at);
CREATE INDEX IF NOT EXISTS candidate_onboarding_consents_invite_method_idx
  ON candidate_onboarding_consents(invite_id, method);

CREATE TABLE IF NOT EXISTS candidate_documents (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  candidate_id TEXT NOT NULL REFERENCES candidates(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  invite_id TEXT NOT NULL REFERENCES candidate_onboarding_invites(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  original_name TEXT NOT NULL,
  object_key TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS candidate_documents_company_candidate_idx
  ON candidate_documents(company_id, candidate_id);
CREATE INDEX IF NOT EXISTS candidate_documents_invite_idx
  ON candidate_documents(invite_id);

-- Preserve candidate provenance while making submitted documents visible from
-- the linked Employee Master record after a successful conversion.
ALTER TABLE candidate_documents
  ADD COLUMN IF NOT EXISTS employee_id TEXT;
CREATE INDEX IF NOT EXISTS candidate_documents_employee_idx
  ON candidate_documents(employee_id);
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'candidate_documents_company_id_employee_id_fkey'
      AND conrelid = 'candidate_documents'::regclass
  ) THEN
    ALTER TABLE candidate_documents
      ADD CONSTRAINT candidate_documents_company_id_employee_id_fkey
      FOREIGN KEY (company_id, employee_id) REFERENCES employees(company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
