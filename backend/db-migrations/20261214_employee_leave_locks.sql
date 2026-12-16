-- Tenant operational database migration.
-- A per-employee mutex row serializes concurrent leave applications and
-- balance reservations without modifying employee profile timestamps.
BEGIN;

CREATE UNIQUE INDEX IF NOT EXISTS employees_company_id_id_key
  ON employees(company_id, id);

CREATE TABLE IF NOT EXISTS employee_leave_locks (
  employee_id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  lock_version INTEGER NOT NULL DEFAULT 0 CHECK (lock_version >= 0),
  updated_at TIMESTAMP(3) NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS employee_leave_locks_company_id_employee_id_key
  ON employee_leave_locks(company_id, employee_id);

ALTER TABLE employee_leave_locks
  DROP CONSTRAINT IF EXISTS employee_leave_locks_employee_id_fkey;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'employee_leave_locks_company_id_employee_id_fkey'
      AND conrelid = 'employee_leave_locks'::regclass
  ) THEN
    ALTER TABLE employee_leave_locks
      ADD CONSTRAINT employee_leave_locks_company_id_employee_id_fkey
      FOREIGN KEY (company_id, employee_id)
      REFERENCES employees(company_id, id)
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS employee_leave_locks_company_id_idx
  ON employee_leave_locks(company_id);

COMMIT;
