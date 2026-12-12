# PostgreSQL-Only Runtime and Legacy Metadata Audit

**Audit date:** 2026-12-12  
**Audited ref:** feature/employee-joining-onboarding  
**Decision:** PostgreSQL is the only supported database engine.  
**Disposition:** Static source/config/schema audit; no customer database was queried or changed.

## 1. Executive result

The current feature branch is materially cleaner than the older multi-engine architecture documents:

- Both backend/prisma/schema.prisma and backend/prisma/central.prisma declare PostgreSQL.
- backend/shared/utils/tenantStorageConfig.js accepts only PostgreSQL URLs and defines the currently supported storage modes as cloud, external_cloud and local.
- backend/shared/utils/tenantStorageResolver.js is PostgreSQL-only, validates the target URL, enforces shared/dedicated schema ownership, and rejects legacy hybrid routing.
- backend/package.json has no direct MySQL, MSSQL or SQLite driver dependency.
- Settings DB configuration is disabled with a legacy endpoint response; the old Settings UI no longer exposes database-engine selection.
- The old MSSQL migration directory is still present but is outside the canonical Prisma migration path. It must remain excluded from active migrations.

Therefore, the immediate problem is not that current Prisma schemas still support multiple engines. The remaining work is legacy metadata, compatibility projections, old data/configuration, destructive cleanup behavior, deployment packaging and outdated documentation.

## 2. Runtime and schema evidence

| Area | Current evidence | Disposition |
|---|---|---|
| Operational Prisma datasource | backend/prisma/schema.prisma declares provider = postgresql | Keep |
| Central Prisma datasource | backend/prisma/central.prisma declares provider = postgresql | Keep |
| Storage configuration | tenantStorageConfig.js validates postgres: / postgresql:; only cloud/external_cloud/local modes are accepted for new allocations | Keep and test |
| Storage resolver | tenantStorageResolver.js returns engine postgresql; rejects unsupported URL schemes and hybrid | Keep as routing authority |
| Runtime packages | backend/package.json contains Prisma and pg, but no direct mysql/mysql2/tedious/mssql/sqlite driver | No dependency removal currently indicated |
| Legacy MSSQL migration | backend/prisma/migrations     11223 has MSSQL lock/SQL and is not canonical prisma/migrations | Preserve as isolated historical evidence; never execute |
| Migration command | backend/scripts/migrate-deploy.js refuses missing/non-PostgreSQL canonical history then runs prisma migrate deploy | Keep; guard does not prove schema correctness |
| Baseline workflow | .github/workflows/postgres-baseline.yml creates a review-only baseline from empty schema and tests on disposable PostgreSQL 16 | Keep; not a populated-database upgrade |
| Settings DB config | backend/modules/settings/settings.controller.js marks legacy tenant_db_config settings disabled; Settings UI has no engine selector | Keep disabled |

## 3. Legacy fields and exact code consumers

### 3.1 Central tenant connection metadata

The Central tenants model still contains:
- db_mode, db_url, schema_name;
- local_db_type, local_db_host, local_db_port, local_db_name, local_db_user, local_db_pass;
- sync_interval_min.

These are not all obsolete. db_mode and the PostgreSQL connection fields currently participate in the customer-managed PostgreSQL route. local_db_type is only a compatibility assertion that the configured customer database is PostgreSQL; it is not permission to select another engine. It can be removed only after the connection configuration is normalized and every consumer is updated.

Observed current-branch readers/projections include:

- backend/shared/middleware/tenant.js — selects the local PostgreSQL connection fields before calling the shared resolver.
- backend/modules/auth/auth.service.js — selects the same fields when resolving a tenant for login.
- backend/modules/platform/platform.service.js — validates new local configuration and builds a PostgreSQL URL.
- backend/modules/platform/admin.routes.js — includes local DB fields in several platform-admin query projections.
- backend/modules/platform/operationalCompanyMapping.service.js — carries storage configuration during company/tenant mapping.
- backend/modules/platform/adminBootstrapRecovery.js and provisioningRecovery.service.js — retain the connection metadata during recovery.
- backend/shared/utils/backupService.js — reads connection/storage fields for backup-target validation.
- backend/scripts/migrate_user_index.js — still selects legacy fields, including older PostgreSQL credential column names; this script requires separate review before it is run.

