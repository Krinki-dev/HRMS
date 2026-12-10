# Cycle 01 — Source Audit Phase 41: Current-source reconciliation and decision conformance

**Date:** 2026-11-30 (Asia/Kolkata)  
**Repository:** `Krinki-dev/HRMS`  
**Branch:** `architecture/postgres-tenant-isolation`  
**Audited source head:** `30e5451ac1344337e2698b455aa9bed2761fd93c`  
**Branch comparison:** 1,275 commits ahead of `main`, 0 behind; common base `cd400a602eb255029c1daeeae1d35f0c7b7ee948`.  
**Disposition:** Source audit and documentation only. No application code, database, migration, infrastructure, payment, customer data or deployment was changed.

## 1. Exact-head verification

At source head `30e5451ac1344337e2698b455aa9bed2761fd93c`:

- Backend Tests — run `46328159791`, #1248: **success**.
- Tenant Migration PostgreSQL Integration — run `46328159792`, #596: **success**.
- No Frontend Build result is claimed for this docs-only head; no frontend source changed in the audited documentation commits.
- These CI runs do not prove production database state, Railway runtime configuration, real provider behavior, browser E2E, backup restore or production readiness.

The connected Railway account exposes one workspace, `syntern-code's Projects`, with zero accessible projects. The HRMS Railway project/service could not be inspected. This is an access-scope limitation, not proof that no deployment exists.

## 2. Corrections to stale architecture statements

The following earlier master-audit statements are superseded by the current source at the audited head.

### 2.1 Tenant storage resolver is now integrated into request routing

Evidence:
- `backend/shared/middleware/tenant.js` imports `resolveTenantStorageTarget` and its `resolveTenantDB()` uses that resolver before constructing the tenant Prisma client.
- Production tenant lookup retrieves `storage_tier` and `storage_status`; resolved tenant context carries those fields.
- The resolver fails closed for legacy/unclassified or non-ready records.
- `backend/modules/platform/platform.service.js` uses `buildStorageDescriptor`, `buildLocalPostgresUrl` and `resolveTenantStorageTarget` during signup.
- Signup records the Central tenant as `provisioning` with a 30-minute lease, seeds the operational company/role/admin in a transaction, then marks storage ready and activates the Central index only when the same lease remains valid.
- `backend/shared/utils/tenantStorageResolver.js` supports `cloud`, `external_cloud` and `local` PostgreSQL URL resolution. Customer-managed connection signup remains disabled unless `CUSTOMER_DATABASE_CONNECTIONS_ENABLED=true`.

Disposition:
- The older statement that the resolver is not wired into `tenant.js`, that local PostgreSQL URL construction is absent, or that signup still unconditionally clones a subdomain schema is stale.
- This does **not** complete the storage lifecycle. Existing legacy tenants still require evidence-based classification; signup's preflight expects an already initialized HRMS schema; provisioning recovery/reclaim is not implemented; paid Trial/Free-to-dedicated-schema promotion and rollback are not implemented; network egress/SSRF controls are not independently verified.
- Customer-managed DB connections must remain disabled until outbound network controls are independently verified.

### 2.2 Authentication token identity now carries separate tenant and company IDs

Evidence:
- `backend/modules/auth/auth.routes.js` and `backend/modules/auth/auth.service.js` sign token context with `tenantId` from the Central tenant resolution and `companyId` from operational `users.company_id`.
- `backend/shared/middleware/auth.js` exposes distinct `req.user.tenantId` and `req.user.companyId`.
- Login/OTP/forgot-password paths use `resolveCompanyForEmail(activeDb, tenantId, email, requestedCompanyId)` and validate the selected operational company.

Disposition:
- The older master-audit claim that the current access token simply assigns `tenantId: user.company_id` is stale and is superseded by the current source.
- GAP-0068 remains open: `central_user_index` is still a one-userId-per-email-per-Central-tenant mapping and cannot fully represent the owner-approved same-login/multiple-operational-company memberships inside one workspace. A dedicated membership model, pending/approved/revoked lifecycle, company-admin approval, company switch and stale-session invalidation are still required. The approved semantics do not authorize DDL or migration by themselves.

### 2.3 Central RLS and operational company isolation are different controls

