# Cycle 01 — Source Audit Phase 120: Operational Prisma schema vs legacy migration inventory

Date: 2026-12-01
Branch: architecture/postgres-tenant-isolation
Mode: Static schema/DDL inventory comparison only
Protected main: untouched
Application source/tests/schema/SQL: unchanged

## Scope
Compare the current operational Prisma model inventory with the only checked-in initial Prisma migration. This is a read-only source comparison; no migration generation, db push, SQL execution or database inspection was performed.

## Evidence inspected
| Artifact | SHA |
|---|---|
| backend/prisma/schema.prisma | 39fb35175b4daa6767d1575bc6f8eef8e3449066 |
| backend/prisma/migrations     11223/migration_lock.toml | 9209af83df21675bb3b79aa73d3d875bef1ad240 |
| backend/prisma/migrations     11223/20260310153658_init/migration.sql | 5b6e6856144cfdecb5e7a7b8f84a379ce9c495f9 |
| backend/package.json | 57063e701a437714076c565c58bc85e04d53aa57 |
| backend/db-migrations/README.md | 079f6706e329f3482e89f7eecb1f12d4aae1657d |
| railway.json | db0d1378661a5dca917696a8c9d9b1d7c945686 |
| backend/scripts/apply_canonical_schema_migration.js | 054082af3f8f013c2ad8d1ae8abf677b4165d220 |

## Model/table inventory result
- Current operational Prisma schema declares 82 models.
- The sole legacy initial SQL file declares 76 tables.
- Six current Prisma models have no corresponding CREATE TABLE in that initial migration: backup_config, employee_addresses, employee_education, employee_family, employee_prev_employment, employee_onboarding_draft.
- No extra legacy migration table names were found outside the current 82-model list in this name-only comparison.
- The migration lock says provider=mssql; the SQL uses SQL Server constructs such as [dbo] schema qualification, NVARCHAR, BIT, DATETIME2, TRY/CATCH and BEGIN TRAN.

This count is a name-level inventory, not a complete column/index/constraint/type equivalence audit. It does not prove the current live database lacks these six tables; no live catalog was queried. It does prove that the checked-in initial migration is not a complete representation of the current Prisma model set, in addition to being the wrong database provider/dialect.

## Existing finding strengthened — no new ID
### GAP-0003 P0 — No canonical PostgreSQL operational baseline/upgrade chain
Strengthened evidence:
- Provider mismatch: migration_lock.toml is MSSQL while schema.prisma datasource is PostgreSQL.
- Dialect mismatch: legacy migration SQL is SQL Server-specific.
- Model inventory mismatch: 82 current Prisma models vs 76 tables in the only initial migration; six models are absent from that migration.
- No later operational PostgreSQL migration directory or ordered upgrade chain was found.
- backend/package.json migrate command remains prisma migrate dev; this must not be run against the legacy history or any database with data until the baseline and migration plan are reconciled.
- CI provisions test schemas with prisma db push. That is useful for disposable test setup but does not prove a production-safe PostgreSQL migration/baseline/upgrade sequence.

## Required safe baseline work (planning only)
1. Obtain an independently verified schema-only snapshot/catalog inventory of each supported tenant storage profile, without changing data.
2. Reconcile all 82 Prisma models against deployed PostgreSQL tables, columns, types, defaults, indexes, unique constraints, FKs, sequences, triggers and extensions; separately classify legacy/optional/dormant models.
3. Identify data-bearing differences and ownership constraints before designing a baseline. Never assume the checked-in MSSQL initial migration reflects deployed PostgreSQL state.
4. Produce a PostgreSQL baseline from the reconciled canonical schema, plus ordered forward migrations for subsequent changes and a machine-readable migration ledger/drift gate.
5. Validate clean install and upgrade-from-supported-existing-state separately in disposable PostgreSQL, with rollback/forward-recovery and data-preservation checks.
6. Do not use migrate reset, destructive db push, or Prisma migrate dev on any existing tenant or Central database.

## Existing findings retained
- GAP-0003 P0 is canonical; GAP-0041 is its superseded duplicate.
- GAP-0046/GAP-0102 continue to cover same-company relational integrity and expected-reference inventory; this phase does not certify those constraints.
- GAP-0078 remains the separate Central startup migration runner defect.
- No new gap ID and no finding closure.

## Execution and disposition
- Static file inventory and name-level model/table comparison only.
- No SQL parsing/execution, migration generation, Prisma validation/generation, db push, DB/catalog query, test, server, deployment or customer-data operation.
- No application source/test/schema/SQL changes; copyAllowed=false; protected main untouched.
- Operational PostgreSQL baseline remains a P0 release blocker.

## Next recommended audit
Trace the six models absent from the legacy initial migration to current writers/readers and confirm their lifecycle, then construct the complete 82-model schema/reference matrix. Keep this as source-only planning until a verified disposable database baseline is available.