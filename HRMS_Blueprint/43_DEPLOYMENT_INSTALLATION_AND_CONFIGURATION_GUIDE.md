# HRMS Deployment, Installation & Configuration Guide

**Status:** Historical implementation snapshot, audited on 2026-12-12. Re-verify every implementation status against current `main` and its latest CI before using this as an operator runbook.  
**Owner decision:** PostgreSQL is the only supported database engine.

> **Snapshot boundary:** This guide was imported from PR #7's feature branch. It documents deployment requirements, gaps and CI evidence as they stood on 2026-12-12. It is not a production installation certification and does not authorize applying migrations to customer databases.  
**Product approach:** Web-first modular monolith with an independently deployable self-hosted/offline installation.

## 1. Documentation rule

Code and operator documentation are one deliverable. Any change affecting installation, connectivity, environment variables, ports, storage, migrations, backups, upgrades or troubleshooting must update this guide in the same pull request.

The intended operator is the customer's IT administrator or deployment engineer. Installation must not require editing application source code.

Every release must publish its exact version/commit, tested operating systems and PostgreSQL versions, resource requirements, ports, required/optional services, environment-variable reference, clean-install and upgrade steps, backup/restore steps, health checks, troubleshooting and known limitations.

Never commit passwords, tokens, private keys, customer data or production connection strings.

## 2. Deployment topologies

All topologies use PostgreSQL. The difference is where the application and database run, not the database dialect.

| Topology | Application | PostgreSQL | Internet for core HR operations? | Status |
|---|---|---|---|---|
| Managed SaaS cloud | Platform-managed web services | Platform-managed PostgreSQL | Yes for hosted access | Existing architecture; migration/release gates remain |
| Customer cloud | Customer-managed web services/VM | Customer-managed PostgreSQL | Depends on network topology | Deployment package and tests required |
| Office/local server | On-premises web application | On-premises PostgreSQL | No for users on LAN | Installer and LAN tests required |
| Offline isolated installation | On-premises web application | On-premises PostgreSQL | No for core local operations | Offline integration tests required |
| Desktop-style access | Browser/PWA first; packaged shell only after a separate decision | Server-side PostgreSQL | Depends on server topology | Not yet a packaged desktop product |

Browsers, desktop shells and mobile clients must never connect directly to PostgreSQL. They call the HRMS API. Only trusted backend and migration processes connect to the database.

A fully offline installation is an independent HRMS deployment. It is not automatic cloud failover and does not synchronize with a SaaS tenant. Cloud/local sync is out of scope until a separately designed outbox, idempotency, retry, conflict-resolution, identity-mapping, audit and monitoring subsystem exists.

## 3. Logical database roles

The code has two distinct PostgreSQL roles:

1. Central/Platform: tenant registry, platform identity index, plans, subscriptions, billing/payment ledger, onboarding and platform document-review metadata.
2. Tenant Operational: companies, users, employees, attendance, leave, payroll, compliance, recruitment, performance, training, assets, expenses and other HR operations.

These are logical responsibilities, not separate database engines. They may be separate PostgreSQL instances in SaaS. In a standalone installation they may be separate databases on one PostgreSQL server, once standalone bootstrap and isolation are implemented and tested.

Never confuse centralTenantId (Central tenants.id) with companyId (Operational companies.id).

### SaaS storage policy
- Free and Trial: shared operational PostgreSQL public schema with strict tenant/company isolation.
- Paid SaaS: dedicated schema derived from immutable Central tenant UUID, in the form tenant_<uuid-without-hyphens>.
- Dedicated PostgreSQL database/instance: separately approved Enterprise exception.
- Legacy/unclassified storage: fail closed; never silently route to public or a default database.

### Standalone policy
A standalone installation must initialize required local platform and operational data stores without depending on the SaaS Central service. The precise standalone bootstrap profile and any platform-only features to disable/replace must be implemented and integration-tested before support is claimed.

## 4. Initial server sizing (planning values only)