- Central RLS policies are represented in `backend/db-migrations/20261128_central_rls_policy_completion.sql`, `backend/prisma/central_schema.sql` and `backend/shared/utils/rlsContext.js`, covering the 17 Central Prisma models.
- Exact-head CI success is not proof that the live Central application role is not a table owner, superuser or `BYPASSRLS`; deployed catalog/grant/role evidence remains outstanding.
- Operational HR tables are not being declared protected by Central RLS. Their current isolation relies on storage routing plus explicit company ownership predicates and regression tests. The 82-model query-by-query ownership audit and complete cross-company negative coverage remain open under HRMS-D-004.

## 3. GAP-0077 strengthened — backup schedule cannot match the current schema

**Status: P1 / Open — source-confirmed; scheduler runtime not exercised.**

Evidence:
- `backend/prisma/central.prisma` and generated Central client define `backup_config.schedule` (default `daily`) and `backup_config.schedule_time` (default `02:00`). There is no `backup_time` field in that model.
- `backend/shared/utils/backupService.js::scheduleAll()` reads `config.backup_time` and compares it to current `HH:mm`. For the generated model shape, this value is undefined, so no configured schedule can match.
- The cron expression is `0 * * * *`, so the callback only runs at minute zero. Even if the field name were corrected, schedules such as 02:30 could not run.
- The scheduler also does not honor the model's `schedule` cadence field (daily/weekly/monthly) in the inspected implementation.
- `backend/server.js` starts automation and billing schedulers but does not import or call `backupService.scheduleAll()`.

Conclusion: the checked-in application scheduler is both unactivated by standard startup and internally incompatible with its Prisma configuration. Do not activate it until the schedule contract, time zone, cadence, locking, missed-run behavior, idempotency and health reporting are designed and tested. Deployment-level or infrastructure-managed backups remain Unknown / Not Verified because Railway project access was unavailable.

## 4. GAP-0079 (P1) — pricing code conflicts with owner-approved no-employee-cap policy

**Status: Open — source-confirmed policy mismatch; live catalog values not inspected.**

Owner-approved policy in `34_OWNER_DECISIONS_AND_RECOMMENDATIONS.md`:
- Fixed subscription plans.
- No employee-count ceiling in Free, Trial or paid plans.
- No employee-count overage or automatic plan upgrade based on employee count.
- Differentiate standard plans by modules/features, workflow/admin capability, integrations and support.
- Keep transparent, measurable infrastructure fair-use controls separate from employee limits.
- Quote exceptional infrastructure/service-capacity requirements separately.

Source evidence:
- `backend/modules/platform/plans.service.js` default Free plan has `employee_cap: 200` and `per_employee_excess_paise: 5000`.
- `savePlan()` accepts and persists employee caps and overage prices.
- `calculatePriceFromCatalog()` adds `excessPaise` when employeeCount exceeds `employee_cap`.
- `backend/modules/platform/payment.controller.js` counts operational employees for checkout pricing and passes the count to the calculator.
- `backend/modules/platform/billing.service.js` derives renewal pricing input from Central `tenant.max_employees`, rather than an independently verified current operational employee count. Signup also initializes `max_employees` from legacy plan settings or a high sentinel value when cap is null.
- `tenant_pricing_configs` and the subscription calculator retain legacy employee-cap / per-employee fields.

Impact:
- The current source contract can still impose employee ceilings or overage charges contrary to the approved policy.
- Initial checkout and monthly renewal use different employee-count sources, creating a further risk of inconsistent amounts.
- The current live catalog and customer-specific pricing records were not read. Do not rewrite existing customer prices or historical invoices based only on defaults.

Required remediation:
1. Remove employee-count caps, overage charges and employee-count-driven plan upgrades from new plan validation, checkout and renewal calculations.
2. Audit all consumers of `employee_cap`, `per_employee_excess_paise`, `max_employees` and per-employee pricing before changing compatibility behavior.
3. Preserve historical invoice/order snapshots; do not recalculate already-issued invoices.
4. Define a feature/module/support matrix and separately measurable infrastructure fair-use policy. Exact plan prices and thresholds remain a product-economics decision and must not be invented.
5. Add tests proving any employee count does not change the fixed plan base price or create overage, while module/add-on selection and service-capacity rules still behave as designed.

## 5. Consolidated release blockers carried forward

