# RLS + Prisma pooling tests

`rls-tenant-isolation.test.js` proves the tenant-session RLS pattern against a
real disposable Postgres instance. It is skipped automatically unless
`RLS_TEST_APP_DATABASE_URL` is set, so it never fails a normal `npm test` run.

## One-time local setup

```bash
docker run -d --name hrms-rls-test -e POSTGRES_PASSWORD=test \
  -e POSTGRES_DB=rls_test -p 55432:5432 postgres:16-alpine

# Push the real central schema (all tables, including tenants + tenant_modules)
CENTRAL_DATABASE_URL="postgresql://postgres:test@localhost:55432/rls_test" \
  npx prisma db push --schema=prisma/central.prisma --skip-generate --accept-data-loss

# Apply the real tenant_modules RLS policy + a non-owner app role + seed data.
# Table owners/superusers bypass RLS by default in Postgres, so the test must
# connect as a granted-but-non-owning role to exercise the policy at all —
# this also means: if your production app connects as the table owner
# (e.g. the Supabase "postgres" role), these RLS policies provide NO
# protection at all, regardless of session variables. See the note in
# HRMS_Blueprint/07_FROZEN_DECISIONS.md.
docker exec -i hrms-rls-test psql -U postgres -d rls_test <<'SQL'
ALTER TABLE public.tenant_modules ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_modules_select ON public.tenant_modules
  FOR SELECT USING (tenant_id::text = current_setting('app.current_tenant', true));
CREATE POLICY tenant_modules_insert ON public.tenant_modules
  FOR INSERT WITH CHECK (tenant_id::text = current_setting('app.current_tenant', true));
CREATE POLICY tenant_modules_modify ON public.tenant_modules
  FOR ALL USING (tenant_id::text = current_setting('app.current_tenant', true))
  WITH CHECK (tenant_id::text = current_setting('app.current_tenant', true));

CREATE ROLE hrms_app LOGIN PASSWORD 'app_pw';
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tenant_modules TO hrms_app;
GRANT SELECT ON public.tenants TO hrms_app;

INSERT INTO tenants (id, name, subdomain) VALUES
  ('11111111-1111-1111-1111-111111111111', 'Tenant A', 'tenant-a'),
  ('22222222-2222-2222-2222-222222222222', 'Tenant B', 'tenant-b');

INSERT INTO tenant_modules (tenant_id, module_name, is_active) VALUES
  ('11111111-1111-1111-1111-111111111111', 'payroll', true),
  ('22222222-2222-2222-2222-222222222222', 'payroll', true);
SQL
```

## Run

```bash
RLS_TEST_APP_DATABASE_URL="postgresql://hrms_app:app_pw@localhost:55432/rls_test" \
  node --test test/rls-tenant-isolation.test.js
```

## Teardown

```bash
docker rm -f hrms-rls-test
```

# Auth middleware integration test

`auth-middleware.test.js` runs the real `shared/middleware/auth.js` against a
real Postgres `central_user_index` table. Skipped automatically unless
`AUTH_TEST_CENTRAL_DATABASE_URL` is set.
## One-time local setup

```bash
docker run -d --name hrms-auth-test -e POSTGRES_PASSWORD=test \
  -e POSTGRES_DB=auth_test -p 55433:5432 postgres:16-alpine

CENTRAL_DATABASE_URL="postgresql://postgres:test@localhost:55433/auth_test" \
  npx prisma db push --schema=prisma/central.prisma --skip-generate --accept-data-loss

docker exec -i hrms-auth-test psql -U postgres -d auth_test <<'SQL'
INSERT INTO tenants (id, name, subdomain) VALUES
  ('33333333-3333-3333-3333-333333333333', 'Tenant A', 'tenant-a');

INSERT INTO central_user_index (email, subdomain, company_id, user_id, is_platform_admin, is_active) VALUES
  ('admin@syntern.in', 'syntern', '33333333-3333-3333-3333-333333333333', '44444444-4444-4444-4444-444444444444', true, true),
  ('staff@tenant-a.test', 'tenant-a', '33333333-3333-3333-3333-333333333333', '55555555-5555-5555-5555-555555555555', false, true);
SQL
```

## Run

```bash
AUTH_TEST_CENTRAL_DATABASE_URL="postgresql://postgres:test@localhost:55433/auth_test" \
  node --test test/auth-middleware.test.js
```

## Teardown

```bash
docker rm -f hrms-auth-test
```

# Payroll integration test

`payroll-integration.test.js` runs the real `modules/payroll/payroll.service.js`
against a real Postgres tenant-schema database. It covers salary proration by
attendance, the statutory PF wage ceiling and ESI eligibility ceiling, that a
payroll run for one company never picks up another company's employees within
the same tenant database (`company_id` is the only isolation boundary at this
level — there is no per-company RLS), and the run lifecycle guards
(lock/publish/delete). Skipped automatically unless
`PAYROLL_TEST_TENANT_DATABASE_URL` is set.

