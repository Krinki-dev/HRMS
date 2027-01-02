-- Restrict tenant Super Admin recovery-token records to the server-side
-- Platform Admin RLS context. Recovery handlers use withPlatformAdminRLS()
-- for every token read/write, including the public email-request endpoint.
BEGIN;

DO $bootstrap_tokens_rls$
BEGIN
  IF to_regclass('public.platform_admin_bootstrap_tokens') IS NULL THEN
    RAISE EXCEPTION 'Central schema prerequisite missing: public.platform_admin_bootstrap_tokens';
  END IF;
END;
$bootstrap_tokens_rls$;

ALTER TABLE public.platform_admin_bootstrap_tokens ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS platform_admin_bootstrap_tokens_platform_admin
  ON public.platform_admin_bootstrap_tokens;
CREATE POLICY platform_admin_bootstrap_tokens_platform_admin
  ON public.platform_admin_bootstrap_tokens
  FOR ALL
  USING (current_setting('jwt.claims.is_platform_admin', true) = 'true')
  WITH CHECK (current_setting('jwt.claims.is_platform_admin', true) = 'true');

COMMIT;
