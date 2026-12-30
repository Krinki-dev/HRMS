-- Optional per-employee request flag; this never means Aadhaar has been verified.
ALTER TABLE employees
  ADD COLUMN IF NOT EXISTS aadhaar_verification_requested BOOLEAN NOT NULL DEFAULT FALSE;
