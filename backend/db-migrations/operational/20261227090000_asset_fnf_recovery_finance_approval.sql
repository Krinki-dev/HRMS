-- Add Finance-reviewed asset recovery to Employee Full & Final.
-- Target: one tenant Operational PostgreSQL database/schema only.
-- Existing requests are placed into pending review; historical amounts are never auto-approved.
DO $migration$
BEGIN
  IF to_regclass(format('%I.%I', current_schema(), 'asset_allocations')) IS NULL THEN
    RAISE EXCEPTION 'Operational prerequisite missing: asset_allocations in schema %', current_schema();
  END IF;
  IF to_regclass(format('%I.%I', current_schema(), 'fnf_settlements')) IS NULL THEN
    RAISE EXCEPTION 'Operational prerequisite missing: fnf_settlements in schema %', current_schema();
  END IF;
  IF to_regclass(format('%I.%I', current_schema(), 'roles')) IS NULL THEN
    RAISE EXCEPTION 'Operational prerequisite missing: roles in schema %', current_schema();
  END IF;
END
$migration$;

ALTER TABLE "asset_allocations"
  ADD COLUMN IF NOT EXISTS "deduction_status" TEXT NOT NULL DEFAULT 'not_requested',
  ADD COLUMN IF NOT EXISTS "deduction_requested_by" TEXT,
  ADD COLUMN IF NOT EXISTS "deduction_reviewed_by" TEXT,
  ADD COLUMN IF NOT EXISTS "deduction_reviewed_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "deduction_review_note" TEXT,
  ADD COLUMN IF NOT EXISTS "deduction_fnf_settlement_id" TEXT;

ALTER TABLE "fnf_settlements"
  ADD COLUMN IF NOT EXISTS "asset_recovery" INTEGER NOT NULL DEFAULT 0;

UPDATE "asset_allocations"
SET "deduction_status" = 'pending'
WHERE "deduct_from_fnf" = true
  AND "deduction_amount" IS NOT NULL
  AND "deduction_amount" > 0
  AND "deduction_status" = 'not_requested';

DO $deduction_status_check$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'asset_allocations_deduction_status_check'
      AND conrelid = '"asset_allocations"'::regclass
  ) THEN
    ALTER TABLE "asset_allocations"
      ADD CONSTRAINT "asset_allocations_deduction_status_check"
      CHECK ("deduction_status" IN ('not_requested', 'pending', 'approved', 'rejected'));
  END IF;
END
$deduction_status_check$;

DO $asset_recovery_check$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'fnf_settlements_asset_recovery_nonnegative_check'
      AND conrelid = '"fnf_settlements"'::regclass
  ) THEN
    ALTER TABLE "fnf_settlements"
      ADD CONSTRAINT "fnf_settlements_asset_recovery_nonnegative_check"
      CHECK ("asset_recovery" >= 0);
  END IF;
END
$asset_recovery_check$;

-- Finance approval is a separate explicit permission, not an Admin-name bypass.
UPDATE "roles"
SET "permissions" = jsonb_set(
  COALESCE(NULLIF("permissions", '')::jsonb, '{}'::jsonb),
  '{payroll,approve_asset_recovery}',
  'true'::jsonb,
  true
)::text
WHERE "is_system" = true
  AND "name" IN ('Accountant', 'Super Admin');
