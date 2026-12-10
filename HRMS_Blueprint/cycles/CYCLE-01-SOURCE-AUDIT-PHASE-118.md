# Cycle 01 — Source Audit Phase 118: PostgreSQL tenant identity, routing and Central RLS

Date: 2026-12-01
Branch: architecture/postgres-tenant-isolation
Mode: Static source, schema, migration and CI configuration review
Protected main: untouched
Application source/tests/schema/SQL: unchanged

## Scope
Reconcile the highest-priority tenant-isolation assumptions against current checked-in source. Distinguish Central SaaS tenant identity from operational company identity; review request routing, token context, transaction-scoped Central RLS, fresh-install/upgrade policy parity, and what disposable CI actually proves.

## Evidence inspected
| Artifact | SHA |
|---|---|
| backend/shared/middleware/tenant.js | 21e49bd0e113768666d97fa1f78e9139a4cc61ea |
| backend/shared/middleware/auth.js | 76a056c0e1e46e34a1e95beb9ac8e617cfb52420 |
| backend/shared/utils/tenantIdentity.js | 6e8e49f833d87c5e14c55bea9fa92515e0cf551f |
| backend/shared/utils/tenantResolver.js | 85a8758a2400316f2d563962beb4db0065ce9e59 |
| backend/shared/utils/tenantSelection.js | f3ae7a0652ab7ccd70603b65422f45ddf953e26b |
| backend/shared/utils/rlsContext.js | ef1e1ac216d2dfce0ac204e1d3d8dc1f069cd937 |
| backend/shared/utils/tenantStorageConfig.js | 442c8f7bb349429cbf38e94e35d982ef132a85db |
| backend/db-migrations/20261125_central_kyc_tenant_isolation.sql | f61c8c1be68b7098d88462d32d4950c019736408 |
| backend/db-migrations/20261128_central_rls_policy_completion.sql | 6c68075f954e8e623835c6b62a89a0387dad6a02 |
| backend/prisma/central_schema.sql | 37889392aef289b087d964d4ca7d40c9c694abe5 |
| backend/prisma/central.prisma | 0591ffa909e4e432d0ae326f4f7888ffafcb3eeb |
| backend/prisma/migrations     11223/migration_lock.toml | 9209af83df21675bb3b79aa73d3d875bef1ad240 |
| backend/test/central-rls-policy-parity.test.js | 5f219f05deee2a2f272deddd9de7718740c21d5a |
| backend/test/rls-tenant-isolation.test.js | 6bcee49d4cee896e438925d42282463d2fc0fe0b |
| backend/test/ci/central-rls-seed.sql | 71211e7964d16a7da770683fa49bb8ebfe1e3264 |
| .github/workflows/backend-tests.yml | 3090b34c2db8d37e0f44f5984c504f9c9e22fb7b |
| .github/workflows/tenant-migration-integration.yml | 5b8f38e22ae7e88eba1f0e0f0c11718082c799d4 |

## Findings revalidated — no new IDs

### GAP-0002 P0 — Operational tenant isolation proof remains incomplete
- Frozen architecture intentionally uses tenant database/schema routing plus application company_id predicates for operational HR tables; operational RLS is not the intended control. GAP-0030 remains superseded/not a defect under this decision.
- Tenant middleware resolves the Central tenant row and a storage descriptor, then uses a Prisma client keyed by the resolved database URL. Shared public-schema companies still depend on every operational query applying company_id ownership correctly.
- Existing ownership tests cover selected service paths, often with mocked Prisma. The current payroll PostgreSQL integration proves one selected Company A/Company B path, not exhaustive route/service coverage or all tables/relations.
- Required acceptance remains a complete operational table/query matrix plus real two-company PostgreSQL and authenticated HTTP negative tests across every module. No live cross-company exploit is claimed from this source-only phase.

### GAP-0003 P0 — No canonical PostgreSQL operational migration history
- The checked-in Prisma migration lock still declares provider=mssql and its historical SQL is SQL Server syntax. The tenant migration README explicitly says not to run that history against PostgreSQL.
- The separate tenant migration integration workflow runs only the read-only migration-inventory integration test. Backend CI uses Prisma db push to build disposable test schemas; this does not validate a versioned PostgreSQL tenant migration/baseline/upgrade chain.
- A clean PostgreSQL baseline, ordered upgrade chain, drift detection, rollback/forward-recovery policy and exact-head disposable migration tests remain release gates.

### GAP-0004 P0 — Storage lifecycle and paid promotion remain incomplete
- Current storage descriptor maps managed Free/Trial to shared public schema, managed paid to UUID-derived dedicated schema, and customer-managed local/external DB to dedicated database. Resolver rejects unclassified/non-ready states and validates schema identity.
- Registration has a bounded provisioning lease and seeds tenant operational records before activation. The reviewed code/documentation still does not establish a fully tested shared-public to dedicated-schema data-copy/promotion lifecycle or expired-lease recovery.
- Existing tenants must not be marked ready based on plan alone. Legacy storage classification, actual ownership inventory, copy reconciliation and post-copy verification remain required.

