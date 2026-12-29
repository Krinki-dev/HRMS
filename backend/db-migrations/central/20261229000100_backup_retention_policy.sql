BEGIN;
ALTER TABLE public.backup_config ADD COLUMN IF NOT EXISTS retention_years INTEGER NOT NULL DEFAULT 8;
UPDATE public.backup_config SET retention_years = 8 WHERE retention_years IS NULL OR retention_years < 8;
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.backup_config'::regclass AND conname='backup_config_retention_years_floor_check') THEN
  ALTER TABLE public.backup_config ADD CONSTRAINT backup_config_retention_years_floor_check CHECK (retention_years BETWEEN 8 AND 100);
 END IF;
END $$;
CREATE TABLE IF NOT EXISTS public.backup_retention_holds (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id UUID NOT NULL, reason TEXT NOT NULL,
 placed_by VARCHAR(256) NOT NULL, placed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 released_by VARCHAR(256), released_at TIMESTAMPTZ, release_reason TEXT,
 CONSTRAINT backup_retention_holds_reason_check CHECK (length(btrim(reason)) BETWEEN 10 AND 1000),
 CONSTRAINT backup_retention_holds_release_fields_check CHECK (
  (released_by IS NULL AND released_at IS NULL AND release_reason IS NULL)
  OR (released_by IS NOT NULL AND released_at IS NOT NULL AND release_reason IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS idx_backup_retention_holds_active ON public.backup_retention_holds (tenant_id, placed_at DESC) WHERE released_at IS NULL;
ALTER TABLE public.backup_retention_holds ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS backup_retention_holds_platform_admin ON public.backup_retention_holds;
CREATE POLICY backup_retention_holds_platform_admin ON public.backup_retention_holds FOR ALL
 USING (current_setting('jwt.claims.is_platform_admin', true)='true')
 WITH CHECK (current_setting('jwt.claims.is_platform_admin', true)='true');
COMMENT ON COLUMN public.backup_config.retention_years IS 'Requested yearly archive retention. Hard minimum 8 years; values above 8 require active paid retention extension.';
COMMIT;