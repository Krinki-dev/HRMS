-- Tenant operational database migration.
-- A per-employee mutex row serializes concurrent leave applications and
-- balance reservations without modifying employee profile timestamps.
BEGIN;

CREATE TABLE IF NOT EXISTS employee_leave_locks (
  employee_id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  lock_version INTEGER NOT NULL DEFAULT 0 CHECK (lock_version >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT employee_leave_locks_employee_id_fkey
    FOREIGN KEY (employee_id) REFERENCES employees(id)
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS employee_leave_locks_company_id_idx
  ON employee_leave_locks(company_id);

COMMIT;
