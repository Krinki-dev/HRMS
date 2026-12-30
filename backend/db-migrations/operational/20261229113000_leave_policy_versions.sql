-- GAP-0073: immutable effective-dated Leave policy snapshots.
-- Tenant operational PostgreSQL only. Additive; preserves all existing leave rows.
ALTER TABLE leave_applications
  ADD COLUMN IF NOT EXISTS policy_version_id uuid;

CREATE TABLE IF NOT EXISTS leave_policy_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  leave_type_id uuid NOT NULL REFERENCES leave_types(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  version_number integer NOT NULL CHECK (version_number > 0),
  effective_from date NOT NULL,
  effective_to date,
  policy_snapshot jsonb NOT NULL,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT leave_policy_version_dates_valid CHECK (effective_to IS NULL OR effective_to >= effective_from),
  CONSTRAINT leave_policy_version_unique UNIQUE(leave_type_id, version_number)
);

CREATE INDEX IF NOT EXISTS leave_policy_version_effective_idx
  ON leave_policy_versions(leave_type_id, effective_from, effective_to);

-- Preserve the currently configured policy as version 1 for each existing leave type.
INSERT INTO leave_policy_versions (
  leave_type_id, version_number, effective_from, effective_to, policy_snapshot, created_at
)
SELECT
  lt.id, 1, COALESCE(lt.created_at::date, CURRENT_DATE), NULL,
  jsonb_build_object(
    'name', lt.name,
    'code', lt.code,
    'is_paid', lt.is_paid,
    'accrual_type', lt.accrual_type,
    'accrual_days', lt.accrual_days,
    'accrual_from', lt.accrual_from,
    'prorate_first_month', lt.prorate_first_month,
    'max_balance', lt.max_balance,
    'carry_forward', lt.carry_forward,
    'max_carry_forward', lt.max_carry_forward,
    'encashable', lt.encashable,
    'min_days_per_app', lt.min_days_per_app,
    'max_days_per_app', lt.max_days_per_app,
    'advance_notice_days', lt.advance_notice_days,
    'allow_past_date', lt.allow_past_date,
    'gap_between_apps_days', lt.gap_between_apps_days,
    'half_day_allowed', lt.half_day_allowed,
    'document_required', lt.document_required,
    'document_after_days', lt.document_after_days,
    'gender_specific', lt.gender_specific,
    'min_service_months', lt.min_service_months,
    'is_active', lt.is_active
  ),
  lt.created_at
FROM leave_types lt
WHERE NOT EXISTS (
  SELECT 1 FROM leave_policy_versions v WHERE v.leave_type_id = lt.id
);

-- Attach historical applications to the snapshot that governed their leave start date.
UPDATE leave_applications la
SET policy_version_id = v.id
FROM leave_policy_versions v
WHERE la.leave_type_id = v.leave_type_id
  AND la.policy_version_id IS NULL
  AND la.from_date::date >= v.effective_from
  AND (v.effective_to IS NULL OR la.from_date::date <= v.effective_to);

ALTER TABLE leave_applications
  ADD CONSTRAINT leave_applications_policy_version_fk
  FOREIGN KEY (policy_version_id) REFERENCES leave_policy_versions(id)
  ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX IF NOT EXISTS leave_applications_policy_version_idx
  ON leave_applications(policy_version_id);
