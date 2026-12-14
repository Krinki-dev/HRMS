-- Tenant operational database migration.
-- Enforce non-overlapping active leave ranges at the database boundary so
-- concurrent API requests and alternate writers cannot create duplicate leave.
BEGIN;

CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'leave_applications_employee_active_dates_excl'
      AND conrelid = 'leave_applications'::regclass
  ) THEN
    ALTER TABLE leave_applications
      ADD CONSTRAINT leave_applications_employee_active_dates_excl
      EXCLUDE USING gist (
        employee_id public.gist_text_ops WITH =,
        daterange(from_date::date, to_date::date, '[]') WITH &&
      )
      WHERE (status NOT IN ('rejected', 'cancelled'));
  END IF;
END $$;

COMMIT;
