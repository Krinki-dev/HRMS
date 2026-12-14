-- Tenant operational database migration.
-- Enforce non-overlapping active leave ranges at the database boundary so
-- concurrent API requests and alternate writers cannot create duplicate leave.
BEGIN;

CREATE EXTENSION IF NOT EXISTS btree_gist;

DO $$
DECLARE
  opclass_schema TEXT;
BEGIN
  SELECT n.nspname
    INTO opclass_schema
    FROM pg_extension e
    JOIN pg_namespace n ON n.oid = e.extnamespace
   WHERE e.extname = 'btree_gist';

  IF opclass_schema IS NULL THEN
    RAISE EXCEPTION 'Required PostgreSQL extension btree_gist is not installed';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'leave_applications_employee_active_dates_excl'
      AND conrelid = 'leave_applications'::regclass
  ) THEN
    EXECUTE format(
      'ALTER TABLE leave_applications
         ADD CONSTRAINT leave_applications_employee_active_dates_excl
         EXCLUDE USING gist (
           employee_id %I.gist_text_ops WITH =,
           daterange(from_date::date, to_date::date, ''[]'') WITH &&
         )
         WHERE (status NOT IN (''rejected'', ''cancelled''))',
      opclass_schema
    );
  END IF;
END $$;

COMMIT;
