-- Tenant Operational PostgreSQL migration.
-- Durable, retry-safe payslip email delivery ledger. Company/run and run/payslip
-- composite FKs prevent cross-company ledger links at the database boundary.
BEGIN;

CREATE UNIQUE INDEX IF NOT EXISTS payroll_runs_company_id_id_key
  ON payroll_runs(company_id, id);

CREATE UNIQUE INDEX IF NOT EXISTS payslips_payroll_run_id_id_key
  ON payslips(payroll_run_id, id);

CREATE TABLE IF NOT EXISTS payroll_publication_deliveries (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  payroll_run_id TEXT NOT NULL,
  payslip_id TEXT NOT NULL UNIQUE,
  recipient_email TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  claim_token TEXT,
  locked_until TIMESTAMPTZ,
  sent_at TIMESTAMPTZ,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT payroll_publication_deliveries_status_check
    CHECK (status IN ('pending', 'sending', 'sent', 'failed', 'skipped'))
);

-- Upgrade safely if an earlier single-column ledger migration was applied.
ALTER TABLE payroll_publication_deliveries
  ALTER COLUMN created_at SET DEFAULT NOW(),
  ALTER COLUMN updated_at SET DEFAULT NOW();

ALTER TABLE payroll_publication_deliveries
  DROP CONSTRAINT IF EXISTS payroll_publication_deliveries_payroll_run_id_fkey;
ALTER TABLE payroll_publication_deliveries
  DROP CONSTRAINT IF EXISTS payroll_publication_deliveries_payslip_id_fkey;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'payroll_publication_deliveries_status_check'
      AND conrelid = 'payroll_publication_deliveries'::regclass
  ) THEN
    ALTER TABLE payroll_publication_deliveries
      ADD CONSTRAINT payroll_publication_deliveries_status_check
      CHECK (status IN ('pending', 'sending', 'sent', 'failed', 'skipped'));
  END IF;
END $$;

DO $$
DECLARE
  mismatched_run_count BIGINT;
  mismatched_payslip_count BIGINT;
BEGIN
  SELECT COUNT(*) INTO mismatched_run_count
  FROM payroll_publication_deliveries d
  JOIN payroll_runs r ON r.id = d.payroll_run_id
  WHERE d.company_id <> r.company_id;
  IF mismatched_run_count > 0 THEN
    RAISE EXCEPTION 'Payroll delivery ledger contains % company/run mismatches; reconcile before migration', mismatched_run_count;
  END IF;

  SELECT COUNT(*) INTO mismatched_payslip_count
  FROM payroll_publication_deliveries d
  JOIN payslips p ON p.id = d.payslip_id
  WHERE p.payroll_run_id <> d.payroll_run_id;
  IF mismatched_payslip_count > 0 THEN
    RAISE EXCEPTION 'Payroll delivery ledger contains % run/payslip mismatches; reconcile before migration', mismatched_payslip_count;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'payroll_publication_deliveries_company_id_payroll_run_id_fkey'
      AND conrelid = 'payroll_publication_deliveries'::regclass
  ) THEN
    ALTER TABLE payroll_publication_deliveries
      ADD CONSTRAINT payroll_publication_deliveries_company_id_payroll_run_id_fkey
      FOREIGN KEY (company_id, payroll_run_id)
      REFERENCES payroll_runs(company_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'payroll_publication_deliveries_payroll_run_id_payslip_id_fkey'
      AND conrelid = 'payroll_publication_deliveries'::regclass
  ) THEN
    ALTER TABLE payroll_publication_deliveries
      ADD CONSTRAINT payroll_publication_deliveries_payroll_run_id_payslip_id_fkey
      FOREIGN KEY (payroll_run_id, payslip_id)
      REFERENCES payslips(payroll_run_id, id)
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS payroll_publication_deliveries_payroll_run_id_payslip_id_key
  ON payroll_publication_deliveries(payroll_run_id, payslip_id);

CREATE INDEX IF NOT EXISTS payroll_publication_deliveries_company_run_status_idx
  ON payroll_publication_deliveries(company_id, payroll_run_id, status);
CREATE INDEX IF NOT EXISTS payroll_publication_deliveries_status_lease_idx
  ON payroll_publication_deliveries(status, locked_until);

COMMIT;