Do not drop local_db_type or the related connection columns until these projections, writes, backup logic, recovery logic and existing Central rows have been reconciled.

### 3.2 Legacy tenant_db_config table/model

The name tenant_db_config appears in both Prisma schema histories and Central SQL/migration history. Current branch evidence shows:

- backend/modules/settings/settings.controller.js disables the legacy settings API.
- backend/shared/utils/rlsContext.js includes the Central table in the protected-table policy inventory.
- backend/modules/platform/tenantDeletion.service.js deletes the Central tenant_db_config row during tenant deletion.
- backend/prisma/central.prisma and backend/prisma/central_schema.sql retain the Central model/table.
- The Operational Prisma schema also retains a legacy tenant_db_config model with old connection/sync fields.

The presence of a model does not prove active feature support. Before removing either model/table, verify all runtime reads/writes, deletion behavior, migration dependencies, RLS policy coverage and existing data. Do not remove the Central table while tenant deletion still references it.

### 3.3 Synchronization remnants

The following fields remain in schema/migration/generated-client history: cloud_db_url, sync_interval_min, sync_last_at, sync_status.

Current architecture does not implement local-to-cloud synchronization. The fields are legacy compatibility metadata, not an active synchronization contract. The old sync flow in HRMS_Blueprint/05_DATA_FLOW.md has been replaced with independent offline installation and an explicit no-sync statement.

Remove sync fields only after confirming no runtime reader/writer exists on the exact deployment branch and preparing a reviewed additive Central/Operational migration as applicable.

## 4. Legacy hybrid value

- New storage allocations reject hybrid.
- The storage resolver rejects hybrid.
- backend/modules/platform/tenantDeletion.service.js still recognizes hybrid when requiring explicit confirmation before external deletion and when checking whether a customer-owned target is involved.

Do not remove this deletion safeguard until legacy tenant records are inventoried. The safe disposition is: reject new hybrid allocations, never route hybrid tenants, and keep explicit cleanup safeguards for historical records until their storage target and ownership are verified.

## 5. Historical documentation cleanup already completed

The following active reference documents were corrected on this branch:

- HRMS_Blueprint/01_TECH_STACK.md: PostgreSQL-only engine, Node.js >=20, Razorpay-only launch policy; removed MySQL/MSSQL/SQLite as selectable databases.
- HRMS_Blueprint/04_DATABASE.md: PostgreSQL-only strategy, Central/Operational logical roles, legacy metadata warnings.
- HRMS_Blueprint/05_DATA_FLOW.md: removed the fictional five-minute local/cloud synchronization flow and replaced it with independent offline deployment.
- HRMS_Blueprint/07_FROZEN_DECISIONS.md: corrected stale multi-engine, sync conflict and payment-provider statements.
- HRMS_Blueprint/21_POSTGRES_TENANCY_MIGRATION_PLAN.md: appended a current-feature-branch reconciliation so older source-audit observations are not mistaken for current runtime facts.
- HRMS_Blueprint/43_DEPLOYMENT_INSTALLATION_AND_CONFIGURATION_GUIDE.md: added current deployment asset gaps and warnings.

Old cycle reports and historical migration artifacts are evidence, not active runtime instructions. Do not erase historical audit evidence merely to remove old engine names.

## 6. Deployment package audit

- No root-level Dockerfile or root-level Docker Compose deployment was found.
- HRMS_Blueprint/docker-compose.yml starts PostgreSQL 16, Redis 7 and MinIO only. It does not start the HRMS app, reverse proxy, TLS termination or malware scanner.
- That Compose sample contains insecure development defaults and publishes database/cache/object-storage ports. It is not safe to use as a production installer without replacement/hardening.
- backend/.env.example is not yet a complete standalone environment contract. It includes Central DB and selected integration variables, but standalone bootstrap and the production operational target contract need implementation.
- Backend postinstall generates both Prisma clients and installs Playwright Chromium. Offline packaging must prepare browser binaries/cache or explicitly disable browser-dependent integrations.
- No tested Windows Server service installer, Linux service package, signed desktop wrapper or complete offline installation bundle was found.

