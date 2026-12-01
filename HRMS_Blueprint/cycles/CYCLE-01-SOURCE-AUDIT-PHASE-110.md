# Cycle 01 — Phase 110: Cross-phase deduplication and Notifications SMTP transport audit

**Date:** 2026-12-01 (Asia/Kolkata)  
**Repository:** `Krinki-dev/HRMS`  
**Branch:** `architecture/postgres-tenant-isolation`  
**Scope:** Reconcile historical gap identity and phase coverage; inspect a distinct Notifications email-transport security/reliability path. Static source and document review only.

## 1. Executive result

- Historical register references **127 distinct GAP IDs** through GAP-0127. This is an identifier count, **not** a count of 127 proven unique root causes.
- The status matrix explicitly records historical dispositions including GAP-0041 → GAP-0003 and GAP-0117 → GAP-0082; the later register marks GAP-0109 → GAP-0091. These are at least **three explicitly superseded duplicate IDs**. Additional consolidations are recorded for GAP-0053 → GAP-0035 and GAP-0054 → GAP-0034, while GAP-0059 is a residual under GAP-0032. GAP-0030 is superseded as not a defect; GAP-0033 is superseded at source level with runtime acceptance tracked separately.
- Therefore, the exact canonical root-cause count is **not yet reliably derivable** from the raw ID count. Preserve all historical IDs and cross-references; do not create remediation tasks for superseded aliases.
- Phases 108 and 109 are revalidation passes, not wholly new module coverage. Phase 110 records this explicitly so revalidation is not counted as new audit progress.
- A distinct Notifications transport issue was found: SMTP TLS certificate verification is disabled in both the shared email transporter and the notification test-email route. Added GAP-0128 (P1).
- A separate SMTP cache invalidation defect was found: the transporter cache key omits password and secure/TLS mode, and the notification config update path does not invalidate the shared cache. Added GAP-0129 (P2).
- Existing Reports payroll-child scoping and Expense claim-item binding observations were confirmed as already covered by GAP-0086 and GAP-0083 respectively; **no duplicate IDs were created**.
- No module is promoted to complete. The 29-row module tracker remains Not Assessed across its required dimensions where full evidence is incomplete.

## 2. Cross-phase identity and deduplication rules

| Historical disposition | Canonical handling |
|---|---|
| GAP-0041 | Superseded duplicate of GAP-0003; retain history, one migration-baseline remediation |
| GAP-0109 | Superseded duplicate of GAP-0091; retain history, one KYC-link remediation |
| GAP-0117 | Superseded duplicate of GAP-0082; retain history, one Employee nested-resource remediation |
| GAP-0053 | Consolidated into GAP-0035 |
| GAP-0054 | Consolidated into GAP-0034 |
| GAP-0059 | Residual scope under GAP-0032; not an independent remediation item |
| GAP-0030 | Superseded as not a defect |
| GAP-0033 | Superseded at source level; preserve separate runtime acceptance evidence |

**Counting rule:** count unique IDs for traceability; count canonical root causes only after comparing evidence, affected paths, failure mechanism and acceptance criteria. A phase that rechecks an existing gap must be labelled revalidation and must not be counted as new coverage.

## 3. Phase 108/109 overlap disposition

- Phase 108 inspected Authentication / OTP / sessions. GAP-0124, GAP-0125 and GAP-0126 were revalidated from earlier auth work; GAP-0127 was the distinct new source finding. This is a focused revalidation plus one new finding, not a complete Authentication module audit.
- Phase 109 inspected Leave / Attendance transaction integrity. GAP-0122 and GAP-0123 were revalidated from Phase 88. Phase 109 added no new gap and did not complete either module.
- Phase 110's additional spot checks found Reports payroll child scoping already represented by GAP-0086 and Expense approval child-item binding already represented by GAP-0083. No new gap ID was assigned for either.
- The previous phase numbering is not a reliable measure of module coverage. The module tracker is the authoritative coverage ledger and remains unpromoted until all applicable dimensions have evidence.

## 4. New finding — GAP-0128: SMTP TLS certificate verification is disabled

**Priority:** P1  
**Status:** Open — source-confirmed configuration weakness; no live interception test performed.

**Evidence**
- `backend/shared/utils/emailService.js` — blob SHA `e62ebc76d0c5a0669ede23f1afe93e22faccc2eb`; `getTransporter()` configures Nodemailer with `tls: { rejectUnauthorized: false }`. This shared transporter is used by the email send path.
- `backend/modules/notifications/notifications.routes.js` — blob SHA `ef0555fd5e9f7702777276e04411d5858a6ab9d0`; the SMTP test-email handler independently creates a transporter with the same disabled certificate-verification setting.

