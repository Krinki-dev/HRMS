-- Employee photo consent is explicit, employee-originated, and revocable.
-- This migration is additive; it does not move or delete existing photo objects.
BEGIN;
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
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT employee_photo_consents_employee_fk
    FOREIGN KEY (company_id, employee_id)
    REFERENCES public.employees(company_id, id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT employee_photo_consents_withdrawal_check
    CHECK (withdrawn_at IS NULL OR withdrawn_at >= consented_at)
);
CREATE INDEX IF NOT EXISTS idx_employee_photo_consents_employee_history
  ON public.employee_photo_consents(company_id, employee_id, consented_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_employee_photo_consent_active
  ON public.employee_photo_consents(company_id, employee_id)
  WHERE withdrawn_at IS NULL;
COMMIT;