## 7. Required implementation sequence

1. Finish exact-branch reader/writer audit for Central and Operational legacy metadata, including SQL migrations and deletion/recovery paths.
2. Normalize customer-managed PostgreSQL connection representation; remove engine-type metadata only after all consumers and existing records are accounted for.
3. Remove or quarantine unused sync metadata/table components only after proving no runtime dependency and preparing reviewed migrations.
4. Build and verify the operational PostgreSQL baseline and supported populated-database upgrade path.
5. Implement standalone bootstrap so Central and Operational roles can run locally without SaaS services.
6. Build secure deployment packaging (app + PostgreSQL connection + optional Redis/object storage/scanner), health checks, backup/restore and upgrade procedure.
7. Test managed SaaS, customer cloud, office/local, isolated offline and browser/PWA desktop access independently.

## 8. Safety and acceptance

- No customer/production database was queried or changed during this audit.
- No legacy metadata was dropped or normalized.
- No production deployment or customer-managed DB connection flag was enabled.
- Keep PR #7 Draft and main untouched until migration, tenant isolation, installation and restore acceptance gates pass.
- Every deployment-related code change must update the operator guide in the same PR.


## 9. Additional offline/server runtime blockers — verified source review

- backend/shared/utils/minio.js defaults missing credentials to minioadmin/minioadmin. backend/server.js always calls ensureBucket during startup and only tolerates initialization failure in development. Production/self-hosted setup must supply strong unique credentials; harden runtime behavior so default credentials cannot be used in production.
- No local filesystem object-storage adapter was found in the reviewed storage module. The current document pipeline depends on MinIO/S3-compatible storage; standalone installation should deploy MinIO locally or a separately implemented supported adapter.
- backend/server.js starts billing cron in every web process. Renewal invoice creation uses a unique invoice number with skipDuplicates; overdue suspension uses a conditional update where is_active=true. Duplicate runs therefore have DB idempotency/conditional-write protections, but still repeat scans/work and may duplicate log noise. A global scheduler lease or separate scheduler is recommended before multi-replica operation for coordination and load control. Standalone mode still needs an explicit local licensing/subscription policy.
- backend/server.js starts the Aadhaar automation worker, but backend/modules/automation/automation.queue.js implements it as an in-memory process-local array, not a Redis/BullMQ queue. That specific worker does not require Redis today; jobs can be lost on process restart and queues are not shared across replicas. A durable shared queue is required before reliable horizontal scaling.
- ClamAV is configured independently via CLAMAV_HOST/CLAMAV_PORT; current Compose does not provide it. Upload features must fail closed when the scanner is unavailable.

These are not blockers to a local PostgreSQL database itself, but they are blockers to claiming a complete, secure, unattended self-hosted/offline installation.


## 10. Regression test and CI evidence

Added backend/test/postgresql-only-policy.test.js. It verifies both Prisma datasources remain PostgreSQL, no direct unsupported database driver is added to backend dependencies, supported storage modes remain the expected deployment modes, and MySQL/MSSQL/SQLite URL schemes are rejected.

CI for code/test commit eecca0e16a6d5ff068206758636c8df6779f1f77:
- Backend Tests: 459/459 passed, 0 failed (run 48935893721).
- Frontend Build: passed (run 48935893741).
- Tenant Migration PostgreSQL Integration: passed (run 48935893697).

Later commits in this session changed documentation only. These results do not close the operational baseline, populated-database upgrade, standalone bootstrap, backup/restore or deployment release gates.


## 11. MinIO credential hardening — implemented

The previous MinIO default-credential risk is now guarded in code:

- Added backend/shared/utils/minioConfig.js.
- Updated backend/shared/utils/minio.js to validate credentials before bucket initialization.
- Production/staging-style deployed environments require explicit access and secret keys; minioadmin is rejected and secret keys shorter than 16 characters are rejected.
- Local development/test retain the existing defaults.
- Added backend/test/minio-config.test.js for five policy cases.
- Updated backend/.env.example and the operator guide.