**Finding and impact**
- The SMTP client does not validate the server certificate chain. An attacker able to intercept or redirect the SMTP connection can present an untrusted certificate and potentially observe or interfere with the SMTP session, including authentication material and message content.
- This is a source-confirmed insecure TLS configuration. Network reachability and actual exploitation were not tested; do not claim a live compromise.

**Required remediation and acceptance**
- Restore normal certificate-chain and hostname validation by default.
- If a customer requires a private CA, support an explicit trusted-CA configuration rather than globally disabling verification.
- Add tests asserting verification is enabled for both normal email delivery and the test-email route; test invalid/expired/wrong-host certificates are rejected and a configured trusted CA succeeds.
- Ensure no credentials or message contents are sent when certificate validation fails.

## 5. New finding — GAP-0129: SMTP transporter cache survives credential/security-setting changes

**Priority:** P2  
**Status:** Open — source-confirmed cache-key/invalidation defect; no live SMTP credential rotation test performed.

**Evidence**
- `backend/shared/utils/emailService.js` — blob SHA `e62ebc76d0c5a0669ede23f1afe93e22faccc2eb`; `getCacheKey()` includes only host, port and username. The transporter also depends on password and secure/TLS mode.
- `backend/modules/notifications/notifications.routes.js` — blob SHA `ef0555fd5e9f7702777276e04411d5858a6ab9d0`; PUT `/notifications` updates encrypted SMTP credentials and TLS mode but does not invalidate the shared email-service cache. Its test-email route creates a separate transporter and does not clear the shared cache.

**Finding and impact**
- If an administrator changes the SMTP password or secure/TLS mode while keeping host, port and username, the cache key remains unchanged and later email sends may continue using the old transporter configuration.
- This can cause persistent send failures after credential rotation or make the effective transport security setting differ from the saved configuration.

**Required remediation and acceptance**
- Include a non-reversible configuration version/fingerprint covering host, port, username, credential version and TLS mode in cache identity, or explicitly invalidate the company transport on every successful config change.
- Do not put raw passwords in cache keys or logs.
- Test password rotation, secure-mode changes, host/port changes, and concurrent sends during configuration replacement. Verify the next send uses the new configuration.

## 6. Focused no-duplicate checks

- Reports: `reports.controller.js` selects a payroll run by company but queries payslips by `payroll_run_id` alone. This is the existing GAP-0086 scope; no new ID.
- Expenses: approval validates the parent claim's company but updates caller-supplied `expense_items` by item ID without `claim_id` binding. This is existing GAP-0083; no new ID.
- Expenses upload: unbounded Multer memory upload/no content filter and missing ClamAV remain GAP-0028; no new ID.
- Expense employee creation linkage remains within GAP-0046; no new ID.
- Settings: department/designation/branch GET permission omissions remain GAP-0087. The reviewed shift-assignment writer validates the active company-owned shift and all active employees inside a transaction; no new issue was assigned in this spot check.

## 7. Audit coverage and remaining verification

The tracker currently has 29 module/capability rows. Focused source audits exist across multiple modules, but all formal dimension cells remain Not Assessed where the complete requirement → frontend → route/controller → service → schema/migration → tests → integration → E2E → operations chain has not been demonstrated.

The following remain outside static source proof and must not be marked complete today without access/evidence:
- Disposable PostgreSQL tests for cross-company isolation, RLS, migrations, atomicity, token replay and one-time consumption.
- Real HTTP/WebSocket endpoint and upgrade tests, including expiry/replay and multi-replica behavior.
- Browser E2E for onboarding, payroll, employee lifecycle, approvals, reports, platform admin and customer journeys.
- Live infrastructure verification for object storage, malware scanning, SMTP/SMS providers, backup/restore, deployment and disaster recovery.
- Exact-head CI results for the actual latest branch head.

**Time-boxed finish strategy:** prioritize one remaining source-only audit batch per unassessed stream, stop re-reading already mapped findings, then produce a final disposition of (a) source-audited, (b) automated-test verified, (c) integration/E2E verified, and (d) blocked by unavailable environment. Any unexecuted acceptance item remains explicitly pending.

## 8. Safety and execution record

- Static GitHub source/document inspection only. No tests were executed.
- No HTTP/API, SMTP provider, email send, database/catalog, SQL, migration, deployment, backup/restore, payment or customer-data operation.
- No application source, tests, Prisma schema or SQL changed.
- Documentation-only audit. Protected `main` untouched.
- `inventoryOnly = true`; `copyAllowed = false`.
