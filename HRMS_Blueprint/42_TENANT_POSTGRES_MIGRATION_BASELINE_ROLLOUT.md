# Tenant PostgreSQL Migration Baseline — Controlled Rollout

> **Current disposition — Batch 219 (2026-12-31):** Canonical clean-install/bootstrap and controlled populated-schema adoption code paths are implemented and passed disposable PostgreSQL CI. Production rollout remains gated: ready dedicated-database tenants are blocked until a separate per-target migration credential contract exists; production roles, backup/recovery and an explicitly approved rollout are not certified.

**Status:** Canonical clean-install baseline and controlled adoption implemented; disposable PostgreSQL CI passed. Not approved for production deployment.
**Canonical schema:** `backend/prisma/schema.prisma`
**Database provider:** PostgreSQL
**Owner gate:** Production adoption requires an independently reviewed schema diff, verified backup, and explicit release approval.

## Confirmed repository condition

The operational Prisma datasource declares PostgreSQL. The historical directory named
`backend/prisma/migrations     11223` (note the embedded spaces) contains a migration lock
declaring `mssql` and SQL Server DDL. It is not the canonical Prisma migration directory
(`backend/prisma/migrations`) and must never be executed against PostgreSQL.

The generic `prisma migrate dev` command is not a production migration procedure. Do not
run it against a customer, staging, or production database.

## Safe baseline-generation procedure

The workflow `Tenant PostgreSQL Baseline Generation`:

1. Installs the exact locked backend dependencies.
2. validates the current operational Prisma schema using Prisma 6.
3. generates a PostgreSQL migration script from an empty reference schema.
4. rejects recognizable SQL Server syntax.
5. uploads the SQL and SHA-256 checksums as a short-lived, review-only artifact tied to
   the exact source commit.

This artifact is generated from the schema; it is not evidence that an existing database
matches that schema. It is not automatically applied and must not be treated as a migration
for an existing customer database.

## Release gates before a canonical migration can be committed or deployed

- Review the generated SQL for every model, index, unique constraint, FK, default,
  enum, extension, and unsupported/native type in the operational schema.
- Compare it against a freshly provisioned disposable PostgreSQL 16 database.
- Run the complete tenant application test suite against that database.
- Build a separate additive upgrade path for every supported existing PostgreSQL schema;
  never assume an empty-database baseline upgrades populated installations.
- For each existing installation, take and verify a restorable backup, inspect schema
  equivalence and migration history, then use an explicitly reviewed baseline-adoption
  procedure. Do not run `migrate reset`, blind `db push`, or `migrate dev`.
- Verify clean install, upgrade, rollback/forward-recovery, tenant isolation, and
  application-role permissions on disposable environments.
- Only after these gates, add the reviewed SQL under the exact canonical path
  `backend/prisma/migrations/<timestamp>_postgresql_baseline/migration.sql` with a
  matching `migration_lock.toml` containing `provider = "postgresql"`.
- Existing installations require a per-environment schema comparison and controlled
  `prisma migrate resolve --applied <migration>` only after equivalence is proven.
  Never mark a migration applied merely to silence Prisma.

## Rollback and data safety

Baseline generation is read-only with respect to databases. It does not connect to or
modify any database. A schema migration is not safely reversible by generic down SQL;
release planning must specify a tested forward-fix or a verified restore procedure.
No production database is accessed by this workflow.


## Pull-request baseline validation and security scope — 2026-12-16

- The PostgreSQL baseline workflow runs on relevant pull requests and generates a review-only SQL artifact against disposable PostgreSQL 16; it does not commit or deploy that SQL.
- Historical PR validation run **48940237416** generated a 67,692-byte artifact, applied it to disposable PostgreSQL 16 and verified schema equivalence: 85 tables, 73 indexes and 62 foreign keys; no SQL Server syntax was found. The artifact included source/checksum metadata and 14-day retention.
- **Security limitation:** the Prisma-generated baseline contained zero RLS enable/policy statements, SQL functions, triggers, grants, extensions or custom PostgreSQL types. It validates relational datamodel equivalence only; it is not a complete production bootstrap or tenant-isolation proof.
- A separate reviewed Operational security/bootstrap layer and restricted-role tenant A/B tests are mandatory. The canonical Operational migration history/lock is not ready for customer deployment; the guarded deploy command must continue to fail closed.
- No customer/production database was accessed or changed by this validation.


