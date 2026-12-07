-- Central Platform Admin audit trail.
-- Apply with the Central database migration process before deploying code that writes audit events.
BEGIN;

CREATE TABLE IF NOT EXISTS public.platform_admin_audit_logs (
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
  ON public.platform_admin_audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_platform_admin_audit_actor_created
  ON public.platform_admin_audit_logs (actor_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_platform_admin_audit_target_created
  ON public.platform_admin_audit_logs (target_type, target_id, created_at DESC);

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

ALTER TABLE public.platform_admin_audit_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS platform_admin_audit_logs_platform_admin ON public.platform_admin_audit_logs;
CREATE POLICY platform_admin_audit_logs_platform_admin ON public.platform_admin_audit_logs
  FOR ALL
  USING (current_setting('jwt.claims.is_platform_admin', true) = 'true')
  WITH CHECK (current_setting('jwt.claims.is_platform_admin', true) = 'true');

COMMIT;
