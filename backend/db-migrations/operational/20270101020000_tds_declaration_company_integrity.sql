-- Bind employee TDS declarations to the same Operational company as their employee.
-- Existing orphaned or cross-company declarations fail closed; ownership is derived
-- only from the authoritative employee parent and no employee reference is rewritten.
BEGIN;

ALTER TABLE tds_declarations
  ADD COLUMN IF NOT EXISTS company_id TEXT;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM tds_declarations td
    LEFT JOIN employees e ON e.id = td.employee_id
    WHERE e.id IS NULL
  ) THEN
    RAISE EXCEPTION 'tds_declarations contains employee references with no matching employee';
  END IF;
END $$;

UPDATE tds_declarations td
SET company_id = e.company_id
FROM employees e
WHERE e.id = td.employee_id
  AND td.company_id IS NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM tds_declarations td
    JOIN employees e ON e.id = td.employee_id
    WHERE td.company_id IS DISTINCT FROM e.company_id
  ) THEN
    RAISE EXCEPTION 'tds_declarations contains cross-company employee references';
  END IF;
END $$;

ALTER TABLE tds_declarations
  ALTER COLUMN company_id SET NOT NULL;

CREATE INDEX IF NOT EXISTS tds_declarations_company_employee_idx
  ON tds_declarations (company_id, employee_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'tds_declarations_company_employee_fk'
      AND conrelid = 'tds_declarations'::regclass
  ) THEN
    ALTER TABLE tds_declarations
      ADD CONSTRAINT tds_declarations_company_employee_fk
      FOREIGN KEY (company_id, employee_id)
      REFERENCES employees (company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