| Deployment size | CPU | RAM | Storage | Notes |
|---|---:|---:|---:|---|
| Evaluation/small pilot | 2–4 vCPU | 8 GB | 100 GB SSD | Limited users and retention |
| Small production | 4 vCPU | 16 GB | 250 GB SSD | Monitor database and file growth |
| Medium production | 8 vCPU | 32 GB | 500 GB+ SSD | Validate with workload tests |
| Large production | Capacity assessment | Capacity assessment | Redundant storage | Load test and architecture review |

These are not capacity guarantees. Final sizing depends on concurrent users, attendance volume, payroll, reports, document storage and retention.

Requirements include a supported 64-bit OS, SSD storage, time synchronization, disk alerts, reserved LAN address for on-premises, separate backup destination, restricted administration and firewall rules. Linux distributions should be tested and published first. Windows Server support must be verified before advertising it.

## 5. Software prerequisites

Repository evidence currently indicates:
- Node.js 20 or newer.
- React 18 + Vite frontend.
- Node.js + Express backend.
- Prisma 6.19.x with separate tenant and Central schemas/clients.
- PostgreSQL; operational baseline workflow targets PostgreSQL 16.
- Redis/BullMQ where enabled features require it.
- Private object storage and malware scanning for document-upload features.

Exact supported PostgreSQL versions, Redis necessity, object-storage options, OS packages and offline integration behavior must be verified in release tests. A package dependency alone does not prove a service is mandatory or supported.

## 6. Network and ports

The final installer must generate a deployment-specific port matrix.

| Source | Destination | Purpose |
|---|---|---|
| User browser/desktop shell | HRMS reverse proxy | HTTPS UI and API |
| Reverse proxy | HRMS backend | Private application traffic |
| HRMS backend | PostgreSQL | Operational and Central DB |
| Backend/worker | Redis | Queues, if enabled |
| Backend | Private object storage | Employee documents |
| Backend | Malware scanner | File scanning where uploads enabled |
| Admin/migration host | PostgreSQL | Controlled maintenance |

PostgreSQL must not be exposed to end-user networks or the public internet. Default PostgreSQL port is 5432 but can be changed. Permit database access only from approved backend/migration hosts.

For customer-supplied remote PostgreSQL endpoints, URL scheme validation is insufficient. Enforce outbound network policy blocking loopback, link-local, cloud metadata and unauthorized private infrastructure destinations, with DNS/IP and DNS-rebinding protections. Keep remote customer DB connectivity disabled until these controls are reviewed and verified.

## 7. Configuration contract

The installer should write protected environment files or secret-manager entries. These are configuration groups; exact names and required/optional status must be reconciled against runtime code before release.

### Application
- NODE_ENV, PORT, APP_URL, FRONTEND_URL
- Allowed CORS origins and trusted proxy configuration
- Log level and log destination

### PostgreSQL
- CENTRAL_DATABASE_URL: Central database connection where Central service is enabled.
- DEV_TENANT_DATABASE_URL: development-only operational database; never a production fallback.
- DEV_TENANT_DIRECT_URL: development operational migration connection.
- Production operational connections must follow the approved deployment/tenant resolver contract.
- Prefer separate least-privilege runtime and migration roles.
- Use TLS and suitable connection pooling.

### Optional services
- Redis connection, where queues are enabled.
- Private object-storage endpoint, bucket and secret references.
- Malware scanner endpoint and fail-closed policy.
- Email/SMS/payment/GST credentials only for enabled online integrations.
- Backup destination and encryption-key reference.

Secrets belong in a secret manager or protected environment configuration, never Git or logs. Installer diagnostics must not echo secret values.

## 8. Target installation workflow

The deployment package should:

1. Check OS, architecture, disk, memory, permissions, hostname and required ports.
2. Check PostgreSQL version, connectivity, extensions, encoding, locale and privileges.
3. Create or verify Central and Operational databases for the selected profile.
4. Create least-privilege runtime roles and a separate migration role.
5. Validate configuration and secret references.
6. Install the exact application release and locked dependencies/container images.
7. Generate Prisma clients from both schemas.
8. Run only reviewed, versioned migrations against the correct database role.
9. Initialize standalone platform/tenant records and the first administrator using a secure one-time bootstrap.
10. Configure reverse proxy, TLS where applicable, service supervision and firewall.
11. Configure private file storage and malware scanning before enabling uploads.
12. Configure backup schedule and retention.
13. Run health checks and non-destructive smoke tests.
14. Print a redacted installation report: release, topology, database version, migration level, enabled features and health status.

