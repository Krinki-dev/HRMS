-- Bind Full & Final settlements to the same company and employee as their Employee Exit
-- and optional Payslip. Existing orphaned or mismatched references fail closed.
BEGIN;

ALTER TABLE fnf_settlements
  ADD COLUMN IF NOT EXISTS company_id TEXT;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM fnf_settlements fs
    LEFT JOIN employees e ON e.id = fs.employee_id
    WHERE e.id IS NULL
  ) THEN
    RAISE EXCEPTION 'fnf_settlements contains employee references with no matching employee';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM fnf_settlements fs
    LEFT JOIN employee_exits ex ON ex.id = fs.exit_id
    WHERE ex.id IS NULL OR ex.employee_id IS DISTINCT FROM fs.employee_id
  ) THEN
    RAISE EXCEPTION 'fnf_settlements contains orphaned or cross-employee exit references';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM fnf_settlements fs
    LEFT JOIN payslips ps ON ps.id = fs.payslip_id
    WHERE fs.payslip_id IS NOT NULL
      AND (ps.id IS NULL OR ps.employee_id IS DISTINCT FROM fs.employee_id)
  ) THEN
    RAISE EXCEPTION 'fnf_settlements contains orphaned or cross-employee payslip references';
  END IF;
END $$;

UPDATE fnf_settlements fs
SET company_id = e.company_id
FROM employees e
WHERE e.id = fs.employee_id
  AND fs.company_id IS NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM fnf_settlements fs
    JOIN employees e ON e.id = fs.employee_id
    WHERE fs.company_id IS DISTINCT FROM e.company_id
  ) THEN
    RAISE EXCEPTION 'fnf_settlements contains cross-company employee references';
  END IF;
END $$;

ALTER TABLE fnf_settlements
  ALTER COLUMN company_id SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS employee_exits_id_employee_id_key
  ON employee_exits (id, employee_id);
CREATE UNIQUE INDEX IF NOT EXISTS fnf_settlements_exit_employee_key
  ON fnf_settlements (exit_id, employee_id);
CREATE INDEX IF NOT EXISTS fnf_settlements_company_employee_idx
  ON fnf_settlements (company_id, employee_id);
CREATE INDEX IF NOT EXISTS fnf_settlements_payslip_employee_idx
  ON fnf_settlements (payslip_id, employee_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'fnf_settlements_company_employee_fk'
      AND conrelid = 'fnf_settlements'::regclass
  ) THEN
    ALTER TABLE fnf_settlements
      ADD CONSTRAINT fnf_settlements_company_employee_fk
      FOREIGN KEY (company_id, employee_id)
      REFERENCES employees (company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'fnf_settlements_exit_employee_fk'
      AND conrelid = 'fnf_settlements'::regclass
  ) THEN
    ALTER TABLE fnf_settlements
      ADD CONSTRAINT fnf_settlements_exit_employee_fk
      FOREIGN KEY (exit_id, employee_id)
      REFERENCES employee_exits (id, employee_id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'fnf_settlements_payslip_employee_fk'
      AND conrelid = 'fnf_settlements'::regclass
  ) THEN
    ALTER TABLE fnf_settlements
      ADD CONSTRAINT fnf_settlements_payslip_employee_fk
      FOREIGN KEY (payslip_id, employee_id)
      REFERENCES payslips (id, employee_id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
