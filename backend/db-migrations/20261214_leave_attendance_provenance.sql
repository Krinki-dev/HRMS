-- Tenant operational database migration.
-- Track attendance rows changed by approved leave so cancellation can restore
-- the prior attendance state without deleting or losing check-in data.
BEGIN;

ALTER TABLE attendance
  ADD COLUMN IF NOT EXISTS leave_application_id TEXT,
  ADD COLUMN IF NOT EXISTS pre_leave_status TEXT;

CREATE INDEX IF NOT EXISTS attendance_leave_application_id_idx
  ON attendance(leave_application_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'attendance_leave_application_id_fkey'
      AND conrelid = 'attendance'::regclass
  ) THEN
    ALTER TABLE attendance
      ADD CONSTRAINT attendance_leave_application_id_fkey
      FOREIGN KEY (leave_application_id)
      REFERENCES leave_applications(id)
      ON DELETE RESTRICT
      ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
