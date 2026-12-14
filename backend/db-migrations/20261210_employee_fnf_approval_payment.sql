-- Employee Full & Final approval and payment lifecycle.
-- Existing settlements are retained as draft until reviewed; processed_at is not treated as proof of payment.
ALTER TABLE "fnf_settlements"
  ADD COLUMN IF NOT EXISTS "status" TEXT,
  ADD COLUMN IF NOT EXISTS "created_by" TEXT,
  ADD COLUMN IF NOT EXISTS "approved_by" TEXT,
  ADD COLUMN IF NOT EXISTS "approved_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "payment_reference" TEXT,
  ADD COLUMN IF NOT EXISTS "payment_date" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "payment_notes" TEXT,
  ADD COLUMN IF NOT EXISTS "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- Do not reinterpret historical processed rows as paid without payment evidence.
UPDATE "fnf_settlements" SET "status" = 'legacy_review' WHERE "status" IS NULL;
ALTER TABLE "fnf_settlements" ALTER COLUMN "status" SET DEFAULT 'draft';
ALTER TABLE "fnf_settlements" ALTER COLUMN "status" SET NOT NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "fnf_settlements"
    GROUP BY "exit_id" HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot enforce one FnF settlement per exit: duplicate exit_id rows exist. Resolve duplicates before retrying this migration.';
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "fnf_settlements_exit_id_key"
  ON "fnf_settlements"("exit_id");
CREATE INDEX IF NOT EXISTS "fnf_settlements_employee_id_idx"
  ON "fnf_settlements"("employee_id");
CREATE INDEX IF NOT EXISTS "fnf_settlements_status_idx"
  ON "fnf_settlements"("status");

DO $fnf_status_check$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fnf_settlements_status_check' AND conrelid = '"fnf_settlements"'::regclass) THEN
    ALTER TABLE "fnf_settlements" ADD CONSTRAINT "fnf_settlements_status_check"
      CHECK ("status" IN ('draft', 'approved', 'paid', 'legacy_review'));
  END IF;
END
$fnf_status_check$;