The installer must stop on failed checks. It must not select a different database silently, use development credentials or mark unverified tenant storage ready.

## 9. Migration and upgrade safety

- Central migrations and tenant-operational migrations are separate and must target the correct database.
- The historical directory named "backend/prisma/migrations     11223" contains SQL Server history and must never enter the active PostgreSQL Prisma migration path.
- backend/scripts/migrate-deploy.js is a fail-closed guard, not proof that complete migration history exists.
- An empty-schema baseline is not an upgrade path for populated customer databases.
- Never run prisma migrate reset, blind destructive db push or prisma migrate dev against customer/staging/production data.
- Test clean install, supported upgrades, schema drift, data preservation, tenant isolation, DB permissions and forward recovery on disposable PostgreSQL environments.
- Existing databases require verified backups, schema-equivalence review and controlled baseline adoption.
- No production/customer migration without explicit owner approval and a release runbook.

## 10. Backup and disaster recovery

A backup is not valid until a restore drill succeeds.

Required before production self-hosted release:
- Encrypted PostgreSQL backup with off-server/off-site retention where available.
- Separate backup of private document/object-storage data and metadata.
- Documented RPO/RTO per deployment tier.
- Periodic restore into an isolated environment.
- Integrity checks and post-restore HRMS smoke tests.
- Tenant-aware backup/restore for shared SaaS public schema; never provide a whole shared-schema dump to an individual tenant.
- Tested upgrade/restore plan before destructive operations.

Offline installations may back up to a separate local disk/NAS. An encrypted off-site copy should be moved periodically where customer policy permits.

## 11. Web-first and desktop access

The primary product remains a web application hosted by the HRMS server. Desktop users should initially use a supported browser and, if validated, an installable PWA.

A packaged desktop shell such as Electron or Tauri is a separate delivery decision and must not be implied to exist until built and tested. It must call the same backend API and must never contain database credentials or connect directly to PostgreSQL.

Desktop-package acceptance requires signed installers, update strategy, supported OS matrix, secure token storage, defined offline behavior, tested printing/uploads/downloads/notifications, secure uninstall and local cache handling.

A desktop client alone cannot make a cloud application work offline. True offline operation requires the HRMS backend and PostgreSQL to run locally or on the customer's local network.

## 12. Health checks and troubleshooting

The operator runbook must cover API health, database connectivity and migration level, connection-pool saturation, slow queries, disk/backup capacity, object storage, malware scanner, queues/workers, certificate expiry and service restart history.

Diagnostic bundles must never include passwords, full connection strings, access tokens, Aadhaar/PAN, payroll data or document contents.

Fail-closed conditions include unsupported DB URL scheme, invalid host/database, wrong DB role, unclassified tenant storage, missing migration history/schema drift, missing required private storage/scanner configuration and unapproved remote endpoints.

Provide safe diagnostic commands and redaction instructions for PowerShell and Linux shell wherever those platforms are supported.

## 13. Acceptance matrix

| Test | Managed SaaS | Customer cloud | Office/local | Offline isolated | Desktop access |
|---|---:|---:|---:|---:|---:|
| Clean installation | Required | Required | Required | Required | Required |
| PostgreSQL migrations | Required | Required | Required | Required | API only |
| Login/company isolation | Required | Required | Required | Required | Required |
| Employee/attendance/leave/payroll smoke tests | Required | Required | Required | Required | Required |
| Private upload/scanning | Required | Required | Required | Required or explicitly disabled | Required |
| Backup/restore drill | Required | Required | Required | Required | Not DB owner |
| Upgrade from prior release | Required | Required | Required | Required | Package update |
| No-internet core workflow | N/A | Depends | Required on LAN | Required | Depends on local server |
| No direct client-to-PostgreSQL connection | Required | Required | Required | Required | Required |
| Cloud synchronization | Not promised | Not promised | Not promised | Not promised | Not promised |

## 14. Known blockers and status

