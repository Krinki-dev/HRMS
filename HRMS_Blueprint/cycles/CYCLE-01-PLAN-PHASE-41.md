# Cycle 01 — Phase 41 Plan: Complete source audit and consolidate implementation roadmap

**Date:** 2026-11-30 (Asia/Kolkata)  
**Branch:** `architecture/postgres-tenant-isolation`  
**Baseline source:** `30e5451ac1344337e2698b455aa9bed2761fd93c`  
**Plan status:** Verified for controlled audit completion and task-level implementation planning. Production/customer-data actions remain separately gated.  
**Purpose:** Finish the incomplete full-project audit, correct stale blueprint claims, and produce an ordered implementation programme that follows owner-approved decisions.

## 1. Governing decisions and non-negotiable constraints

- Preserve the modular monolith and PostgreSQL-only target.
- Free/Trial managed cloud uses shared operational `public`; Paid managed-cloud uses a UUID-derived dedicated schema; dedicated PostgreSQL database/instance is an approved separately quoted Enterprise option.
- One Central Tenant/Workspace may contain multiple Operational Companies/legal entities. One person may use one login across approved company memberships, with explicit company switching and company-specific permissions.
- A new company membership requires approval by an authorized company administrator. A transfer requires revoking the old membership and separately approving the new membership, retaining history.
- Fixed plans have no employee-count ceiling, overage or employee-count-driven upgrade. Differentiate plans by features/modules, workflows, integrations and support. Infrastructure fair-use must be measurable and not disguised employee limits.
- Launch hosting: Syntern Cloud and secure internet/VPN self-hosting with app + PostgreSQL on the same trusted host/network. LAN-only and cloud/offline synchronization are not launch promises.
- Launch backup destinations: Syntern-managed encrypted backup, Google Drive and OneDrive. Restore readiness and tenant-level recovery are release gates.
- Razorpay only; manual renewal; no live payments in development.
- CAPTCHA is user-solved; use official GST portal flows.
- `main` is protected and must not be modified.
- No production/customer migrations, destructive SQL, deployment, credential changes, real payments, customer data movement or permanent deletion without explicit owner approval and required safety evidence.
- Do not ask the owner to run local DB commands while they are at work. Continue safe source/test/documentation work.

## 2. Phase 41 work packages

### WP-0 — Complete the audit baseline before implementation

| Task | Priority | Scope | Acceptance criteria |
|---|---|---|---|
| HRMS-41-001 | P0 | Reconcile the master architecture audit, handoff, tracker and current source. Mark stale claims superseded with source evidence. | No current handoff instruction contradicts current source for tenant resolver, auth identity or storage lifecycle; every correction cites paths and commit. |
| HRMS-41-002 | P0 | Complete HRMS-D-004: trace all 82 operational Prisma models, parent/child relations, raw SQL, service queries, controllers, workers, reports, exports, notifications and WebSocket paths. | Ownership matrix identifies company/tenant scope for every model; every query path is classified; negative tests cover cross-company access and child-record ID tampering. |
| HRMS-41-003 | P0 | Complete HRMS-D-005 source audit: Prisma models, legacy MSSQL migration history, Central migrations, SQL runner, seed/bootstrap, schema drift and deploy config. | A canonical PostgreSQL baseline design exists for Central and Tenant DBs separately; replay/lock/drift/rollback strategy and blocked live steps are explicit. |
| HRMS-41-004 | P1 | Audit all SaaS journeys: registration, verification, trial, Free conversion, company setup, document review, plans, checkout, invoice, manual renewal, suspension/reactivation, paid promotion and erasure. | Each journey has UI→API→auth→service→DB→side-effect→failure-path map and tests/verification status. |
| HRMS-41-005 | P1 | Audit remaining module UX and APIs across all Stream A/B/C modules, including roles, reports, notifications, files, and settings. | Each module tracker row has separate REQ/FE/BE/DB/SEC/IO/TEST/INT/E2E/OPS status and exact evidence; unverified areas remain Not Assessed. |
| HRMS-41-006 | P1 | Audit CSV/XLSX/PDF requirements and existing import/export helpers for every applicable module. | Inventory lists each module's template, parser, validation, preview, confirmation, transactional writes, error report, permissions and round-trip tests; missing capability is explicit. |
| HRMS-41-007 | P1 | Audit deployment and integration configuration: Railway, Redis/BullMQ, MinIO, ClamAV, email/SMS, Razorpay, Google Drive, OneDrive and Syntern-managed backup. | Every dependency has source configuration, runtime evidence availability, health/readiness, secret handling, retry/failure behavior and operational owner. Unknown runtime state remains Unknown / Not Verified. |

### WP-1 — Identity and company membership foundation

