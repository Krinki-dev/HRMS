-- Bind each Payslip to the same company as both its Payroll Run and Employee.
-- Existing orphaned or cross-company payroll/employee pairs fail closed.
BEGIN;

ALTER TABLE payslips
  ADD COLUMN IF NOT EXISTS company_id TEXT;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM payslips ps
    LEFT JOIN payroll_runs pr ON pr.id = ps.payroll_run_id
    LEFT JOIN employees e ON e.id = ps.employee_id
    WHERE pr.id IS NULL
       OR e.id IS NULL
       OR pr.company_id IS DISTINCT FROM e.company_id
  ) THEN
    RAISE EXCEPTION 'payslips contains orphaned or cross-company payroll run / employee references';
  END IF;
END $$;

UPDATE payslips ps
SET company_id = pr.company_id
FROM payroll_runs pr
WHERE pr.id = ps.payroll_run_id
  AND ps.company_id IS NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM payslips ps
    JOIN payroll_runs pr ON pr.id = ps.payroll_run_id
    JOIN employees e ON e.id = ps.employee_id
    WHERE ps.company_id IS DISTINCT FROM pr.company_id
       OR ps.company_id IS DISTINCT FROM e.company_id
  ) THEN
    RAISE EXCEPTION 'payslips contains company_id inconsistent with its Payroll Run or Employee';
  END IF;
END $$;

ALTER TABLE payslips
  ALTER COLUMN company_id SET NOT NULL;

-- Replace the former single-column references with same-company composite FKs.
ALTER TABLE payslips DROP CONSTRAINT IF EXISTS payslips_payroll_run_id_fkey;
ALTER TABLE payslips DROP CONSTRAINT IF EXISTS payslips_employee_id_fkey;

CREATE INDEX IF NOT EXISTS payslips_company_run_idx
  ON payslips (company_id, payroll_run_id);
CREATE INDEX IF NOT EXISTS payslips_company_employee_idx
  ON payslips (company_id, employee_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'payslips_company_run_fk'
      AND conrelid = 'payslips'::regclass
  ) THEN
    ALTER TABLE payslips
      ADD CONSTRAINT payslips_company_run_fk
      FOREIGN KEY (company_id, payroll_run_id)
      REFERENCES payroll_runs (company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'payslips_company_employee_fk'
      AND conrelid = 'payslips'::regclass
  ) THEN
    ALTER TABLE payslips
      ADD CONSTRAINT payslips_company_employee_fk
      FOREIGN KEY (company_id, employee_id)
      REFERENCES employees (company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
