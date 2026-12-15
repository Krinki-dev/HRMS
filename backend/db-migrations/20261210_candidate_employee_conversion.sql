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
CREATE UNIQUE INDEX IF NOT EXISTS job_requisitions_company_id_id_key
  ON job_requisitions (company_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS job_postings_company_id_id_key
  ON job_postings (company_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS candidates_company_id_id_key
  ON candidates (company_id, id);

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
CREATE UNIQUE INDEX IF NOT EXISTS candidate_onboarding_invites_company_id_id_key
  ON candidate_onboarding_invites(company_id, id);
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

-- Fail closed if historical rows already contain cross-company references.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM job_postings jp
    JOIN job_requisitions jr ON jr.id = jp.requisition_id
    WHERE jp.company_id <> jr.company_id
  ) THEN
    RAISE EXCEPTION 'Candidate conversion migration blocked: a job posting references a requisition from another company.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM candidates c
    JOIN job_postings jp ON jp.id = c.job_id
    WHERE c.company_id <> jp.company_id
  ) THEN
    RAISE EXCEPTION 'Candidate conversion migration blocked: a candidate references a job posting from another company.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM candidate_onboarding_invites i
    JOIN candidates c ON c.id = i.candidate_id
    WHERE i.company_id <> c.company_id
  ) THEN
    RAISE EXCEPTION 'Candidate conversion migration blocked: an onboarding invite references a candidate from another company.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM candidate_onboarding_consents x
    JOIN candidates c ON c.id = x.candidate_id
    JOIN candidate_onboarding_invites i ON i.id = x.invite_id
    WHERE x.company_id <> c.company_id OR x.company_id <> i.company_id
  ) THEN
    RAISE EXCEPTION 'Candidate conversion migration blocked: a consent references a candidate or invite from another company.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM candidate_documents d
    JOIN candidates c ON c.id = d.candidate_id
    JOIN candidate_onboarding_invites i ON i.id = d.invite_id
    WHERE d.company_id <> c.company_id OR d.company_id <> i.company_id
  ) THEN
    RAISE EXCEPTION 'Candidate conversion migration blocked: a document references a candidate or invite from another company.';
  END IF;
END $$;

-- Replace legacy single-column relations with company-scoped composite FKs.
ALTER TABLE job_postings DROP CONSTRAINT IF EXISTS job_postings_requisition_id_fkey;
ALTER TABLE candidates DROP CONSTRAINT IF EXISTS candidates_job_id_fkey;
ALTER TABLE candidate_onboarding_invites DROP CONSTRAINT IF EXISTS candidate_onboarding_invites_candidate_id_fkey;
ALTER TABLE candidate_onboarding_consents DROP CONSTRAINT IF EXISTS candidate_onboarding_consents_candidate_id_fkey;
ALTER TABLE candidate_onboarding_consents DROP CONSTRAINT IF EXISTS candidate_onboarding_consents_invite_id_fkey;
ALTER TABLE candidate_documents DROP CONSTRAINT IF EXISTS candidate_documents_candidate_id_fkey;
ALTER TABLE candidate_documents DROP CONSTRAINT IF EXISTS candidate_documents_invite_id_fkey;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'job_postings_company_id_requisition_id_fkey' AND conrelid = 'job_postings'::regclass) THEN
    ALTER TABLE job_postings
      ADD CONSTRAINT job_postings_company_id_requisition_id_fkey
      FOREIGN KEY (company_id, requisition_id)
      REFERENCES job_requisitions(company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'candidates_company_id_job_id_fkey' AND conrelid = 'candidates'::regclass) THEN
    ALTER TABLE candidates
      ADD CONSTRAINT candidates_company_id_job_id_fkey
      FOREIGN KEY (company_id, job_id)
      REFERENCES job_postings(company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'candidate_onboarding_invites_company_id_candidate_id_fkey' AND conrelid = 'candidate_onboarding_invites'::regclass) THEN
    ALTER TABLE candidate_onboarding_invites
      ADD CONSTRAINT candidate_onboarding_invites_company_id_candidate_id_fkey
      FOREIGN KEY (company_id, candidate_id)
      REFERENCES candidates(company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'candidate_onboarding_consents_company_id_candidate_id_fkey' AND conrelid = 'candidate_onboarding_consents'::regclass) THEN
    ALTER TABLE candidate_onboarding_consents
      ADD CONSTRAINT candidate_onboarding_consents_company_id_candidate_id_fkey
      FOREIGN KEY (company_id, candidate_id)
      REFERENCES candidates(company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'candidate_onboarding_consents_company_id_invite_id_fkey' AND conrelid = 'candidate_onboarding_consents'::regclass) THEN
    ALTER TABLE candidate_onboarding_consents
      ADD CONSTRAINT candidate_onboarding_consents_company_id_invite_id_fkey
      FOREIGN KEY (company_id, invite_id)
      REFERENCES candidate_onboarding_invites(company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'candidate_documents_company_id_candidate_id_fkey' AND conrelid = 'candidate_documents'::regclass) THEN
    ALTER TABLE candidate_documents
      ADD CONSTRAINT candidate_documents_company_id_candidate_id_fkey
      FOREIGN KEY (company_id, candidate_id)
      REFERENCES candidates(company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'candidate_documents_company_id_invite_id_fkey' AND conrelid = 'candidate_documents'::regclass) THEN
    ALTER TABLE candidate_documents
      ADD CONSTRAINT candidate_documents_company_id_invite_id_fkey
      FOREIGN KEY (company_id, invite_id)
      REFERENCES candidate_onboarding_invites(company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'candidate_documents_company_id_employee_id_fkey' AND conrelid = 'candidate_documents'::regclass) THEN
    ALTER TABLE candidate_documents
      ADD CONSTRAINT candidate_documents_company_id_employee_id_fkey
      FOREIGN KEY (company_id, employee_id)
      REFERENCES employees(company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
