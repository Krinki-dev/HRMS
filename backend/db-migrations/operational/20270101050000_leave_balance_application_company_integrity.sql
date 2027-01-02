-- Bind Leave Balances and Applications to same-company Employees and Leave Types.
-- Application policy snapshots must belong to the exact Leave Type on the application.
-- Existing orphaned or cross-company references fail closed before enforcement.
BEGIN;

ALTER TABLE leave_balances
  ADD COLUMN IF NOT EXISTS company_id TEXT;
ALTER TABLE leave_applications
  ADD COLUMN IF NOT EXISTS company_id TEXT;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM leave_balances lb
    LEFT JOIN employees e ON e.id = lb.employee_id
    WHERE e.id IS NULL
  ) THEN
    RAISE EXCEPTION 'leave_balances contains employee references with no matching employee';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM leave_balances lb
    LEFT JOIN leave_types lt ON lt.id = lb.leave_type_id
    WHERE lt.id IS NULL
  ) THEN
    RAISE EXCEPTION 'leave_balances contains leave type references with no matching leave type';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM leave_applications la
    LEFT JOIN employees e ON e.id = la.employee_id
    WHERE e.id IS NULL
  ) THEN
    RAISE EXCEPTION 'leave_applications contains employee references with no matching employee';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM leave_applications la
    LEFT JOIN leave_types lt ON lt.id = la.leave_type_id
    WHERE lt.id IS NULL
  ) THEN
    RAISE EXCEPTION 'leave_applications contains leave type references with no matching leave type';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM leave_applications la
    LEFT JOIN leave_policy_versions lpv ON lpv.id = la.policy_version_id
    WHERE la.policy_version_id IS NOT NULL
      AND (lpv.id IS NULL OR lpv.leave_type_id IS DISTINCT FROM la.leave_type_id)
  ) THEN
    RAISE EXCEPTION 'leave_applications contains orphaned or cross-leave-type policy version references';
  END IF;
END $$;

UPDATE leave_balances lb
SET company_id = e.company_id
FROM employees e
WHERE e.id = lb.employee_id
  AND lb.company_id IS NULL;

UPDATE leave_applications la
SET company_id = e.company_id
FROM employees e
WHERE e.id = la.employee_id
  AND la.company_id IS NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM leave_balances lb
    JOIN employees e ON e.id = lb.employee_id
    JOIN leave_types lt ON lt.id = lb.leave_type_id
    WHERE lb.company_id IS DISTINCT FROM e.company_id
       OR lb.company_id IS DISTINCT FROM lt.company_id
  ) THEN
    RAISE EXCEPTION 'leave_balances contains cross-company employee/leave type references';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM leave_applications la
    JOIN employees e ON e.id = la.employee_id
    JOIN leave_types lt ON lt.id = la.leave_type_id
    WHERE la.company_id IS DISTINCT FROM e.company_id
       OR la.company_id IS DISTINCT FROM lt.company_id
  ) THEN
    RAISE EXCEPTION 'leave_applications contains cross-company employee/leave type references';
  END IF;
END $$;

ALTER TABLE leave_balances
  ALTER COLUMN company_id SET NOT NULL;
ALTER TABLE leave_applications
  ALTER COLUMN company_id SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS leave_policy_versions_leave_type_id_id_key
  ON leave_policy_versions (leave_type_id, id);
CREATE INDEX IF NOT EXISTS leave_balances_company_employee_idx
  ON leave_balances (company_id, employee_id);
CREATE INDEX IF NOT EXISTS leave_balances_company_leave_type_idx
  ON leave_balances (company_id, leave_type_id);
CREATE INDEX IF NOT EXISTS leave_applications_company_employee_idx
  ON leave_applications (company_id, employee_id);
CREATE INDEX IF NOT EXISTS leave_applications_company_leave_type_idx
  ON leave_applications (company_id, leave_type_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'leave_balances_company_employee_fk'
      AND conrelid = 'leave_balances'::regclass
  ) THEN
    ALTER TABLE leave_balances
      ADD CONSTRAINT leave_balances_company_employee_fk
      FOREIGN KEY (company_id, employee_id)
      REFERENCES employees (company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'leave_balances_company_leave_type_fk'
      AND conrelid = 'leave_balances'::regclass
  ) THEN
    ALTER TABLE leave_balances
      ADD CONSTRAINT leave_balances_company_leave_type_fk
      FOREIGN KEY (company_id, leave_type_id)
      REFERENCES leave_types (company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'leave_applications_company_employee_fk'
      AND conrelid = 'leave_applications'::regclass
  ) THEN
    ALTER TABLE leave_applications
      ADD CONSTRAINT leave_applications_company_employee_fk
      FOREIGN KEY (company_id, employee_id)
      REFERENCES employees (company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'leave_applications_company_leave_type_fk'
      AND conrelid = 'leave_applications'::regclass
  ) THEN
    ALTER TABLE leave_applications
      ADD CONSTRAINT leave_applications_company_leave_type_fk
      FOREIGN KEY (company_id, leave_type_id)
      REFERENCES leave_types (company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'leave_applications_policy_version_leave_type_fk'
      AND conrelid = 'leave_applications'::regclass
  ) THEN
    ALTER TABLE leave_applications
      ADD CONSTRAINT leave_applications_policy_version_leave_type_fk
      FOREIGN KEY (leave_type_id, policy_version_id)
      REFERENCES leave_policy_versions (leave_type_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
