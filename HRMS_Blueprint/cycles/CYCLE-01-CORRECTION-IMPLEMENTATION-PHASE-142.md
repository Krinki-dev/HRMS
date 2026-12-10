# Cycle 01 — Correction Implementation Phase 142

**Date:** 2026-12-07 (Asia/Kolkata)
**Repository:** Krinki-dev/HRMS
**Working branch:** architecture/postgres-tenant-isolation
**Protected branch:** main — untouched
**Source commit verified:** `cc32cd9fe9139dc3b3fbe6454b66f3ec1f7a67d2`
**Scope:** HRMS-CORR-002 / GAP-0003 PostgreSQL migration foundation
**Disposition:** Partially implemented; disposable PostgreSQL acceptance passed; not production-ready and not closed.

## Confirmed source condition

- `backend/prisma/schema.prisma` declares PostgreSQL.
- The only historical migration directory is named `backend/prisma/migrations     11223` (embedded spaces), outside Prisma's canonical `prisma/migrations` path.
- Its migration lock declares `provider = "mssql"` and its initial SQL contains SQL Server DDL.
- No canonical PostgreSQL migration directory exists at the start of this correction.
- Backend `migrate` script previously invoked `prisma migrate dev`, an unsafe and inappropriate production migration path.

## Implemented on the working branch

1. Added `.github/workflows/postgres-baseline.yml`.
   - Validates the operational Prisma schema.
   - Generates a review-only PostgreSQL baseline from the canonical Prisma datamodel.
   - Applies the generated SQL to a disposable PostgreSQL 16 service.
   - Runs Prisma schema-to-database diff with `--exit-code`.
   - Rejects recognizable SQL Server syntax.
   - Publishes the SQL and SHA-256 manifest as a short-lived artifact.
   - Uses read-only repository permissions and does not access customer databases.
2. Added `backend/scripts/migrate-deploy.js`.
   - Requires a canonical migration lock with PostgreSQL provider.
   - Requires at least one canonical migration SQL file.
   - rejects SQL Server syntax.
   - refuses to report a successful no-op when no canonical migration history exists.
   - invokes `prisma migrate deploy` only after those checks pass.
3. Changed the package `migrate` command from `prisma migrate dev` to the guarded deployment script.
4. Added five unit tests for missing migration history, wrong provider, empty history, valid PostgreSQL history and SQL Server syntax rejection.
5. Added the controlled rollout and production-adoption gates in `42_TENANT_POSTGRES_MIGRATION_BASELINE_ROLLOUT.md`.

## Exact-head verification

At source commit `cc32cd9fe9139dc3b3fbe6454b66f3ec1f7a67d2`, all three GitHub Actions workflows completed successfully:

- Backend Tests — run 47790347304 — success.
- Tenant Migration PostgreSQL Integration — run 47790347186 — success.
- Tenant PostgreSQL Baseline Generation — run 47790347298 — success.

The baseline workflow validated and generated SQL, applied it to disposable PostgreSQL 16, then confirmed no Prisma schema diff. The generated artifact contained 82 tables, 61 indexes and 55 foreign keys, with no detected SQL Server syntax.

Artifact provenance:
- Workflow run: 47790347298
- Source commit: `cc32cd9fe9139dc3b3fbe6454b66f3ec1f7a67d2`
- Artifact: `tenant-postgresql-baseline-cc32cd9fe9139dc3b3fbe6454b66f3ec1f7a67d2`

## Why GAP-0003 remains open

This acceptance proves that a PostgreSQL baseline can be generated from the current Prisma schema and applied to a clean disposable PostgreSQL 16 database. It does not prove that any existing customer database matches that schema.

Remaining release gates:
- Review the full generated SQL and commit the approved baseline at the canonical Prisma migrations path.
- Build and test a non-destructive upgrade path for supported existing PostgreSQL installations.
- Prove baseline adoption only after per-database schema equivalence and verified restorable backups.
- Test fresh install and populated upgrade paths, rollback/forward recovery and tenant-level application behavior.
- Verify production role privileges and actual deployment environment separately under explicit owner approval.

No production/customer database was accessed or changed. No migration was applied to main. Do not mark GAP-0003 Verified Closed until all listed gates are evidenced.
