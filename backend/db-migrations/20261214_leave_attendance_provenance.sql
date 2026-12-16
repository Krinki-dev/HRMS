-- Tenant operational database migration.
-- Track attendance rows changed by approved leave so cancellation can restore
-- the prior attendance state without deleting or losing check-in data.
BEGIN;

ALTER TABLE attendance
  ADD COLUMN IF NOT EXISTS leave_application_id TEXT,
  ADD COLUMN IF NOT EXISTS pre_leave_status TEXT;

-- Make the provenance reference employee-scoped: an attendance row can only
-- point to a leave application belonging to the same employee.
CREATE UNIQUE INDEX IF NOT EXISTS leave_applications_employee_id_id_key
  ON leave_applications(employee_id, id);

CREATE INDEX IF NOT EXISTS attendance_leave_application_id_idx
  ON attendance(leave_application_id);

ALTER TABLE attendance
  DROP CONSTRAINT IF EXISTS attendance_leave_application_id_fkey;

ALTER TABLE attendance
  DROP CONSTRAINT IF EXISTS attendance_employee_id_leave_application_id_fkey;

ALTER TABLE attendance
  ADD CONSTRAINT attendance_employee_id_leave_application_id_fkey
  FOREIGN KEY (employee_id, leave_application_id)
  REFERENCES leave_applications(employee_id, id)
  ON DELETE RESTRICT
  ON UPDATE CASCADE;

COMMIT;
