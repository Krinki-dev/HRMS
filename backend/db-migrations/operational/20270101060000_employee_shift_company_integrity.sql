-- Bind standing Employee Shift assignments and one-day Shift Swap overrides
-- to the same-company Employee, Shift and source Swap Request.
-- Legacy orphaned or cross-company references fail closed.
BEGIN;

ALTER TABLE employee_shifts
  ADD COLUMN IF NOT EXISTS company_id TEXT;
ALTER TABLE employee_shift_overrides
  ADD COLUMN IF NOT EXISTS company_id TEXT;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM employee_shifts es
    LEFT JOIN employees e ON e.id = es.employee_id
    WHERE e.id IS NULL
  ) THEN
    RAISE EXCEPTION 'employee_shifts contains employee references with no matching employee';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM employee_shifts es
    LEFT JOIN shifts s ON s.id = es.shift_id
    WHERE s.id IS NULL
  ) THEN
    RAISE EXCEPTION 'employee_shifts contains shift references with no matching shift';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM employee_shift_overrides eso
    LEFT JOIN employees e ON e.id = eso.employee_id
    LEFT JOIN shifts s ON s.id = eso.shift_id
    LEFT JOIN shift_swap_requests ssr ON ssr.id = eso.shift_swap_request_id
    WHERE e.id IS NULL OR s.id IS NULL OR ssr.id IS NULL
  ) THEN
    RAISE EXCEPTION 'employee_shift_overrides contains orphaned Employee, Shift or Shift Swap Request references';
  END IF;
END $$;

UPDATE employee_shifts es
SET company_id = e.company_id
FROM employees e
WHERE e.id = es.employee_id
  AND es.company_id IS NULL;

UPDATE employee_shift_overrides eso
SET company_id = e.company_id
FROM employees e
WHERE e.id = eso.employee_id
  AND eso.company_id IS NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM employee_shifts es
    JOIN employees e ON e.id = es.employee_id
    JOIN shifts s ON s.id = es.shift_id
    WHERE es.company_id IS DISTINCT FROM e.company_id
       OR es.company_id IS DISTINCT FROM s.company_id
  ) THEN
    RAISE EXCEPTION 'employee_shifts contains cross-company Employee/Shift references';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM employee_shift_overrides eso
    JOIN employees e ON e.id = eso.employee_id
    JOIN shifts s ON s.id = eso.shift_id
    JOIN shift_swap_requests ssr ON ssr.id = eso.shift_swap_request_id
    WHERE eso.company_id IS DISTINCT FROM e.company_id
       OR eso.company_id IS DISTINCT FROM s.company_id
       OR eso.company_id IS DISTINCT FROM ssr.company_id
       OR NOT (
         (eso.employee_id = ssr.requester_employee_id AND eso.shift_id = ssr.target_shift_id)
         OR
         (eso.employee_id = ssr.target_employee_id AND eso.shift_id = ssr.requester_shift_id)
       )
  ) THEN
    RAISE EXCEPTION 'employee_shift_overrides contains cross-company or mismatched Shift Swap assignment references';
  END IF;
END $$;

ALTER TABLE employee_shifts
  ALTER COLUMN company_id SET NOT NULL;
ALTER TABLE employee_shift_overrides
  ALTER COLUMN company_id SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS shift_swap_requests_company_id_id_key
  ON shift_swap_requests (company_id, id);
CREATE INDEX IF NOT EXISTS employee_shifts_company_employee_idx
  ON employee_shifts (company_id, employee_id);
CREATE INDEX IF NOT EXISTS employee_shifts_company_shift_idx
  ON employee_shifts (company_id, shift_id);
CREATE INDEX IF NOT EXISTS employee_shift_overrides_company_employee_date_idx
  ON employee_shift_overrides (company_id, employee_id, shift_date);
CREATE INDEX IF NOT EXISTS employee_shift_overrides_company_shift_date_idx
  ON employee_shift_overrides (company_id, shift_id, shift_date);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'employee_shifts_company_employee_fk'
      AND conrelid = 'employee_shifts'::regclass
  ) THEN
    ALTER TABLE employee_shifts
      ADD CONSTRAINT employee_shifts_company_employee_fk
      FOREIGN KEY (company_id, employee_id)
      REFERENCES employees (company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'employee_shifts_company_shift_fk'
      AND conrelid = 'employee_shifts'::regclass
  ) THEN
    ALTER TABLE employee_shifts
      ADD CONSTRAINT employee_shifts_company_shift_fk
      FOREIGN KEY (company_id, shift_id)
      REFERENCES shifts (company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'employee_shift_overrides_company_employee_fk'
      AND conrelid = 'employee_shift_overrides'::regclass
  ) THEN
    ALTER TABLE employee_shift_overrides
      ADD CONSTRAINT employee_shift_overrides_company_employee_fk
      FOREIGN KEY (company_id, employee_id)
      REFERENCES employees (company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'employee_shift_overrides_company_shift_fk'
      AND conrelid = 'employee_shift_overrides'::regclass
  ) THEN
    ALTER TABLE employee_shift_overrides
      ADD CONSTRAINT employee_shift_overrides_company_shift_fk
      FOREIGN KEY (company_id, shift_id)
      REFERENCES shifts (company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'employee_shift_overrides_company_swap_request_fk'
      AND conrelid = 'employee_shift_overrides'::regclass
  ) THEN
    ALTER TABLE employee_shift_overrides
      ADD CONSTRAINT employee_shift_overrides_company_swap_request_fk
      FOREIGN KEY (company_id, shift_swap_request_id)
      REFERENCES shift_swap_requests (company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