Because server startup requires MinIO bucket initialization outside development, invalid deployed credentials prevent startup. No credentials are committed and no production storage was accessed.


## 12. Local infrastructure Compose hardening — implemented

Updated HRMS_Blueprint/docker-compose.yml:
- Database, Redis and MinIO ports bind to loopback only.
- Removed weak default credentials; required Compose variables now fail if missing.
- Redis authentication is enabled and used by its health check.
- Removed a stale bind mount to a nonexistent init.sql path.
- Added HRMS_Blueprint/.env.example with placeholders and secret-length guidance.

The Compose file still provides only PostgreSQL/Redis/MinIO infrastructure. It is not an HRMS application installer; reverse proxy/TLS, backend/frontend, ClamAV, tested image pinning and production hardening remain outstanding. Root .gitignore excludes .env.


## 13. CI verification

Code commit 16abf22822ce921fe4bdf919df51239e9461e023 passed all three PR checks:
- Backend Tests: 464/464 passed, 0 failed.
- Frontend Build: passed.
- Tenant Migration PostgreSQL Integration: passed.

The Compose file was updated after this code commit and still needs Docker Engine validation; do not treat these CI results as a full Compose or offline installation test.


The local Compose .env.example intentionally leaves required passwords blank. Compose's required-variable expressions stop startup until the operator supplies values; copying the template unchanged cannot silently start the stack with sample passwords.


## 14. Compose CI validation

Added .github/workflows/infrastructure-compose-validation.yml. It validates Compose interpolation and syntax, verifies missing required secrets fail configuration, and runs the config check with disposable CI-only values. It does not start PostgreSQL/Redis/MinIO containers or prove service health.


## 15. Offline-friendly dependency installation — implemented

Changed backend/package.json:
- postinstall generates the Central and Operational Prisma clients only;
- Chromium download moved to explicit npm script install:browsers;
- added backend/test/install-script-policy.test.js to guard the separation.

Browser-dependent GST/KYC automation still requires a compatible Playwright Chromium installation. This change avoids an unconditional browser download during every package install; it does not by itself create a complete offline installer or package npm/OS dependencies.


Infrastructure Compose Validation passed on commit bac7b6d14b49fc5f0165017d081590e66b9fd5bf. This checks Compose syntax/interpolation and required-secret failure; it does not launch containers. Backend, frontend and tenant integration workflows for that commit were still in progress at the time of this note.


## 16. Operational PostgreSQL migration readiness — verified 2026-12-12

The active feature branch does not contain backend/prisma/migrations/migration_lock.toml. The guarded deployment script requires this canonical PostgreSQL lock and at least one canonical migration SQL file, so it blocks migration deployment. This prevents a false-green no-op deploy while the operational migration history is absent.

The baseline workflow has been updated to run on relevant pull requests. It generates a review-only baseline from the canonical Prisma schema, applies it to disposable PostgreSQL 16 and checks schema equivalence. This validates a clean empty database only; it does not prove upgrade compatibility for populated installations or tenant application behavior. The generated SQL has not yet been approved or committed as a migration. No customer/production database was accessed or changed.


## 17. Background processing topology — corrected source verification (2026-12-12)

A deeper source review of backend/modules/automation/automation.queue.js shows the current Aadhaar KYC queue is an in-process JavaScript array with process-local concurrency counters. It does not use Redis or BullMQ despite those packages being installed and Redis appearing in the local infrastructure Compose file. Jobs are not durably queued across process restarts and each backend replica has its own independent queue. Do not describe Redis as a current runtime dependency for this queue, and do not treat the current queue as production-grade distributed job processing. A durable shared queue, atomic claiming, retry/backoff, idempotency, tenant-safe worker context, and graceful shutdown/recovery tests are required before scaling this worker horizontally.