## One-time local setup

```bash
docker run -d --name hrms-payroll-test -e POSTGRES_PASSWORD=test \
  -e POSTGRES_DB=payroll_test -p 55434:5432 postgres:16-alpine

DEV_TENANT_DATABASE_URL="postgresql://postgres:test@localhost:55434/payroll_test" \
DEV_TENANT_DIRECT_URL="postgresql://postgres:test@localhost:55434/payroll_test" \
  npx prisma db push --schema=prisma/schema.prisma --skip-generate --accept-data-loss
```

The test seeds and cleans up its own companies/employees/salaries/attendance —
no manual seeding needed beyond the schema push above.

## Run

```bash
PAYROLL_TEST_TENANT_DATABASE_URL="postgresql://postgres:test@localhost:55434/payroll_test" \
  node --test test/payroll-integration.test.js
```

## Teardown

```bash
docker rm -f hrms-payroll-test
```

# Compliance integration test

`compliance-integration.test.js` runs the real
`modules/compliance/compliance.service.js` against a real Postgres
tenant-schema database. It is a regression test for a real cross-company
(and, for tenants in shared "cloud" db_mode, cross-tenant) data leak: every
summary function looked up the payroll run for a month/year with no
`company_id` filter, so it could return another company's PF/ESI/PT/TDS data
including real PAN/UAN numbers. Skipped automatically unless
`COMPLIANCE_TEST_TENANT_DATABASE_URL` is set.

## One-time local setup

```bash
docker run -d --name hrms-compliance-test -e POSTGRES_PASSWORD=test \
  -e POSTGRES_DB=compliance_test -p 55435:5432 postgres:16-alpine

DEV_TENANT_DATABASE_URL="postgresql://postgres:test@localhost:55435/compliance_test" \
DEV_TENANT_DIRECT_URL="postgresql://postgres:test@localhost:55435/compliance_test" \
  npx prisma db push --schema=prisma/schema.prisma --skip-generate --accept-data-loss
```

## Run

```bash
COMPLIANCE_TEST_TENANT_DATABASE_URL="postgresql://postgres:test@localhost:55435/compliance_test" \
  node --test test/compliance-integration.test.js
```

## Teardown

```bash
docker rm -f hrms-compliance-test
```



# GitHub Actions CI — disposable PostgreSQL integration environment

The `.github/workflows/backend-tests.yml` workflow provisions an isolated PostgreSQL 16 service for every run. It does not connect to Supabase, Railway or any customer database.

The workflow:
1. Creates separate upgrade-path Central, fresh-bootstrap Central and tenant test databases.
2. Pushes the current Central Prisma schema into the upgrade-path Central test database and executes the full `prisma/central_schema.sql` bootstrap against a separate fresh-install Central test database.
3. Pushes the current operational tenant Prisma schema into the tenant test database.
4. Applies `db-migrations/20261125_central_kyc_tenant_isolation.sql`, then `db-migrations/20261128_central_rls_policy_completion.sql`, to exercise the KYC upgrade path in the disposable Central test database.
5. Creates a non-owning `hrms_app` role with access to the test `tenant_modules` table and seeds two tenant rows for the real RLS pooling test.
6. Seeds Central auth middleware fixtures.
7. Seeds fresh Central bootstrap fixtures.
8. Runs `npm test` with all seven database-dependent test URLs configured.

The following suites must execute in CI rather than silently skip:
- Central auth middleware integration (`AUTH_TEST_CENTRAL_DATABASE_URL`)
- Central RLS pooling test using a non-owner role (`RLS_TEST_APP_DATABASE_URL`)
- Central KYC upgrade-policy behavior test using a non-owner role (`CENTRAL_RLS_POLICY_TEST_DATABASE_URL`)
- Central KYC fresh-bootstrap behavior test using a non-owner role (`CENTRAL_RLS_FRESH_POLICY_TEST_DATABASE_URL`)
- Payroll integration (`PAYROLL_TEST_TENANT_DATABASE_URL`)
- Compliance integration (`COMPLIANCE_TEST_TENANT_DATABASE_URL`)
- Tenant migration inventory integration (`TENANT_MIGRATION_TEST_DATABASE_URL`)

A successful backend test job should report zero skipped tests. If one of these suites cannot run, fix the disposable CI setup or make the test failure explicit; do not remove the integration test or mark the suite complete.

The CI policy migration and fixtures are for disposable databases only. They do not authorize applying the RLS migration to production. Before production rollout, a DBA must verify the actual application role is not table owner/superuser and has no `BYPASSRLS`, inspect the live policy catalog, and confirm a verified backup and rollback plan.


# Central KYC RLS upgrade-policy regression

