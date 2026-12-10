# Cycle 01 — Source Audit Phase 91: Matrix normalization and current-source reconciliation

**Date:** 2026-12-01  
**Repository:** `Krinki-dev/HRMS`  
**Branch:** `architecture/postgres-tenant-isolation`  
**Scope:** Documentation-only audit continuation; no implementation or database operation.

## 1. Objective and result

Phase 91 reconciles the historical risk register and source-audit addenda into the draft status matrix, replacing generic placeholder actions with finding-specific disposition, evidence location and next acceptance action.

- Canonical finding IDs: **126** (`GAP-0001` through `GAP-0126`), with no missing ID.
- Matrix table rows: **169**. Repeated rows are phase-specific evidence addenda, not additional canonical findings.
- Generic placeholder rows remaining: **0**.
- No new GAP ID was created.
- No existing canonical finding was closed by this documentation pass. Existing `Fixed`, `Fixed — Awaiting Verification`, `Partially addressed`, `Superseded` and `Open` dispositions retain their scoped meanings.
- The matrix remains a **draft**, not an audit sign-off or release approval. Several entries still depend on exact-head CI, browser/API E2E, disposable PostgreSQL catalog checks, owner decisions or runtime/deployment evidence.

## 2. Important corrections from current-source re-fetch

### 2.1 Onboarding routes — GAP-0032 / GAP-0059

The earlier broad statement that onboarding progress/save/complete endpoints were absent is superseded. The server mounts `backend/modules/platform/brand.routes.js`, which defines:

- `GET /onboarding/progress`
- `POST /onboarding/save-step`
- `POST /onboarding/complete`

The remaining route-contract gap is the onboarding payroll step's `POST /payroll/salary-components`: the mounted payroll router does not declare that endpoint. GAP-0059 is therefore a residual under GAP-0032, not a separate task.

### 2.2 Legacy customer DB settings — GAP-0042 through GAP-0045

Current source shows the new-registration path checks `customerDatabaseConnectionsEnabled()` before accepting customer-managed PostgreSQL connection details. The storage resolver remains policy-agnostic, so every caller and deployment egress policy still require review.

The Settings controller's legacy DB-config GET, PUT and connection-test handlers return HTTP 410. The routes remain bound, but the reviewed handlers no longer expose the legacy values or open a Prisma connection. Their removal/compatibility tests and a complete search for remaining `tenant_db_config` readers/writers remain required. This narrows the old SSRF/credential-exposure claims; it does not certify all customer DB connection paths.

### 2.3 Central RLS — GAP-0047 / GAP-0048

Current bootstrap SQL and the Central RLS completion migration both contain RLS enablement/policy statements for the 17-model Central set. This is source-level parity only. It does not prove the live catalog, clean-install/upgrade behavior or deployed application-role attributes.

The KYC policy/helper mismatch remains open: `central_kyc_records` has a platform-admin-only policy while active KYC helper paths use tenant RLS context. The actual application role must be non-owner and non-BYPASSRLS, and policy/helper context must be reconciled before rollout.

### 2.4 Backup and migration controls

Current source review reconfirmed:
- Backup SQL artifacts are gzip-compressed and uploaded without application-layer artifact encryption; encryption is used for provider credentials, not the dump.
- The backup scheduler exists but is not started by the inspected standard server bootstrap; its schedule field/frequency contract also needs correction.
- Railway startup chains a schema-mutation script whose error handling does not provide a fail-closed migration release gate.
- The migration-job trigger function's PL/pgSQL delimiter finding remains a source-level SQL syntax defect; it was not executed against PostgreSQL.

### 2.5 Frontend/API and data handling

Current source review reconfirmed or refined:
- Legacy HR page API paths and route-tree inconsistencies (GAP-0015–0017).
- Attendance approval routes have permission guards and company-bound employee checks in reviewed paths, but generic permission sufficiency and complete negative tests remain unproven (GAP-0018).
- Backend PostgreSQL CI and frontend build CI are distinct; browser E2E is still required (GAP-0019).
- Employee photo uploads are served from a public static `/uploads` mount; privacy/consent policy and protected delivery remain unresolved (GAP-0037).
- Employee CSV escaping quotes cells but does not neutralize spreadsheet formula prefixes (GAP-0039). GAP-0097 is recorded as a probable duplicate candidate pending formal scope reconciliation.
- The onboarding and notification route corrections are recorded separately; the latter remains a frontend/backend prefix mismatch (GAP-0034).

## 3. Additional dispositions reconciled

- `GAP-0041 → GAP-0003`: superseded duplicate migration-baseline ID.
- `GAP-0052 → GAP-0006`: backup/restore scope expansion.
- `GAP-0053 → GAP-0035`: backup artifact encryption consolidation.
- `GAP-0054 → GAP-0034`: notification route mismatch consolidation.
- `GAP-0059 → GAP-0032`: missing salary-components endpoint residual.
- `GAP-0109 → GAP-0091`: duplicate KYC employee/company link ownership issue.
- `GAP-0117 → GAP-0082`: superseded duplicate Employee nested-resource ownership issue.

The matrix now gives each of the 126 unique IDs a specific status/disposition, evidence reference and next action. This is a documentation-quality milestone, not proof that all evidence has been independently reproduced.

## 4. Verification limits

No application source, test, Prisma schema, SQL, migration or deployment file was changed. No tests, server boot, HTTP/browser/API requests, database connection/catalog query, SQL execution, migration, backup/restore, provider call, payment, credential access or destructive action was performed in Phase 91.

The following remain outside this documentation checkpoint:
- P0 identity, shared-schema tenant isolation and PostgreSQL migration-baseline acceptance.
- Current exact-head CI and authenticated browser/API E2E for findings marked awaiting verification.
- Physical PostgreSQL clean-install/upgrade catalog and application-role verification.
- Durable KYC worker/recovery, backup/restore and scheduler execution proof.
- Owner decisions on multi-company identity, KYC visibility, employee-photo privacy, Trial entitlement and fixed-plan pricing.
- Independent plan verification and release-readiness approval.

## 5. Next work

The next audit phase should not repeat matrix normalization. It should prioritize **independent source-to-test reconciliation of P0 blockers**, then exact-head verification of P1 identity, tenant isolation, authorization, data integrity and migration safety. Any status change to verified/closed requires actual evidence; do not infer closure from source edits or the existence of tests.

**Phase 91 conclusion:** Matrix normalization complete; full source audit and release-readiness audit remain **In Progress**.