| Task | Priority | Dependencies | Acceptance criteria |
|---|---|---|---|
| HRMS-41-008 | P0 | HRMS-41-002, HRMS-41-003 | Revise Phase 32 design for one Central tenant user with multiple operational company memberships; include pending/approved/revoked states, admin approver, audit history, company-scoped role, branch scope, active-company selection and session invalidation. |
| HRMS-41-009 | P0 | HRMS-41-008, HRMS-41-003 | Implement membership schema only after a verified PostgreSQL baseline and explicit migration approval. Legacy rows are mapped only from trusted evidence; ambiguous records remain pending/fail closed. |
| HRMS-41-010 | P0 | HRMS-41-009 | Implement company switch as a server-verified context transition; every access/refresh token and request binds Central tenantId + operational companyId; revoked membership cannot use stale refresh/access sessions. |

### WP-2 — PostgreSQL tenancy and storage lifecycle

| Task | Priority | Dependencies | Acceptance criteria |
|---|---|---|---|
| HRMS-41-011 | P0 | HRMS-41-003, HRMS-41-002 | Produce canonical Central and Tenant PostgreSQL migration histories, clean-install bootstrap parity, migration ledger, advisory locking, schema drift detection, idempotency and recoverable failure states. Legacy MSSQL history is never run. |
| HRMS-41-012 | P0 | HRMS-41-011, backup/restore prerequisites | Implement versioned schema provisioning for Paid UUID-derived schemas; no template cloning; provisioned schema is ready only after migration and integrity checks. |
| HRMS-41-013 | P0 | HRMS-41-009, HRMS-41-011, HRMS-41-012 | Implement Trial/Free shared-public → Paid dedicated-schema promotion as a durable idempotent job: snapshot, copy only the tenant's rows/files, validate counts/FKs/business invariants, maintenance cutover, atomic route/entitlement switch, rollback window and audit record. |
| HRMS-41-014 | P0 | HRMS-41-002, HRMS-41-011 | Complete shared-public isolation with explicit company_id predicates, parent/child ownership constraints and negative tests. Verify the deployed app DB role and all Central RLS grants/ownership separately; do not claim policy source equals runtime enforcement. |
| HRMS-41-015 | P1 | Network egress review | Keep customer DB signup disabled until outbound egress policy blocks loopback, link-local, metadata, unauthorized private targets and DNS rebinding; then test local/external PostgreSQL installation and connection lifecycle. |

### WP-3 — Pricing, subscription and payment correctness

| Task | Priority | Dependencies | Acceptance criteria |
|---|---|---|---|
| HRMS-41-016 | P1 | HRMS-41-004 | Remove employee-count caps, overage and employee-driven upgrades from plan catalog, validation, checkout, invoice and renewal. Existing order/invoice snapshots remain immutable. |
| HRMS-41-017 | P1 | HRMS-41-016 | Align checkout and renewal to one deterministic fixed-plan price model; ensure employee counts cannot alter base plan price. Keep feature/add-on and fair-use pricing explicit; exact commercial price values require owner economics review. |
| HRMS-41-018 | P1 | HRMS-41-004, HRMS-41-011 | Verify Razorpay order/payment/webhook idempotency, amount/currency/tenant binding, invoice creation, prepaid paid-through date, manual renewal period, suspension and reactivation. No live transaction. |
| HRMS-41-019 | P1 | HRMS-41-013, HRMS-41-018 | Paid entitlements must not activate before storage promotion is verified; payment capture and data migration are separate durable state-machine steps with compensation/reconciliation. |

### WP-4 — Backup, restore, deletion and deployment safety

| Task | Priority | Dependencies | Acceptance criteria |
|---|---|---|---|
| HRMS-41-020 | P0 | HRMS-41-002, HRMS-41-011 | Design and implement tenant-aware backup/restore for shared public storage; a tenant restore cannot read, overwrite or expose another tenant's records. Retain the shared-schema backup guard until tested. |
| HRMS-41-021 | P0 | HRMS-41-020 | Encrypt backup artifacts with authenticated encryption; define key custody, rotation, separation of duties, retention, integrity verification and restore-time decryption. |
| HRMS-41-022 | P1 | HRMS-41-020 | Correct OneDrive authentication/resource paths and Google Drive/OneDrive pagination, retries, retention and deletion safety; implement Syntern-managed encrypted destination with observable retention and restore evidence. |
| HRMS-41-023 | P1 | HRMS-41-020, HRMS-41-021 | Replace the current backup scheduler contract: use `schedule` + `schedule_time`, honor daily/weekly/monthly cadence and time zone, handle missed/duplicate runs, distributed lock, bounded concurrency, retries, idempotency, health and alerts. Keep it disabled until tested. |
| HRMS-41-024 | P0 | HRMS-41-011, migration test suite | Remove Central SQL mutation from ordinary Railway app startup. Add an explicit approved migration stage with ledger/checkpoint, transaction semantics where supported, clear failure exit and readiness gating. |
| HRMS-41-025 | P0 | HRMS-41-020, HRMS-41-021, legal retention review | Keep permanent tenant deletion blocked until export, legal hold/record-class retention, independent restore drill, tenant ownership check, approval log and recovery verification pass. |

### WP-5 — Core modules, authorization, reliability and product completeness