### GAP-0047 / GAP-0048 — Central RLS policy and bootstrap parity
- The final RLS migration and fresh Central bootstrap contain RLS enablement and explicit policies for the 17 Central Prisma models. The static parity test checks model/table/policy presence and selected predicate text.
- The migration deliberately does not FORCE RLS. The deployed app role must therefore be verified not to be superuser, table owner or BYPASSRLS. The CI seed demonstrates a non-owner hrms_app role for tenant_modules only; it is not evidence of deployed production role/catalog state.
- Legacy Settings DB-config routes and direct Prisma access remain a rollout concern; the README explicitly requires migration to approved tenant RLS context or disabling those paths before Central RLS rollout.
- No production or customer Central catalog/role state was inspected.

### GAP-0120 P1 — Central KYC RLS policy differs between bootstrap and upgrade chain
- The KYC tenant-isolation migration creates central_kyc_records_tenant_policy permitting platform admin OR matching app.current_tenant.
- The later RLS completion migration drops central_kyc_records_policy and creates central_kyc_records_platform_admin, but does not drop central_kyc_records_tenant_policy. The fresh bootstrap contains only the platform-admin policy.
- PostgreSQL permissive policies combine with OR. An upgrade path can therefore retain tenant-context access that a fresh bootstrap does not grant. The static parity test checks presence of the platform-only policy but does not assert removal of the stale tenant policy or compare effective pg_policies after both install paths.
- This is a revalidation of GAP-0120, not a new finding. Require disposable fresh-vs-upgrade catalog and CRUD parity tests under a non-owner role before rollout.

### GAP-0124 P1 — Platform-admin identity lookup is not tenant-bound
- Auth middleware queries Central central_user_index by user_id alone with LIMIT 1, under platform-admin RLS context, then uses the returned is_platform_admin flag to bypass ordinary tenant-context matching.
- Central user IDs are operational-database-local; Central index uniqueness is scoped by email + Central tenant, not globally by user_id. The current CI seed has one tenant index row per test user and does not test duplicated/copied user UUIDs across tenants.
- A duplicate user UUID across tenant databases can therefore make the lookup ambiguous and risks binding a normal user to another tenant's platform-admin record. This remains the existing GAP-0124 root cause; no duplicate ID created.

## Positive controls
- Central tenant ID and operational company ID are represented separately in tenantIdentity/tenantResolver helpers; operational company resolver requires req.user.companyId, Central tenant resolver requires authenticated centralTenantId for ordinary users.
- Tenant storage resolver rejects missing/unclassified/non-ready storage, enforces shared public schema and UUID-derived dedicated schema, and validates PostgreSQL-only connection URLs.
- Central RLS helpers set the tenant/platform-admin context and execute the protected query inside the same Prisma transaction. The existing RLS integration test documents the bare SET LOCAL failure mode and concurrent pooled-connection behavior.
- The design explicitly does not rely on operational RLS. Do not add operational RLS as a substitute for completing companyId query/relationship isolation without a revised owner-approved architecture decision.

## CI and test evidence limits
- backend-tests.yml provisions disposable PostgreSQL, generates Prisma clients, uses db push for both test schemas, applies Central RLS migration, seeds Central fixtures and runs npm test with DB URLs configured. The current CI role seed grants hrms_app SELECT on tenant_modules; it is not a full least-privilege grant matrix for all Central tables.
- tenant-migration-integration.yml runs only tenant-migration-inventory.integration.test.js. It does not apply a canonical operational PostgreSQL migration history because none is established.
- central-rls-policy-parity.test.js is static source-text parity; rls-tenant-isolation.test.js is a real DB integration test when its env is supplied. No test was executed by this audit.
- The current workflows do not establish production role ownership/BYPASSRLS, live policy catalog, upgrade-vs-fresh policy semantics, all-module operational company isolation, or actual legacy data migration.

## Execution and disposition
- Static source/schema/migration/CI configuration review only.
- No tests, server boot, HTTP requests, live DB/catalog access, SQL/migration, production/customer data, payment/provider, backup/restore or deployment operations.
- No application source, tests, schema or SQL changed. copyAllowed=false; protected main untouched.
- No new gap ID. Revalidated GAP-0002, GAP-0003, GAP-0004, GAP-0047, GAP-0048, GAP-0120 and GAP-0124. GAP-0030 remains superseded/not a defect under frozen architecture.
- P0 tenant isolation, PostgreSQL baseline and storage promotion remain release blockers. Central RLS cannot be considered production verified.

## Next recommended audit
Review remaining Central and operational tenant migration artifacts as a dependency graph, then build the exact acceptance matrix for fresh install, upgrade, tenant signup, paid promotion, identity selection, and two-company isolation. Do not run migrations or connect to production.