-- Bind attendance regularization requests to the company that owns each employee.
-- Existing orphaned or cross-company references fail closed; no row is reassigned.
BEGIN;

ALTER TABLE regularization_requests
  ADD COLUMN IF NOT EXISTS company_id TEXT;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM regularization_requests rr
    LEFT JOIN employees e ON e.id = rr.employee_id
    WHERE e.id IS NULL
  ) THEN
    RAISE EXCEPTION 'regularization_requests contains employee references with no matching employee';
  END IF;
END $$;

UPDATE regularization_requests rr
SET company_id = e.company_id
FROM employees e
WHERE e.id = rr.employee_id
  AND rr.company_id IS NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM regularization_requests rr
    JOIN employees e ON e.id = rr.employee_id
    WHERE rr.company_id IS DISTINCT FROM e.company_id
  ) THEN
    RAISE EXCEPTION 'regularization_requests contains cross-company employee references';
  END IF;
END $$;

ALTER TABLE regularization_requests
  ALTER COLUMN company_id SET NOT NULL;

CREATE INDEX IF NOT EXISTS regularization_requests_company_employee_idx
  ON regularization_requests (company_id, employee_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'regularization_requests_company_employee_fk'
      AND conrelid = 'regularization_requests'::regclass
  ) THEN
    ALTER TABLE regularization_requests
      ADD CONSTRAINT regularization_requests_company_employee_fk
      FOREIGN KEY (company_id, employee_id)
      REFERENCES employees (company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