## Owner-approved Option A — release migration strategy (2026-12-27)

The owner selected versioned migrations before each application release.

**Implemented in this tranche:** Railway's existing Central schema migration command is moved from ordinary `startCommand` to `preDeployCommand` in both repository-level and backend-level Railway configurations. The Procfile also declares a `release` process. Application `startCommand` / `web` now starts only the server. A regression test checks that migrations cannot silently return to per-instance startup.

**Not yet complete:** the pre-deploy command still invokes the existing single-file Central migration script; it does not yet represent the full Central migration history or tenant Operational migration chain. The Operational Prisma baseline remains a review-only artifact until its RLS, policies, functions, triggers, grants and application-role bootstrap are included and tested. Existing installations also need a verified schema-equivalence and baseline-adoption path. GAP-0003 therefore remains OPEN / partially mitigated.

**Release safety:** a pre-deploy migration failure must abort the release. Do not deploy this configuration until the migration script, migration target, database role, backup/restore evidence and migration contents have been independently reviewed. No production/customer migration or deployment was performed by this tranche.


## Batch 178B — versioned migration runner groundwork (2026-12-27)

A source-controlled runner now separates Central and Operational migration histories,
requires explicit target selection and Operational schema targeting, uses PostgreSQL
advisory locks, records SHA-256 checksums, executes migration SQL and ledger insertion
transactionally, skips unchanged applied migrations, and rejects checksum drift.

The release hook now calls the versioned Central runner and the ready-tenant Operational orchestrator. The Central and Operational manifests reference the vetted legacy SQL files without duplicating them. Release remains fail-closed until each database/schema has an independently reviewed baseline fingerprint and baseline version adopted. Operational rollout still requires the complete RLS/security bootstrap and backup/restore evidence. The Finance asset-recovery migration is additive and has not been executed.


## Batch 178C — tenant-wide Operational migration orchestration (2026-12-27)

Added a sequential orchestrator that reads ready tenants from Central, resolves storage
through the existing fail-closed storage resolver, deduplicates shared database/schema
targets, preserves separate dedicated-schema/database ledgers, and stops on any target
failure. The migration runner now uses transaction-scoped advisory locks and SET LOCAL
search_path so each migration is pinned to one transaction and works with transaction
pooling proxies. Unit tests cover target deduplication, sequential execution and pool cleanup.

The orchestrator is now wired into the Railway release hook after Central migrations. It remains fail-closed on missing baseline adoption, unresolved customer-managed database routing, and any target migration failure.


## Batch 178D — migration orchestration and Finance workflow acceptance (2026-12-27)

The ready-tenant orchestrator and Finance-review queue are now present in source. The
orchestrator groups tenants that share one physical database/schema so the same migration
is applied once, and keeps dedicated tenant schemas/databases isolated. It does not run
automatically during application startup and is not yet connected to Railway release.

The Finance workflow now exposes the pending queue, enforces a separate approval permission,
records the reviewer and prevents a recovery from being reused by a later F&F settlement.


## Batch 178E — explicit migration manifests and schema baseline adoption (2026-12-27)

The runner now loads explicit Central and Operational manifests (18 and 13 migrations,
respectively) without copying legacy SQL files. Read-only inventory/preview scripts and the
overlapping consolidated Central upgrade are excluded. The loader validates migration
names/paths and strips only an outer transaction wrapper so the runner can atomically commit
the SQL and checksum row.

Before any migration runs, the runner requires a baseline-adoption record. An operator can
print the current catalog fingerprint, compare it with the independently reviewed canonical
baseline artifact, then adopt it with an expected SHA-256, baseline ID, exact last-applied migration version and reviewer identity. Adoption also records the checksums of all manifest migrations up to that version in the migration ledger; this prevents replaying historical SQL against an already-upgraded database.
The fingerprint includes table/column structure, constraints, indexes, RLS, triggers,
routines, grants and enum labels. No baseline has been adopted. The release hook invokes the new runner but will stop safely until the reference baselines and upgrade path are independently verified.


## Batch 178F — release hook wired to versioned Central + Operational migrations (2026-12-27)