| Area | Current disposition | Required evidence before release |
|---|---|---|
| GAP-0068 multi-company membership | Open / Blocked on Central membership design + migration baseline | Explicit membership schema, approved/revoked workflow, trusted legacy mapping, company switch and token invalidation tests |
| HRMS-D-004 operational ownership | In Progress | All 82 operational models and child relations traced through services, jobs, reports, exports and WebSockets; cross-company negative tests |
| HRMS-D-005 PostgreSQL baseline | Blocked | Separate Central/Tenant migration histories, canonical tenant baseline, replay, lock, drift and rollback/recovery evidence |
| Trial-to-Paid promotion | Open | Idempotent dedicated-schema provision/copy/verify/switch/rollback workflow; no early entitlement activation |
| GAP-0006 shared-schema backup | Open | Tenant-filtered backup/restore or protected platform backup with tenant-level recovery guarantees |
| GAP-0035 artifact encryption | Open | Authenticated encryption, key custody/rotation and restore verification |
| GAP-0074 OneDrive | Open | Supported app-only Graph resource path or delegated auth; pagination/error/retention tests |
| GAP-0075 Syntern-managed backup | Open / evidence gap | Provider, retention, access, encryption, geographic location and restore evidence |
| GAP-0076 scheduler activation | Open | Dedicated worker/scheduler lifecycle and deployment evidence |
| GAP-0077 scheduler contract | Open | Correct schema fields, cadence/time-zone parser, distributed lock, missed-run and idempotency tests |
| GAP-0078 startup migration | Open | Remove schema mutation from normal startup; explicit approved migration stage with transaction/ledger/failure gating |
| GAP-0071 / GAP-0073 Attendance | Open | Legacy caller inventory, route consolidation and one consistent role/permission policy |
| HRMS-AUTH / HRMS-OPS | Not fully verified | Authenticated E2E, deployed role/grant checks, readiness/monitoring and recovery tests |
| CSV/XLSX across modules | Not implemented end-to-end | Shared secure import/export framework plus per-module schemas and round-trip tests |
| Full module audit | Incomplete | Tracker currently keeps module dimensions Not Assessed pending full UI/API/DB/SEC/IO/TEST/INT/E2E/OPS evidence |

## 6. Scope boundary and next phase

This is a bounded source reconciliation, not the final full-project audit. The module tracker still contains Not Assessed dimensions; a passing backend and tenant-migration CI run does not close that audit.

Next: execute the Phase 41 plan to complete module-by-module source tracing and turn the verified gaps into a dependency-ordered, independently reviewed implementation plan. Do not begin production migration, deployment, customer DB connectivity, live payment, deletion or data movement. `main` remains untouched.


## 4A. GAP-0080 (P1) — Trial activation does not automatically grant all product features

**Status: Open — source-confirmed mismatch with owner-approved Trial policy; runtime entitlement behavior not exercised.**

Owner-approved direction: a 90-day Trial has all product features enabled, without feature restrictions; Trial remains in shared `public`.

Evidence:
- `backend/modules/platform/subscriptionEntitlements.js::buildTrialPlanEntitlements()` derives Trial modules from the selected plan's `included_modules` plus only the `selectedAddons` supplied by the client. It does not construct an all-product-feature entitlement set.
- `backend/modules/platform/subscription.controller.js::activateTrial()` calls that helper and upserts only the returned module list; it disables other tenant module rows.
- `frontend/src/pages/onboarding/PlanSelectionStep.jsx` initializes `selectedAddons` to an empty array and lets the user opt into add-ons. The Trial action sends that selection.
- The current Pro catalog includes a defined set of modules and lists other modules as add-ons; Trial access is therefore tied to plan/add-on selection rather than automatically granting all product modules.

Impact: a newly registered Trial customer can be restricted to selected plan modules, contrary to the approved full-feature Trial requirement. This is a product entitlement mismatch, not evidence of unauthorized access.

Required remediation:
1. Define a server-owned Trial entitlement policy that enables all launch-supported HRMS product modules/features without trusting client-selected add-ons.
2. Keep service fair-use, abuse prevention, security and infrastructure limits separate from feature gating and employee limits.
3. Ensure Trial expiration transitions to Free entitlements without deleting data; preserve shared-public storage.
4. Add tests proving every supported module is enabled during Trial, unsupported/hidden/deprecated modules remain explicitly classified, and expiry changes entitlements without data loss.
