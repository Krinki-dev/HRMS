-- Bind payroll bonuses to the same company as both the payroll run and employee.
-- Existing orphaned or cross-company references fail closed; company_id is derived
-- only from the referenced payroll run and is never used to reassign an employee.
BEGIN;

ALTER TABLE payroll_bonuses ADD COLUMN IF NOT EXISTS company_id TEXT;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM payroll_bonuses pb
    LEFT JOIN payroll_runs pr ON pr.id = pb.payroll_run_id
    WHERE pr.id IS NULL
  ) THEN
    RAISE EXCEPTION 'payroll_bonuses contains payroll_run references with no matching payroll run';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM payroll_bonuses pb
    LEFT JOIN employees e ON e.id = pb.employee_id
    WHERE e.id IS NULL
  ) THEN
    RAISE EXCEPTION 'payroll_bonuses contains employee references with no matching employee';
  END IF;
END $$;

UPDATE payroll_bonuses pb
SET company_id = pr.company_id
FROM payroll_runs pr
WHERE pr.id = pb.payroll_run_id
  AND pb.company_id IS NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM payroll_bonuses pb
    JOIN payroll_runs pr ON pr.id = pb.payroll_run_id
    JOIN employees e ON e.id = pb.employee_id
    WHERE pb.company_id IS DISTINCT FROM pr.company_id
       OR e.company_id IS DISTINCT FROM pr.company_id
  ) THEN
    RAISE EXCEPTION 'payroll_bonuses contains cross-company payroll run or employee references';
  END IF;
END $$;

ALTER TABLE payroll_bonuses ALTER COLUMN company_id SET NOT NULL;

CREATE INDEX IF NOT EXISTS payroll_bonuses_company_id_payroll_run_id_idx
  ON payroll_bonuses (company_id, payroll_run_id);
CREATE INDEX IF NOT EXISTS payroll_bonuses_company_id_employee_id_idx
  ON payroll_bonuses (company_id, employee_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'payroll_bonuses'::regclass
      AND conname = 'payroll_bonuses_company_run_fk'
  ) THEN
    ALTER TABLE payroll_bonuses
      ADD CONSTRAINT payroll_bonuses_company_run_fk
      FOREIGN KEY (company_id, payroll_run_id)
      REFERENCES payroll_runs (company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'payroll_bonuses'::regclass
      AND conname = 'payroll_bonuses_company_employee_fk'
  ) THEN
    ALTER TABLE payroll_bonuses
      ADD CONSTRAINT payroll_bonuses_company_employee_fk
      FOREIGN KEY (company_id, employee_id)
      REFERENCES employees (company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