1. Operational PostgreSQL canonical baseline and populated-database upgrade path need independent review and acceptance tests.
2. SaaS shared-public and paid UUID-derived schema lifecycle need full migration/isolation testing.
3. Standalone bootstrap must initialize Central and Operational roles without SaaS dependency.
4. File storage and malware scanning need supported offline/self-hosted configuration.
5. Backup/restore needs verified tenant-safe behavior, especially for shared SaaS schema.
6. Customer-managed remote PostgreSQL endpoints need approved outbound network security controls.
7. Windows Server support and a packaged desktop application are not established by current code evidence.
8. Exact resource sizing and supported PostgreSQL/OS version matrix require load and compatibility tests.

Do not claim a topology is supported based only on a successful build or unit tests.

## 15. Documentation release gate

For every deployment-related code change, update this guide in the same pull request:
- [ ] environment variables and secret handling;
- [ ] ports/firewall/network flows;
- [ ] PostgreSQL schema/migration effect;
- [ ] install/upgrade/rollback steps;
- [ ] backup/restore impact;
- [ ] OS and service-manager impact;
- [ ] health checks and troubleshooting;
- [ ] tests and exact CI commit;
- [ ] limitations and unsupported modes.

**A deployment-related code change is incomplete until operator documentation and verification evidence are updated in the same change set.**


## 16. Current repository deployment assets — verified branch audit (2026-12-12)

The following describes what is present in the current feature branch, not a promise of production readiness:

- There is no root-level Dockerfile or root-level Docker Compose deployment. The only discovered Compose file is `HRMS_Blueprint/docker-compose.yml`.
- That Blueprint Compose file starts PostgreSQL 16, Redis 7 and MinIO only. It does not start the HRMS backend, frontend, reverse proxy, TLS termination or malware-scanning service. It is infrastructure scaffolding, not a complete HRMS installer.
- The existing Compose sample contains insecure development defaults and publishes database/cache/object-storage ports to the host. Do not use it as-is in production or expose those ports to untrusted networks. Replace all sample credentials, restrict host bindings/firewall access, and use managed secrets before any deployment.
- The current `backend/.env.example` documents `CENTRAL_DATABASE_URL` and selected integrations, but it is not yet a complete standalone environment contract. The production operational connection is selected through the tenant storage resolver; the standalone profile that initializes both logical DB roles locally has not yet been implemented.
- Backend `postinstall` runs Prisma client generation and installs Playwright Chromium. A disconnected/offline installation therefore needs a prepared package/cache containing the required browser runtime, or an explicit feature policy that disables browser-dependent integrations. A standard online npm install is not an offline installer.
- Private MinIO-compatible storage and a ClamAV scanner integration exist in code, but the current Compose file does not deploy the scanner or prove that storage/scanning can be initialized in an isolated offline installation.
- Central SQL migrations in `backend/db-migrations` are distinct from the tenant Operational Prisma schema. The operational baseline workflow generates a review-only artifact from an empty schema; it is not an existing-customer upgrade procedure.
- No tested Windows Server service installer, Linux service package, signed desktop wrapper, or end-to-end offline installation bundle is present in this repository evidence.

### Consequence

Do not instruct a customer technician to run the current Blueprint Compose file as a complete HRMS installation. The next implementation increment must define a secure deployment profile and an install/upgrade/restore smoke-test harness before producing a customer-facing installer. Keep the Compose file as a development/reference asset until its credentials, exposed ports, health checks, app services and scanning dependencies are corrected and tested.


### PostgreSQL-only regression protection

The backend test suite now includes backend/test/postgresql-only-policy.test.js. It verifies that both Prisma datasource providers remain PostgreSQL, that direct MySQL/MSSQL/SQLite drivers are not added to backend dependencies, and that the supported tenant storage modes continue to accept PostgreSQL URLs only. This is a source-policy regression check; it does not replace database migration or deployment integration tests.


### Additional runtime blockers found in server startup review

