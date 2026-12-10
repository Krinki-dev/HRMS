-- Candidate-led identity verification link and immutable consent evidence.
-- Run against the CENTRAL database. No Aadhaar files, OTPs, share phrases or
-- demographic payloads are stored by this workflow.
BEGIN;

CREATE TABLE IF NOT EXISTS public.candidate_verification_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  company_id UUID NOT NULL,
  candidate_id UUID,
  employee_id UUID,
  subject_type TEXT NOT NULL DEFAULT 'candidate',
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
  CONSTRAINT candidate_verification_subject_consistency CHECK (
    (subject_type = 'candidate' AND candidate_id IS NOT NULL AND employee_id IS NULL)
    OR (subject_type = 'employee' AND candidate_id IS NULL AND employee_id IS NOT NULL)
  ),
  CONSTRAINT candidate_verification_consent_consistency CHECK (
    (selected_method IN ('uidai_portal_download', 'existing_zip')
      AND consent_accepted = TRUE AND consent_accepted_at IS NOT NULL AND consent_version IS NOT NULL)
    OR (selected_method = 'alternative_id' AND consent_accepted = FALSE)
    OR selected_method IS NULL
  )
);

-- Required by consent withdrawal; additive for already-created deployments.
ALTER TABLE public.candidate_verification_sessions
  ALTER COLUMN candidate_id DROP NOT NULL;
ALTER TABLE public.candidate_verification_sessions
  ADD COLUMN IF NOT EXISTS employee_id UUID;
ALTER TABLE public.candidate_verification_sessions
  ADD COLUMN IF NOT EXISTS subject_type TEXT NOT NULL DEFAULT 'candidate';
ALTER TABLE public.candidate_verification_sessions
  ADD COLUMN IF NOT EXISTS consent_withdrawn_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS candidate_verification_sessions_tenant_candidate_idx
  ON public.candidate_verification_sessions (tenant_id, company_id, candidate_id, created_at DESC);
CREATE INDEX IF NOT EXISTS candidate_verification_sessions_tenant_employee_idx
  ON public.candidate_verification_sessions (tenant_id, company_id, employee_id, created_at DESC);
CREATE INDEX IF NOT EXISTS candidate_verification_sessions_expiry_idx
  ON public.candidate_verification_sessions (expires_at)
  WHERE status = 'issued';

CREATE TABLE IF NOT EXISTS public.candidate_verification_consent_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  session_id UUID NOT NULL REFERENCES public.candidate_verification_sessions(id) ON DELETE RESTRICT,
  candidate_id UUID,
  employee_id UUID,
  subject_type TEXT NOT NULL DEFAULT 'candidate',
  event_type TEXT NOT NULL CHECK (event_type IN ('consent_granted', 'alternative_requested', 'consent_withdrawn')),
  purpose TEXT NOT NULL,
  consent_version TEXT,
  selected_method TEXT NOT NULL
    CHECK (selected_method IN ('uidai_portal_download', 'existing_zip', 'alternative_id')),
  accepted BOOLEAN NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT candidate_verification_event_subject_consistency CHECK (
    (subject_type = 'candidate' AND candidate_id IS NOT NULL AND employee_id IS NULL)
    OR (subject_type = 'employee' AND candidate_id IS NULL AND employee_id IS NOT NULL)
  ),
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
-- structural tables in CI or a controlled deployment. Ensure the new target
-- columns exist when the original candidate-only table was created earlier.
ALTER TABLE public.candidate_verification_consent_events ALTER COLUMN candidate_id DROP NOT NULL;
ALTER TABLE public.candidate_verification_consent_events ADD COLUMN IF NOT EXISTS employee_id UUID;
ALTER TABLE public.candidate_verification_consent_events ADD COLUMN IF NOT EXISTS subject_type TEXT NOT NULL DEFAULT 'candidate';
-- Prisma schema models do not express these CHECK constraints or the append-only event FK.
DO $candidate_verification$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'candidate_verification_subject_consistency' AND conrelid = 'public.candidate_verification_sessions'::regclass) THEN
    ALTER TABLE public.candidate_verification_sessions
      ADD CONSTRAINT candidate_verification_subject_consistency CHECK (
        (subject_type = 'candidate' AND candidate_id IS NOT NULL AND employee_id IS NULL)
        OR (subject_type = 'employee' AND candidate_id IS NULL AND employee_id IS NOT NULL)
      );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'candidate_verification_event_subject_consistency' AND conrelid = 'public.candidate_verification_consent_events'::regclass) THEN
    ALTER TABLE public.candidate_verification_consent_events
      ADD CONSTRAINT candidate_verification_event_subject_consistency CHECK (
        (subject_type = 'candidate' AND candidate_id IS NOT NULL AND employee_id IS NULL)
        OR (subject_type = 'employee' AND candidate_id IS NULL AND employee_id IS NOT NULL)
      );
  END IF;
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
