-- Employee photo consent is explicit, employee-originated, and revocable.
-- Tenant-operational PostgreSQL database only. Apply after a restorable backup.
-- Additive and re-runnable. Does not move or delete existing photo objects.
BEGIN;

DO $migration$
DECLARE
  company_att smallint;
  employee_att smallint;
BEGIN
  IF to_regclass('public.employees') IS NULL THEN
    RAISE EXCEPTION 'Required public.employees table is missing; target is not an initialized tenant operational database.';
  END IF;

  SELECT attnum INTO company_att
  FROM pg_attribute
  WHERE attrelid = 'public.employees'::regclass AND attname = 'company_id' AND NOT attisdropped;
  SELECT attnum INTO employee_att
  FROM pg_attribute
  WHERE attrelid = 'public.employees'::regclass AND attname = 'id' AND NOT attisdropped;

  IF company_att IS NULL OR employee_att IS NULL THEN
    RAISE EXCEPTION 'public.employees must contain company_id and id columns.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_index i
    WHERE i.indrelid = 'public.employees'::regclass
      AND i.indisunique
      AND i.indpred IS NULL
      AND i.indnkeyatts = 2
      AND i.indkey[0] = company_att
      AND i.indkey[1] = employee_att
  ) THEN
    CREATE UNIQUE INDEX uq_employees_company_id_id_photo_consent
      ON public.employees(company_id, id);
  END IF;
END
$migration$;

CREATE TABLE IF NOT EXISTS public.employee_photo_consents (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  employee_id TEXT NOT NULL,
  notice_version TEXT NOT NULL,
  consented_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  withdrawn_at TIMESTAMPTZ,
  actor_user_id TEXT NOT NULL,
  ip_address TEXT,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.employee_photo_consents'::regclass
      AND conname = 'employee_photo_consents_employee_fk'
  ) THEN
    ALTER TABLE public.employee_photo_consents
      ADD CONSTRAINT employee_photo_consents_employee_fk
      FOREIGN KEY (company_id, employee_id)
      REFERENCES public.employees(company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.employee_photo_consents'::regclass
      AND conname = 'employee_photo_consents_withdrawal_check'
  ) THEN
    ALTER TABLE public.employee_photo_consents
      ADD CONSTRAINT employee_photo_consents_withdrawal_check
      CHECK (withdrawn_at IS NULL OR withdrawn_at >= consented_at);
  END IF;
END
$migration$;

CREATE INDEX IF NOT EXISTS idx_employee_photo_consents_employee_history
  ON public.employee_photo_consents(company_id, employee_id, consented_at DESC);
CREATE INDEX IF NOT EXISTS idx_employee_photo_consents_active_lookup
  ON public.employee_photo_consents(company_id, employee_id, withdrawn_at);
CREATE UNIQUE INDEX IF NOT EXISTS uq_employee_photo_consent_active
  ON public.employee_photo_consents(company_id, employee_id)
  WHERE withdrawn_at IS NULL;

COMMIT;
