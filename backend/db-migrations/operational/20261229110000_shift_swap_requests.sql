-- GAP-0073: one-day shift swaps are stored as date overrides.
-- This is an additive tenant-operational PostgreSQL migration.
CREATE TABLE IF NOT EXISTS shift_swap_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  requester_employee_id uuid NOT NULL REFERENCES employees(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  target_employee_id uuid NOT NULL REFERENCES employees(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  requester_shift_id uuid NOT NULL REFERENCES shifts(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  target_shift_id uuid NOT NULL REFERENCES shifts(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  shift_date date NOT NULL,
  status text NOT NULL DEFAULT 'pending_peer'
    CHECK (status IN ('pending_peer','pending_approval','approved','rejected','cancelled')),
  peer_responded_at timestamptz,
  approved_by uuid,
  approved_at timestamptz,
  rejection_reason text,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT shift_swap_distinct_employees CHECK (requester_employee_id <> target_employee_id),
  CONSTRAINT shift_swap_distinct_shifts CHECK (requester_shift_id <> target_shift_id)
);
CREATE INDEX IF NOT EXISTS shift_swap_company_status_date_idx ON shift_swap_requests(company_id,status,shift_date);
CREATE INDEX IF NOT EXISTS shift_swap_requester_date_idx ON shift_swap_requests(requester_employee_id,shift_date);
CREATE INDEX IF NOT EXISTS shift_swap_target_date_idx ON shift_swap_requests(target_employee_id,shift_date);

CREATE TABLE IF NOT EXISTS employee_shift_overrides (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES employees(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  shift_id uuid NOT NULL REFERENCES shifts(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  shift_date date NOT NULL,
  shift_swap_request_id uuid NOT NULL REFERENCES shift_swap_requests(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT employee_shift_override_unique_day UNIQUE(employee_id,shift_date),
  CONSTRAINT employee_shift_override_request_employee_unique UNIQUE(shift_swap_request_id,employee_id)
);
CREATE INDEX IF NOT EXISTS employee_shift_override_shift_date_idx ON employee_shift_overrides(shift_id,shift_date);
