-- GAP-0002: enforce same-company ownership for Shift Swap references.
-- Existing invalid cross-company references intentionally make this migration fail closed.
-- Guards keep this migration compatible with clean-install baselines generated
-- from the current Prisma schema, where these constraints already exist.
DO $$
BEGIN
  -- Prisma's clean-install baseline creates this as a standalone unique index.
  -- Check the relation itself so an existing baseline index is not mistaken for absence.
  CREATE UNIQUE INDEX IF NOT EXISTS shifts_company_id_id_key ON shifts (company_id, id);
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'shift_swap_requests'::regclass AND conname = 'shift_swap_requester_employee_company_fk') THEN
    ALTER TABLE shift_swap_requests ADD CONSTRAINT shift_swap_requester_employee_company_fk
      FOREIGN KEY (company_id, requester_employee_id) REFERENCES employees (company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'shift_swap_requests'::regclass AND conname = 'shift_swap_target_employee_company_fk') THEN
    ALTER TABLE shift_swap_requests ADD CONSTRAINT shift_swap_target_employee_company_fk
      FOREIGN KEY (company_id, target_employee_id) REFERENCES employees (company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'shift_swap_requests'::regclass AND conname = 'shift_swap_requester_shift_company_fk') THEN
    ALTER TABLE shift_swap_requests ADD CONSTRAINT shift_swap_requester_shift_company_fk
      FOREIGN KEY (company_id, requester_shift_id) REFERENCES shifts (company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'shift_swap_requests'::regclass AND conname = 'shift_swap_target_shift_company_fk') THEN
    ALTER TABLE shift_swap_requests ADD CONSTRAINT shift_swap_target_shift_company_fk
      FOREIGN KEY (company_id, target_shift_id) REFERENCES shifts (company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END
$$;
