-- GAP-0002: enforce same-company organization and employee references.
-- Existing orphaned or cross-company references intentionally fail closed.
-- This migration is additive/idempotent and must be run only by the release migration stage.
BEGIN;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM employees e
    LEFT JOIN branches b ON b.id = e.branch_id
    WHERE e.branch_id IS NOT NULL AND (b.id IS NULL OR b.company_id IS DISTINCT FROM e.company_id)
  ) THEN
    RAISE EXCEPTION 'employees contains a missing or cross-company branch reference';
  END IF;

  IF EXISTS (
    SELECT 1 FROM employees e
    LEFT JOIN departments d ON d.id = e.department_id
    WHERE e.department_id IS NOT NULL AND (d.id IS NULL OR d.company_id IS DISTINCT FROM e.company_id)
  ) THEN
    RAISE EXCEPTION 'employees contains a missing or cross-company department reference';
  END IF;

  IF EXISTS (
    SELECT 1 FROM employees e
    LEFT JOIN designations d ON d.id = e.designation_id
    WHERE e.designation_id IS NOT NULL AND (d.id IS NULL OR d.company_id IS DISTINCT FROM e.company_id)
  ) THEN
    RAISE EXCEPTION 'employees contains a missing or cross-company designation reference';
  END IF;

  IF EXISTS (
    SELECT 1 FROM employees e
    LEFT JOIN employees manager ON manager.id = e.reporting_to
    WHERE e.reporting_to IS NOT NULL
      AND (manager.id IS NULL OR manager.company_id IS DISTINCT FROM e.company_id)
  ) THEN
    RAISE EXCEPTION 'employees contains a missing or cross-company reporting-manager reference';
  END IF;

  IF EXISTS (
    SELECT 1 FROM departments d
    LEFT JOIN departments parent ON parent.id = d.parent_id
    WHERE d.parent_id IS NOT NULL
      AND (parent.id IS NULL OR parent.company_id IS DISTINCT FROM d.company_id)
  ) THEN
    RAISE EXCEPTION 'departments contains a missing or cross-company parent reference';
  END IF;

  IF EXISTS (
    SELECT 1 FROM users u
    LEFT JOIN employees e ON e.id = u.employee_id
    WHERE u.employee_id IS NOT NULL
      AND (e.id IS NULL OR e.company_id IS DISTINCT FROM u.company_id)
  ) THEN
    RAISE EXCEPTION 'users contains a missing or cross-company employee reference';
  END IF;

  IF EXISTS (
    SELECT 1 FROM employee_onboarding_draft d
    LEFT JOIN employees e ON e.id = d.employee_id
    WHERE d.employee_id IS NOT NULL
      AND (e.id IS NULL OR e.company_id IS DISTINCT FROM d.company_id)
  ) THEN
    RAISE EXCEPTION 'employee_onboarding_draft contains a missing or cross-company employee reference';
  END IF;
END
$$;

CREATE UNIQUE INDEX IF NOT EXISTS branches_company_id_id_key
  ON branches (company_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS departments_company_id_id_key
  ON departments (company_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS designations_company_id_id_key
  ON designations (company_id, id);

-- Replace single-column constraints with company-qualified constraints.
ALTER TABLE departments DROP CONSTRAINT IF EXISTS departments_parent_id_fkey;
ALTER TABLE employees DROP CONSTRAINT IF EXISTS employees_branch_id_fkey;
ALTER TABLE employees DROP CONSTRAINT IF EXISTS employees_department_id_fkey;
ALTER TABLE employees DROP CONSTRAINT IF EXISTS employees_designation_id_fkey;
ALTER TABLE employees DROP CONSTRAINT IF EXISTS employees_reporting_to_fkey;
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_employee_id_fkey;
ALTER TABLE employee_onboarding_draft DROP CONSTRAINT IF EXISTS employee_onboarding_draft_employee_id_fkey;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'departments'::regclass AND conname = 'departments_parent_company_fk') THEN
    ALTER TABLE departments ADD CONSTRAINT departments_parent_company_fk
      FOREIGN KEY (company_id, parent_id) REFERENCES departments (company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'employees'::regclass AND conname = 'employees_company_branch_fk') THEN
    ALTER TABLE employees ADD CONSTRAINT employees_company_branch_fk
      FOREIGN KEY (company_id, branch_id) REFERENCES branches (company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'employees'::regclass AND conname = 'employees_company_department_fk') THEN
    ALTER TABLE employees ADD CONSTRAINT employees_company_department_fk
      FOREIGN KEY (company_id, department_id) REFERENCES departments (company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'employees'::regclass AND conname = 'employees_company_designation_fk') THEN
    ALTER TABLE employees ADD CONSTRAINT employees_company_designation_fk
      FOREIGN KEY (company_id, designation_id) REFERENCES designations (company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'employees'::regclass AND conname = 'employees_company_manager_fk') THEN
    ALTER TABLE employees ADD CONSTRAINT employees_company_manager_fk
      FOREIGN KEY (company_id, reporting_to) REFERENCES employees (company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'users'::regclass AND conname = 'users_company_employee_fk') THEN
    ALTER TABLE users ADD CONSTRAINT users_company_employee_fk
      FOREIGN KEY (company_id, employee_id) REFERENCES employees (company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'employee_onboarding_draft'::regclass AND conname = 'employee_onboarding_draft_company_employee_fk') THEN
    ALTER TABLE employee_onboarding_draft ADD CONSTRAINT employee_onboarding_draft_company_employee_fk
      FOREIGN KEY (company_id, employee_id) REFERENCES employees (company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END
$$;

COMMIT;
