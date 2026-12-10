# Cycle 01 — Source Audit Phase 116: Payroll adjustment and publication lifecycle

**Date:** 2026-12-01  
**Branch:** `architecture/postgres-tenant-isolation`  
**Mode:** Documentation-only, static source and test-inventory review  
**Protected `main`:** untouched  
**Application source/tests/schema/SQL:** unchanged

## Scope

Continue Payroll audit without duplicating prior work. Earlier phases already covered self-payslip/TDS employee linkage (GAP-0046), payroll report child-reader scoping (GAP-0086), salary-structure ownership (GAP-0081), payroll process atomicity (GAP-0106), and leave-encashment traceability (GAP-0107). This phase checks manual payslip adjustment and publication retry behavior.

## Evidence inspected

| Artifact | SHA |
|---|---|
| `backend/modules/payroll/payroll.routes.js` | `5426fe5692d9df9a767504b140b27d83dd11ac2c` |
| `backend/modules/payroll/payroll.controller.js` | `8b38cb52af9782766a363971e387df3060fab65f` |
| `backend/modules/payroll/payroll.service.js` | `33328b0977fd4959cbacc0435dc1ff9499f49600` |
| `backend/prisma/schema.prisma` | `39fb35175b4daa6767d1575bc6f8eef8e3449066` |
| `backend/test/payroll-integration.test.js` | `1da32ce4a4cf8bac7e2c05c4cc6dda900beb82dd` |

## New findings

### GAP-0138 — P1 — Manual LOP adjustment does not recalculate payroll components

**Source:** `payroll.service.js::updatePayslip`.

The update allowlist accepts `lop_days`, but the method only recalculates `total_deductions` and `net_salary`. It does not recompute `paid_days`, the proration ratio, prorated basic/HRA/DA/TA/special allowance, gross, or PF/ESI amounts. Consequently, a manual LOP correction can persist a payslip whose attendance/payable-day fields and gross/statutory deductions no longer agree. It also does not update the parent payroll run aggregate totals after changing earnings/deductions.

**Impact:** incorrect net pay and statutory bases/aggregates after an allowed payroll correction; risk of underpayment or overpayment and inconsistent payroll reports.

**Required remediation/acceptance:** either remove `lop_days` from manual editable fields and route corrections through a complete recalculation, or recompute all dependent components using the same canonical calculation engine. Update payroll-run aggregates atomically. Add tests for LOP increases/decreases, zero/negative/out-of-range values, rounding, PF/ESI recalculation, and run total reconciliation.

### GAP-0139 — P2 — Repeated payslip publication can resend employee emails

**Source:** `payroll.service.js::publishRun`.

The method requires the run to be locked, marks all run payslips published, then sends an email for every published payslip. It does not reject or short-circuit when payslips were already published, record a publication-attempt/idempotency key, or persist per-recipient delivery state. The run remains in `locked` status, so the same authorized publish endpoint can be called again and re-send the same payslip emails.

**Impact:** duplicate employee notifications and repeated delivery side effects on retries or repeated clicks. This is not evidence of duplicate salary payment; no payment execution was found in this path.

**Required remediation/acceptance:** make publication an atomic, conditional state transition and use a durable outbox/delivery ledger with idempotent message keys. Test concurrent publish requests, timeout/retry after partial email delivery, and exactly-once enqueue semantics. Keep delivery retry separate from the one-time publish transition.

## Existing findings revalidated — no duplicate IDs

- **GAP-0106 P1:** `processRun` still performs payslip delete/create, run totals/status update, and encashment status changes as separate writes without an encompassing transaction. This remains the canonical processing-atomicity finding; no new ID created.
- **GAP-0107 P2:** consumed encashments are marked paid without persisting the generated payslip ID. Remains open.
- **GAP-0081 P1:** `setEmployeeSalary` validates employee company but does not validate that `salary_structure_id` belongs to the same company before closing the current salary row and creating a new row. Existing canonical finding retained.
- **GAP-0086 P2:** report/Compliance child-payslip reader scope remains the canonical reader finding; no duplicate.
- Positive controls observed: payroll run lookups use `id + company_id`; bonus create/remove validates run and employee company; list/get payslip paths reviewed here apply company filters through employee relations.

## Test coverage inventory

Only one dedicated Payroll integration test was found in `backend/test`: `payroll-integration.test.js`. It documents coverage for initial proration, PF/ESI thresholds, same-tenant multi-company isolation, and basic lock/publish/delete guards. It does not cover manual LOP adjustment recalculation, run aggregate reconciliation after edits, repeated/concurrent publication, delivery retry/idempotency, or failure injection for processing atomicity. The test skips when `PAYROLL_TEST_TENANT_DATABASE_URL` is absent. No test was executed in this audit.

## Execution and disposition

- Static source/schema/test-inventory inspection only.
- No tests, server boot, HTTP/browser requests, database/catalog access, SQL/migration, payment/provider, payroll data, deployment, or backup/restore operations were performed.
- No application source, test, Prisma schema, or SQL file was changed.
- `copyAllowed=false`; protected `main` untouched.
- Payroll remains **Not Assessed** for formal module sign-off. These findings are source-confirmed candidates and require automated/integration evidence before closure.

## Next recommended audit

Return to the release-blocking PostgreSQL tenant lifecycle/RLS and backup/restore gates, then continue remaining uncovered Payroll/Compliance statutory rule validation only after current calculation contracts and owner-approved statutory policy assumptions are reconciled.