The billing scheduler is started inside every backend server process. Source review confirms invoice creation uses a deterministic invoice number plus skipDuplicates, and overdue suspension uses a conditional update on is_active=true. These protect current database state from common duplicate execution, although each replica still repeats scans/work and can produce duplicate log messages. A global scheduler lease or dedicated scheduler is recommended for coordination and load control at scale; current source does not implement one. No scheduler code was changed in this audit.


The pull-request baseline workflow passed on 2026-12-12 (run 48940237416). The review-only artifact contains a PostgreSQL schema script with 85 tables, 73 indexes and 62 foreign keys; it applied successfully to disposable PostgreSQL 16 and Prisma reported no schema diff. No SQL Server syntax was detected. The artifact is not committed as a migration and does not establish compatibility with populated tenant databases.


Artifact-level security finding: the generated tenant Prisma baseline has 85 tables, 51 ordinary indexes, 22 unique indexes and 62 foreign keys, but no RLS activation/policies, SQL functions, triggers, grants, extensions or custom types. Prisma schema equivalence is therefore not evidence of tenant row isolation or correct database privileges. A separate Operational security/bootstrap migration set and application-role isolation tests remain mandatory before a production baseline is approved.


CI follow-up: all five workflows for tested commit 85044e47b0074f93a546a762c20813de9d4a3979 completed successfully — Backend Tests, Frontend Build, Tenant Migration PostgreSQL Integration, Infrastructure Compose Validation and Tenant PostgreSQL Baseline Generation. Later commits through current PR head fe3fb325797f5e6c33ccd636976c883eb5c56545 are documentation-only updates. No production/customer DB was accessed or modified.


## 18. Shared-schema tenant-isolation acceptance gap — verified source review (2026-12-12)

The current tenant RLS helper and test cover the **Central** database only. backend/shared/utils/rlsContext.js explicitly lists Central tables and requires withTenantRLS/withPlatformAdminRLS around Central queries. backend/shared/middleware/tenantSession.js is intentionally a no-op and documents that tenant-operational tables do not currently use RLS; backend/test/rls-tenant-isolation.test.js exercises Central tenant_modules, not operational employee/payroll/attendance tables.

That earlier middleware comment assumes tenant data is routed to a separate database/schema. The current storage policy also permits Free/Trial tenants to share the operational public schema. Therefore the comment is not sufficient evidence for the shared-schema model. For shared public-schema tenants, isolation currently depends on every operational query being correctly scoped by company_id and every write deriving company_id from trusted tenant context. A full route/service audit and adversarial PostgreSQL tests for cross-company reads, writes, joins, exports, background jobs and raw SQL are required. Until that passes, shared-schema SaaS isolation is an open P0 release gate. Do not infer that Central RLS tests prove operational isolation. No tenant operational RLS policy or code was added in this audit.


### Initial Operational query-scope sampling (not full acceptance)

A first source sample of employee, attendance, leave and payroll controllers/services shows companyId is passed from authenticated request context into service methods, with many primary reads explicitly filtering company_id or a related employee.company_id. Child-table reads/updates often rely on a parent employee/run ownership check performed earlier in the service. This is encouraging but is not an exhaustive proof: every service method, background worker, export/report, raw SQL path and all other modules still need review, and the current automated RLS test does not exercise the shared Operational schema. Do not close the P0 gate based on this sample.


## 19. Phase 109 — evidence boundary and next shared-schema audit actions (2026-12-12)

See `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-109-SHARED-OPERATIONAL-TENANT-ISOLATION.md` for the full source evidence and acceptance plan.

Current source confirms the identity helpers separate Operational `companyId` from Central `centralTenantId`. It also confirms the current Operational request-session middleware is a no-op, the existing PostgreSQL RLS integration test covers Central `tenant_modules`, and the selected ownership regression suite uses in-memory mocks. These are not evidence of adversarial isolation in the shared Operational `public` schema. No cross-company exploit was reproduced, but exhaustive query/worker/export/raw-SQL coverage and real PostgreSQL A/B tests remain absent from the reviewed evidence. GAP-0002 remains P0 / OPEN. No application code, schema, SQL or database was changed in this documentation phase.