- backend/shared/utils/minio.js currently falls back to the default MinIO username/password minioadmin/minioadmin when credentials are missing. backend/server.js initializes the MinIO bucket during startup; in non-development mode, initialization failure prevents the server from starting. The installer must set unique strong credentials and the runtime should be hardened to reject default credentials outside development. Do not expose the MinIO console or API publicly.
- No local filesystem object-storage adapter was found in the reviewed path. Current employee-document workflows expect MinIO/S3-compatible storage. A self-hosted/offline package can deploy MinIO locally, but this dependency and its credentials must be explicit in the installer.
- backend/server.js starts billing cron in every web process. Renewal invoice creation uses a deterministic invoice number and skipDuplicates; overdue suspension uses a conditional is_active=true update. These protect current database state from common duplicate execution, but replicas still repeat scans/work and can emit duplicate logs. A global scheduler lease or dedicated scheduler is recommended for coordination and load control before scaling.
- The Aadhaar automation queue is currently an in-memory process-local array, not Redis/BullMQ-backed. This queue does not require Redis today, but queued work can be lost on process restart and is not shared across replicas. A durable shared queue and recovery semantics are required before reliable horizontal scaling.
- ClamAV scanner configuration is separate (CLAMAV_HOST / CLAMAV_PORT). Document upload must remain disabled/fail-closed until a reachable scanner is configured; the current Compose reference does not deploy ClamAV.


### MinIO credential hardening — implemented on 2026-12-12

The backend now enforces the following before bucket initialization:

- In development/test only, the existing local MinIO defaults remain available for developer convenience.
- In deployed environments, both MINIO_ACCESS_KEY and MINIO_SECRET_KEY must be explicitly set.
- The default minioadmin access or secret key is rejected.
- Access keys must be 3–64 characters; secret keys must be at least 16 characters.
- Missing or insecure credentials stop MinIO bucket initialization. Since production server startup requires the bucket, the application fails closed rather than starting with known default credentials.
- The backend .env.example now states this requirement. Never commit actual credentials; generate unique values and store them in the deployment secret manager/protected environment.

Automated coverage: backend/test/minio-config.test.js tests missing credentials, default credentials, short secret, valid deployed credentials, and development/test compatibility. This is credential-policy coverage; it does not replace a live MinIO TLS, bucket-permission and restore test.


### Local infrastructure Compose hardening — implemented 2026-12-12

The reference Compose file was updated after finding insecure defaults and an invalid init-file mount:

- PostgreSQL, Redis, MinIO API and MinIO console ports now bind to 127.0.0.1 rather than all host interfaces.
- PostgreSQL, Redis and MinIO credentials are mandatory Compose variables; there are no weak fallback passwords.
- Redis now requires authentication and its health check authenticates.
- The stale reference to a missing docker/postgres/init.sql file was removed.
- Added HRMS_Blueprint/.env.example. Copy it to HRMS_Blueprint/.env, fill every blank required secret with a unique value, and keep the .env file out of version control. Blank values intentionally cause Compose to stop instead of starting with a sample password.
- This Compose file remains infrastructure-only: it does not start HRMS backend/frontend, reverse proxy/TLS or ClamAV. It is a local development/reference stack, not a production or customer installer.
- MinIO image currently uses the upstream latest tag; production release packaging must pin and scan a tested immutable image digest/version before use.


### CI verification for MinIO hardening and Compose changes

Code commit 16abf22822ce921fe4bdf919df51239e9461e023 passed:
- Backend Tests: 464/464, zero failures.
- Frontend Build: passed.
- Tenant Migration PostgreSQL Integration: passed.

The subsequent Compose and operator-guide edits are configuration/documentation changes; they are not evidence of a full Docker Compose or customer installation smoke test. The Compose file still requires validation with an actual Docker Engine before release.


A dedicated GitHub Actions workflow, .github/workflows/infrastructure-compose-validation.yml, now validates the Compose file on pull requests. It checks that missing required credentials cause configuration failure and that the Compose model parses successfully with disposable CI-only values. It does not start containers or prove runtime health; a Docker Engine integration smoke test remains a separate release gate.


### Offline-friendly Node installation — implemented 2026-12-12

The backend postinstall hook now generates both Prisma clients only. It no longer attempts to download Chromium during every npm install.

- Core backend dependency installation can therefore complete without an extra Playwright browser download, provided the npm package cache/registry dependencies are already available.
- Browser-dependent GST/KYC automation requires Chromium. Install it explicitly on a connected build/deployment host using `npm run install:browsers`.
- For an offline deployment, prepare and transfer the compatible Playwright browser cache/binaries as part of the signed release bundle, or leave browser-dependent integrations disabled until that bundle is installed.
- This does not make the entire application fully offline-installable by itself: npm dependencies, Prisma engines, OS libraries and browser binaries must all be staged.
- Added backend/test/install-script-policy.test.js to prevent Chromium downloads from silently returning to postinstall and to preserve the explicit browser-install command.


