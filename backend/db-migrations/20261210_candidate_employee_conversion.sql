-- Tenant operational database migration.
-- Apply ONLY after the canonical PostgreSQL tenant baseline and schema have
-- been verified. Do not run against the legacy SQL Server migration history.
BEGIN;

ALTER TABLE candidates
  ADD COLUMN IF NOT EXISTS converted_employee_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS candidates_converted_employee_id_key
  ON candidates (converted_employee_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'candidates_converted_employee_id_fkey'
  ) THEN
    ALTER TABLE candidates
      ADD CONSTRAINT candidates_converted_employee_id_fkey
      FOREIGN KEY (converted_employee_id)
      REFERENCES employees(id)
      ON DELETE RESTRICT
      ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
