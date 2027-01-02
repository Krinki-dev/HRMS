-- Bind each Employee Salary to an Employee and Salary Structure in one company.
-- Legacy orphaned or cross-company references fail closed before enforcement.
BEGIN;

ALTER TABLE employee_salaries
  ADD COLUMN IF NOT EXISTS company_id TEXT;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM employee_salaries es
    LEFT JOIN employees e ON e.id = es.employee_id
    WHERE e.id IS NULL
  ) THEN
    RAISE EXCEPTION 'employee_salaries contains employee references with no matching employee';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM employee_salaries es
    LEFT JOIN salary_structures ss ON ss.id = es.salary_structure_id
    WHERE ss.id IS NULL
  ) THEN
    RAISE EXCEPTION 'employee_salaries contains salary structure references with no matching structure';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM employee_salaries es
    JOIN employees e ON e.id = es.employee_id
    JOIN salary_structures ss ON ss.id = es.salary_structure_id
    WHERE e.company_id IS DISTINCT FROM ss.company_id
  ) THEN
    RAISE EXCEPTION 'employee_salaries contains cross-company employee/salary structure references';
  END IF;
END $$;

UPDATE employee_salaries es
SET company_id = e.company_id
FROM employees e
WHERE e.id = es.employee_id
  AND es.company_id IS NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM employee_salaries es
    JOIN employees e ON e.id = es.employee_id
    JOIN salary_structures ss ON ss.id = es.salary_structure_id
    WHERE es.company_id IS DISTINCT FROM e.company_id
       OR es.company_id IS DISTINCT FROM ss.company_id
  ) THEN
    RAISE EXCEPTION 'employee_salaries contains company ownership mismatches';
  END IF;
END $$;

ALTER TABLE employee_salaries
  ALTER COLUMN company_id SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS salary_structures_company_id_id_key
  ON salary_structures (company_id, id);
CREATE INDEX IF NOT EXISTS employee_salaries_company_employee_idx
  ON employee_salaries (company_id, employee_id);
CREATE INDEX IF NOT EXISTS employee_salaries_company_salary_structure_idx
  ON employee_salaries (company_id, salary_structure_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'employee_salaries_company_employee_fk'
      AND conrelid = 'employee_salaries'::regclass
  ) THEN
    ALTER TABLE employee_salaries
      ADD CONSTRAINT employee_salaries_company_employee_fk
      FOREIGN KEY (company_id, employee_id)
      REFERENCES employees (company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'employee_salaries_company_salary_structure_fk'
      AND conrelid = 'employee_salaries'::regclass
  ) THEN
    ALTER TABLE employee_salaries
      ADD CONSTRAINT employee_salaries_company_salary_structure_fk
      FOREIGN KEY (company_id, salary_structure_id)
      REFERENCES salary_structures (company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
