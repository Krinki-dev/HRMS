# Tenant PostgreSQL Migration Baseline — Controlled Rollout

**Status:** Baseline generation and schema validation gate only. Not approved for production deployment.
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


## 2026-12-12 pull-request validation and current blocker

The baseline-generation workflow now also runs on pull requests when the operational Prisma schema, dependency lock/package, migration guard/test, or workflow changes. This makes schema validation visible before merge rather than only after a push to main. The workflow remains review-only: it creates a disposable PostgreSQL database and uploads an artifact; it does not commit or deploy the generated SQL.

A branch audit confirms that backend/prisma/migrations/migration_lock.toml is currently absent. Therefore backend/scripts/migrate-deploy.js correctly blocks deployment rather than reporting a successful no-op. There is no canonical operational PostgreSQL migration history ready for customer deployment yet. The next implementation gate is to review the generated artifact from the PR workflow, compare it against the full Prisma model inventory and disposable DB, then separately design populated-database adoption/upgrade. Do not create a production migration or mark existing databases as migrated based only on this empty-schema artifact.


## Pull-request baseline check result — 2026-12-12

The new pull-request workflow completed successfully (run 48940237416; artifact tenant-postgresql-baseline-a8e76050149d812181ecd3539a897867a5242cb1). It generated a 67,692-byte PostgreSQL migration script from the canonical tenant Prisma schema, applied it to disposable PostgreSQL 16, and verified schema equivalence. Review summary: 85 tables, 73 indexes, 62 foreign keys; no SQL Server syntax detected. The artifact includes source and SHA-256 checksum files and expires after 14 days. This is a successful clean-schema generation gate only; it is not a committed migration, customer upgrade, or production deployment approval.


### Important security-scope limitation found during artifact review

The generated Prisma baseline contains 85 tables, 51 ordinary indexes, 22 unique indexes and 62 foreign keys. It contains **zero** RLS enable/policy statements, SQL functions, triggers, grants, extensions or custom PostgreSQL types. Prisma's schema diff therefore validates the relational datamodel only; it does not establish tenant row isolation or production role permissions. Before any clean installation can be supported, a separate reviewed Operational security/bootstrap SQL set must establish tenant RLS policies, required functions, least-privilege roles/grants and any required triggers, then automated PostgreSQL tests must prove cross-tenant isolation under the actual application role. Do not treat the current artifact as a complete production database bootstrap.