Compose CI result: Infrastructure Compose Validation passed on code/config commit bac7b6d14b49fc5f0165017d081590e66b9fd5bf. This confirms configuration rendering and missing-secret rejection only. Backend Tests, Frontend Build and Tenant Migration PostgreSQL Integration were still running at the time of this note for that exact commit.


## 17. Operational PostgreSQL baseline — current branch status (2026-12-12)

The tenant baseline workflow now runs on relevant pull requests as well as pushes to main. It validates the canonical tenant Prisma schema, generates an empty-schema PostgreSQL SQL artifact, applies it to disposable PostgreSQL 16, checks schema equivalence and uploads a short-lived review artifact. It does not modify customer databases or commit the generated SQL.

**Current blocker:** backend/prisma/migrations/migration_lock.toml is absent on the active feature branch. The guarded npm run migrate command therefore refuses to deploy. This is intentional fail-closed behavior, not a deployment defect to bypass. No canonical tenant PostgreSQL migration history or populated-customer upgrade path is currently approved. Do not run ad hoc Prisma commands against existing installations. Review the PR artifact and build a separately tested adoption/upgrade procedure before enabling tenant migrations.


## 17. Background jobs — current limitations (2026-12-12)

The current Aadhaar automation queue is an in-memory, process-local queue in backend/modules/automation/automation.queue.js; it does not currently use Redis/BullMQ for durable job storage. A process restart can lose queued work, and multiple backend replicas do not share a queue. Do not count Redis as a proven requirement for this queue solely because the dependency and local Compose service exist. Before horizontal scaling or unattended production automation, implement and test durable shared job storage, atomic job claims, retry/backoff, idempotency, tenant context, and graceful shutdown/recovery.

Billing cron is started by each backend server process. Renewal invoice insertion is protected by deterministic invoice numbers and skipDuplicates; overdue suspension uses a conditional update. Duplicate runs still repeat scans/work and can duplicate log messages. A global scheduler lease or dedicated scheduler is recommended for coordination and load control before scaling; it is not yet implemented.


Baseline CI evidence: pull-request run 48940237416 passed schema validation, baseline generation, application to disposable PostgreSQL 16, schema equivalence, SQL Server syntax rejection and artifact upload. The generated review artifact contains 85 tables, 73 indexes and 62 foreign keys. This is not evidence of populated-database upgrade compatibility.


**Additional baseline limitation:** the generated Prisma SQL does not include row-level-security activation/policies, PostgreSQL functions, triggers, grants, extensions or custom types. A complete clean-install package must apply a separately reviewed Operational security/bootstrap layer and verify tenant A/B isolation using the real least-privilege application role. Schema equivalence alone is not a security acceptance test.


CI follow-up: all five checks passed for tested commit 85044e47b0074f93a546a762c20813de9d4a3979, including Backend Tests, Frontend Build, Tenant Migration PostgreSQL Integration, Infrastructure Compose Validation and Tenant PostgreSQL Baseline Generation. Later commits through the current PR head are documentation-only updates; a new application-code change must trigger a fresh complete CI run.


## 18. Shared Operational schema isolation — release gate

Current RLS utilities/tests protect Central database tables only. The tenant-session middleware is intentionally a no-op for Operational queries, and the existing RLS integration test exercises Central tenant_modules rather than employee, attendance, leave or payroll data. The middleware's historical explanation assumes a separate schema/database per tenant; it does not prove safety for the current Free/Trial shared public-schema allocation.

Shared-schema tenants currently require strict company_id scoping in every Operational read/write, with company identity derived from trusted tenant context. Before enabling or claiming shared-schema SaaS production, audit all route/service queries, joins, exports, raw SQL and background jobs, and run adversarial PostgreSQL tenant A/B tests for both reads and writes using the real application DB role. Treat this as a P0 security gate. Central RLS passing is not a substitute for Operational tenant isolation.
