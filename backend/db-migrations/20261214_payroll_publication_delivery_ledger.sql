-- Tenant operational database migration.
-- Creates a durable, per-payslip email delivery ledger. Apply only to a
-- verified tenant PostgreSQL database after the canonical tenant baseline.
BEGIN;

CREATE TABLE IF NOT EXISTS payroll_publication_deliveries (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  payroll_run_id TEXT NOT NULL REFERENCES payroll_runs(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  payslip_id TEXT NOT NULL UNIQUE REFERENCES payslips(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  recipient_email TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'sending', 'sent', 'failed', 'skipped')),
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  claim_token TEXT,
  locked_until TIMESTAMPTZ,
  sent_at TIMESTAMPTZ,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS payroll_publication_deliveries_company_run_status_idx
  ON payroll_publication_deliveries(company_id, payroll_run_id, status);
CREATE INDEX IF NOT EXISTS payroll_publication_deliveries_status_lease_idx
  ON payroll_publication_deliveries(status, locked_until);

COMMIT;
