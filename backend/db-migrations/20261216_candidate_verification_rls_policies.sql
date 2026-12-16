-- Tenant isolation for candidate verification sessions and append-only consent evidence.
-- Apply only after 20261210_candidate_verification_sessions.sql has created both tables.
-- Sessions can be read/created/updated (e.g. revoke/withdraw); they cannot be deleted.
-- Consent events are append-only: SELECT and INSERT policies only.
BEGIN;

ALTER TABLE public.candidate_verification_sessions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS candidate_verification_sessions_tenant_access
  ON public.candidate_verification_sessions;
DROP POLICY IF EXISTS candidate_verification_sessions_select
  ON public.candidate_verification_sessions;
DROP POLICY IF EXISTS candidate_verification_sessions_insert
  ON public.candidate_verification_sessions;
DROP POLICY IF EXISTS candidate_verification_sessions_update
  ON public.candidate_verification_sessions;

CREATE POLICY candidate_verification_sessions_select ON public.candidate_verification_sessions
  FOR SELECT
  USING (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR tenant_id::text = current_setting('app.current_tenant', true)
  );
CREATE POLICY candidate_verification_sessions_insert ON public.candidate_verification_sessions
  FOR INSERT
  WITH CHECK (
    current_setting('jwt.claims.is_platform_admin', true) = 'true'
    OR tenant_id::text = current_setting('app.current_tenant', true)
  );
CREATE POLICY candidate_verification_sessions_update ON public.candidate_verification_sessions
  FOR UPDATE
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