`central-rls-policy-upgrade.integration.test.js` verifies effective KYC RLS
behavior on both a fresh Central SQL bootstrap and an upgraded Central schema
that applies the historical tenant-policy migration followed by the RLS-completion migration. It connects as the non-owning `hrms_app` role and
checks both upgrade and fresh-bootstrap databases for tenant A/B row isolation,
tenant-owned insert/update behavior, legacy NULL-tenant invisibility, and
explicit platform-admin access to all fixtures. It also verifies that
the application role is neither a table owner, superuser nor BYPASSRLS.

The upgrade-path and fresh-bootstrap cases skip independently outside CI unless their respective `CENTRAL_RLS_*_POLICY_TEST_DATABASE_URL` variables are set. CI provisions both URLs against disposable PostgreSQL databases only.


# Restricted Operational PostgreSQL integration role

GitHub Actions creates the disposable Operational schema as the database administrator, then runs the payroll and compliance PostgreSQL integration tests through `hrms_operational_app`. The role is deliberately not a superuser, database creator, role creator, table owner or `BYPASSRLS` role. It receives only schema usage and table/sequence DML privileges required by these tests. The CI setup script fails if elevated role flags or required grants are incorrect.

This improves the quality of the existing company-scope integration tests. It does **not** create Operational RLS policies or replace the required full two-company coverage of every module, relation, export, raw SQL path and worker. GAP-0002 remains open until that matrix is implemented and required in CI.

The Backend Tests workflow now connects the Payroll and Compliance PostgreSQL integration suites through `hrms_operational_app`, not the database owner. The following two-company suites use the same restricted URL:

- `expenses-company-ownership.integration.test.js` — claim creation/list/detail/delete, approval and item ownership.
- `dashboard-company-ownership.integration.test.js` — employee/attendance/leave/requisition/birthday metrics, activity feed and Reports attendance.
- `performance-company-ownership.integration.test.js` — goal/appraisal dashboard, team lists, approval and finalization.
- `assets-company-ownership.integration.test.js` — rejects return/settlement for a foreign Employee allocation.
- `automation-task-company-ownership.integration.test.js` — task updates, logs and screenshots require task/company match.
- `training-company-ownership.integration.test.js` — nominations and attendance reject foreign Employee references.
- `operational-auth-company-membership.integration.test.js` — authenticated user and role must belong to the selected company.
- `notifications-company-ownership.integration.test.js` — announcement audiences and read markers require company match.
- `audit-company-ownership.integration.test.js` — audit list/detail/export and actor lookup are company-scoped.

Static/unit controls include `operational-model-ownership-inventory.test.js` (all 87 models classified), `auth-company-context.test.js` (missing company identity and platform-admin company selection fail closed), and `operational-route-company-context.test.js` (all authenticated Operational routers must run the guard after authentication). These are real PostgreSQL tests plus static guards, but still a selected module subset; they do not close GAP-0002.



# Candidate onboarding migration integration

`scripts/ci/candidate-onboarding-migration.integration.js` applies
`db-migrations/20261210_candidate_employee_conversion.sql` twice inside a
random disposable PostgreSQL schema. It verifies the candidate conversion and
candidate-document employee foreign keys, accepts same-company references,
and rejects cross-company references. It uses
`DEV_TENANT_DATABASE_URL`, creates and drops only its own random schema, and
runs in the Backend Tests workflow against the disposable PostgreSQL service.

This test does not connect to production or certify the live tenant baseline.
The migration still requires baseline reconciliation and review before any
production use.

# Employee shift company-ownership integration test

`employee-shift-company-ownership.integration.test.js` uses
`OPERATIONAL_RESTRICTED_TEST_DATABASE_URL` and the restricted non-owner
Operational application role. It seeds two companies in the same Operational
database, then deliberately creates a corrupt assignment linking a Company A
employee to a Company B shift. It verifies that Leave working-day calculation
and Attendance check-in/check-out ignore the foreign shift's weekly-off policy,
start time and scheduled hours. The fixture is removed after the test.

The test skips when the restricted Operational test URL is not configured.
It never connects to a production/customer database.

## Run

```bash
OPERATIONAL_RESTRICTED_TEST_DATABASE_URL="postgresql://hrms_operational_app:...@localhost:5432/hrms_tenant_test?schema=public" \
  node --test test/employee-shift-company-ownership.integration.test.js
```


# Scalar parent-reference company-ownership integration test

`scalar-parent-reference-company-ownership.integration.test.js` uses `OPERATIONAL_RESTRICTED_TEST_DATABASE_URL` and the restricted non-owner Operational role. It creates two companies and verifies that Training creation rejects a foreign trainer Employee and foreign target Department, while accepting same-company references. It also verifies that Asset creation rejects a foreign Branch and accepts a same-company Branch. All fixtures are cleaned up after the test; it skips outside environments where the restricted Operational URL is not configured.