The root and backend Railway configuration files now use `npm run migrate:release` in
`preDeployCommand`. The backend Procfile uses the same release process. The package script
runs the Central versioned migration runner first and then the all-ready-tenant Operational
orchestrator. The application `startCommand` and Procfile `web` continue to start only the
server. The release-stage regression test protects this separation and sequence.

This is source configuration only. No Railway project was imported, no service configuration
was applied, no account was reactivated, and no deployment/migration was run. Until every
target has a verified baseline adoption and the Operational RLS/security baseline is complete,
the new release hook will intentionally abort rather than guess.


## Batch 178G — schema-relative Operational migration SQL (2026-12-27)

Removed hard-coded `public.` qualifiers from the Operational migrations for refresh-token
replay protection, Aadhaar verification metadata/cleanup and employee-photo consent. The
versioned runner sets `SET LOCAL search_path` inside each migration transaction, so these
files now target the selected shared or dedicated tenant schema. A manifest regression test
rejects any future Operational SQL containing a hard-coded public schema qualifier.


## Batch 178H — exact-head verification (2026-12-27)

At source head `027d8b8474a9ab44a182d4ce29cd8093cd09d1de`, all four automatic PR checks passed:
Backend Tests #4899 (1,087/1,087; 0 failed/skipped), Frontend Build #1820,
Tenant Migration PostgreSQL Integration #4240 and Tenant PostgreSQL Baseline Generation
#996. The Finance recovery, employee-photo-consent and refresh-token replay SQL migrations
were each applied twice in disposable PostgreSQL CI. This verifies code and disposable
upgrade behavior only; no customer/production database was migrated.


## Batch 219 — automated baseline, adoption and rollback implementation

**Verified source head:** `0be9350a7d689587f3859e5d546c02c81b4c0a85`

- Central clean install uses `backend/prisma/central_schema.sql`, applied atomically, followed by all 22 ordered Central manifest migrations.
- Operational clean install generates a PostgreSQL relational baseline from the current Prisma schema under the selected schema's transaction-scoped `search_path`, then applies all 15 ordered Operational manifest migrations. The legacy MSSQL migration history remains unused.
- Both targets record a SHA-256 catalog fingerprint and baseline record. The fingerprint includes relational objects and the security-relevant schema catalog: RLS flags/policies, triggers, functions, ACLs/default privileges, extensions, sequences, views, partitions and custom types.
- A populated schema without an approved baseline is refused. Existing baseline records require a matching checksum ledger with known migrations, no checksum drift, and a contiguous migration prefix. The direct runner refuses an unbaselined target before creating migration metadata tables.
- Populated-schema adoption remains an explicit reviewed operation: obtain a catalog fingerprint, compare it with the approved snapshot, and adopt only with the exact expected fingerprint and reviewed migration version. Disposable CI verifies both fingerprint mismatch refusal and successful adoption of a fixture containing RLS, a trigger/function, grants, sequence, view and custom type.
- Release sequence is manifest validation and production credential validation, read-only Central target-tier preflight, Central bootstrap, Operational bootstrap, then ready-tenant Operational migrations. Shared and dedicated-schema targets use a separate direct migration URL. Production release fails closed before schema changes if a ready dedicated-database target exists, because per-target migration credentials are not yet implemented.
- `npm run migrate` is intentionally deprecated and exits without connecting to a database; it warns that the canonical `npm run migrate:release` can affect multiple Central/Operational targets and must be used only through an explicitly approved release process.

### Disposable CI evidence

All four GitHub Actions workflows passed on the exact source head above:

| Workflow | Run | Result |
|---|---:|---|
| Backend Tests | `53003234059` | 1,165 passed, 0 failed, 1 skipped |
| Frontend Build | `53003234053` | Passed |
| Tenant PostgreSQL Baseline Generation | `53003234063` | Passed |
| Tenant Migration PostgreSQL Integration | `53003234071` | Passed |

The Backend Tests run also passed the new disposable Central/Operational clean-install bootstrap and repeat-run test, injected migration-failure rollback/replay test, and populated-schema fingerprint adoption test. No production/customer database, live infrastructure, deployment, or customer data was accessed.

**Disposition:** GAP-0003 source correction and disposable acceptance are complete for the canonical Central and shared/dedicated-schema Operational baseline path. Keep production rollout blocked for the existing dedicated-database migration-credential and release-governance residuals; do not infer production readiness from disposable CI alone.