| Task | Priority | Dependencies | Acceptance criteria |
|---|---|---|---|
| HRMS-41-026 | P1 | HRMS-41-002 | Consolidate Attendance shift/holiday routes; remove missing service-method calls only after caller/compatibility inventory; make role and permission policy consistent across canonical/legacy endpoints and role templates. |
| HRMS-41-027 | P1 | HRMS-41-002 | Complete per-module API, object ownership, sensitive-field and self-service permission tests for Leave, Payroll, Compliance, Employees, Recruitment, Performance, Training, Assets and Expenses. |
| HRMS-41-028 | P1 | HRMS-41-007 | Replace volatile in-memory automation task state with durable queue recovery, idempotent processing, bounded retry/dead-letter and operator-visible status. |
| HRMS-41-029 | P2 | HRMS-41-005, HRMS-41-006 | Build shared secure CSV/XLSX import/export framework and module schemas with formula-injection defenses, preview, validation, duplicate handling, confirmation, transaction boundaries, field permissions and error workbook. |
| HRMS-41-030 | P2 | HRMS-41-005 | Complete theme-token migration, responsive/accessibility audit, admin/tenant route/API alignment and browser E2E across the main user journeys. |
| HRMS-41-031 | P1 | HRMS-41-004, legal review | Implement privacy/retention controls by record class, export/erasure workflow, legal holds, processor controls, breach response and customer-facing terms after qualified Indian legal review. |
| HRMS-41-032 | P1 | HRMS-41-007 | Add dependency readiness, structured logs/metrics/alerts, queue/backup/migration health, backup age/restore drill monitoring, secret validation and deployment runbooks. |

## 3. Mandatory implementation order

1. **Audit completion:** finish WP-0 and update tracker with evidence. Do not claim a full audit while dimensions remain Not Assessed.
2. **Plan verification:** independently recheck each implementation batch against owner decisions, dependency graph, migration and recovery safety.
3. **Identity/membership + ownership:** WP-1 and remaining WP-2 isolation work; no shared-public commercial rollout until cross-tenant/company negative tests pass.
4. **Migration and storage lifecycle:** WP-2 canonical baseline, provisioning, promotion and rollback. Production migration requires separate explicit approval.
5. **Billing/pricing:** WP-3 after the fixed-plan policy is reflected consistently across all calculation paths.
6. **Backup/deployment safety:** WP-4 before enabling backup scheduling, destructive deletion or production deployments.
7. **Core/product modules:** WP-5 and remaining module gaps, balanced across backend/frontend/data/permissions/import-export/E2E.
8. **Release verification:** exact-head CI, disposable PostgreSQL integration, authenticated browser E2E, security review, restore drill, operational runbook and owner sign-off.

## 4. Verification and test strategy

For every task, record exact commit and evidence. Required test layers as applicable:
- Unit tests for pure policy, time, pricing, state-machine and parser helpers.
- Service/API tests for authorization, idempotency, transactions and error behavior.
- Disposable PostgreSQL tests for RLS, role grants, constraints, migration replay, tenant/company ownership and rollback.
- Browser E2E for signup, email verification, trial, company setup, company switching, plan checkout (sandbox only), renewal, document review and core HR flows.
- Integration tests for Redis/BullMQ, MinIO/ClamAV, email/SMS, Google Drive, OneDrive and Syntern backup provider.
- Restore drills from encrypted backup to an isolated target, including a tenant-only restore in shared public storage.
- Exact-head GitHub Actions evidence. CI does not replace production readiness checks.

## 5. Owner actions and access

No immediate owner action is required to continue source audit, local pure-helper work, documentation and CI.

Owner access/approval will be required later for:
- Correct Railway workspace/project access to inspect deployment configuration, logs and actual backup schedules.
- Disposable/staging PostgreSQL credentials or an approved local test environment (never paste secrets into chat).
- Provider sandbox/test accounts for Razorpay, Google Drive and OneDrive.
- Explicit approval before any Central/tenant migration, customer DB connection, data movement, production deploy, real payment, credential change or destructive deletion.
- Commercial review of actual plan prices, feature matrix, fair-use thresholds and Enterprise capacity pricing.
- Qualified Indian legal review of DPDP/labour/tax retention and erasure schedules.

Do not ask for these before the relevant work is ready. Continue all safe work independently.

## 6. Out of scope

- Modifying `main`.
- Introducing a new database engine, microservices or unapproved infrastructure.
- Enabling cloud/offline synchronization.
- LAN-only first-release support.
- Live payment transactions during development.
- Running legacy MSSQL migrations against PostgreSQL.
- Treating a source audit or CI pass as production readiness.
- Disabling fail-closed backup/deletion/storage guards before replacement controls pass.


### WP-3A — Trial entitlement conformance (add to HRMS-41-016 sequencing)

| Task | Priority | Dependencies | Acceptance criteria |
|---|---|---|---|
| HRMS-41-033 | P1 | HRMS-41-004, HRMS-41-005 | Implement a server-owned all-feature Trial entitlement set for all launch-supported HRMS modules; Trial must not depend on selected plan add-ons. Add tests for all module gates, 90-day expiry, Free conversion and shared-public storage retention. Keep fair-use infrastructure controls separate. |

