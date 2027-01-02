-- Bind expense claims to the owning company and ensure optional reimbursement
-- payslips belong to the same employee. Existing orphaned/mismatched references fail closed.
BEGIN;

ALTER TABLE expense_claims
  ADD COLUMN IF NOT EXISTS company_id TEXT;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM expense_claims ec
    LEFT JOIN employees e ON e.id = ec.employee_id
    WHERE e.id IS NULL
  ) THEN
    RAISE EXCEPTION 'expense_claims contains employee references with no matching employee';
  END IF;
END $$;

UPDATE expense_claims ec
SET company_id = e.company_id
FROM employees e
WHERE e.id = ec.employee_id
  AND ec.company_id IS NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM expense_claims ec
    JOIN employees e ON e.id = ec.employee_id
    WHERE ec.company_id IS DISTINCT FROM e.company_id
  ) THEN
    RAISE EXCEPTION 'expense_claims contains cross-company employee references';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM expense_claims ec
    LEFT JOIN payslips ps ON ps.id = ec.payslip_id
    WHERE ec.payslip_id IS NOT NULL
      AND (ps.id IS NULL OR ps.employee_id IS DISTINCT FROM ec.employee_id)
  ) THEN
    RAISE EXCEPTION 'expense_claims contains orphaned or cross-employee payslip references';
  END IF;
END $$;

ALTER TABLE expense_claims
  ALTER COLUMN company_id SET NOT NULL;

CREATE INDEX IF NOT EXISTS expense_claims_company_employee_idx
  ON expense_claims (company_id, employee_id);
CREATE INDEX IF NOT EXISTS expense_claims_payslip_employee_idx
  ON expense_claims (payslip_id, employee_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'expense_claims_company_employee_fk'
      AND conrelid = 'expense_claims'::regclass
  ) THEN
    ALTER TABLE expense_claims
      ADD CONSTRAINT expense_claims_company_employee_fk
      FOREIGN KEY (company_id, employee_id)
      REFERENCES employees (company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'expense_claims_payslip_employee_fk'
      AND conrelid = 'expense_claims'::regclass
  ) THEN
    ALTER TABLE expense_claims
      ADD CONSTRAINT expense_claims_payslip_employee_fk
      FOREIGN KEY (payslip_id, employee_id)
      REFERENCES payslips (id, employee_id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
