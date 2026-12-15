# Cycle 01 Phase 125 — Payroll publication delivery ledger review

**Date:** 2026-12-15
**Source branch:** feature/employee-joining-onboarding (PR #7)
**Disposition:** Valuable capability; do not port as-is. Requires company-scoped relational integrity and a complete publication/retry state machine on a fresh main-based branch.

## 1. Capability and verification in the source branch

The source branch adds a durable one-row-per-payslip delivery ledger, conditional claims with random claim tokens and leases, retry after transient SMTP failure, no normal resend of sent rows, skipped status for missing employee email, and a response summary for sent/failed/skipped/already-sent/in-progress deliveries. It documents the correct guarantee as at-least-once SMTP delivery, not exactly-once, because a provider may accept an email before the process crashes prior to recording sent.

The source branch includes an isolated PostgreSQL migration test that applies the ledger migration twice and checks columns, indexes and two foreign keys. Its payroll integration tests cover company filtering, retry after transient failure, sent-row non-resend and concurrent publish claims. PR #7's reviewed head passed all five Full HRMS Validation jobs; Backend Tests reported 540 passed, 0 failed, 0 skipped.

## 2. Relational integrity gaps

- The ledger model contains company_id, payroll_run_id and payslip_id, but its Prisma relation only binds payslip_id to payslips.id. It has no company-scoped relation to the payslip or payroll run.
- The SQL migration adds single-column foreign keys to payroll_runs(id) and payslips(id), not composite (company_id, payroll_run_id) and (company_id, payslip_id) foreign keys. A direct SQL writer can therefore create a ledger row whose company_id does not match its referenced run or payslip.
- The Prisma schema and SQL migration are not fully aligned: the SQL has a payroll_run_id FK while the Prisma model does not declare a payroll-run relation.
- The migration integration test asserts exactly two foreign keys but does not test cross-company ledger references. It should test same-company success and cross-company rejection for both run and payslip.

## 3. Publication state-machine gap

The feature-branch publishRun publishes payslip records and processes delivery rows, but the shown implementation does not transition payroll_runs.status from locked to published when all required delivery work has reached a terminal state. The run therefore remains locked after successful delivery, and the existing publish route is also the retry entry point. The intended semantics need to be decided explicitly: either publish the run independently from email delivery and expose a dedicated retry operation, or keep it locked until the delivery ledger reaches the agreed terminal state. Do not leave it ambiguous.

Recipient changes while a row is in an expired sending lease should also be reconciled into the claimed ledger row so the recorded recipient matches the actual destination used for the retry.

## 4. Recommended mainline port

1. Start from current main; do not copy payroll.service.js wholesale.
2. Add company-scoped composite unique keys/FKs for payroll_runs and payslips and ledger rows; add a migration preflight for existing mismatched company references.
3. Align Prisma schema and SQL migration, including the payroll-run relation.
4. Add database integration assertions for cross-company ledger insert rejection and same-company acceptance.
5. Define a clear run publication state machine and a separate authorized retry operation if email delivery can continue after publication.
6. Keep at-least-once SMTP semantics explicit; add provider idempotency/reconciliation if exactly-once effects are required.
7. Add operational monitoring for expired leases, repeated failures and dead-letter/manual resolution.

## 5. Safety

No real email was sent. No production/customer database, payment, deployment or live migration was performed.