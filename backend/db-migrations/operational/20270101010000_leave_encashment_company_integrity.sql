-- Bind leave encashments to the same company, employee, leave type and payslip.
-- Existing invalid references fail closed; only company_id is backfilled from the employee.
BEGIN;

ALTER TABLE leave_encashments ADD COLUMN IF NOT EXISTS company_id TEXT;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM leave_encashments le
    LEFT JOIN employees e ON e.id = le.employee_id
    WHERE e.id IS NULL
  ) THEN
    RAISE EXCEPTION 'leave_encashments contains employee references with no matching employee';
  END IF;
END $$;

UPDATE leave_encashments le
SET company_id = e.company_id
FROM employees e
WHERE e.id = le.employee_id AND le.company_id IS NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM leave_encashments le
    LEFT JOIN leave_types lt ON lt.id = le.leave_type_id
    WHERE lt.id IS NULL OR lt.company_id IS DISTINCT FROM le.company_id
  ) THEN
    RAISE EXCEPTION 'leave_encashments contains orphaned or cross-company leave type references';
  END IF;

  IF EXISTS (
    SELECT 1 FROM leave_encashments le
    LEFT JOIN payslips ps ON ps.id = le.payslip_id
    WHERE le.payslip_id IS NOT NULL
      AND (ps.id IS NULL OR ps.employee_id IS DISTINCT FROM le.employee_id)
  ) THEN
    RAISE EXCEPTION 'leave_encashments contains orphaned or cross-employee payslip references';
  END IF;
END $$;

ALTER TABLE leave_encashments ALTER COLUMN company_id SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS leave_types_company_id_id_key ON leave_types (company_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS payslips_id_employee_id_key ON payslips (id, employee_id);
CREATE INDEX IF NOT EXISTS leave_encashments_company_employee_idx ON leave_encashments (company_id, employee_id);
CREATE INDEX IF NOT EXISTS leave_encashments_company_leave_type_idx ON leave_encashments (company_id, leave_type_id);
CREATE INDEX IF NOT EXISTS leave_encashments_payslip_employee_idx ON leave_encashments (payslip_id, employee_id);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'leave_encashments_company_employee_fk' AND conrelid = 'leave_encashments'::regclass) THEN
    ALTER TABLE leave_encashments ADD CONSTRAINT leave_encashments_company_employee_fk
      FOREIGN KEY (company_id, employee_id) REFERENCES employees (company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'leave_encashments_company_leave_type_fk' AND conrelid = 'leave_encashments'::regclass) THEN
    ALTER TABLE leave_encashments ADD CONSTRAINT leave_encashments_company_leave_type_fk
      FOREIGN KEY (company_id, leave_type_id) REFERENCES leave_types (company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'leave_encashments_payslip_employee_fk' AND conrelid = 'leave_encashments'::regclass) THEN
    ALTER TABLE leave_encashments ADD CONSTRAINT leave_encashments_payslip_employee_fk
      FOREIGN KEY (payslip_id, employee_id) REFERENCES payslips (id, employee_id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
