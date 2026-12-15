# PostgreSQL Tenant Isolation — Implementation Progress

**Branch:** `architecture/postgres-tenant-isolation`  
**Updated:** 2026-11-27

## Implemented in source (runtime validation pending)

### 1. Fail-closed permanent deletion guard
- Physical deletion is now disabled entirely until a verified restore drill and tenant-ownership audit are enforced. A successful upload/backup alone cannot authorize data destruction.
- Permanent deletion now requires storage status `ready` and tier `dedicated_schema`.
- Shared schemas are explicitly blocked from schema-drop deletion.
- Legacy/unclassified, pending, provisioning, failed, and malformed storage metadata are blocked.
- Dedicated schema name must match `tenant_<tenant UUID without hyphens>`.
- Dedicated-database deletion is blocked until a separate database-level deletion workflow exists.
- The old `public` schema drop/recreate fallback is no longer reachable through the permanent-deletion path.
- Added pure unit tests for the guard.

### 2. PostgreSQL backup fail-closed behavior
- Removed the JSON note masquerading as a successful SQL backup.
- PostgreSQL dump runs with argument-safe process spawning rather than an interpolated shell pipeline.
- Dump output is gzip-compressed in Node streams.
- Nonzero `pg_dump` exit, missing executable, empty output, or invalid gzip header fails the backup.
- Optional URL `schema` parameter scopes the dump to that schema.
- Non-PostgreSQL backup types are rejected under the approved PostgreSQL-only architecture.

**Validation limitation:** gzip header and nonempty size are basic artifact checks, not a restore test. Permanent deletion still needs a restore-validation gate before production use.

### 3. Payment mock bypass
- A request-supplied `mock` value now receives an authorization error.
- Payment verification no longer skips gateway verification based on client input.
- Invoice payment references no longer synthesize a mock payment ID.
- Razorpay verification now requires order/payment/signature values and a configured server secret.
- PhonePe and JioPay require transaction IDs and their server-side verification credentials.
- Unsupported payment methods are rejected.

**Remaining payment work:** server-created order/payment records, amount/currency/tenant/plan binding, webhook idempotency, and atomic activation remain to be implemented.

### 4. CI
- Added a GitHub Actions workflow to install backend dependencies, explicitly generate both Prisma clients, and run `npm test` on the working branch and relevant pull requests.
- GitHub Actions backend test runs #19 and #20 completed successfully, including dependency installation, generation of both Prisma clients, and `npm test`.

### 5. Registration activation gate (partial)
- New tenant rows are inserted inactive.
- Cloud/external-cloud registration must complete schema cloning and admin seeding before the tenant is activated and marked setup-complete.
- Missing database target, clone failure, or seed failure leaves the tenant inactive and returns a provisioning error.
- Legacy schema naming remains temporarily in this path until the central lifecycle migration and tenant classification are ready; this is not yet the final shared-versus-dedicated allocator.

### 6. Stage 2: storage isolation and migration alignment
- Fixed the central schema's PostgreSQL `DO $ ... END $;` block.
- Aligned read-only inventory checks with `storage_error_code`, the lifecycle column in both Prisma and SQL.
- Classified dedicated-schema routing now requires a UUID-derived schema name, not just a syntactically valid name.
- Tenant-specific backup is restricted to ready, UUID-owned dedicated schemas; shared and legacy tenants fail closed until a separate audited backup implementation exists.
- Permanent deletion now fails with `RESTORE_VERIFICATION_REQUIRED` before attempting a backup or schema drop. This intentional stop remains until an independently verified restore-and-approval workflow is implemented.
- Added tests for backup targeting and schema ownership.
- GitHub Actions has reported successful runs on earlier branch commits; newest commits require their own completed run.

## Not yet implemented / not approved for production
- Full registration provisioning state machine, retry/compensation, and UUID-based schema allocation.
- Storage lifecycle migration alignment and application.
- Tenant resolver integration into request middleware.
- Existing-tenant classification and schema collision remediation.
- Restore-validation workflow and deletion approval gate (permanent deletion currently intentionally disabled).
- Payment idempotency and server-side order validation.
- Full PostgreSQL integration and tenant-isolation end-to-end tests.

## Safety
No database migration, live schema change, customer-data deletion, backup execution, or payment transaction was performed as part of these commits. GitHub source writes do not constitute runtime validation.


## 2026-11-24 follow-on corrections
- Corrected the read-only inventory to check the exact lifecycle columns defined by the migration: `storage_verified_at` and `storage_error_code`.
- Removed the now-unused Prisma client import from the deletion service after disabling physical deletion.
- Added explicit Prisma client generation to CI because dependency installation uses `--ignore-scripts`.
- Confirmed the storage resolver remains intentionally unwired to tenant request routing. Existing tenant rows are still unclassified in the live central database, and the live lifecycle migration has not been applied.
- Confirmed the current schema-cloning helper is incomplete for production-grade cloning: it does not fully reproduce foreign keys, triggers, views, functions, policies, and other schema objects. It must be replaced or formally constrained before it can be trusted to mark a tenant provisioned.


## Verified CI result
- Workflow: **Backend Tests**
- Runs: **#19 and #20**
- Result: **success**
- Successful steps: checkout, Node.js setup, `npm ci --ignore-scripts`, generation of tenant and central Prisma clients, and `npm test`.
- This validates the source state at commits `32cd598` and `669e939`. Documentation-only follow-up is newer; it does not change executable code.


## Razorpay verification hardening — 2026-11-24
- Removed the development mock-order response from invoice order creation; a real gateway order is required.
- Rejects client-supplied mock verification requests.
- Requires a configured Razorpay secret and non-empty order/payment/signature values.
- Verifies the HMAC signature using constant-time comparison.
- Fetches the order and payment directly from Razorpay and checks invoice receipt, amount, currency, order linkage, and captured payment status before marking an invoice paid.
- Added unit tests for signature validation and invoice/payment matching.
- This does not yet complete the billing workflow: server-side order persistence, webhook idempotency, atomic invoice state transitions, and equivalent verified flows for PhonePe/JioPay remain outstanding.
- GitHub Actions validation for these newest commits is pending; no live payment was attempted.


## Razorpay order ledger and retry/idempotency hardening — 2026-11-24
- Added a central `payment_orders` model and a pending SQL migration to persist the tenant, invoice, gateway order ID, amount, currency, payment ID, and lifecycle status.
- Razorpay order creation now validates the gateway response against the invoice before recording it.
- Retries reuse an existing pending Razorpay order for the same invoice instead of creating another order.
- Added a database partial unique index to enforce at most one open Razorpay order per invoice.
- Verification now requires a matching persisted order belonging to the same tenant and invoice.
- Invoice payment and order capture are recorded in one RLS-scoped database transaction; invoice update is conditional so concurrent verification cannot mark the same invoice paid twice.
- Migration is committed but **not applied**. Central Prisma client generation and backend CI must pass before runtime rollout.
- Remaining: webhook idempotency and reconciliation, explicit order expiry/failure handling, provider-neutral ledger use for PhonePe/JioPay, subscription activation tied to verified invoice state, and integration tests against PostgreSQL.


## Platform admin and onboarding follow-through — 2026-11-24
- Fixed the plan catalog persistence helper to write through the configured central Prisma client; plan, module-pricing, discount, and promo writes previously referenced an undefined database variable.
- Made plan and promo read-modify-write operations fail closed when the central settings read fails, preventing a transient database error from silently replacing saved catalog data with defaults.
- Kept public plan reads resilient with the documented default catalog fallback.
- Connected the landing-page hero subheading to the saved Marketing setting.
- Corrected the Marketing pricing preview to read the actual platform catalog fields (paise, employee cap, active popularity and badge) instead of obsolete display-only fields; directed price changes to Pricing & Plans.
- Reconfirmed that the dedicated plans router is mounted before the platform admin router and provides the plan CRUD, module pricing, discounts and promo endpoints used by PricingManager.
- GitHub Actions **Backend Tests** and **Frontend Build** both completed successfully for branch head `ed90236b58b1d43b4fa5cff6410e336f859a3b57`.
- These CI checks do not validate database migrations, live Razorpay transactions, document storage/ClamAV infrastructure, or browser-level end-to-end flows. Migrations and deployment remain pending a supervised staging run.

- Completed the Marketing menu's previously static CTA panel: platform admins can now edit the bottom landing-page headline, supporting copy and three internal navigation actions; public output is allowlisted, length-limited and rejects protocol-relative/external destinations.
- The public landing page now renders the configured bottom CTA content rather than hardcoded button labels and destinations.
- CI for the CTA changes is running on the current branch head; final result will be recorded after completion.

- Added server-side plan-catalog validation for names/slugs, duplicate slugs, paise amounts, employee caps, trial length, sort order and supported module assignments; invalid configurations are rejected before they can affect checkout.
- Promo creation now validates code format, promo type, positive flat values, percentage range, expiry date and description length.
- Plan removal is now a safe deactivation rather than a destructive catalog delete; the free baseline plan is protected and inactive plans remain available for historical references.
- Pricing Manager now labels the action as Deactivate/Inactive and explains the effect to the administrator.


## Plan pricing hardening — 2026-11-24 (continued session)

- Refactored price calculation into a deterministic catalog-based helper so pricing rules can be tested without a live database.
- Checkout calculation now rejects inactive plans, unsupported billing terms, invalid employee counts, duplicate add-ons, add-ons already included in the selected plan, and modules not offered by that plan.
- Added defensive validation for configured module prices and discount percentages; flat promo deductions are capped at the remaining discounted amount so totals cannot become negative.
- Corrected custom-quote handling: only a null/undefined base price is a custom quote; the zero-price Free plan calculates to zero instead of being misclassified as a custom quote.
- Public calculate endpoint now returns invalid selection/configuration errors as HTTP 400 validation responses instead of generic HTTP 500 responses.
- Added `backend/test/plan-pricing.test.js` covering normal price calculation, discounts/promos, free/custom plans, inactive plans, add-on eligibility, invalid input and malformed catalog data.
- Commits: `eb382e8` (calculator hardening), `ddcadae` (API validation responses), `9a95c61` (pricing tests), `c0e5e03` (duplicate validation cleanup).
- Backend CI was green for the calculator and route commits; the new test commit's workflow was still running at the time this note was written. Recheck CI against the latest branch head before treating this work as verified.
- No database, migration, live payment, or staging operation was performed.


- Follow-up UI audit found the onboarding selector treated a zero-price Free plan as Custom because it used a truthiness check. Updated `PlanSelectionStep.jsx` to distinguish null custom pricing from a legitimate zero price, so Free is selectable and its price calculator can return zero.
- Switching between plans now clears add-ons and promo state from the previous plan, preventing stale add-ons from being submitted against a different plan.
- Frontend Build passed for the first Free-plan UI correction commit `88d9dc8`; the latest add-on-reset UI commit is `743fc8f` and its own workflow was queued at the time of this update.
- Fixed the new pricing test's CI import setup by supplying a syntactically valid dummy `CENTRAL_DATABASE_URL` before importing the service; the pure catalog helper does not connect to the database.
- Backend Tests passed on commit `d9871bd973c3fb641bdb63349a47efbd4346cea5`: 59 tests, 56 passed, 0 failed, 4 skipped (database-dependent RLS checks skipped because no test database URL is configured).


### Latest CI confirmation — 2026-11-24
- Commit `743fc8f877fb6362787c31eb34b3b21430c52d05`: Backend Tests **success**, Frontend Build **success**.
- Backend test summary on `d9871bd973c3fb641bdb63349a47efbd4346cea5`: 59 total, 55 passed, 0 failed, 4 skipped.
- The current branch head includes subsequent documentation commits; their Backend Tests workflow runs were still in progress at the latest check. The most recent code commit's frontend and backend checks are green.
- Branch comparison: 259 commits ahead of `main`, 0 behind. `main` has not been modified.


## 2026-11-24 — Permanent Free-plan activation path

- Added authenticated `POST /api/v1/platform/subscribe/free` (subscription router mount confirmed in `backend/server.js`); the frontend calls the matching `/platform/subscribe/free` path through the configured API base URL.
- Added `subscriptionEntitlements.js` as a pure catalog-to-entitlements mapper. It accepts only an active, zero-price `free` catalog plan with valid included modules and employee pricing limits.
- Added `subscription.controller.js::activateFreePlan`. It resolves the tenant from the authenticated session, transactionally converts only `free` or `trial` onboarding accounts to permanent `free`, clears trial expiry, sets the catalog employee cap, synchronizes included modules, and resets tenant pricing configuration to zero-cost. It refuses to downgrade a tenant with a captured subscription payment. It creates no payment order and no invoice.
- Added the authenticated `/free` route in `subscription.routes.js`.
- Updated `OnboardingWizard.handlePlanNext`: Free selection now calls the server activation endpoint; Custom quote selection no longer silently skips payment and continues onboarding; invalid zero/unknown paid totals are rejected instead of being treated as a free pass.
- Added `backend/test/subscription-entitlements.test.js` covering valid Free-plan mapping, module de-duplication, rejection of paid/custom/inactive plans, missing modules and invalid caps/pricing.
- Commits: controller `9afee6558901eff1033ef57ef6719899976ae46e`; route `0e51eb72c46d23588198b603694edea298cf84f2`; onboarding `c33c1d037095bb393ecff6caa36a590f541df6ac`; pure mapper `82707b80d395176795e3402d3d30fa29ea3f2368`; tests `e34b55e5c524232308dfd8d0a1f0bdc6e05a720d`.
- Live branch compare after these changes: **267 commits ahead, 0 behind** `main`. `main` remains untouched.
- CI evidence is not yet available for these commits: the commit-status endpoint returned no status entries and the workflow-run lookup returned no runs. The branch has push-triggered Backend Tests and Frontend Build workflows; re-check Actions before claiming a pass. No local repository test run is claimed.
- No database migration, DB connection, staging deployment, real payment or production change was performed.

### Newly confirmed follow-up risks
1. Registration currently creates tenants as `trial` and provisions an initial hardcoded module list. The new Free activation path converts this registration trial to permanent Free and syncs the current Free catalog modules. However, the separate “Start free trial instead” button still calls the existing trial endpoint, which rejects a tenant already placed on trial during registration. Inspect and correct the trial-selection contract without changing the agreed registration trial duration.
2. Subscription checkout persists `breakdown.promo_deduction_paise` into `tenant_pricing_configs.offer_flat_paise`, and the monthly invoice calculator applies that field again. The promo's validity expiry is not copied into the pricing config. Trace the full billing schedule and fix the one-time-vs-recurring promo semantics; also verify prepaid 6/12/24-month subscriptions are not invoiced again before their paid-through date.
3. Custom quote now remains on the plan step with a clear message, but a proper quote-request/contact workflow still needs to be wired.

### Immediate next actions
1. Audit and repair the trial-selection path, considering that registration already starts a trial; preserve existing 90-day cloud / 14-day self-hosted registration trial policy unless a frozen decision explicitly supersedes it.
2. Correct promo discount persistence and monthly invoice eligibility so a checkout discount is not unintentionally repeated and prepaid terms are not billed again prematurely. Add deterministic regression tests.
3. Verify the new Free activation endpoint with focused tests/mocks or integration coverage; check Backend Tests and Frontend Build on the exact latest branch head.
4. Continue Marketing persistence/rendering and Document Review contract audits.
5. Keep migrations, DB access, staging, live payments and production changes on hold until the user confirms readiness.


## 2026-11-24 — Trial selection and promo renewal hardening

- Repaired the existing registration-trial selection path. Registration already creates a trial (90 days for managed cloud, 14 days for self-hosted); the old `activateTrial` handler then rejected the user's trial selection as a duplicate activation.
- `subscription.controller.js::activateTrial` now applies the selected catalog plan's trial-eligible included modules and selected allowed add-ons to the already-active registration trial. It preserves the original trial expiry (does not restart or extend the trial), updates the employee cap/pricing config, and refuses to alter an account with a captured subscription payment.
- `subscriptionEntitlements.js` now validates trial plan eligibility, custom-plan exclusion, add-on membership, duplicates, module names and pricing limits. Added tests for trial entitlement mapping and invalid/custom/duplicate selections.
- Fixed one-time checkout promo persistence: paid subscription verification now stores the promo deduction only in the paid invoice snapshot and writes `offer_flat_paise = 0` / `offer_expiry_date = null` to the recurring tenant pricing configuration. The legacy `saveSelectionToTenantConfig` helper also no longer copies checkout promo deductions into recurring configuration.
- `subscriptionCalculator.js` now stops applying a flat offer after its configured expiry; malformed expiry dates fail closed (no discount). A missing expiry still means an intentionally non-expiring admin-configured offer.
- Added `backend/test/subscription-calculator.test.js` for expired, future, missing and invalid offer-expiry behavior.
- Commits: trial handler `2f2634cf6f5d8ba12ad47c563d2b1a7a9f743877`; trial helper `08f37c1971354d6a137335eb23bf98b09e4f3a52`; trial tests `200d4cc683d91074fead53c3c0288f721dbf0616`; custom trial guard `cd45bada1e23f268dc38a28749922f709689ea5b`; duplicate/custom tests `e3eb6aef00b280aac6aa381ec5a2d58190a7a492`; checkout promo fix `8df47f61fce7b3c224f9589f6e3c827d8a2f28f8`; legacy helper fix `5d42dea50455d1f124d91f310e3be37a2bdc8cc4`; calculator expiry fix `6fe7df91e255db82f091cb8137642c3f8a7a2b18`; calculator tests `90503da0b85e57c8b926b3c21fb54d148a72aa35`; trial module normalization `d05d6e05604c30c415a5bd1bad534efbf7251235`.
- Live branch compare at this checkpoint: **281 commits ahead, 0 behind** `main`; `main` remains untouched.
- CI verification is still pending. The commit combined-status endpoint returned no status entries and the workflow-run lookup returned no runs for the relevant commits. Do not claim Backend Tests or Frontend Build passed until GitHub Actions shows completed successful runs for the relevant head.
- No local repository test run, database connection, migration, staging deployment, live payment or production change is claimed/performed.

### Remaining billing audit (do not assume fixed)
- The monthly billing job currently selects active paid tenants without checking whether `plan_expires_at` is still in the future. Because subscription checkout charges the selected 1/6/12/24-month term upfront, this may create a second invoice before the paid-through date. The invoice period/renewal schedule also needs review for mid-month expiries and manual renewal timing.
- `discount_bundle_pct` and `discount_tenure_pct` are persisted after checkout and consumed by the monthly calculator. Determine which discounts are intended to recur versus apply only to the prepaid term before changing their persistence.
- Verify the subscription expiry/access enforcement path, manual invoice payment flow and renewal state transition together; do not patch billing cron in isolation.

### Immediate next actions
1. Trace the full prepaid subscription lifecycle: order snapshot, paid invoice, `plan_expires_at`, monthly invoice generation, manual invoice payment, and renewal activation. Prevent invoices before the paid-through date and avoid over/under-billing partial periods.
2. Decide and implement whether bundle/tenure discounts recur on future manual renewals; preserve the paid invoice's exact snapshot.
3. Check GitHub Actions for the exact latest branch head (Backend Tests and Frontend Build); resolve failures before continuing.
4. Add focused tests for prepaid-term invoice eligibility and renewal-period boundaries.
5. Continue Marketing persistence/rendering and Document Review contract audits after billing correctness.
6. Keep DB migrations, staging, live payments and production changes on hold until the user confirms readiness.


## 2026-11-24 — Billing lifecycle review (renewal path still open)

- Traced the current invoice renewal path beyond the calculator. `billing.service.js` runs only on the first day of each month and creates a calendar-month invoice for every active paid tenant; it currently does not filter by `plan_expires_at`.
- Subscription checkout charges the selected 1/6/12/24-month term upfront and writes that term's expiry to `tenants.plan_expires_at`. The current monthly invoice query can therefore generate another invoice before a prepaid term ends.
- The authenticated invoice-payment verification path marks the invoice paid and the payment ledger captured, but the inspected handler does not extend `tenants.plan_expires_at`. The renewal lifecycle is therefore incomplete, not just an early-invoice filter issue.
- The invoice period is currently the previous calendar month, not a tenant-specific period anchored to the paid-through date. Mid-month expiry, renewal periods and proration are not correctly represented by the current monthly cron.
- **No partial billing-cron or renewal-expiry patch was made.** A simple `plan_expires_at` filter would avoid some duplicate invoices but would still leave mid-month renewal timing and paid-invoice expiry extension broken. Fix the lifecycle as one coherent change with tests.
- The current manual-renewal policy remains in force. No automatic recurring charges or live payments were enabled.

### Exact next implementation
1. Define a deterministic renewal-period rule anchored to the existing `plan_expires_at` paid-through timestamp. Confirm how legacy tenants with a null expiry should be treated.
2. Make invoice generation idempotent per tenant + renewal period (not merely one invoice per calendar month). Do not generate a renewal invoice before the paid-through timestamp.
3. On verified payment of a renewal invoice, atomically mark the invoice/payment order paid and extend `plan_expires_at` from the later of the existing expiry or the renewal period end. Do not alter the already-paid initial subscription invoice flow.
4. Define the access/grace behavior for expired subscriptions and overdue renewal invoices. Inspect the existing tenant/plan middleware before adding enforcement.
5. Add pure date-boundary tests and mocked/integration tests for early invoice suppression, mid-month expiry, duplicate cron execution, successful renewal extension and failed payment.
6. Re-check Backend Tests and Frontend Build for the exact latest branch head. Current connector status lookups returned no status entries/runs; no CI pass is claimed.

No DB connection, migration, staging, deployment, live payment or production change was performed. `main` remains untouched.


## 2026-11-25 — Prepaid manual renewal lifecycle implementation

- Added pure renewal helpers in `backend/modules/platform/billingRenewal.js`: month-end-safe calendar-month extension, renewal eligibility, stable invoice number and safe max-expiry selection.
- Replaced the previous-calendar-month invoice generator with a daily-eligible prepaid renewal generator. It selects only active paid tenants whose non-null `plan_expires_at` is at or before the current time; it skips legacy null-expiry tenants rather than guessing. Renewal invoice periods start at the paid-through timestamp and end one month later (inclusive date range). Invoice numbers are deterministic per tenant + renewal start date, and duplicate daily cron runs are protected by `skipDuplicates`.
- Changed the billing cron from first-of-month to daily renewal generation; overdue checks remain daily. Renewal is manual only; no recurring gateway charge is attempted.
- Invoice verification now extends the tenant paid-through date only for an invoice with `breakdown.billingType = manual_subscription_renewal`, using the later of the current expiry and the immutable invoice expiry snapshot. Initial subscription activation invoices are not affected.
- A paid renewal can clear an automatic unpaid-invoice suspension, but does not clear a manual/admin suspension.
- Suspended tenants can reach only authenticated subscription invoice recovery endpoints; HRMS data endpoints remain blocked.
- Added six pure tests for before-expiry suppression, null legacy expiry, mid-month boundaries, month-end/leap-year handling, deterministic invoice identity and extension from the later expiry.
- Commits: `d291fceccdb091e88df4ee26a430a64fadc9a7be`, `17bedcb7f1533604318144ed5d343c786b21bcb7`, `8982a36450b882ff2c48b683e8ee377e8c7ac402`, `ebb548706bd4168a2c2cd5cce634e62e7eb6b3b6`, `6fc1dd6cd78ba7067622b80d40f46e197b20a3a6`, `e12e05bf899700f48927f098fa47b0cd5ef4aa6e`.

### Verification status
- Not run: local `node --test`, Prisma validation/generation, PostgreSQL integration tests, Razorpay sandbox, browser E2E, migrations, staging, or production deployment.
- Latest queried combined CI status had no entries; workflow-run lookup exposed only PR-triggered runs and returned none. CI is therefore unverified, not passed.
- Current branch comparison: 291 commits ahead / 0 behind `main`; `main` remains untouched.
- Remaining billing checks: webhook raw-body signature and common ledger transition, subscription order/renewal replay, stale order reconciliation, tax invoice arithmetic, and suspended recovery integration tests.
- Legacy paid tenants with null `plan_expires_at` need manual inventory/reconciliation; no automatic expiry is inferred.

### Next priority — move to core HRMS modules after billing verification
1. Finish source + CI verification of renewal, webhook, payment ledger and subscription expiry behavior.
2. Verify tenant storage lifecycle/resolver, registration provisioning, RLS, onboarding persistence and role/permission boundaries.
3. Audit Employees first, then Attendance/Shift, Leave, Payroll and Compliance as one connected operational workflow. Do not assume route presence means module completeness; verify frontend actions, backend validation, DB schema, tenant isolation, approval states and tests.
4. Then proceed through Recruitment, Performance, Training, Assets, Expenses, Reports and Notifications/Automation.
5. Staging DB migrations, backup/restore drill, provider sandbox and production release remain gated on user access/approval.


## 2026-11-25 — HRMS module entitlement enforcement

- Source audit found `checkModuleEnabled()` in `backend/shared/middleware/permission.js` was a no-op and was not mounted on the main module routers. This meant a tenant's server-side `tenant_modules` entitlement list was not consistently enforced at the API boundary, even though plan selection persisted module entitlements.
- Implemented exact, case-insensitive server-resolved module entitlement checking. Missing entitlement metadata fails closed with 403. Only a platform-level operator (`req.user.is_platform_admin === true`) bypasses the tenant plan check; company Admin/HR roles do not.
- Mounted module entitlement checks on Employees, Attendance, Leave, Payroll, Compliance, Recruitment, Performance, Training, Assets, Expenses and Reports routers.
- Added `backend/test/module-entitlements.test.js` for exact matching, case normalization, denied tenant access, missing metadata and platform-admin bypass.
- Commits: permission middleware `12880a58ec59f8158851566de2a47b3adeb811d9`; Employees `2a00217e75f148efc8d7ea5e2d1e7885aa513d2d`; Attendance `3e90f6fed52a35bfa68996f7c66f6f2d042dbbd4`; Leave `fe26e14c73c5a42bb3e7838656a7833136b846a0`; Payroll `7f6e9a784673a0f727ef7d6fbaa37fcf6c0608c0`; Compliance `b4522fc0c47bd7741888e38562a25d558295c4fc`; Recruitment `a0e308dda57bb6aed85ebe3b756e27a79854900b`; Performance `0ba2f2d1f906ffc0d13e23b3a7b78752e82c010e`; Training `9a0e467daa324dc3a6a98b79dad5216b66524771`; Assets `aa2a11a2419ef1257fd8b70261cc294612c9b4f4`; Expenses `a208e506248850c83e14f4c905c5341aa8dcb2e8`; Reports `0310b94e23dd2b11294afb789004112fd7eea747`; tests `6f27e355834e3ebd6af2deb0e6369d08ef58e127`.
- This is a first API-boundary enforcement slice, not a complete module security audit. Check all remaining module routers (automation, notifications, settings, roles, documents and future endpoints), confirm platform-admin behavior, and run regression tests to ensure every registered module's name matches the catalog and persisted entitlement values.
- Attendance self-service and Leave self-service routes still require a dedicated route-by-route authorization audit; module gating alone does not replace user/manager ownership checks or action permissions.

### Module source-audit observations
- Employees, Attendance, Leave, Payroll and Compliance already have backend routes/controllers/services; they are not greenfield modules.
- Payroll has an integration test for payroll calculations, lifecycle guards and company scoping. Compliance has a PostgreSQL integration test for cross-company data-leak regression. Both require configured test PostgreSQL and may skip in ordinary CI.
- Frontend module completeness and browser workflows have not yet been verified. The old module blueprint's June 2026 "Live" labels are historical, not current production certification.
- Next module work should audit Employees first, then Attendance/Shift, Leave, Payroll and Compliance as one connected flow. Prioritize security and persistence gaps over new feature breadth.


## 2026-11-25 — Product requirement captured: dual CSV + relational Excel import/export

- User confirmed all HRMS modules must offer standard CSV import/export plus advanced multi-sheet relational Excel (.xlsx) import/export as a second option.
- Workbook example for Employees includes separate related tabs for basic details, contact, family, education, employment/lifecycle and permission-gated sensitive data/reference sheets. Stable keys link parent and child sheets.
- Require sample template downloads, schema-driven validation, preview-before-commit, sheet/row error reporting, downloadable error workbook, explicit create/update/upsert semantics, transaction-safe import, tenant-scoped references, audit summary, permission-gated exports and round-trip tests.
- Preserve standard CSV; use separate files or ZIP bundle for relational CSV datasets. XLSX must preserve formats/dropdowns/frozen panes/filters/instructions, avoid macros/external links, and never trust formulas as imported data.
- This is a frozen cross-module requirement. Build reusable engine during Employees, then apply to Attendance, Leave, Payroll, Compliance and all other applicable modules. Detailed acceptance criteria: `HRMS_Blueprint/32_PRODUCTION_READINESS_AND_MODULE_EXECUTION_PLAN.md`.


## 2026-11-25 — Employees relational workbook foundation (source implementation started)

- Audited the existing Employees import/export surface. It currently has a flat CSV template/export and a browser-side CSV parser; its bulk-import endpoint commits directly rather than exposing a server-side preview/confirm job. This is not yet compliant with the frozen preview-first workflow.
- Confirmed the database has relational employee tables for addresses, family, education, previous employment, bank accounts and documents. Employee Code is unique per company; child records use immutable UUIDs and employee foreign keys.
- Added `backend/modules/employees/employee-workbook.schema.js` as the initial module schema contract: Employees, Addresses, Family, Education and PreviousEmployment sheets, joined by Employee Code; child records can carry immutable record UUIDs for updates.
- Sensitive bank details, Aadhaar/PAN and document binaries/references are excluded from the default workbook schema. They require separately authorised workflows.
- Added reusable `backend/shared/import-export/workbookSchema.js` validation primitives for module sheet metadata, explicit create-only/update-only/upsert modes, typed fields, duplicate keys, parent-child references and formula/non-primitive rejection. Native Excel date values are accepted.
- Added `backend/test/employee-workbook-schema.test.js` for relationship contracts, required stable keys, missing parent references, duplicates, enums, date/formula handling and conflict modes.
- Commits: schema `2aab011e6f74fce7298e2e50906256321b275021`; generic validator `73f767d6d5589db940612a3831d670567b1009c0` (subsequently hardened in `a98814e164a2640a47712014eb2b3ce48f4ad934`, `f0b77a9bb3598ea962896bfad016f424210edf98`, `02989f8dd57b66c069bc73adba344b6a461989e5`); tests `466b7a8a41c45078d48ad4cff7b92fabb65a7333` and `def7e4880b3fe4fca6fd0f84abcb28e3c4855c01`.
- Not yet implemented: XLSX file generation/parsing, CSV relational bundle, template downloads, import preview/job persistence, DB conflict detection, transaction-safe commit, error workbook, audit mapping, UI integration, export permission checks and round-trip tests. No tests have been executed yet.


## 2026-11-25 — Employees workbook and sensitive-access implementation

- Added relational Employees workbook schema metadata and reusable validator. Current sheets: Employees, ContactDetails, Addresses, Family, Education and PreviousEmployment. Parent/child relationships use Employee Code; child record UUIDs may be supplied for authorised update/upsert flows.
- Default schema excludes bank details, Aadhaar/PAN and private document content. A strict sensitive permission middleware was added because ordinary built-in Admin/HR Admin role bypasses are unsuitable for field-level sensitive access. Identity unmask and bank account read endpoints now require explicit `employees.view_sensitive` or platform-level access.
- Backend CI passed at `20ef9b709291eab9a80e33c785b8211e9fb8b06b`: 87 tests, 83 passed, 0 failed, 4 skipped. Four tests are skipped by the current test suite; PostgreSQL integration, browser E2E and staging remain unverified.
- Current CSV import is still unsafe relative to the frozen requirement: client-side preview is not authoritative, the import button commits immediately, server validation is minimal, each row is written separately, and unknown lookup names silently map to null. Do not call the import/export feature complete.
- Next: implement server-side preview and commit with persisted import jobs and transactional parent/child writes; choose an XLSX dependency only after checking current advisories and regenerating package-lock; preserve CSV compatibility; add workbook templates, error workbook and UI actions.


## 2026-11-25 — Employees workbook validation and import security follow-up

- Expanded the Employees workbook contract with a separate ContactDetails worksheet and removed duplicated contact/address columns from the Employees sheet so each value has one authoritative location.
- Generic workbook validation now resolves schema-declared references (including Manager Employee Code) against referenced worksheets, validates child-to-parent links, enforces create-only/update-only child-record ID rules, rejects unknown sheets, duplicate keys and formula/non-primitive cells, and checks strict YYYY-MM-DD calendar dates.
- Added conditional sensitive-field import authorization. Ordinary employee CSV imports remain available under the normal employee-create permission; populated Aadhaar/PAN/UAN/ESI and disability fields require explicit employees.edit_sensitive. The default CSV template no longer advertises identity or disability fields. Existing CSV export does not include those fields.
- CI revealed a pre-existing billing renewal period-end expectation/implementation mismatch. Corrected invoice period_end to the inclusive prior calendar day and aligned its regression test. A backend Actions run for commit 3388326dc14305f58487e26b578f2e613896bddb passed (including install, Prisma generation and backend tests); later commits added more workbook validation/security changes and their latest CI run is still pending at this checkpoint.
- Several intermediate CI runs failed because of test/validator changes during this session; the formula-cell and strict-date validator fixes are now committed in 9d93d7394e397c4f0b142d86a7daef0cd99267ba. Do not treat the latest code as fully green until its Actions run completes.
- Still outstanding: XLSX read/write and formatted template generation, server-side CSV/XLSX preview and confirmation APIs, database conflict checks, transaction-safe parent/child persistence, error workbook, UI integration, relational CSV ZIP export and end-to-end round-trip tests. No XLSX package has yet been added to the backend dependency lockfile.


## Session update — 2026-11-25

- Revalidated exact prior HEAD `a00e885a7b35a531a1df788821ba5b0518e71f9c` Backend Tests: 89 passed, 1 failed, 4 skipped out of 94.
- The single failure was stale test-only expectation `shared_tenants`; the approved shared schema is `public`. Updated test title and both schema assertions.
- Test-only commit: `62d56b43dec7d51f38863d10661fa1ca4428577d`. CI for this new commit remains unverified at the time of this update.
- No runtime behavior, migrations, live DB, payment, deployment, or tenant data was changed.
- P0 audit still open: distinct `tenantId` / `companyId` token context, fail-closed resolver integration, Free/Trial signup to `public`, Paid provisioning, public RLS, PostgreSQL tenant migration baseline, and legacy routing removal after classification.


## Chat preservation audit — 2026-11-25

- Re-reviewed the durable handoff, master architecture audit (33), owner decision register (34), implementation progress (28), and critical go-live findings (27) against the available prior-chat context.
- No additional explicit user decision or project instruction was found in the available prior-chat context that is absent from the repository handoff. Confirmed constraints retained: PostgreSQL only; Free/Trial in operational public; Paid tenants in UUID-derived schemas; client-hosted/offline PostgreSQL required; no hybrid sync; CSV plus relational multi-sheet XLSX for every module; never modify main; inspect older commits by actual diffs/callers; no production migration/payment/deployment or destructive cleanup without explicit approval; do not ask for more SQL before source work is complete.
- Owner decision register (34) remains the correct record for unresolved business choices: employee pricing/caps, explicit Free versus Trial transition, multiple legal companies per SaaS tenant, exact self-hosted/offline scope, backup destinations, and retention/erasure policy. No answer to these was found in the available prior-chat context; keep recommended defaults as recommendations, not as user-confirmed decisions.
- Repository comparison at this review: working branch is 395 commits ahead and 0 behind main (common base cd400a602eb255029c1daeeae1d35f0c7b7ee948). This supersedes the older 378-ahead count in the original audit snapshot. Main remains untouched.
- Test correction commit 62d56b43dec7d51f38863d10661fa1ca4428577d completed Backend Tests successfully in run 45639393408 (install, both Prisma client generations, backend tests all succeeded). Documentation handoff/progress commits followed; do not infer frontend build, database, staging, payment, storage restore, or browser E2E verification from this backend result.
- Old-chat deletion does not delete repository code, commits, GitHub issues, or these handoff documents. This repository handoff is the durable project record. The currently available prior-chat context has been incorporated; no additional project data is presently required from the old chat to continue source work.
- Continue from P0 identity mapping (distinct Central tenantId and operational companyId), authentication tenant selection/token storage, storage resolver integration and PostgreSQL provisioning/RLS/migration baseline. Preserve all production safety gates. Do not claim the whole project is complete or production-ready.


## 2026-11-25 — Frontend access-token storage hardening

- Fixed the P0 frontend finding recorded in Master Audit §15.2: access tokens are now held only in the in-memory Zustand state. The persisted `hrms-auth` payload excludes `accessToken`; persistence version 2 migrates older persisted state with a null token, and hydration removes the legacy standalone `localStorage.accessToken` key.
- Added the missing `updateToken` store action. API requests now read the token from in-memory Zustand state; successful refresh updates in-memory state and the Axios default header, while refresh failure clears the default header and logs out. Duplicate refresh-store update was removed.
- Commits: `b97f0e3`, `4d469bf`, `03eacbd`, `9d4ccac`.
- Exact latest code commit `9d4ccac81a2bdf6b385a1f604f57afcd5a3a1ef8`: Frontend Build **success** (run 45642181274); Backend Tests **success** (run 45642180225). The earlier intermediate commits also had green CI, but use the exact latest commit result above.
- Scope boundary: this is a source change plus CI build/test verification, not browser E2E or live session/refresh-cookie verification. Confirm login, reload, parallel 401 refresh, logout and tenant-domain routing in browser E2E before release.
- Next P0: implement the identity contract in a staged compatibility migration. First enumerate and migrate every operational caller from `req.user.tenantId` to `req.user.companyId`, and Central-platform callers to an explicit Central tenant claim. Do not flip the meaning of `tenantId` until all callers and tests are migrated; old access tokens must expire or be rejected/rotated safely. Then continue fail-closed storage resolver and public-schema isolation.
- Branch comparison after these commits: 401 ahead, 0 behind `main`; `main` remains untouched.


## 2026-11-25 — Tenant identity separation implementation

- Added an explicit identity normalizer for the two distinct identifiers: `companyId` is the tenant-database `companies.id` used by HR operational modules; `centralTenantId` / canonical `tenantId` is the Central DB `tenants.id` used by SaaS, billing, setup and tenant resolution.
- New access tokens now carry `companyId`, `centralTenantId`, and canonical `tenantId` separately. Login, OTP login, refresh and OTT token issuance were updated to pass the resolved Central tenant id; refresh resolves it from the authenticated central-user index when the request starts at the platform root.
- Auth middleware maps legacy tokens safely: old `tenantId` claims are treated as operational `companyId`; the Central tenant id is recovered from `central_user_index`. An unresolved legacy company id is never promoted to a Central tenant id.
- Added a fail-closed tenant-host/session mismatch check so a token cannot be rebound to another tenant by changing the request host.
- Migrated operational scoping from `req.user.tenantId` to `req.user.companyId` across audit, employees, leave, attendance, payroll, compliance, assets, expenses, performance, notifications, automation/KYC and dashboard handlers. Central platform consumers continue to use the canonical Central tenant id.
- Added six tenant-identity regression tests covering legacy token mapping, explicit new claims, host-rebinding prevention and unresolved legacy claims. The isolated identity-normalization cases were executed locally: 5 passed, 0 failed. Full backend CI and live browser/session tests remain pending; no database migration or production change was run.
- Middleware now fails closed when a tenant host cannot be matched to the authenticated Central tenant. Next gate: run the complete backend test workflow, add route-level cross-tenant tests, then audit the PostgreSQL tenant storage resolver and schema isolation before touching any live database.


## 2026-11-25 — Storage-routing cutover blockers found (do not enable yet)

- The new pure `tenantStorageResolver` is not yet wired into `shared/middleware/tenant.js`; runtime traffic still uses the older `resolveTenantDB` path. Therefore the storage lifecycle's `storage_tier/storage_status` gates are not currently enforced at runtime.
- `registerTenant` still provisions a `tenant_<subdomain>` schema for Cloud/External Cloud registrations, including the initial Trial plan, and does not persist the new storage lifecycle classification. This conflicts with the intended Free/Trial `public` policy and paid UUID-derived schema policy.
- The new resolver currently rejects `local` mode even though registration accepts customer-hosted PostgreSQL. Local PostgreSQL URL construction and its storage-tier policy must be completed before claiming self-hosted/offline support is ready.
- Do not switch new Trial tenants to shared `public` yet. First audit every operational query/model for mandatory `company_id` scoping (including child records and background jobs), settle the local-database allocation rule, apply the additive Central metadata migration only after backup/approval, classify existing tenants from an inventory, and test registration/login/refresh end to end. No production routing or database change was performed in this pass.


## 2026-11-25 — First-pass operational company-scope audit

- Reviewed the service-layer query patterns for Employees, Attendance, Leave, Payroll, Compliance, Assets, Expenses, Performance and Notifications after the controller migration. Their primary read/write paths generally scope records by `company_id` directly or through the employee relation using the supplied `companyId`.
- This is a positive first pass, not a complete shared-`public` safety sign-off. Child-table access paths, raw SQL, exports/imports, scheduled jobs, websocket/event handlers, background queues and every route still require a full cross-module audit before Trial tenants can safely share one schema.


- Legacy access tokens that cannot be mapped to a Central tenant now receive an authentication refresh response rather than being rebound to the request host; tenant-host mismatches with a resolved identity are rejected.


## 2026-11-25 — PostgreSQL routing integration and onboarding alignment

- Replaced the live tenant middleware's legacy cloud/local/hybrid routing with `resolveTenantStorageTarget`. Known tenant requests no longer fall back to a generic development database when the tenant record is missing, unclassified or not ready. Production routing no longer falls back to `DEV_TENANT_DATABASE_URL`.
- Authentication tenant DB lookup, refresh lookup, platform-admin notification configuration access and password-reset tenant DB lookup now use the same classified storage resolver.
- Customer-managed `local` and `external_cloud` modes now resolve only PostgreSQL and use a dedicated customer-owned database without a schema override. Local connection URL construction validates host, database, user and port; credentials are decrypted through the existing encryption utility.
- New registration now allocates managed-cloud Free/Trial tenants to `public`; customer-managed local/external tenants to their own dedicated database. It verifies connectivity and the presence of the required PostgreSQL `companies`, `roles` and `users` tables before writing the tenant record. New records remain `provisioning` and inactive until initial company/role/admin seeding succeeds, then become `ready` and active.
- Removed the registration path's legacy subdomain-based schema cloning and removed the old hybrid/fallback resolver behavior from the platform compatibility wrapper.
- Split `resolveCompanyId` (tenant operational DB) from `resolveCentralTenantId` (Central platform DB). Updated roles, settings, recruitment, training, reports, dashboard and platform settings routes to use the correct identifier. Platform payment header-based tenant selection is restricted to authenticated platform admins.
- Added tests for identity separation, customer-managed PostgreSQL URL construction, dedicated customer database routing and Free/Trial vs paid managed-cloud storage allocation. Tests are committed but not yet confirmed by a full CI run.
- Added read-only tenant storage classification preview SQL and documented the rollout gate. Existing tenants default to `legacy_unclassified` and must not be routed until their actual data location and row ownership are verified.
- **Remaining P0:** paid managed-cloud upgrade still needs a tested migration from shared `public` to UUID-derived schema with row/foreign-key ownership validation. Existing legacy tenants need individual inventory and migration. A fresh-database PostgreSQL installer/bootstrap package for customer-managed local/external deployments is also still pending. Do not activate this router in production until Central schema upgrade, classification, restore verification and CI pass.
- No production database migration, tenant data movement, production deployment or destructive operation was performed.


## 2026-11-25 — RLS context SQL hardening

- Replaced string-built `SET LOCAL app.current_tenant = '${tenantId}'` with parameterized `set_config('app.current_tenant', $1, true)` inside the same Prisma transaction. Platform-admin RLS context now uses the same transaction-local `set_config` pattern.
- Added unit coverage for parameter binding (including a hostile tenant-id string), missing-tenant rejection and platform-admin transaction scope. The tests are committed but CI execution is not yet confirmed.
- No RLS policy or production database was changed. Existing database-role/RLS policy verification remains a separate release gate.


## 2026-11-25 — Central KYC tenant isolation

- Added `tenant_id` ownership to the Central KYC Prisma model and a separate migration `20261125_central_kyc_tenant_isolation.sql`. The migration removes the global Aadhaar-hash uniqueness constraint in favor of tenant-scoped uniqueness and changes RLS to allow only the owning tenant or a platform admin.
- Updated KYC read/write/link functions to require Central `tenantId`, filter every lookup/update by `tenant_id`, and execute inside `withTenantRLS`. KYC routes, duplicate checks, employee onboarding checks and the background worker now propagate the authenticated Central tenant ID.
- Old KYC records remain `tenant_id = NULL` and are intentionally inaccessible to tenant users until ownership is independently verified. No Aadhaar-hash or task-ID guessing/backfill is permitted.
- Added a test that all KYC store APIs reject missing tenant identity. Full DB migration, live RLS tests and CI remain pending; no Central DB changes were executed.


## 2026-11-25 — Central registry RLS coverage

- Central tenant registry reads used by tenant-host resolution, login/OTP lookup, refresh, setup gating, platform registration, public branding/pricing lookups and platform-admin routes now execute inside `withPlatformAdminRLS` transactions. Tenant-specific KYC operations use `withTenantRLS` instead.
- This keeps Central `tenants`, `central_user_index`, branding, pricing and KYC reads/writes within an explicit transaction-local RLS context rather than depending on database-owner/service-role RLS bypass behavior.
- Full integration verification against the actual Supabase/PostgreSQL roles and RLS policies is still pending. No production DB roles, policies or data were modified.


## 2026-11-25 — Paid-plan storage safety gate

- Paid subscription order creation now refuses to create a new Razorpay order unless the tenant storage status is `ready` and the tenant has `dedicated_schema` or an eligible `dedicated_database` allocation.
- Payment verification repeats the same storage guard after confirming the gateway capture but before changing the tenant plan or entitlements. If the gateway captured payment while storage is not ready, the order remains unactivated and the response explicitly says not to pay again; the order can be retried after verified storage migration.
- Customer-managed local/external PostgreSQL databases may use dedicated-database storage; platform-managed dedicated database remains Enterprise-only. Paid managed-cloud tenants require a dedicated schema.
- This deliberately pauses paid upgrades from shared `public` until the data migration/provisioning workflow is built and verified. No payment or database action was executed.


## 2026-11-25 — Shared-tenant backup release gate

- Dedicated customer-managed PostgreSQL databases (and Enterprise managed-cloud dedicated databases) are now eligible for whole-database backups with no schema override. Managed-cloud shared `public` backups remain blocked until tenant-filtered backup/restore exists.

- The backup target resolver intentionally rejects shared `public` storage for tenant-specific backups. A whole-public-schema dump would include multiple tenants and must never be delivered as an individual customer's backup.
- Therefore managed-cloud Free/Trial tenant-level backup/restore is not production-ready yet. It requires a company_id-filtered relational export/restore or a separately controlled platform-wide encrypted backup with tenant-scoped restore. Do not weaken `getSafeBackupTarget` to permit a whole-public-schema tenant backup.
- This is a P0 release blocker alongside the paid shared-to-dedicated data migration and the fresh customer-managed PostgreSQL installer.

- Targeted isolated local logic harnesses passed 19 checks across storage configuration/resolution, RLS parameter binding, paid-storage activation guard and safe backup-target policy. These harnesses do not replace the repository's full `npm test`, Prisma generation, integration tests or GitHub Actions; those remain unverified.


## CI verification update — 2026-11-25

GitHub Actions `Backend Tests` completed successfully on branch `architecture/postgres-tenant-isolation` at commit `4d9c0b1f37ab056324dece124950ba1d4ac01926`. Prisma client generation passed. `npm test` reported 118 tests: 114 passed, 0 failed, 4 skipped (the skipped integration tests require external tenant-database configuration). This verifies the backend unit/test suite in GitHub Actions; it does not verify live PostgreSQL RLS behavior, production migrations, browser E2E, or deployment.

The CI failures were corrected: the KYC validation test now supplies a placeholder Central URL without connecting, storage-policy assertions match current error contracts, and the local-PostgreSQL resolver test uses the decryption dependency correctly. Central KYC employee linking now has an explicit nullable UUID column (no cross-database FK) and a dedicated migration; the route no longer silently reports a successful link when no row was updated.

## 2026-11-25 — Paid tenant migration inventory hardening

- The super-admin read-only migration preview now captures schema-qualified PostgreSQL FK metadata, ordered child/parent column mappings (including composite keys), constraint validation state, deferrability and match type.
- Ownership classification now rejects missing FK column mappings, multiple ownership paths and unresolved cycles instead of choosing a table-name-only path.
- The inventory captures inbound and outbound cross-schema FK dependencies and blocks migration when any are present.
- Direct tables report tenant-owned row counts and NULL company_id rows. Dependent tables with a unique, validated ownership path report tenant row counts, orphan rows and nullable FK-reference rows.
- Direct tenant-owned child tables are checked for FK references to another tenant's direct parent rows. Cross-tenant references are reported as explicit blockers.
- Platform Admin Storage migration UI now shows ambiguous paths, cross-schema and cross-tenant FK counts, schema-qualified FK mappings, validation state, tenant rows, unowned rows, orphan rows and nullable references.
- Added unit/inventory coverage for composite FK mappings, ambiguous paths, cycles, unvalidated constraints, cross-schema dependencies, cross-tenant references, dependent row counts, orphan rows and unowned direct rows.
- GitHub Actions backend tests passed at commit 4e002466dde3ec9345d3900f73917f9e88db5c0a: 124 tests, 120 passed, 0 failed, 4 skipped. Frontend build passed at commit 8ca3c5a81e3a269355e34ea764f61c26ea26e881.
- The inventory remains strictly read-only against tenant data. Copy execution, schema creation, storage metadata changes and paid activation remain disabled. Disposable-PostgreSQL integration tests, reviewed table ownership manifest, backup/restore plan and migration cutover design are still required before any copy engine can be enabled.

## 2026-11-25 — Disposable PostgreSQL integration verification

- Added a dedicated GitHub Actions workflow using an ephemeral PostgreSQL 16 service; it creates isolated test schemas and drops them after the test.
- The real-database integration test passed at commit 26d1530fa7cc78cd3c9bc90db5d162342f606da3: 1 test, 1 passed, 0 failed. It verified catalog FK column-array parsing, direct and dependent row counts, nullable/orphan references, an unvalidated FK, cross-schema FK discovery and a cross-tenant direct-table reference.
- Backend CI also passed on the same commit: 125 tests, 120 passed, 0 failed, 5 skipped (including the opt-in PostgreSQL integration test). The normal backend suite keeps the PostgreSQL integration test skipped unless its dedicated test URL is configured; the dedicated workflow supplies an ephemeral database.
- This is disposable-database verification only. No live customer database, production migration, destination schema creation, tenant data copy or storage cutover was performed.


## 2026-11-26 resumed P0 audit — identity contract and next execution gate

- Resumed from the current branch head after reading this handoff, the master architecture audit, owner decisions, identity helper, authentication middleware, auth token issuance, tenant resolver and identity tests.
- Verified branch at session start: `architecture/postgres-tenant-isolation`, head `fa14574e1e6329dfd29ad87dd0b070882c010c04`. Do not assume this remains latest after subsequent commits; re-fetch before each write/session.
- The current source contains `backend/shared/utils/tenantIdentity.js`, `backend/shared/utils/tenantResolver.js`, `backend/shared/middleware/auth.js`, `backend/modules/auth/auth.routes.js`, `backend/modules/auth/auth.service.js` and `backend/test/tenant-identity.test.js` implementing part of the identity split.
- Confirmed auth token issuance currently includes `companyId: user.company_id`, `centralTenantId`, and a compatibility `tenantId: centralTenantId`. Auth middleware maps these into `req.user.companyId`, `req.user.centralTenantId`, and `req.user.tenantId` (Central ID).
- Confirmed the repository still contains legacy operational callers that use `req.user.tenantId` as `companyId` (examples found on the common-base/default-branch code search include audit, leave, KYC, expenses, employees, attendance and notifications). This is an integration blocker: do not globally alias or swap `tenantId` until all Central-vs-operational callers have been enumerated on the working branch.
- The current helper's legacy-token fallback maps legacy `tenantId` to `companyId` and uses the authenticated `central_user_index.company_id` as the Central tenant ID. Preserve this compatibility only when the index row is tied to the authenticated user; do not use hostname/header values to rebind a token.
- Next P0 action: produce a working-branch caller inventory for every `req.user.tenantId`, `req.user.companyId`, `req.user.centralTenantId`, `req.tenant.id`, `resolveTenantId`, `resolveCompanyId`, and `resolveCentralTenantId` reference. Classify each by target database/table, change it to the explicit resolver, and add regression tests for cross-tenant and legacy-token behavior.
- Do not claim P0 identity is complete based only on helper unit tests. Required exit: no ambiguous tenant identifier at operational or Central query boundaries; old tokens either resolve safely through authenticated central index or fail closed with a re-login path; platform-admin selected-tenant behavior remains explicit.
- No executable code, database, deployment, production migration or payment was changed/performed in this documentation-only resumed audit.
- Estimates for planning only: P0 8–15 focused working days (about 12–20 substantial coding sessions); P1 10–18 working days (about 15–25 sessions); integrated regression and handoff 2–4 days (3–5 sessions). Re-estimate after the caller inventory and PostgreSQL migration-baseline audit. Estimates assume one capable AI coding agent and prompt repository access; schema/legacy data surprises can extend them.
- New execution map and next-model prompt: `HRMS_Blueprint/35_P0_P1_EXECUTION_ROADMAP_AND_P2_HANDOFF_PROMPT.md`.


## 2026-11-26 P0 implementation increment — explicit Central tenant resolution

- Working branch remained `architecture/postgres-tenant-isolation`; code head after this increment: `1e32d1b2376c83a8a523af77ced2462711142a5e`. Re-fetch before the next change.
- Changed `backend/shared/utils/tenantResolver.js`: ordinary users now resolve Central tenant only from authenticated `req.user.centralTenantId`. The resolver no longer falls back to request-host `req.tenant.id` or ambiguous `req.user.tenantId`. Platform admins may use only the explicitly resolved selected tenant in `req.tenant.id`.
- Changed both KYC route implementations, `backend/modules/automation/automation.routes.js` and `backend/modules/automation/kyc/kyc.routes.js`, to call `resolveCentralTenantId(req)` for Central KYC lookups/writes rather than `req.user.centralTenantId || req.user.tenantId`.
- Changed `backend/modules/platform/payment.controller.js` to use the shared Central tenant resolver for ordinary users; only platform admins may resolve an alternate tenant via selected tenant context or admin-only subdomain selector. Removed the ordinary-user fallback to ambiguous `tenantId` and arbitrary `req.tenant.id`.
- Added identity regression tests asserting ordinary users cannot derive Central tenant identity from request-host context and platform admins require an explicit selected tenant.
- Source inventory spot-check: operational controllers in assets, attendance, audit, compliance, employees, expenses, leave, notifications, payroll, performance, recruitment, reports, roles, settings and training use `req.user.companyId` or `resolveCompanyId(req)` in the inspected routes/controllers. Subscription routes use `resolveCentralTenantId(req)`. KYC was an identified remaining ambiguous fallback and has now been corrected in both route implementations.
- This was a targeted source scan, not yet a mathematically exhaustive audit of every JS/TS call site, background job, WebSocket, frontend store, raw SQL query or dynamic service call. Continue the full repository-wide inventory before declaring identity P0 complete.
- CI evidence: Backend Tests run #667 succeeded for commit `b3fa08e04bc59ddb5b90433429702994ab26d891` (before the subsequent billing resolver change). Tenant Migration PostgreSQL Integration run #16 was in progress for exact head `1e32d1b2376c83a8a523af77ced2462711142a5e` at the time of this entry. No local full-suite run was performed in this environment; do not claim the latest code has passed tests until exact-head CI completes.
- No database migration, production data operation, deployment or live payment was performed.
- Next: inspect exact-head CI; run/re-run backend suite on exact head if not triggered; finish full identity call-site inventory (including jobs, WebSockets, exports, frontend auth state and Central DB access); then proceed to the single-resolver/live-routing audit.


## 2026-11-26 P0 follow-up — CI evidence and signup routing inspection

- Latest source-code commit in this increment: `1e32d1b2376c83a8a523af77ced2462711142a5e`. Backend Tests workflow run #668 completed successfully for this exact source commit: https://github.com/Krinki-dev/HRMS/actions/runs/45721817132.
- Tenant Migration PostgreSQL Integration run #16 for the same code commit was still in progress at the time of the check; no result is claimed.
- Documentation-only follow-up commits advanced the branch head to `4cd83eff7f8f215fa0c4aa01971ebb154953c1bb`. Rechecked compare against protected main: branch is 698 commits ahead and 0 behind; main remains untouched. These are Git history counts, not completion metrics.
- Inspected `backend/modules/platform/platform.service.js` registration path. Managed-cloud registrations currently build a storage descriptor using a hard-coded Trial plan; the Central tenant row is inserted with Free and then updated to Trial with a 90-day expiry for managed cloud (14 days for customer-managed modes). This is an unresolved product behavior already called out in owner decisions; do not change without owner confirmation.
- For managed-cloud Trial, the storage descriptor points to shared `public`; customer-managed `local`/`external_cloud` use dedicated database mode. Registration checks for existing `public.companies`, `public.roles`, and `public.users` before insertion, then seeds a new operational company/role/admin. It sets `schemaProvisioned = true` after that connectivity/schema check; this is not equivalent to a durable provisioning state machine or a full migration/seed verification workflow.
- Remaining P0 signup blockers: hard-coded Free→Trial behavior needs owner decision; provisioning is synchronous and lacks durable retry/compensation; schema initialization depends on preinstalled tables; paid upgrade promotion and public→UUID-schema data migration are not implemented; company/tenant membership and duplicate retry behavior need further review.
- Next engineering task: continue P0 storage lifecycle audit across signup, request routing, auth lookup, platform admin and background jobs; then design the durable idempotent provisioning state machine without altering production data. Do not mark a tenant ready merely because the database connection succeeds.


## 2026-11-26 verification update — P0 identity code increment

- Exact code commit `1e32d1b2376c83a8a523af77ced2462711142a5e` passed Backend Tests workflow #668: `success` (https://github.com/Krinki-dev/HRMS/actions/runs/45721817132).
- The same exact code commit passed Tenant Migration PostgreSQL Integration workflow #16: `success` (https://github.com/Krinki-dev/HRMS/actions/runs/45721817039).
- Both workflows ran against the source commit containing the Central tenant resolver hardening, KYC route changes, billing tenant resolver change and identity regression tests. Subsequent commits through `64837385466a550995c3e0af1ddc93623023aa1a` changed documentation only; no executable source changed after the tested code commit in this increment.
- The latest branch head at this documentation update is `64837385466a550995c3e0af1ddc93623023aa1a`. Recheck before future edits.
- These CI results verify the configured automated backend suite and disposable PostgreSQL integration workflow only. They do not prove production DB migration state, real customer data isolation, staging deployment, real Razorpay, MinIO/ClamAV production readiness, backup restore for live tenants, or browser E2E.
- Identity hardening increment is source-implemented and CI-verified; the overall P0 identity audit remains open pending exhaustive caller inventory and end-to-end multi-company/company membership tests.


## 2026-11-26 launch-focused P0 increment — tenant routing and identity defects

- Found and fixed a live request-path defect: `tenantMiddleware` invoked `extractTenantSubdomain(req)` but the function was not defined/imported. Added a guarded resolver for explicit tenant headers, `*.syntern.in` and `*.localhost`; platform roots, preview hosts and arbitrary custom domains are not misclassified. Custom domains remain matched through Central tenant records.
- Added `backend/test/tenant-domain-routing.test.js` covering managed subdomains, local development, validated headers and non-tenant hosts. The first test run exposed that `isPreviewHost` existed but was not exported; exported the shared helper. Backend Tests passed for the subsequent fix commit `abca0e628f9c34cef5d4245e7b8c5b5a4299e695` (run #45725656437). The PostgreSQL integration run for that commit was still running when recorded.
- Removed the remaining ambiguous `req.user.centralTenantId || req.user.tenantId` fallback from the employee Aadhaar/KYC endpoint. It now requires explicit `centralTenantId` and returns 401 when unavailable.
- Found a legacy KYC queue path that omitted `centralTenantId` even though the worker requires it. Added the explicit Central tenant ID to its queued payload.
- Latest source commit at this entry: `6c9e54c3636097de2d0c0267be0dba2307f34d2c`. Backend and PostgreSQL integration CI for this exact commit were still in progress; do not mark the full increment CI-verified until both complete.
- Identity call-site spot-check across audit, leave, assets, payroll, expenses, automation, employees, compliance, attendance, notifications and performance found operational scoping uses `req.user.companyId`; the one remaining ambiguous Central-tenant fallback in `employees.extended.controller.js` was corrected. This is still not a complete scan of every worker, raw SQL, WebSocket or frontend call site.
- No production DB migration, deployment, live payment or destructive operation was performed. Continue launch-focused P0 work: finish identity/storage routing verification, then close the highest-risk signup/provisioning retry path. Defer non-blocking polish and advanced features.


## 2026-11-26 additional identity cleanup — auth profile and setup guard

- A further search for optional-chaining variants found two additional ambiguous Central-tenant fallbacks: `auth.routes.js /me` and `requireSetupComplete.js`. Both now use only the explicit selected `req.tenant.id` or authenticated `req.user.centralTenantId`; the legacy `req.user.tenantId` alias is no longer used as a Central identity fallback in these paths.
- The routing/KYC code increment through `6c9e54c3636097de2d0c0267be0dba2307f34d2c` passed Backend Tests and Tenant Migration PostgreSQL Integration CI (both success). The two latest auth/setup-guard changes are later source commits and must be rechecked on their own exact CI head before marking this cleanup verified.
- Continue to distinguish the backend suite from production readiness: no live database migration, tenant-data isolation exercise against real customer data, deployment, backup restore drill or browser E2E has been performed.


## 2026-11-26 exact-head CI verification — identity and routing fixes

- Exact source commit `923a0f2dfa7cb8d134161fe05c500c2855c4e5ff` passed Backend Tests: https://github.com/Krinki-dev/HRMS/actions/runs/45725846263 (success).
- The same exact source commit passed Tenant Migration PostgreSQL Integration: https://github.com/Krinki-dev/HRMS/actions/runs/45725846261 (success).
- This exact source commit includes the missing tenant-subdomain resolver and its tests, preview-host utility export, explicit Central tenant identity in the legacy KYC queue payload, and removal of ambiguous `req.user.tenantId` fallbacks from Aadhaar/KYC, `/auth/me` and the setup-completion guard.
- Subsequent commits through `7818d26de74a670947241aa22e30d2f0d8f90450` are documentation-only. The latest branch head must still be rechecked before any future write.
- Scope of verification remains limited to configured automated backend tests and the disposable PostgreSQL integration workflow. Production DB state, live tenant isolation, browser E2E, deployment, backup restore and live integrations remain unverified.


## 2026-11-26 P0 follow-up — signup readiness, OTP entropy and error disclosure

- Working branch: `architecture/postgres-tenant-isolation`. Latest code commit in this increment: `46bd6f4c2f6b3d5d270c68426f302c1aec59b771`; regression-test commit: `0f21d24ddf9f9555e8e6711146174ebdef05c311`. Re-fetch branch head before any further write.
- Signup now creates the Central `central_user_index` row inactive. Only after operational company/role/admin seeding succeeds does one Central transaction mark the tenant active/ready and activate its matching login-index row. This closes the window where an incomplete workspace is indexed as login-eligible.
- Email, phone, employee-ID, admin-email fallback and direct email-to-tenant resolution now require the tenant itself to be active, storage-ready and not deleted. This prevents stale/incomplete Central index rows from being treated as valid login destinations.
- OTP generation in `auth.service.js` now uses Node's cryptographic `crypto.randomInt` rather than `Math.random`.
- Signup database preflight errors are logged server-side with the underlying error and return a stable generic error code/message to the browser; raw connection details are no longer interpolated into the API response.
- Added `backend/test/auth-provisioning-readiness.test.js` covering active/ready lookup filters, delayed index activation, cryptographic OTP generation and non-disclosure of raw DB errors.
- Important limitation still open: a failed provisioning attempt can leave an inactive Central tenant row that blocks a fresh registration using the same email/subdomain. This increment prevents login/index activation of that incomplete tenant but does NOT yet implement a safe resumable provisioning state machine or automatic compensation. Do not delete orphan records blindly; inspect FK/unique constraints and add explicit resume/retry semantics in a separate increment.
- CI: Backend Tests succeeded for commit `3f43f512c4337c48b64668a8c083bff3e1553226` (run #702), which included the login gating, delayed index activation and secure OTP changes. The later generic DB-error response/test commits are newer; exact-head Backend Tests and Tenant Migration PostgreSQL Integration for the latest code are not yet confirmed. Do not claim exact-head CI pass until both workflows complete.
- No production database change, deployment, real payment or destructive cleanup was performed.
- Next P0 tasks: (1) inspect safe retry/resume design for incomplete signups; (2) verify signup preflight against the full minimum launch schema, not only three table names; (3) continue identity/storage resolver inventory across jobs, raw SQL and WebSockets; (4) close core login → company creation → employee CRUD smoke path. Do not start P2 before P0/P1 exit criteria pass.


## 2026-11-26 P0 addendum — minimum launch schema preflight

- Extended signup's PostgreSQL preflight beyond the original three-table check. Registration now verifies the presence of 12 launch-critical tables: companies, roles, users, employees, departments, designations, attendance, leave_types, leave_balances, leave_applications, otp_store and audit_logs. An incomplete schema is rejected before any Central tenant/index rows are created.
- Missing table names are logged server-side for diagnosis; the API returns a stable `TENANT_SCHEMA_NOT_INSTALLED` error without exposing database internals.
- Added regression assertions for the required launch table set and rejection path in `backend/test/auth-provisioning-readiness.test.js`.
- Latest source commit: `461b58b05741a6aa1e9ad22c5f270d98af094aa2`; latest test commit: `08180f99e0cfca6a5f83cf3b272d8d894b7b79c5`. Latest branch head will move as progress docs are updated.
- Backend Tests and Tenant Migration PostgreSQL Integration were triggered for source commit `461b58b05741a6aa1e9ad22c5f270d98af094aa2` and were still running at the time of this note. A previous backend run on head `2437cfaa45f61719748a8ef8bb4c1274756e8c3c` passed; that does not verify this newer schema-preflight change. Recheck exact-head workflow results.
- The preflight is a minimum table-presence check, not a full migration-version/column/index/constraint compatibility proof. A proper schema version marker and migration gate remain a follow-up; do not call this complete migration validation.


## 2026-11-26 P0 follow-up — atomic tenant seed and registration data integrity

- Tenant operational bootstrap now creates the initial company, Super Admin role and admin user inside one PostgreSQL transaction. If any one insert fails, PostgreSQL rolls back all three; retry/support recovery will not inherit a half-seeded company/role/user set from this attempt.
- Corrected the role permission insert to match the operational Prisma schema: `roles.permissions` is a Prisma `String` (PostgreSQL text), so registration now writes the serialized permission string directly rather than casting it to JSONB. The prior cast could make signup fail against the declared schema type.
- If operational seeding fails, the Central tenant is kept inactive, `storage_status` is changed from `provisioning` to `failed`, and `storage_error_code` is set to `TENANT_SEED_FAILED`. The API returns `TENANT_PROVISIONING_FAILED`; detailed errors remain in server logs. If recording the failed state itself fails, that secondary failure is logged.
- GSTIN and PAN are now persisted using the same trimmed uppercase values used for validation and duplicate checks, in both Central tenant metadata and the operational company row. This prevents casing/whitespace variants from bypassing consistent duplicate detection.
- Regression tests cover atomic seed transaction, the permissions text type, failed lifecycle state, and normalized GSTIN/PAN persistence.
- Source commits: atomic seed/type fix `8c4f43832ab090253bf0d9ae2495240e20b57778`; failed lifecycle state `e0e576a0e3d943a7055a82a5677ed35e444d7d70`; GSTIN/PAN normalization `38f70a39233ae3934827799cdb342738560919ba`. Latest test commit: `14820999cafb719c9ab3bd0d02d586f731b7884d`.
- CI verified: Backend Tests and Tenant Migration PostgreSQL Integration both passed at `045bfa37842d086b6e12a2f6f6f081b2c88c9a28); both passed again at `0ff9c2987d6cc39c0a6e4e53bc1a4a98637cb214` (includes failed-state handling). The latest GSTIN/PAN normalization test commit `14820999cafb719c9ab3bd0d02d586f731b7884d` had Backend Tests and Tenant Migration PostgreSQL Integration running when this note was written. Recheck those exact-head runs before marking the increment fully verified.
- Safe self-service retry/resume is still NOT implemented. Failed/incomplete registrations remain blocked from login and can still block reuse of their email/subdomain until a safe recovery flow is implemented. No automatic deletion or unsafe compensation was introduced.
- No production DB changes, deployments, or live payments were performed.
- Next P0: design a concurrency-safe resume/retry path for `failed` provisioning records using the existing inactive Central tenant/index IDs and the stored database target, with explicit credential/configuration matching and an atomic claim/lease. Do not simply bypass the existing email/subdomain uniqueness checks. Also continue the launch login → company → employee smoke path and verify the external-database network-egress security boundary.


## 2026-11-26 P0/P1 follow-up — DNS-safe tenant domain validation

- Added `backend/shared/utils/domainValidation.js` and wired registration to normalize/validate tenant subdomains and optional custom domains before Central DB writes.
- Tenant subdomains now enforce the DNS label length limit (1–63), lowercase normalization, alphanumeric first/last characters, and internal hyphens only.
- Custom hostnames now enforce 1–63 characters per label, at least two labels, lowercase normalization, and the DNS hostname total-length ceiling of 253 characters.
- Added focused tests in `backend/test/domain-validation.test.js` for valid, normalized, overlength, leading/trailing-hyphen and malformed values.
- Latest code commits: GSTIN/PAN normalization `38f70a39233ae3934827799cdb342738560919ba`; domain validation helper `2eebe93cb872c5d5faa436004da2b1df80884d96`; registration integration `47497c791719dea6c9d2b261b97e1ec9a8bb16f0`. Latest domain-validation test commit: `1d270ee54a9e6601814d06f9aae42ed0a1b21e40`.
- Verified CI before this latest domain-validation increment: Backend Tests and Tenant Migration PostgreSQL Integration passed for `14820999cafb719c9ab3bd0d02d586f731b7884d`. Exact-head Backend Tests and PostgreSQL integration for `1d270ee54a9e6601814d06f9aae42ed0a1b21e40` were running when this note was written.
- Security follow-up still required before accepting customer-supplied PostgreSQL endpoints in production: the application currently accepts customer-provided host/connection details and connects from the server. URL scheme validation alone is not a complete SSRF/network-boundary control. Production deployment must enforce outbound network policy blocking loopback, link-local, cloud metadata and private infrastructure ranges (with an explicit approved customer-connectivity mechanism); implement/verify DNS/IP controls without relying on a vulnerable one-time hostname check. Do not claim customer-managed DB mode production-safe until this is verified.
- No production database changes or deployments were performed.

## 2026-11-26 P0 follow-up — domain-validation CI and retry constraint inspection

- Rechecked the exact domain-validation test commit `1d270ee54a9e6601814d06f9aae42ed0a1b21e40`: Backend Tests run `45727682757` and Tenant Migration PostgreSQL Integration run `45727682807` both completed successfully.
- Rechecked the later documentation-head runs: Backend Tests run `45727732196` and Tenant Migration PostgreSQL Integration run `45727732075` also completed successfully. This confirms the branch's latest documented state passed those two workflows; it is not a substitute for full end-to-end signup/login/employee CRUD verification.
- Inspected `backend/prisma/central.prisma`: `tenants.subdomain` and `tenants.custom_domain` are unique; `central_user_index` has a tenant-scoped unique constraint on `(email, company_id)` but no globally unique email constraint; `tenant_modules` is unique on `(tenant_id, module_name)`; `tenant_pricing_configs.tenant_id` is unique.
- The Central tenant model currently has storage lifecycle status/error/timestamp fields, but no explicit retry lease/claim token or lease-expiry field. Therefore a safe retry cannot be implemented by merely allowing an existing email/subdomain through validation: it needs a concurrency-safe claim mechanism and verified ownership of the existing inactive tenant/index rows, plus idempotent module/pricing initialization. Process-crash recovery remains unresolved; no retry behavior was changed in this increment.
- No production database changes, deployment, or changes to `main` were performed.

## 2026-11-26 P0 follow-up — durable provisioning lease schema foundation

- Added Central-only additive migration `backend/db-migrations/20261126_tenant_provisioning_leases.sql` with `storage_lease_token`, `storage_lease_expires_at`, and non-negative `provisioning_attempts`. It is transaction-wrapped, re-runnable, checks that `public.tenants` exists, and does not change tenant status, activate, retry, or delete records.
- Mirrored the fields and attempts constraint in `backend/prisma/central.prisma` and the fresh-install baseline `backend/prisma/central_schema.sql`. Documented Central DB targeting and backup requirements in `backend/db-migrations/README.md`.
- Added `backend/test/tenant-provisioning-lease-schema.test.js` to check migration idempotence markers, schema alignment, the non-negative constraint, and absence of lifecycle side effects.
- Code commits: migration `2647a1707c07707630eafbe56b44e783a4cc05b2`; Prisma model `b6d884f5aee70aaf4352e70b45e186a29c926e75`; baseline SQL `f3d5baa9136780bd29f5f3521418514cee33b661`; migration guide `c2e4cc36453e61f11904d3c133835cedcbd61af6`; schema test `4133d6c6f5e83b7e831a3e5f5202884bf8e49c43` (follow-up assertion correction `14867ea8bc01d6771d788bf1d98702a972f47efc`).
- Verification status: GitHub combined status and PR-associated workflow lookup returned no checks for the exact test commit, so this increment is **not yet CI-verified**. No local runtime database migration was run. The new fields are groundwork only: registration does not yet acquire, renew, or release leases, and no retry endpoint/behavior is enabled. Do not apply the migration to production until backup, review, and the application implementation are ready.
- Next: implement an atomic claim/reclaim operation using the lease token and expiry, reuse the existing Central tenant and admin index IDs only after strict identity/configuration matching, detect whether the operational seed transaction already committed, and activate only when the current lease token still owns the claim. Add concurrency and crash-window integration tests before enabling retry.
- No production DB changes, deployments, or changes to `main` were performed.


## 2026-11-27 P0 follow-up — initial signup lease ownership

- Initial tenant registration now creates an opaque storage_lease_token, a 30-minute storage_lease_expires_at, and provisioning_attempts = 1 in the same Central insert that creates the inactive tenant and inactive admin index.
- A seed failure may mark the tenant failed and clear lease metadata only when the failing request still owns the exact lease token.
- Final activation now requires the same lease token, a still-live lease, storage_status = provisioning, and an inactive tenant. Tenant activation and admin-index activation remain in one Central transaction; unexpected affected-row counts abort the transaction.
- Added regression assertions in backend/test/auth-provisioning-readiness.test.js for lease creation, token-guarded failure, and token/expiry-guarded activation.
- Code commits: initial lease-guard implementation 8aebab5bc4e8eb6b6e466064fea058adf5380d66; regression tests 43ca254d928d2e75aabb5473a0d57d29a7695735.
- CI status before this increment: exact previous branch head 0d8c0e3966002fe555af9648d718a526b28bf580 passed Backend Tests (run 45753835869) and Tenant Migration PostgreSQL Integration (run 45753835839). The new source/test commits require fresh CI verification.
- Important limitation: this is initial-registration lease ownership, not self-service retry/recovery. No public retry endpoint is enabled. Expired/failed records still need an ownership-proof design and idempotent seed detection before retry can be safe. The Central migration 20261126_tenant_provisioning_leases.sql must be applied to the Central DB before deploying this code; it has not been run.
- No production DB changes, deployments, or changes to main were performed.


## 2026-11-27 P0 security increment — customer-managed DB egress gate

- Public tenant registration now rejects customer-supplied local/external PostgreSQL targets by default with HTTP 503 and code CUSTOMER_DATABASE_CONNECTIONS_DISABLED. Managed-cloud registration remains available.
- Added a strict opt-in helper: CUSTOMER_DATABASE_CONNECTIONS_ENABLED must equal the literal string true. Deployment documentation states this flag may be enabled only after an outbound network policy is verified to block loopback, link-local, cloud metadata and unauthorized private infrastructure destinations.
- This is a fail-closed application gate, not an SSRF network defense by itself. Do not enable the flag merely because the database URL is PostgreSQL or DNS resolves; DNS rebinding/TOCTOU still requires network-level egress enforcement.
- Added unit coverage for default-disabled/strict-opt-in behavior and a source regression test for the signup gate.
- Commits: helper/config 6fd45c2b6cc1428aa1acf33aaa46ed951dbbd2f0; registration enforcement 7db722cbe54b888dff4f24e5c21a9823fef59eb8; config test 83a51e37d53d9a2cd2d2858cd5b745bae46410a2; signup regression test a78f656211ce71ed654e9a315d78344c4c928745; frozen decision d06e3f24878992f9c171e33cac6dcc4164df7f91.
- Prior exact branch head e6f727440f7e2d81c9808472b7993bc38efc3d12 passed Backend Tests and Tenant Migration PostgreSQL Integration (runs 46019432334 and 46019432286). New commits require fresh CI verification.
- No production database changes, migrations, deployments, or changes to main were performed.


## 2026-11-27 P0 verification — Razorpay mock bypass audit correction

- Re-inspected the current Razorpay `verifyPayment` handler. It rejects client-supplied truthy `mock` with HTTP 403 before checking the signature or mutating invoice/payment-order state. The old audit note claiming this bypass remained open was stale.
- Normal verification checks the server-created payment-order ledger, verifies the Razorpay HMAC signature, fetches the gateway order/payment, and requires captured payment matching invoice amount/currency/order.
- Added a regression assertion in `backend/test/razorpay-payment-verification.test.js` that the mock rejection precedes signature verification and invoice mutation.
- Test commit: 2cf1b45cd2a3a5e6d7f59c5da2e2a321002b2471; audit correction commit: da41e250c1cfbc20e01c4075f0b1998a51171a1a.
- This closes only the client-controlled mock flag issue; webhook, refund, replay and live-gateway end-to-end verification remain separate checks.
- New test/docs commits require fresh CI verification. No production payment or database actions were performed.


## 2026-11-27 — Auth tenant metadata readiness guard

- **Why:** The central authentication lookup already rejects inactive, non-ready and deleted tenants, but authService.getTenantInfo() independently fetched tenant metadata using only the tenant UUID and deleted_at IS NULL. That weaker predicate could expose stale plan/setup metadata if the helper is called from another flow or lifecycle state changes between lookups.
- **What changed:** backend/modules/auth/auth.service.js now requires is_active = true and storage_status = 'ready' in the metadata query, in addition to the existing UUID and non-deleted checks.
- **Regression coverage:** backend/test/auth-provisioning-readiness.test.js asserts the metadata query enforces all three lifecycle conditions.
- **Implementation commits:** code 1eddcec53390bd14ed92f2d6fc749f4bafc89403; regression test 6d5b7ca9e473ca0045d4fa8bc75755c83e9b2c9e.
- **Verification:** source-level regression test added; GitHub Actions for the exact resulting head must complete before this is considered CI-verified. No live database or login flow was exercised.
- **Safety:** no migration, production DB change, deployment, payment, or change to main.


## 2026-11-27 — Cycle 01 Phase 12 exact-head revalidation

- Added HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-12.md.
- Inspected branch source at cd400a602eb255029c1daeeae1d35f0c7b7ee948; exact file blob SHAs and findings are recorded in the phase report.
- Reconfirmed GAP-0020 (company WebSocket broadcasts reach every socket), GAP-0021 (Razorpay route references a missing handler), GAP-0031 (PostgreSQL integration suites can auto-skip in CI), GAP-0022 (company-wide leave list lacks leave.view gate), GAP-0029 (payroll controller omits req.db for three service calls), and GAP-0040 (attendance check-in argument mismatch).
- No application source changed. No test, boot, browser, database or live payment operation was run.
- Combined status at inspected SHA contained two successful external Railway contexts; GitHub Actions workflow lookup returned no runs for that SHA. Do not report these external statuses as test passes.
- Audit remains incomplete; root-cause consolidation, full module/data/RLS matrix, runtime harnesses, Cycle 01 plan and independent verification remain pending.

## 2026-11-27 — Cycle 01 Phase 13 PostgreSQL migration audit

- Added HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-13.md.
- Reconciled tenant Prisma PostgreSQL datasource with migration README: legacy tenant migration history is explicitly MSSQL/SQL Server and is not a valid PostgreSQL migration history. Added GAP-0041 (P1) for a safe, reconciled PostgreSQL baseline and migration replay strategy.
- Reviewed tenantMigrationInventory.js: inventory-only, validates identity/schema/FK ownership and returns copyAllowed=false. Recorded missing test/operational proof without misclassifying this safety control as a defect.
- Re-fetched GAP-0020 and GAP-0021 source evidence; both remain open pending runtime verification.
- No tests, boot, browser, DB, migration or application source changes were performed. No main-branch, production, payment, deployment or customer-data operation.


## 2026-11-27 — Cycle 01 Phase 14 tenant routing review

- Added HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-14.md.
- Recorded GAP-0042 (P1 security review): customer DB enablement helper is defined/exported but not directly enforced in the inspected storage resolver; resolver accepts local/external PostgreSQL modes. SSRF exploitability is not established pending config-write authorization, feature flag, provisioning and outbound network policy review.
- Revalidated positive source controls: authenticated tenant-context match, fail-closed storage resolver, UUID-bound schema naming and transaction-scoped central RLS helpers.
- Inspected storage resolver and RLS test source; tests were not executed and DB env variables may cause auto-skip under current CI (GAP-0031).
- No application code, runtime, DB, customer network, payment or deployment operations performed; main untouched.


## 2026-11-28 — Cycle 01 Phase 15 customer DB configuration audit

- Added `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-15.md`.
- Corrected Phase 14 interpretation: new tenant registration checks `customerDatabaseConnectionsEnabled()` before customer-managed DB preflight.
- Identified GAP-0043: active legacy Settings DB connection-test endpoint bypasses that flag and attempts a Prisma connection using request-supplied details; outbound reachability is a potential SSRF boundary, not runtime-proven.
- Identified GAP-0044: legacy DB config stores cloud URL/local password without encryption and returns cloud URL unredacted.
- Identified GAP-0045: legacy Settings UI/API persists to `tenant_db_config`, whereas current tenant routing consumes canonical `tenants` storage fields; UI includes non-PostgreSQL options despite PostgreSQL-only current architecture.
- Registration lifecycle source shows 30-minute lease, preflight, atomic tenant seed, failure state cleanup and token/expiry-checked activation. No separate recovery worker was verified.
- No tests/boot/browser/DB/network/deployment operations were performed; no app code changed. main untouched.


## 2026-11-28 — Cycle 01 Phase 16 PostgreSQL integrity and RLS audit

- Added `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-16.md`.
- Recorded GAP-0046: company-owned operational relations generally use single-column parent ID FKs, not composite company-aware constraints; cross-company reference rows not inspected.
- Recorded GAP-0047: central RLS policy coverage gaps for legacy tenant config models and unclassified global/webhook tables.
- Recorded GAP-0048: central SQL bootstrap defines no RLS policies; fresh-install policy application must be guaranteed.
- Recorded GAP-0049: static Prisma scan identified 30 FK columns without declared indexes among 55 relations; catalog/query-plan validation required before changes.
- Confirmed frozen architecture relies on company_id filters for operational DB isolation and warns of PostgreSQL table-owner RLS bypass. Production DB role not verified.
- Static source review only; no tests, DB connection, catalog query, migration, runtime or app code change. main untouched.


## 2026-11-28 — Cycle 01 Phase 17 backup/restore, API and deployment audit

- Added `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-17.md`.
- GAP-0050: backup scheduler is not started in inspected server bootstrap and compares a non-existent schema field (`backup_time` vs `schedule_time`).
- GAP-0051: Railway deploy runs a Central SQL migration on every start; migration errors are caught without a non-zero exit, allowing server startup to continue.
- GAP-0052: tenant backup only covers ready dedicated DB/schema; Central DB and MinIO files are excluded, include_files is unused, and restore drill is absent. Permanent deletion remains fail-closed.
- GAP-0053: dump artifacts are gzip-compressed but not application-layer encrypted before cloud upload (revalidates GAP-0035).
- GAP-0054: notification settings frontend route does not match the backend router mounts (revalidates GAP-0034).
- CI workflow definitions were inspected, but no current-HEAD workflow pass was verified. No app code, runtime, DB, backup, restore, migration, deployment, payment or customer-data operation was performed; main untouched.


## 2026-11-28 — Cycle 01 Phase 18 frontend/backend API contract mapping

- Added `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-18.md`.
- GAP-0055: employee address list endpoint requested by frontend is not declared by backend.
- GAP-0056: expense receipt upload path and multipart field differ between frontend and backend.
- GAP-0057: employee photo upload HTTP method differs (frontend POST, backend PUT).
- Reviewed core service/router prefixes for auth, employee, attendance, leave, payroll, compliance, dashboard, recruitment, performance, training, assets, expenses, settings, notifications and reports. This remains static route mapping; request/response and runtime verification pending.
- No application code, test, browser, DB, migration, deployment, backup, restore or payment operation performed; main untouched.


## 2026-11-28 — Cycle 01 Phase 19 onboarding/billing/platform API audit

- Added `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-19.md`.
- GAP-0058: Billing page order request fields differ from backend contract; Billing and onboarding also expect nested response data after the Axios interceptor already unwraps it.
- GAP-0059: onboarding payroll step calls missing `/payroll/salary-components` route.
- GAP-0060: dashboard/onboarding/Billing consumers double-unwrap API responses.
- Corrected GAP-0032: onboarding progress/save-step/complete routes now exist; missing salary-components endpoint remains.
- Corrected GAP-0033: company document upload/list/review endpoints now exist in mounted platform brand router; runtime verification remains pending.
- No app code, tests, browser, payment, DB, migration or deployment operation performed; main untouched.


## 2026-11-28 — Cycle 01 Phase 20 background jobs and runtime configuration

- Added `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-20.md`.
- GAP-0061: automation task queue is in-memory and has no startup recovery for persisted pending/running task rows.
- GAP-0062: environment template omits active ClamAV, customer DB, cloud tenant DB and Central direct URL variables; Razorpay settings documentation is stale.
- GAP-0063: MinIO credentials fall back to minioadmin/minioadmin and are not rejected by production startup validation.
- Health endpoint is process-only liveness, not dependency readiness. ClamAV upload scanning fails closed when unavailable.
- Source-only review; no app code, tests, services, DB, queue, backup, restore, migration, payment or deployment operation performed; main untouched.


## 2026-11-28 — Cycle 01 Phase 21 authentication and encryption audit

- Added `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-21.md`.
- GAP-0064: encryption helper retains a hard-coded fallback key; main server validates production env, but direct scripts/workers can bypass startup validation.
- GAP-0065: email-to-tenant resolution uses unordered LIMIT 1 despite multi-tenant email membership being allowed.
- Corrected stale security note: current authStore persist partialize excludes accessToken; it is memory-only and legacy values are purged.
- No app code, secret, DB, test, browser, migration or deployment operation performed; main untouched.


## 2026-11-28 — Cycle 01 Phase 22 P0 revalidation and gap reconciliation

- Added `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-22.md`.
- Reconfirmed GAP-0020 unscoped company WebSocket broadcast and GAP-0021 missing Razorpay webhook handler export.
- Corrected GAP-0030: operational RLS absence is intentional under frozen architecture; shared schema still requires company_id filters and negative tests.
- Recorded duplicate relationships across GAP-0034/0054, GAP-0035/0053, GAP-0006/0052, GAP-0032/0059 and GAP-0058/0060; GAP-0033 source-level endpoint absence superseded.
- No app code, runtime, test, DB, payment, migration or deployment operation performed; main untouched.


## 2026-11-28 — Cycle 01 plan drafted and independently verified

- Created `HRMS_Blueprint/cycles/CYCLE-01-PLAN.md` with P0/P1/P2 workstreams, dependencies, acceptance criteria, safety gates and a complete GAP-0001–GAP-0065 traceability matrix.
- Independent review Round 1 rejected the initial draft and required corrections R1–R8.
- Revised the plan; merged duplicate tasks, added missing HR route/navigation, legacy DB credential, encryption fallback and attendance metadata work, clarified pricing decision, and added access-token persistence regression test.
- Independent review Round 2 verified revised plan blob `7c3895a58e6553edaa4fdc346ed41be6e0ce4f4b`. Report: `HRMS_Blueprint/cycles/CYCLE-01-PLAN-VERIFICATION.md`.
- **Plan status: VERIFIED FOR IMPLEMENTATION PLANNING.** This does not authorize production migrations, deployments, real payments, destructive operations, customer DB connectivity or production key rotation.
- No application code changed in the plan/review work.


## 2026-11-28 — Cycle 01 Phase 23 P0 implementation

- Added `HRMS_Blueprint/cycles/CYCLE-01-IMPLEMENTATION-PHASE-23.md`.
- HRMS-D-001: WebSocket tickets now carry verified user/tenant/company identity; server socket registry and company/user delivery filter by exact tenantId + companyId. Event-notifier call sites propagate tenantId. Focused unit tests added. Live WebSocket integration remains pending.
- HRMS-C-002: current Razorpay webhook export and route wiring verified by router-load test. CI exposed an unterminated disabled PhonePe handler; removed dead commented implementation and closed handler.
- GAP-0021 missing-export defect marked Verified Closed; GAP-0066 added for the payment controller syntax blocker and verified closed.
- Backend Tests passed on exact SHA `97c60ad1ed3549d4c780c8506f871ada8e7cd1bb`: 171 tests, 166 pass, 0 fail, 5 skipped. This is not the latest branch HEAD; later auth/session commits require a fresh CI result.
- No production DB, real payment, live WS, migration, deployment or customer-data operation performed; main untouched.


## 2026-11-28 — Cycle 01 Phase 24 explicit tenant selection and session binding

- Added `HRMS_Blueprint/cycles/CYCLE-01-IMPLEMENTATION-PHASE-24.md`.
- HRMS-D-003: workspace choices are deterministic; no arbitrary tenant selection; frontend sends selected tenant UUID; backend checks request tenant; access/refresh tokens bind Central tenant and operational company IDs; refresh resolves signed tenant claims and rejects mismatch.
- GAP-0001 and GAP-0065 source fixes plus regression tests are implemented; remain Fixed — Awaiting end-to-end login/OTP/refresh verification.
- Backend Tests passed at SHA `3f495f016e8e56ecb6fc63770c836fc6e292ac7c`: 177 discovered, 172 passed, 0 failed, 5 skipped.
- Frontend Build passed at SHA `2b27b3c8a319f02a16b01f2fb9fd092d0cff380b`.
- Tenant migration inventory integration passed at SHA `3f495f016e8e56ecb6fc63770c836fc6e292ac7c`; it does not certify Central RLS.
- No production DB, real login, production token or customer-data operation performed; main untouched.


## 2026-11-28 — Cycle 01 Phase 25 Central RLS policy completion

- Added `HRMS_Blueprint/cycles/CYCLE-01-IMPLEMENTATION-PHASE-25.md`.
- Added `backend/db-migrations/20261128_central_rls_policy_completion.sql` with policies for all 17 Central Prisma models.
- Aligned `backend/prisma/central_schema.sql` with the same fresh-install policy set.
- Updated `rlsContext.js` and migration README with policy matrix and deployment safety gate.
- Added `central-rls-policy-parity.test.js`; backend CI passed at SHA `865d5f5d567f49b70967dbd82923047e7a870311` (183 discovered, 178 passed, 0 failed, 5 skipped).
- This is static source/CI evidence only. No live Central DB catalog, role ownership/BYPASSRLS, fresh install or migration execution was performed.
- Legacy Settings DB-config direct Prisma access is a precondition to resolve before rollout.


## 2026-11-28 — Cycle 01 Phase 25 Central RLS and CI

- Added Phase 25 RLS policy parity and zero-skip CI evidence in `HRMS_Blueprint/cycles/CYCLE-01-IMPLEMENTATION-PHASE-25.md`.
- All 17 Central Prisma models have RLS enabled and explicit policies in both incremental migration and fresh-install bootstrap.
- Added disposable PostgreSQL 16 Central/tenant DBs to backend CI; applies Central RLS migration only to test DB; creates non-owner app role; seeds auth/RLS fixtures.
- Backend Tests passed at SHA `c3790b43c30b5895fd2eb9b156ef939a54db2055`: 210 tests, 210 pass, 0 fail, 0 skipped. Auth middleware, RLS pooling, payroll, compliance and tenant migration integration tests executed.
- Tenant Migration PostgreSQL Integration also passed at the same SHA.
- GAP-0047/0048 are fixed in source with live role/catalog and clean-install comparison pending. GAP-0031 backend CI skip issue fixed; frontend E2E remains.
- Production Central RLS migration was not run. Legacy Settings direct Prisma access and actual deployed DB role ownership/BYPASSRLS remain rollout blockers.


## 2026-11-28 — Cycle 01 Phase 26 PostgreSQL migration baseline audit

- Added `HRMS_Blueprint/cycles/CYCLE-01-IMPLEMENTATION-PHASE-26.md`.
- Confirmed no canonical PostgreSQL Prisma migration history at `backend/prisma/migrations`.
- Legacy directory is misnamed `migrations     11223`; migration lock says MSSQL and initial migration is SQL Server DDL.
- Central and tenant schemas require separate migration histories because they target separate PostgreSQL databases.
- Railway invokes a Central SQL migration at app start; the script catches errors and continues, so a failed migration does not block startup.
- No DB connection, baseline generation, migration, deploy or customer-data operation performed.

---

## 2026-11-28 — Cycle 01 Phase 28 ownership regression increment

- Code commit: `2254f855b884deb51f7f7783d6acae17fd6523c3`.
- Attendance holiday deletion now scopes the holiday to company; controller maps non-owned/missing holiday to 404.
- Employee bank-account update/delete and document deletion now validate the employee's company and active state before child lookup/write.
- Payroll controller now passes `req.db` to getPayslip/updatePayslip/removeBonus; service binds payslips to company-owned runs/employees and bonuses to the requested run and company employee.
- Training detail employee join now filters by company and excludes foreign-company child records.
- Added `backend/test/ownership-regression.test.js`.
- Backend Tests run 46105770148: 258 tests, 258 pass, 0 fail, 0 skipped. Tenant Migration PostgreSQL Integration run 46105770068: 1 pass, 0 fail, 0 skipped.
- Frontend Build run 46104588048 passed at `cb3ebff3cc1fabd0c189ece8df09a01efcf82bd5`; compare confirms no frontend source changes since that SHA.
- Re-analysis: HRMS-A-010 and HRMS-D-004 remain open. HRMS-D-003 has a forgot-password arbitrary workspace selection residual (GAP-0065). No production operation performed.


## 2026-11-28 — Cycle 01 Phase 29 password-reset workspace binding

- Resumed the exact Phase 28 handoff task: `HRMS-D-003`, residual `GAP-0065`.
- Confirmed the forgot-password route used an unordered Central `LIMIT 1` membership fallback and could select the wrong workspace. The prior implementation also risked writing the reset token in `req.db` while delivering email through a different tenant client.
- Added `backend/shared/utils/passwordResetWorkspace.js` and `backend/test/password-reset-workspace.test.js`.
- Updated `backend/modules/auth/auth.routes.js` to require an eligible explicit workspace when membership is ambiguous, reject request-host/body mismatch, and use one selected tenant DB for reset-token storage and email delivery.
- Updated `frontend/src/pages/auth/ForgotPasswordPage.jsx` to display workspace choices for multi-membership emails and clear stale selections when the email changes.
- Code commits: helper `3a6a8f8d388c28346fb139a5f307afa1c7102328`; tests `ffca840d666112c3bcf63bdb08f86b0e24ce3be7`; backend route `1b3bc154b44b9bb796aaa7d6ce810ea5c01eea34`; frontend `2891a1107b66a754d7319dda0d43604465416272`; stale-selection fix `e644c3b5e233257c1359ed53b2daef4a1aa9dd5d`.
- Documentation report: `cycles/CYCLE-01-IMPLEMENTATION-PHASE-29.md`.
- Test execution and exact-head CI: **Pending / Not Verified**. Do not close GAP-0065 or HRMS-D-003 until these checks and authenticated password-reset E2E pass.
- No production DB connection, SQL, migration, deployment, real payment, credential change, destructive action or customer-data modification. `main` untouched.
- Next exact task after verification: resume `HRMS-D-004` operational ownership/query matrix and composite same-company FK review.


## 2026-11-28 — Cycle 01 Phase 30 PostgreSQL ownership inventory and OTP isolation

- Resumed HRMS-D-004 from the Phase 29 handoff.
- Created `cycles/CYCLE-01-POSTGRES-OWNERSHIP-INVENTORY-PHASE-30.md`: all 82 operational Prisma models and 17 Central models are classified by ownership/policy intent.
- New finding GAP-0067 (P1): OTP records were stored by raw email + purpose in the shared public operational schema. Phase 30 added `backend/shared/utils/otpIdentity.js`, used by both OTP creation and verification; route now passes the immutable Central tenant UUID into verification.
- Added `backend/test/otp-tenant-isolation.test.js` (six focused tests). Tests and exact-head CI have not yet been executed/observed; GAP-0067 is Fixed — Awaiting Verification.
- Central RLS helper and policy source review completed at static level. Production/deployed role ownership, superuser/BYPASSRLS, grants and live catalog evidence remain pending.
- HRMS-D-003 and HRMS-D-004 remain In Progress. Full query-by-query service/worker/report/export/WebSocket review and composite FK feasibility remain open.
- Phase 30 plan and independent plan verification: `cycles/CYCLE-01-PLAN-PHASE-30.md` and `cycles/CYCLE-01-PLAN-VERIFICATION-PHASE-30.md`.
- Code commits: `e884c37ad792c9f7c6c96797f5ba26761d83251e`, `9c73d007630c3447c7b7b7cb56ecad421233ba50`, `5d51ff1ff06c4616f64974f57d5c88565b9b0c5a`, `9e0432b1520622a5661874b492076f7186ec16c5`.
- No production DB connection, SQL, migration, deployment, payment, deletion, credential rotation or customer-data mutation. `main` untouched.


## 2026-11-28 — Cycle 01 Phase 31 tenant-indexed operational identity

- Re-analysis found GAP-0068: same email can exist under multiple operational companies, while Central user index maps only one user_id per email/Central tenant.
- Final source now resolves operational user by selected tenant's Central `central_user_index.user_id`, then binds the operational companyId. Password login, OTP and forgot-password no longer choose an arbitrary shared-public user by email.
- OTP identifier now includes Central tenant UUID + operational company UUID + normalized email.
- Added company identity and OTP regression tests. Full repo test execution, exact-head CI and authenticated E2E remain pending. Isolated helper smoke test passed 4/4; this is not full-suite evidence.
- Full multi-company membership selection remains blocked on a Central mapping schema and legacy backfill under HRMS-D-005. No migration was made.


## 2026-11-28 — Cycle 01 Phase 33 forgot-password resolver correction

- Focused auth source trace found a positional-argument defect: forgot-password passed the email in the `tenantId` slot and omitted the email argument required by `resolveCompanyForEmail(activeDb, tenantId, email, requestedCompanyId)`.
- Corrected the call and added a regression assertion for the exact argument order.
- Commits: route `3ea6243b82d7233cace326d55e4525263af720aa`; test `5fcb3f7d36bcc392cb5f14837ac6aee2dbb82d45`; plan `b544101883c09a92b9c51def7dedc7747d10d219`; plan verification `28ef6aa14826eb114ba6b2f73f964f1777494348`; report `07d5973b6fcd4d989c6a890671d6e07684ef77df`.
- Post-commit source re-fetch confirmed the corrected call and regression assertion. Test runner/full suite/exact-head CI/authenticated E2E were not run/verified. GAP-0069 is Fixed — Awaiting Verification; HRMS-D-003 remains In Progress.
- GAP-0068 remains blocked on the Central tenant-user-company mapping and trusted legacy backfill. HRMS-D-004 query-by-query audit remains pending; HRMS-D-005 remains blocked on canonical migration baseline and owner decisions.
- No DB, SQL, DDL, migration, deployment, payment, destructive action, credential change or customer-data operation. `main` untouched.


---

## 2026-11-30 — Cycles 34–36 Attendance audit and remediation

- Phase 34 completed the Attendance source/schema/API ownership slice and identified GAP-0070 (Prisma schema contract drift), GAP-0071 (duplicate Attendance endpoint/frontend contract drift) and GAP-0072 (shift assignment missing employee company validation).
- Phase 35 fixed the schema-contract mismatches without DDL: regularization, notification, effective shift lookup, shift grace fields, holiday fields and comp-off balance payload.
- Phase 36 fixed Settings shift assignment ownership: validates all requested employees under the authenticated company in one transaction, rejects mixed/foreign IDs before writes, and aligns ShiftAssignmentPage with /settings/shifts and /settings/shifts/:id/assign.
- Exact-head verification at 32573389b9e1a5cfee00d24a54ff4dade179aa08: Backend Tests 296/296 passed, 0 failed, 0 skipped (run 46314175038); PostgreSQL tenant migration integration 1/1 passed (run 46314175021); Frontend Build passed (run 46314175073).
- GAP-0070 and GAP-0072 Fixed — CI verified. GAP-0071 partially addressed; duplicate Attendance controller endpoints still need caller inventory and cleanup.
- HRMS-D-004 remains In Progress; this is one module slice, not completion of the 82-model ownership audit. GAP-0068 remains blocked on Central membership mapping; D-005 remains blocked on canonical migration baseline.
- No production DB, DDL, migration, deployment, payment or customer-data action occurred. main untouched.


## 2026-11-30 — Phase 37 audit progress
- Completed a bounded branch-source review of GAP-0071 consumers and route contracts; see `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-37.md`.
- Current ShiftAssignmentPage and SettingsPage use canonical Settings routes. AttendanceDashboardPage uses only attendance-record helpers. Legacy shift/holiday helpers remain exported and old Attendance routes remain mounted.
- Attendance controller updateShift, deleteShift and loadNationalHolidays still target missing service methods; equivalent Settings operations exist. GAP-0071 remains Open pending complete caller/external compatibility inventory.
- No application source changed in this phase. HRMS-D-004 remains In Progress; D-005 remains Blocked. `main` untouched.


## 2026-11-30 — Phase 38 audit progress
- Identified GAP-0073 (P1, Open / In Analysis): legacy Attendance shift/holiday write routes and canonical Settings routes apply different role, permission and setup-completion checks. Seed role labels and permission templates also differ from middleware allowlists. Source evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-38.md`.
- This is a source-confirmed policy inconsistency, not proof of a live exploit. No code changes; runtime role matrix and route-level tests remain required.


## 2026-11-30 — Phase 39 backup/recovery audit
- GAP-0006 evidence strengthened: tenant backup guard refuses shared storage, so Free/Trial public-schema tenants are not backed up by the inspected per-tenant service.
- GAP-0035 evidence strengthened: SQL dump is gzip-compressed and uploaded without application-layer encryption.
- Added GAP-0074 (P1): OneDrive app-only client-credentials flow calls delegated-only Microsoft Graph /me/drive endpoints.
- Added GAP-0075 (P1 evidence gap): inspected application provider flow supports Google Drive/OneDrive only; Syntern-managed backup coverage is not evidenced in the repo path.
- Account deletion remains fail-closed pending restore verification. No production DB, cloud drive, DDL, migration or deployment activity.


## 2026-11-30 — Phase 40 backup scheduler audit

- Confirmed GAP-0076: the standard `npm start` process enters through `backend/server.js`, which starts automation and billing schedulers but does not start `backupService.scheduleAll()`. No separate backup worker entry point appears in the inspected repository tree; external scheduling remains unverified.
- Confirmed GAP-0077: the backup scheduler ticks only at minute 00 each hour but compares against configured `HH:mm`, so non-zero-minute schedules cannot match.
- Added source audit report `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-40.md`. This was documentation-only; no code or runtime scheduler changes were made.
- Exact source-head CI at `e9953447c885e29adf2d2a507720faca23957bba`: Backend Tests and Tenant Migration PostgreSQL Integration succeeded. No scheduler-specific runtime test or restore drill was performed.
- GAP-0006, GAP-0035, GAP-0074 and GAP-0075 remain open. Permanent deletion remains blocked pending independent restore verification.


- Phase 40 deployment-safety addendum: GAP-0078 (P1) confirms Railway's checked-in start command runs a Central compatibility SQL runner before the server. The runner executes SQL statements individually and catches errors so startup continues; transaction atomicity is not guaranteed. It may select `CENTRAL_DIRECT_URL`. No deployment or SQL was executed. See `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-40.md`.


## 2026-11-30 — Phase 41 current-source reconciliation and roadmap

- Added `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-41.md` to correct stale architecture statements against current source.
- Confirmed tenant middleware and signup now use the storage resolver/lifecycle lease; confirmed auth carries separate Central tenantId and operational companyId. Remaining membership mapping, legacy classification, provisioning recovery, paid promotion and migration baseline blockers remain open.
- Strengthened GAP-0077: backup schema defines `schedule_time`, but scheduler reads `backup_time`; scheduler cadence is ignored and its cron runs only at minute 00.
- Added GAP-0079: plan catalog and calculator still accept employee caps/overage despite the owner-approved fixed-plan/no-employee-limit policy. Checkout and monthly renewal also use different employee-count sources.
- Created Phase 41 full audit completion/implementation roadmap and independent plan verification. Plan is verified as a controlled roadmap; the full module audit is **not complete** and implementation is not production-authorized.
- Railway connector access exposed one workspace with zero accessible projects; deployment-level backup/scheduler evidence remains Unknown / Not Verified.
- Exact source head `30e5451ac1344337e2698b455aa9bed2761fd93c`: Backend Tests run `46328159791` success; Tenant Migration PostgreSQL Integration run `46328159792` success. These do not verify live DB, scheduler runtime, backups/restores, browser E2E or production readiness.
- No application code, tests manually executed, DB, SQL, DDL, migration, payment, deployment, credential, customer data or destructive action was changed/performed. `main` untouched.


- Additional Phase 41 finding GAP-0080: Trial entitlement helper grants only selected plan modules and selected add-ons; onboarding defaults add-ons to empty. This conflicts with owner-approved full-feature 90-day Trial. Added HRMS-41-033 to the verified roadmap. No code changed.


## Phase 42 — 2026-11-30

- Source audit batch 2: HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-42-BATCH-2.md; six module areas partially traced; GAP-0082 through GAP-0086 recorded.
- Analysis remains incomplete; continue the 82-model ownership ledger and remaining module/worker/integration review.


## Phase 42 — 2026-11-30 (batch 3)

- Partial Settings/Organization/Roles review completed. Added GAP-0087 for missing settings.view permission on GET departments/designations/branches. Employee exit/FnF helper is unmounted in the inspected server tree and contains company-blind methods; do not enable without company context.
- Evidence: cycles/CYCLE-01-SOURCE-AUDIT-PHASE-42-BATCH-3.md. Analysis remains incomplete; continue remaining module and 82-model query tracing.


## Phase 42 — 2026-11-30 (batch 4)

- Partial Compliance/Automation/KYC audit completed. Compliance run lookup scope is present; payslip child integrity filter remains open. Added GAP-0088 through GAP-0091 for automation task authorization/cancellation and Central KYC contact verification/link company checks.
- Evidence: cycles/CYCLE-01-SOURCE-AUDIT-PHASE-42-BATCH-4.md. Analysis remains incomplete; continue remaining modules and the 82-model query-path ledger.


## Phase 42 — 2026-11-30 (batch 5)

- Dashboard source review found company_id omitted from all key dashboard stats and audit activity queries (GAP-0092 P1). Communication API wiring for announcements/surveys was not found in the standard server tree (GAP-0093 P2; launch scope confirmation required).
- Evidence: cycles/CYCLE-01-SOURCE-AUDIT-PHASE-42-BATCH-5.md. Continue remaining module and 82-model query tracing.


## 2026-11-30 — Cycle 01 Phase 43 employee-owned child integrity audit

- Added `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-43.md` after re-reading the current operational Prisma schema and focused Attendance, Leave, Payroll, Performance, Training, Assets and Expenses service paths.
- Static schema scan confirms 82 operational models and identifies 31 models with an `employee_id` field. This is a model inventory, not complete query-path certification.
- Added GAP-0094 (P2): `employee_shifts` lacks a declared employee relation/company key, and Attendance/Leave shift reads do not constrain the related shift to the authenticated company. The standard Settings assignment writer was previously reviewed as validating both company-owned employees and shift; current malformed data is not established.
- Strengthened GAP-0046 with additional employee-owned same-company relation pairs; strengthened GAP-0081 salary-structure read/write checks and GAP-0083 expense employee-summary scoping.
- Leave balance, payroll salary, performance and expense child paths contain additional defensive-integrity follow-ups documented in Phase 43; no separate exploit is asserted where normal writers validate the parent.
- No application source or tests changed; no tests executed. No DB/SQL/DDL/migration/deployment/payment/credential/customer-data action. `main` untouched.
- HRMS-D-004 and full source audit remain In Progress. Next: complete remaining 82-model query paths, then raw SQL, workers, imports/exports, WebSockets and platform-admin routes. No implementation before audit and task-level plan verification.


## 2026-11-30 — Cycle 01 Phase 44 background-worker and scheduler audit

- Added `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-44.md`.
- Strengthened GAP-0061: the automation queue is process-local; enqueue immediately starts in-memory work; startWorker is log-only and performs no persisted-task recovery. Restart can lose queued payloads while DB task rows remain non-terminal; concurrency is per process.
- Revalidated GAP-0076/GAP-0077: standard server startup does not call the backup scheduler, and the scheduler still reads `backup_time` while Central Prisma defines `schedule_time` and `schedule`.
- Billing cron registration exists at source (00:05 renewal, 01:00 overdue) without an explicit timezone. Deployment timezone, replica count and actual execution remain Not Verified.
- No application source/tests/DB/SQL/DDL/migration/deployment/payment/credential/customer-data action. No tests executed; `main` untouched.
- HRMS-D-004/full audit remain In Progress. Next: finish model/query paths, then raw SQL, imports/exports, WebSockets and platform-admin operations.

## 2026-11-30 — Cycle 01 Phase 45 platform privilege, WebSocket and data-exchange audit

- Added `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-45.md`.
- Added GAP-0095 (P1): tenant-controlled role name `super_admin` can satisfy the platform-admin gate because the gate accepts JWT role name as an alternative to the Central `is_platform_admin` flag. Full source chain reviewed; no runtime exploit executed. This is a release blocker.
- Added GAP-0096 (P1): employee CSV export requires `employees.view` rather than the distinct `employees.export` permission and exports employee personal data.
- Added GAP-0097 (P2): CSV export does not neutralize spreadsheet formula prefixes.
- Added GAP-0098 (P2): WebSocket one-time tickets are held in process-local memory; multi-replica routing can cause fail-closed connection failures.
- Added GAP-0099 (P2): public branch-link request lacks authenticated target-tenant admin/proof-of-control; pending duplicate GSTIN rows may block legitimate requests.
- Strengthened GAP-0046: direct employee create/update writes branch/department/designation IDs without explicit same-company parent validation. Bulk import uses company-filtered name maps.
- Workbook schema/validator files are not wired to an XLSX route in the inspected standard server tree. Selected raw SQL builders use bound values/fixed identifiers; repository-wide SQL review remains incomplete.
- No app source/tests/DB/SQL/DDL/migration/deployment/payment/credential/customer-data operation. No tests executed; `main` untouched.
- HRMS-D-004/full source audit remain In Progress. Next: continue platform-admin handler/raw SQL and route/service coverage, then consolidate plan only after audit completion.


## 2026-11-30 — Cycle 01 Phase 46 source audit

- Added `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-46.md` (documentation-only).
- Strengthened GAP-0095: the same tenant-role `super_admin` bypass appears in plan administration and company-document review authorization.
- Added GAP-0100 P1: subscription admin route permits tenant role `Admin` to target caller-supplied tenantId; Central RLS helper scopes the selected tenant but does not authorize the caller's selection. Pricing/invoice cross-tenant access and pricing mutation risk.
- No tests executed; no application code, DB, SQL/DDL, migration, deployment, payment, credentials or customer data changed. `main` untouched. Full audit remains In Progress.


## 2026-11-30 — Cycle 01 Phase 47 billing/payment source audit

- Added `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-47.md` (documentation-only).
- Added GAP-0101 P2: paid-subscription expiry uses native `Date.setMonth` and can roll month-end dates into the following month; renewal helper uses clamped calendar arithmetic. Unify and test.
- Revalidated GAP-0100 P1 subscription admin target-tenant authorization gap.
- Static positive Razorpay controls reviewed; no live gateway requests, payments or webhook tests.
- No tests executed; no application code, DB, SQL/DDL, migration, deployment, payment, credentials or customer data changed. `main` untouched. Full audit remains In Progress.


## 2026-11-30 — Cycle 01 Phase 48 migration inventory audit

- Added `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-48.md` (documentation-only).
- Added GAP-0102 P2: migration inventory's declared-FK-only cross-tenant scan does not certify scalar logical references without FK constraints; requires expected-reference manifest and same-company validation.
- Confirmed `copyAllowed: false` and permanent deletion fail-closed before DB resolution/backup/destructive SQL in inspected source.
- No tests, tenant DB connection/inventory run, application code, DB, SQL/DDL, migration, deployment, payment, credentials or customer data changed. `main` untouched. Full audit remains In Progress.


## 2026-11-30 — Cycle 01 Phase 49 platform tenant administration audit

- Added `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-49.md` (documentation-only).
- Added GAP-0103 P2: platform tenant notification handlers select an arbitrary company configuration with unqualified `findFirst()`; create may substitute Central tenantId for operational companyId. Requires explicit validated company selection or a true tenant-wide model, plus two-company tests.
- Revalidated GAP-0095 P1 platform role-name bypass and GAP-0100 P1 subscription target-tenant authorization; both remain open.
- Selected Central admin raw SQL builders use bound values/fixed identifiers; no injection found in the inspected subset. This is not repository-wide certification.
- No tests, application code, DB, SQL/DDL, migration, deployment, payment, credentials or customer data changed. `main` untouched. Full source audit remains In Progress.


## 2026-11-30 — Cycle 01 Phase 50 operational scalar-reference audit

- Added `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-50.md` (documentation-only).
- Schema-led discovery scan identified 29 candidate models with scalar ID-like fields lacking local Prisma relations; this is a candidate list, not a reviewed expected-reference manifest.
- Added GAP-0104 P1: Recruitment requisition create/update accepts department/designation/branch IDs without same-company validation; candidate conversion propagates requisition department/designation IDs into employee rows.
- Added GAP-0105 P2: Training create accepts trainer employee and target department IDs without same-company validation.
- Training nomination employee validation and requisition parent-row scoping are positive controls, but do not cover these scalar reference fields.
- No tests, application code, DB, SQL/DDL, migration, deployment, payment, credentials or customer data changed. `main` untouched. Full 82-model audit remains In Progress.


## 2026-11-30 — Cycle 01 Phase 51 attendance/leave and payroll/FnF audit

- Added `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-51.md` (documentation-only).
- Added GAP-0106 P1: payroll `processRun` deletes payslips, creates replacements, updates run totals/status and marks encashments paid through separate non-transactional writes. Requires atomicity, concurrency/state guards and failure-injection tests.
- Added GAP-0107 P2: payroll consumes eligible leave encashments and marks them paid without writing the generated `payslip_id`; encashment creation currently fails closed, so this is conditional on legacy/pre-existing rows.
- Confirmed regularization and overtime approval paths validate employee/company ownership; payroll bonus create/remove validates run and employee company.
- `compoff_records` is dormant in searched executable paths; active comp-off accrual updates leave_balances. Employee exit/FnF helper remains unmounted and company-blind. GAP-0094 employee-shift and GAP-0081 salary-structure ownership remain open.
- No tests, app code, DB, SQL/DDL, migration, deployment, payment, credentials or customer data changed. `main` untouched. Full audit remains In Progress.


## 2026-11-30 — Cycle 01 Phase 52 remaining scalar references and mounted route audit

- Added `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-52.md` (documentation-only).
- Added **GAP-0108 P1**: mounted audit-log root list/count filters omit authenticated `company_id`; export and detail routes in the same router are company-scoped. Require unconditional company filter and two-company regression tests.
- Revalidated **GAP-0046 P1**: direct employee create/update still accepts department/designation/branch/reporting-manager IDs without same-company parent checks. Bulk-import lookup maps are company-filtered but do not protect direct writes.
- Revalidated **GAP-0102 P2**: migration inventory's FK traversal does not certify scalar logical references without declared constraints; copy remains disabled.
- Expense detail exposes same-company claims to all users with `expenses.view`; intended HR visibility remains unverified pending authoritative role matrix. No separate gap assigned.
- Compliance filings are company-scoped; `compliance_files` is schema-only in the inspected mounted compliance flow. Announcement mark-read helper is not wired by the standard server's mounted notification router; surveys module/routes were not found in the standard route tree. Keep these dormant/unwired or Unknown / Not Verified.
- Backup helper's companyId-to-Central-tenant-ID mapping remains a dormant risk under the previously documented unmounted/schedule-mismatched backup scheduler; do not activate before identity mapping is corrected.
- Exact starting-head CI lookup returned no status entries and no commit-associated PR workflow runs. No tests executed. No app code, DB, SQL/DDL, migration, deployment, payment, credentials or customer-data operations. `main` untouched. Full audit and task-level plan verification remain In Progress.


## 2026-11-30 — Cycle 01 Phase 53 payroll reimbursement and audit writer trace

- Added `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-53.md` (documentation-only).
- Payroll `processRun` does not read `expense_claims` or write expense reimbursement state/`payslip_id`; it processes leave encashments and bonuses. The expense payslip scalar is schema/blueprint-only in the inspected backend. Whether reimbursement remains a launch requirement is Unknown / Not Verified; no new gap ID assigned.
- Traced employee, employee update-request, attendance and automation/KYC audit writers. Active inspected writers include company and actor IDs. Generic `shared/utils/auditLog.js` is a legacy mismatch (no company ID and obsolete payload fields); no branch-local caller established.
- Automation index and server mount root automation plus KYC routers. KYC audit helper calls are mounted and company-scoped. Event notifier calls notification service `create` with company context; standard notification controller/markRead remains unmounted.
- Revalidated GAP-0108 (audit list read scope), GAP-0046, GAP-0102 and GAP-0107; no new active vulnerability added.
- Inspected payroll integration and WebSocket scope tests; did not execute. No app code, DB, SQL/DDL, migration, deployment, payment, credential, provider or destructive operation. `main` untouched. Full audit and task-level plans remain In Progress.

## 2026-11-30 — Cycle 01 Phase 54 Central KYC identity audit

- Added `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-54.md` (documentation-only).
- Added **GAP-0109 P1**: both active KYC employee-link handlers accept an employee UUID without checking that the employee belongs to the authenticated operational company. Central KYC stores the employee UUID but no company context; tenant-scoped lookup is not sufficient for a multi-company workspace.
- Positive controls: auth and tenant resolver keep Central tenant ID separate from operational company ID; Central KYC lookups use tenant predicates and transaction-scoped RLS. These controls do not validate the operational employee link.
- KYC route is reachable through the mounted automation index; the root automation router also contains a duplicate legacy KYC link path with the same missing validation.
- Inspected Central KYC isolation/link migrations, Central Prisma schema, migration inventory and focused tests. Existing migration inventory remains FK-based and does not certify scalar logical references (GAP-0102).
- `central-kyc-tenant-isolation.test.js` and `tenant-migration-inventory.test.js` inspected, not run. Exact starting-head CI had no status entries and no associated workflow runs.
- No application code, tests, DB, SQL/DDL, migration, deployment, payment, credentials or customer data changed. `main` untouched. Full audit remains In Progress.

## 2026-11-30 — Cycle 01 Phase 55 Central/platform audit attribution

- Added `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-55.md` (documentation-only).
- Added **GAP-0110 P2**: both invalid Razorpay signature call sites in payment verification have a resolved Central tenant ID but do not pass it to `billingLogger.logInvalidSignature`; the wrapper also fails to forward tenantId, so Central `billing_events.tenant_id` is written null.
- Revalidated **GAP-0095 P1**: platform admin router still accepts tenant role label `super_admin` as an alternative to Central-sourced `is_platform_admin`.
- Positive controls: platform plan catalog uses global platform context; billing renewal invoices explicitly carry tenant_id; tenant migration jobs carry tenant_id and requester email. Stable actor UUID for platform migration history remains an audit-contract decision, not a confirmed gap.
- No tests executed; no runtime/DB, SQL/DDL, migration, deployment, payment, credential, provider or customer-data operation. No application code changed; `main` untouched. Full audit remains In Progress.


## Cycle 01 Phase 56 — remaining audit-writer and platform authorization review (2026-11-30)

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-56.md`; documentation-only commit `0ed2b87a94bbfe86bbfe6204e1285cdbe5e09c50`.
- Revalidated GAP-0108 (audit-log list/count company scope), GAP-0095 (JWT role-name platform-admin bypass), GAP-0100 (subscription admin target-tenant authorization) and GAP-0102 (scalar-reference inventory limitations). No duplicate gap ID added.
- Additional active audit writers inspected in employee, employee update-request, attendance, leave and automation paths include company and actor IDs. Generic `shared/utils/auditLog.js` remains legacy/dormant and schema-incompatible; no active caller established.
- Inspected auth middleware and tests: Central admin lookup is server-side, but platform admin route still has the JWT role-name alternative. Existing auth integration test does not cover that route guard.
- Selected payroll, employee extended profile and KYC scalar-reference paths reviewed; full 29-model expected-reference ledger remains incomplete.
- No tests executed; no application code, database, SQL/DDL, migration, deployment, payment, credentials or customer data changed. `main` untouched.


## Cycle 01 Phase 57 — scalar-reference lifecycle follow-up (2026-11-30)

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-57.md`; documentation-only report commit `bade5b07ec3401e977f1032732a41782a61e5bee`.
- Revalidated GAP-0024 (Recruitment interview feedback ownership/assignment), GAP-0094 (employee-shift read ownership), GAP-0106 (payroll atomicity), GAP-0107 (leave encashment payslip linkage) and GAP-0102 (incomplete scalar-reference manifest).
- Selected positive controls: settings shift-assignment writer checks employees and shifts under the same company; payroll bonus paths resolve payroll run and employee under company scope; compliance filing reads/writes include company predicates.
- FnF service is dormant/unwired in inspected standard employee routes; no mounted compliance-file CRUD writer/reader was established. No gap assigned from dormant/schema-only code alone.
- No tests executed; no app code, DB, SQL/DDL, migration, deployment, payment, credential or customer-data operation. `main` untouched.


## Cycle 01 Phase 58 — Training, Assets, Expenses and scalar-reference review (2026-11-30)

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-58.md`; report commit `1749cbd125825f34cd24c80a1cbd5d7cb887c4ae`.
- Revalidated GAP-0028 (receipt upload validation/scanning), GAP-0046 (expense claim employee reference), GAP-0083 (expense item-to-claim authorization), GAP-0084 (asset branch ownership) and GAP-0105 (training trainer/department references).
- Training child write paths now contain company-owned training and employee checks; existing focused test file covers selected cases, but no tests were run. GAP-0026 remains Fixed — Awaiting CI/E2E. Asset allocation/by-employee paths have ownership controls; return integrity/corruption coverage remains incomplete under GAP-0027.
- Compliance filing/TDS selected paths showed company/identity anchoring. Announcement read controller/helper is not mounted in inspected standard server routes; OTT tenant-binding trace remains follow-up.
- No application code changed and no tests, database, SQL/DDL, migration, backup/restore, deployment, payment, credentials or customer-data operation was performed. `main` untouched.


## Cycle 01 Phase 59 — OTT tenant-switch identity binding review (2026-11-30)

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-59.md`; report commit `ca9139f9ea7fd8bc3f1412124df766f73b7df53d`.
- Added **GAP-0111 P1**: OTT creation trusts request-body user ID/subdomain/token without binding to authenticated principal and approved target membership; exchange ignores stored subdomain and queries active user by ID alone before signing a fresh token. Client-supplied token fallback is also not verified by exchange handler.
- Remediation must preserve the approved one-login/multiple-company experience while enforcing explicit active membership and immutable Central tenant + operational company binding.
- No OTT-specific test file was found in the inspected backend test tree. No tests executed; no app code, database, SQL/DDL, migration, deployment, payment, credential or customer-data operation performed. `main` untouched.


## Cycle 01 Phase 60 — schema-only candidate disposition (2026-11-30)

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-60.md`; report commit `7b32a13a951a16f6ba5c7d5e3b16f6857c667786`.
- Classified comp-off, surveys, sync-conflict logs, training certificates and announcement-read helpers against Prisma schema and inspected standard route/service tree. No new gap assigned; schema presence alone is not an active route defect.
- Reconfirmed duplicate operational/Central backup_config models and backup_time vs schedule_time mismatch; remains tracked under GAP-0050/GAP-0052/GAP-0006.
- No tests executed; no app code, DB, SQL/DDL, migration, backup/restore, deployment, payment, credential or customer-data operation. `main` untouched.


## Cycle 01 Phase 61 — platform-admin route guard inventory (2026-11-30)

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-61.md`; report commit `46e600b9be1eb1b7b99ea0f6adc67db87dd419c9`.
- Revalidated GAP-0095 across three separately mounted guards: platform admin router, Plans router and company-document reviewer guard. All allow JWT-derived `role === 'super_admin'` as an alternative to Central `is_platform_admin`.
- Revalidated GAP-0100: subscription pricing/invoice routes allow JWT roles `super_admin` or `Admin` and accept path target tenant IDs as RLS context without binding target to caller identity.
- Required fix is shared Central-identity guard and explicit target tenant authorization tests. No code or tests changed/executed.


## 2026-11-30 — Cycle 01 Phase 62 source-audit checkpoint

- Added `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-62.md` and updated the master gap register, module tracker and continuation handoff.
- Added GAP-0112 P2: Attendance bulk-mark and Leave manual-accrual audit writers use `meta`, which is absent from the current Prisma `audit_logs` model; both writes are caught and lost.
- Revalidated GAP-0110 Central Razorpay invalid-signature tenant attribution; migration-job requester attribution remains email-only pending an owner-approved stable actor contract.
- Revalidated GAP-0095, GAP-0100 and GAP-0099 platform/tenant authorization boundaries; GAP-0108, GAP-0109, GAP-0111 and GAP-0046 remain open.
- The exact starting branch head was verified as `2459598f26fd253856f19d25a1e7f19b1641cba7`; it was identical to the supplied last-verified commit. Documentation commits created in this batch are listed in the continuation handoff.
- No tests executed; no application code changed. No DB, SQL/DDL, migration, deployment, payment, provider, credential or destructive operation. `main` untouched.
- Full source audit, complete branch-specific audit-writer certification, expected-reference manifest and task-level implementation plan verification remain In Progress. Application implementation remains blocked.


## 2026-11-30 — Cycle 01 Phase 63 source-audit checkpoint

- Added `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-63.md`; revalidated the master risk register and module tracker.
- Completed a branch-source pass over mounted operational audit writers, both mounted KYC route implementations, audit readers, Central billing_events writer/call sites, migration job attribution, and platform route mounts/guards.
- Central billing_events has one application writer and two observed Razorpay invalid-signature call sites; no successful lifecycle producer was found in inspected branch source. Event taxonomy remains an owner-approved scope decision; no new risk ID assigned.
- Confirmed Central billing_events lacks actor principal fields; migration job requester is email-only; Central document review records reviewer UUID.
- Revalidated GAP-0095, GAP-0100, GAP-0099, GAP-0108, GAP-0110 and GAP-0112. No new gap ID assigned.
- No tests executed. No app source/test code changed. No database, SQL/DDL, migration, deployment, payment/provider, credential or destructive operation. `main` untouched.
- Branch starting head for Phase 63 was verified as `21e63f04a83dc7d73623486765b7f7f93a2b19ef`. Final docs-only head and each documentation commit will be independently fetched and compared.
- Full repository-wide writer certification, 82-model expected-reference ledger, complete source audit and task-level implementation roadmap remain In Progress. Implementation remains blocked pending audit completion and independent roadmap verification.


## 2026-11-30 — Cycle 01 Phase 64 source-audit checkpoint

- Added `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-64.md` and revalidated the master risk register/module tracker.
- Branch-tree inspection covered backend modules, shared sources, scripts, middleware and tests; targeted direct source tracing covered Automation queue/KYC worker and Billing cron/service startup and writes.
- Revalidated GAP-0061, GAP-0076 and GAP-0089; strengthened GAP-0088 with evidence that persisted KYC result payloads are returned by task formatting without HR/creator-level access controls.
- Identified differing KYC datasource fallback rules and default PrismaClient fallback when the queue receives no URL; deployment/resolver trace remains required before classifying as a new risk.
- No application source/test code changed. No tests/CI, runtime requests, DB/SQL/DDL/migrations, backup/restore, deployments, payments, provider calls, credentials or destructive operations. `main` untouched.
- Audit, complete route/company authorization matrix, direct-writer certification, expected-reference ledger and final implementation roadmap remain In Progress. Application implementation remains blocked pending independent audit/roadmap verification.

## 2026-11-30 — Cycle 01 Phase 65 source-audit checkpoint

- Added cycles/CYCLE-01-SOURCE-AUDIT-PHASE-65.md; updated master risk register and module tracker.
- Traced tenant middleware through storage resolver, both mounted KYC start routes, queue and worker. Middleware resolves tenant storage correctly but routes try undocumented Prisma req.db._datasources introspection and fall back to global/default environment URLs.
- Added GAP-0113 P1 for possible KYC worker routing to a fallback database rather than the resolved tenant datasource. Worker task reads/writes are by task ID without company predicate; no runtime cross-tenant access was demonstrated.
- Prisma package lock resolves 6.19.3; official v6 reference documents constructor datasource override, not a public _datasources getter. Runtime property/deployment configuration not inspected.
- No application source/test code changed. No tests/CI, runtime requests, database/SQL/DDL/migrations, backup/restore, deployments, payments/provider calls, credentials or destructive operations. main untouched.
- Complete source audit, writer certification, route/company authorization matrix, expected-reference ledger and independently verified implementation roadmap remain In Progress. Application implementation remains blocked.

## 2026-11-30 — Cycle 01 Phase 66 source-audit checkpoint

- Added cycles/CYCLE-01-SOURCE-AUDIT-PHASE-66.md; revalidated master risk register and module tracker.
- Enumerated the exact working-branch repository tree (526 blobs, not truncated) and traced operational audit writers, Central billing_events, payment_webhook_events and selected Central/tenant raw SQL write paths.
- Confirmed payment_webhook_events has a single active writer in handleWebhook. Inbox operations are wrapped in withPlatformAdminRLS; invoice/subscription settlement uses tenant-scoped or platform-admin transactions with conditional state transitions.
- Confirmed Central billing_events remains a single-writer security-event stream in observed code; two invalid-signature call sites omit tenantId under GAP-0110. Lifecycle event taxonomy remains an owner decision.
- Revalidated GAP-0108, GAP-0112 and GAP-0113; no new numbered gap assigned. Full end-to-end webhook inbox/idempotency/concurrency/RLS tests are absent from the inspected test tree and must be included in the implementation acceptance suite.
- No application source/test code changed. No tests/CI, runtime requests, DB/SQL/DDL/migrations, backup/restore, deployment, payments/provider calls, credentials or destructive operations. main untouched.
- Route/company authorization matrix, expected-reference ledger, complete source audit and independently verified implementation roadmap remain In Progress. Application implementation remains blocked.

## 2026-11-30 — Cycle 01 Phase 67 source-audit checkpoint

- Added cycles/CYCLE-01-SOURCE-AUDIT-PHASE-67.md; updated master risk register and module tracker.
- Verified Phase 66 HEAD was unchanged at Phase 67 start. Enumerated 614-blob working-branch tree (not truncated), server mount order and all 27 module route files.
- Recorded module-by-module auth/permission patterns and sampled service ownership checks. Leave/Performance self-service derives employee IDs from authenticated identity and applies company-owned employee/cycle checks; Settings mutations use setup/admin/action guards and company-scoped services.
- Revalidated GAP-0095, GAP-0099, GAP-0100, GAP-0108, GAP-0109, GAP-0111 and GAP-0113. No existing issue closed and no new numbered gap assigned.
- GST routes are mounted without route auth; public API intent needs owner confirmation. Request-body tenantId can be written to optional GST audit attribution; never trust that field as verified tenant identity.
- No app source/tests changed; no tests/CI/runtime requests, DB/SQL/DDL/migrations, backups, deployments, provider calls, payments, credentials or destructive operations. main untouched.
- Service-level actor/target review, expected-reference ledger, migration/datasource reconciliation and independent implementation-roadmap verification remain In Progress. Application implementation remains blocked.

## 2026-11-30 — Cycle 01 Phase 68 source-audit checkpoint

- Added cycles/CYCLE-01-SOURCE-AUDIT-PHASE-68.md; updated risk register, module tracker and continuation handoff.
- Verified branch was identical to Phase 67 final HEAD at start. Recursive tree: 528 blobs, not truncated.
- Compared operational Prisma schema (83 models), Central Prisma schema (17 models), Central SQL baseline and selected Central additive migrations.
- Established identity-domain rule: Central tenants.id is not operational companies.id. Central central_user_index.company_id and Central backup_config/tenant_db_config.company_id reference tenants.id.
- Initial scalar-reference ledger identifies model fields with no Prisma relations, single-column relations that do not enforce same-company equality, cross-database KYC references, polymorphic IDs and opaque JSON/string ID lists.
- GAP-0102 remains open; no new numbered gap and no risk closed. KYC uniqueness is migration-dependent; payment_orders SQL FKs exist despite missing Prisma relation declarations.
- No tests, CI, Prisma validation, DB catalog query or tenant inventory run. No app/schema/SQL/migration changes; main untouched.
- Remaining work: source writer/reader reconciliation for scalar refs; full SQL DDL vs Prisma alignment; datasource lifecycle; final expected-reference manifest and independently verified implementation roadmap. Implementation remains blocked.

## 2026-11-30 — Cycle 01 Phase 69 source-audit checkpoint

- Added cycles/CYCLE-01-SOURCE-AUDIT-PHASE-69.md; updated risk register, module tracker and continuation handoff.
- Verified Phase 68 final HEAD was unchanged at start.
- Traced selected active scalar-reference paths in Assets, Expenses, Payroll, Recruitment, Training, Employees, Attendance and Leave.
- New GAP-0114 P2: six mounted Recruitment interview/offer handlers pass arguments inconsistent with service signatures and omit request-scoped Prisma db. Runtime not executed; required fix also includes company/object scope. GAP-0024 feedback authorization remains separate.
- Revalidated GAP-0027, GAP-0028, GAP-0046, GAP-0083, GAP-0084, GAP-0094, GAP-0102, GAP-0105, GAP-0106 and GAP-0107. No existing issue closed.
- No tests/CI/runtime requests/DB/SQL/DDL/migrations/backups/deployments/provider calls/payments/credentials/destructive operations. No application source/test/schema/SQL changed. main untouched.
- Remaining: complete scalar-reference caller reconciliation, compare SQL DDL and Prisma schemas, reconcile datasource lifecycle, and independently verify migration-ready manifest and implementation roadmap. Implementation remains blocked.


## 2026-11-30 — Cycle 01 Phase 70 SQL / Prisma reconciliation checkpoint

- Added `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-70.md`; updated the risk register, module tracker and continuation handoff.
- Verified the working branch was unchanged from Phase 69 at start (HEAD `8704209140a2253e4047b2a6138388b0557dbbfd`).
- Static comparison found 17 Central Prisma models and 17 Central bootstrap tables with no missing model field names; Central RLS completion covers all 17 tables. This is not a live database/catalog or RLS-role verification.
- New **GAP-0115 P1**: malformed PL/pgSQL dollar-quote delimiter in the tenant migration-job trigger definition in both `20261125_tenant_migration_jobs.sql` and `central_schema.sql`. Neither SQL artifact was executed.
- Revalidated **GAP-0003 P0**: operational Prisma is PostgreSQL but the legacy migration lock/provider and initial migration remain MSSQL/SQL Server; no canonical PostgreSQL tenant baseline exists. The package `migrate` script still invokes Prisma migrate dev and must remain unused until corrected.
- Central KYC uniqueness remains dependent on the tenant-isolation migration; Central upgrade, KYC isolation, employee link, migration-job table, provisioning lease and RLS completion are separate artifacts with dependencies. A single versioned migration manifest and drift gate are still needed.
- No tests, Prisma validation, SQL execution, database catalog inspection, migrations, backup/restore, deployment, payments/provider calls, credentials or destructive operations. No application/schema/SQL/migration changed. `main` untouched.
- Next: reconcile Central and operational datasource lifecycle and worker connections, finish active scalar-reference writer/reader coverage, then independently verify the migration-ready manifest and final implementation roadmap. Implementation remains blocked.


## 2026-11-30 — Cycle 01 Phase 71 datasource lifecycle checkpoint

- Added `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-71.md`; updated risk register and module tracker.
- Verified branch was unchanged from Phase 70 final HEAD before starting.
- Revalidated **GAP-0113 P1**: KYC routes use undocumented Prisma private datasource state and global/default environment fallbacks instead of an explicit trusted target from tenant middleware; queue creates another Prisma client and worker can default to `new PrismaClient()`.
- Added **GAP-0116 P2**: process-local tenant Prisma client map is unbounded and has no eviction/disconnect-all/shutdown lifecycle. Unique paid-schema and customer-managed database URLs can create distinct cached clients/pools. Three separate Central client singletons target the same Central URL.
- Confirmed `tenantSessionMiddleware` is intentionally a no-op; Central RLS queries use transaction-scoped helpers and operational isolation uses the selected tenant DB/schema. This is not recorded as a defect.
- Auth and platform-admin temporary clients generally disconnect in inspected paths; consistent finally-based cleanup and exception-path tests remain required.
- No tests, Prisma validation, runtime requests, DB probes, SQL/DDL/migrations, backup/restore, deployment, payments/provider calls, credentials or destructive operations. No app source/test/schema/SQL changes; `main` untouched.
- Next: finish active scalar-reference writer/reader reconciliation and the expected-reference ledger, then independently verify the migration-ready manifest and final implementation roadmap. Implementation remains blocked.


## 2026-11-30 — Cycle 01 Phase 72 employee ownership checkpoint

- Added `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-72.md`; updated risk register and module tracker.
- Verified branch was unchanged from Phase 71 final HEAD before starting.
- New **GAP-0117 P1**: mounted Employee nested-resource routes for address, education, family and previous-employment use request-path employee IDs without checking the parent employee's authenticated company. Services filter child records by employee_id only. Cross-company read/write risk in shared public and multi-company tenant schemas; runtime not executed.
- GAP-0009 and GAP-0046 remain open. Compliance updateUAN is positively company-scoped; payslip/run equality remains a ledger acceptance item.
- Notifications feed controller and Employee exit/FnF service were not established as active mounted routes; classify as dormant until caller evidence changes.
- No tests, runtime requests, DB/SQL/migration operations, deployment, payments/provider calls, credentials or destructive operations. No application source/test/schema/SQL changes; `main` untouched.
- Next: continue active scalar-reference writer/reader reconciliation, prioritizing Payroll, Expenses, Recruitment, Training, Assets and Attendance; update migration expected-reference manifest and acceptance blockers. Implementation remains blocked.


## 2026-11-30 — Cycle 01 Phase 73 Payroll / Expenses checkpoint

- Added `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-73.md`; updated risk register and module tracker.
- Verified branch was unchanged from Phase 72 final HEAD before starting.
- Revalidated GAP-0046, GAP-0083, GAP-0028 and GAP-0102. Payroll salary assignment does not validate salary_structure_id company; expense claim creation does not independently validate employee company; approval item IDs are not bound to the parent claim; receipt upload remains unbounded/unscanned.
- Revalidated GAP-0106 and GAP-0107: payroll multi-write processing is not atomic and consumed leave encashments are not linked to generated payslips.
- No new gap ID assigned and no existing risk closed. No tests/runtime/DB/SQL/migration/deployment operations. No app source/test/schema/SQL changes; `main` untouched.
- Next: Recruitment, Training, Assets and Attendance scalar-reference caller reconciliation, then independent expected-reference manifest and roadmap verification. Implementation remains blocked.


## 2026-11-30 — Cycle 01 Phase 74 reference checkpoint

- Added `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-74.md`; updated risk register and module tracker.
- Verified branch was unchanged from Phase 73 final HEAD before starting.
- Revalidated GAP-0102, GAP-0114, GAP-0024, GAP-0105, GAP-0084, GAP-0027, GAP-0094 and GAP-0112 across Recruitment, Training, Assets and Attendance.
- Positive controls include Recruitment job/candidate parent validation, Training employee validation, Asset allocate validation and Attendance regularization company join.
- No new gap ID assigned and no existing finding closed. No tests/runtime/DB/SQL/migration/deployment operations. No app source/test/schema/SQL changes; `main` untouched.
- Next: finish remaining scalar-reference coverage, consolidate expected-reference manifest, then independently verify migration-ready roadmap and acceptance suite. Implementation remains blocked.


## 2026-11-30 — Cycle 01 Phase 75 onboarding reference checkpoint

- Added `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-75.md`; updated risk register and module tracker.
- Verified branch was unchanged from Phase 74 final HEAD before starting.
- New **GAP-0118 P2**: onboarding draft save-step accepts optional employeeId from request body and writes employee_onboarding_draft.employee_id without same-company validation. The Prisma relation is single-column only.
- Revalidated GAP-0046/GAP-0102: TDS self-service relies on JWT employeeId and users.employee_id/company_id integrity; service does not re-check company. Employee update-request and event-notifier paths have positive company-scoped checks.
- No existing gap closed. No tests/runtime/DB/SQL/migration/deployment operations. No app source/test/schema/SQL changes; `main` untouched.
- Next: assemble the draft expected-reference manifest and perform gap-by-gap evidence consistency review. Keep migration copy and application implementation blocked.


## 2026-11-30 — Cycle 01 Phase 76 manifest checkpoint

- Created `HRMS_Blueprint/38_EXPECTED_REFERENCE_MANIFEST_DRAFT.md`, consolidating the Phase 68 ledger with Phases 72–75 source deltas.
- Appended an erratum to Phase 68: operational Prisma schema has 82 model declarations; the earlier 83 count included the scalar field `assets.model`. Central remains 17.
- Revalidated inventory implementation: read-only and `copyAllowed=false`; validated FK paths do not cover scalar/no-FK, JSON, polymorphic, cross-database or all same-company equality constraints. Manifest is not yet consumed by inventory code.
- No new gap ID assigned; GAP-0102 and GAP-0115–GAP-0118 remain open. No existing risk closed.
- No tests, Prisma validation, SQL parsing, DB connections, migration, backup/restore, deployment, payments/provider calls, credentials or destructive operations. No application source/test/schema/SQL changes; `main` untouched.
- Next: independent gap-by-gap evidence consistency review and final roadmap/acceptance-suite verification. Keep `copyAllowed=false` and implementation blocked.


## 2026-11-30 — Cycle 01 Phase 77 gap consistency checkpoint

- Added `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-77.md`.
- Corrected duplicate finding: GAP-0117 is superseded as a duplicate of canonical GAP-0082. GAP-0041 is superseded as a duplicate of GAP-0003.
- Reaffirmed consolidations: GAP-0053→0035, GAP-0054→0034, GAP-0059→0032; GAP-0052 expands GAP-0006; GAP-0030 superseded; GAP-0033 superseded at source level.
- Corrected cross-references for GAP-0081, GAP-0086, GAP-0104, GAP-0093 and GAP-0085.
- The risk register has 118 unique IDs but only 40 structured initial rows; normalize the remaining active canonical findings before final roadmap approval.
- No canonical open finding closed. No tests/runtime/DB/SQL/migration/deployment operations. No app source/test/schema/SQL changes; `main` untouched.


## 2026-11-30 — Cycle 01 Phase 78 independent manifest/inventory review

- Added `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-78.md`; added GAP-0119 to the master risk register; synchronized module tracker and continuation handoff.
- Reconciled Phase 77 duplicate dispositions: GAP-0117 → GAP-0082 and GAP-0041 → GAP-0003; related duplicate/overlap dispositions remain as documented.
- New **GAP-0119 P2**: `buildDependentInventoryQuery()` treats a NULL child FK as an orphan because the joined parent key is NULL, while also counting it as nullable_reference_rows. The current integration fixture expects both counts for one nullable row. Inventory remains fail-closed.
- Phase 77 checkpoint entries and its dedicated cycle report are present in the risk register, manifest, module tracker, progress tracker and handoff. The report was retrieved from its recorded creation commit after an earlier lookup returned 404; this was a transient retrieval failure, not a continuity gap.
- No tests, Prisma validation, SQL parsing, DB connections/catalog queries, migration, backup/restore, deployment, payment/provider calls, credentials or destructive operations. No app source/test/schema/SQL changes; `main` untouched.
- Next: complete row-by-row expected-reference reconciliation against 82 operational and 17 Central models, SQL DDL and ordered additive migrations; then produce and independently verify the final implementation roadmap/acceptance suite. Keep `copyAllowed=false` and implementation blocked.


### Phase 78 continuity correction

The Phase 77 cycle report is now present and re-fetched on the current branch (`cycles/CYCLE-01-SOURCE-AUDIT-PHASE-77.md`, file SHA `13817464d12be37d5d4793a1cdbe4f533a301b58`). The earlier Phase 78 missing-report note is historical, not a current gap. GAP-0119 remains open; inventory stays read-only and `copyAllowed=false`.


## 2026-11-30 — Cycle 01 Phase 79 gap matrix checkpoint

- Created `HRMS_Blueprint/39_GAP_STATUS_MATRIX_DRAFT.md` with 119 provisional rows (GAP-0001 through GAP-0119).
- Revalidated GAP-0119: a NULL dependent attendance employee_id is counted in both orphan_rows and nullableReferenceRows; integration fixture expects both. Diagnostic categories overlap; no code/test execution or change.
- Refined provisional status for GAP-0031, GAP-0042, GAP-0047, GAP-0048 and confirmed GAP-0117 is superseded by canonical GAP-0082.
- Confirmed Phase 77 report is present; Phase 78 continuity note corrected.
- No new gap ID assigned and no canonical open finding closed. No tests, Prisma validation, DB/SQL/migration/deployment operations. No application source/test/schema/SQL changes; `main` untouched.
- Next: revalidate current source and test evidence for inherited P0 blockers and remaining canonical P1 findings. Keep `copyAllowed=false` and implementation blocked.


## 2026-11-30 — Phase 79 Central reference reconciliation addendum

- Reconciled Central identity and high-risk FK paths in the expected-reference manifest: tenant registry, Central user index, DB/backup config, billing, payment orders, global webhook inbox, company documents/reviews, migration jobs and cross-database KYC links.
- Confirmed physical FK existence does not prove payment order/invoice tenant equality or document-review tenant/document equality. These remain explicit negative-test invariants.
- Confirmed Central KYC employee_id is a cross-database operational UUID; legacy NULL tenant_id rows must not be guessed/backfilled.
- Recorded Central bootstrap/upgrade dependency order and reaffirmed GAP-0115's malformed PL/pgSQL delimiter and GAP-0003's missing operational PostgreSQL baseline.
- No new gap assigned and no canonical gap closed. No tests, Prisma validation, SQL parsing, DB/migration/deployment/provider/payment/credential/destructive operation. No app source/test/schema/SQL changes; `main` untouched. `copyAllowed=false`.


## 2026-11-30 — Cycle 01 Phase 80 P0 checkpoint

- Added `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-80.md`.
- Revalidated GAP-0001–GAP-0006 and GAP-0076. Authentication remains awaiting live E2E; operational isolation lacks exhaustive two-company PostgreSQL/HTTP proof; Prisma migration baseline remains MSSQL-oriented; paid storage promotion has no automated copy path; provisioning recovery worker absent; shared backup/restore absent; backup scheduler not started by standard server.
- Updated the 119-row matrix with current P0 evidence. No new gap ID assigned; no canonical open P0 closed.
- No tests, Prisma validation, DB/SQL/migration/backup/restore/deployment/payment operations. No app source/test/schema/SQL changes; `main` untouched.
- Next: revalidate P1 tenant membership, storage policy, RLS, KYC, backup and module ownership findings. Keep `copyAllowed=false` and implementation blocked.


## 2026-11-30 — Cycle 01 Phase 81 KYC authorization and Central RLS parity review

- Evidence: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-81.md`.
- Revalidated GAP-0088 (automation task data/role/creator authorization), GAP-0089 (unscoped task cancellation), GAP-0090 (both mounted KYC contact-verification handlers lack HR/permission gate), GAP-0091 (KYC employee link lacks operational company/active-state validation) and GAP-0113 (KYC worker datasource relies on undocumented Prisma internals/environment fallback). All remain Open.
- Added **GAP-0120 P1**: Central KYC RLS policy differs between fresh bootstrap and upgrade chain. Tenant helpers use withTenantRLS; KYC additive migration creates tenant policy; bootstrap creates platform-only policy; final RLS migration fails to drop the differently named tenant policy. PostgreSQL permissive-policy OR semantics allow upgrade/fresh behavior to diverge. Current tests assert source patterns, not actual pg_policies or CRUD behavior.
- Owner decision required: tenant HR access to tenant-owned KYC rows vs platform-admin-only KYC. Align fresh bootstrap, upgrade chain and route/helper access only after approval. Legacy NULL rows remain platform-admin-only if tenant access is approved.
- Updated risk register, provisional gap matrix and expected-reference manifest. No new implementation authorization and no canonical finding closed.
- No tests executed, no HTTP requests, Prisma validation, SQL parsing/execution, DB/catalog query, migration, backup/restore, deployment, payment/provider, credential or destructive operation. No app source/test/schema/SQL changed; `main` untouched. `copyAllowed=false`.


### Phase 81 addendum — platform privilege and tenant binding

- Revalidated GAP-0095: platform admin router still accepts JWT role `super_admin`; tenant role creation accepts arbitrary names and assignment allows a same-company role to be assigned to a user. Access-token signer copies role name into claim. Open; runtime exploit not executed.
- Revalidated GAP-0100: subscription admin routes allow tenant Admin and controller uses caller-selected path tenantId as RLS context without binding it to authenticated Central tenant. Open.
- Revalidated GAP-0111: OTT create trusts body-supplied user/target/token; exchange is unauthenticated, process-local and has unverified client-token fallback. Open.
- Revalidated GAP-0108: audit list/count omit company_id; export includes it. Open.
- Findings added to Phase 81 report and expected-reference manifest. No additional gap ID assigned; GAP-0120 remains the only new Phase 81 finding. No runtime/tests/DB/SQL/migration/deployment/payment/credential/destructive operations; no app source/test/schema/SQL changes. `main` untouched; `copyAllowed=false`.


### Phase 81 addendum — employee export, branch-link and billing

- Revalidated GAP-0096 (employee CSV export is guarded by view rather than export permission), GAP-0097 (CSV quoting does not neutralize formula prefixes), GAP-0098 (WebSocket ticket Map is process-local), GAP-0099 (public branch-link request accepts targetTenantId and PAN equality without requester authorization), GAP-0101 (initial paid activation uses Date.setMonth rather than clamped calendar helper) and GAP-0110 (invalid-signature billing events omit tenant attribution).
- All remain Open; no new gap ID assigned. See Phase 81 report and expected-reference manifest for exact paths and acceptance tests. No tests/runtime/DB/SQL/migration/payment/provider/credential/destructive operation; no app source/test/schema/SQL changes; `main` untouched; `copyAllowed=false`.


### Phase 81 estimate refresh

- After Phase 80 and Phase 81 source-review tranches were recorded, revised remaining source-audit estimate from 3–5 to **2–4 focused sessions**. Full 82/17 model reference reconciliation, remaining finding verification, owner decisions and PostgreSQL runtime proof remain incomplete.
- Revised overall estimate: **34–52 focused sessions** (roadmap 1–2; independent verification 1; P0/P1 implementation 27–40; integration/recovery/release 3–5). This is an estimate, not a commitment; no implementation or production operations have begun.


## 2026-11-30 — Cycle 01 Phase 82 operational core reference tranche

- Re-fetched the 82-model operational Prisma schema and current Employee, Attendance, Leave and Settings service paths.
- Revalidated GAP-0046 P1: Employee create/update writes caller-supplied branch/department/designation/manager IDs without same-company parent validation; Prisma relations are independent single-column FKs with no composite company-parent enforcement.
- Revalidated GAP-0094 P2: Settings shift assignment writer validates employee and shift company, but Attendance check-in reads employee_shifts by employee/effective date and does not filter joined shift.company_id.
- Revalidated GAP-0118 P2: onboarding draft saveStep accepts body employeeId and writes it after validating only the draft company.
- Recorded the core operational reference tranche in Phase 82 report and expected-reference manifest; added current-source rows to provisional gap matrix. No new gap ID and no canonical gap closed.
- No tests, Prisma validation, SQL parsing, DB/catalog query, migration, backup/restore, deployment/payment/provider/credential/destructive operation. No app source/test/schema/SQL changed; `main` untouched; `copyAllowed=false`.


### Phase 82 addendum — Payroll and Recruitment

- Revalidated GAP-0081 P1 (salary structure company validation), GAP-0086 P2 (payslip report employee-company scope), GAP-0104 P1 (requisition parent references), GAP-0106 P1 (non-atomic payroll process), GAP-0107 P2 (encashment/payslip traceability) and GAP-0024 P1 (interview ID-only service lookups).
- Added **GAP-0121 P1**: candidate creation accepts job posting ID without checking job_postings.company_id; candidate list/detail includes the linked job/requisition and conversion copies requisition organization IDs. Requires same-company validation and two-company tests.
- Updated Phase 82 report, expected-reference manifest and provisional matrix. No canonical gap closed. No tests/runtime/DB/SQL/migration/payment/provider/destructive operations; no app source/test/schema/SQL changes; `main` untouched; `copyAllowed=false`.


### Phase 82 addendum — Training, Assets, Expenses and Compliance

- Revalidated GAP-0105 P2 (training create accepts trainer employee/target department IDs without same-company validation), GAP-0084 P2 (asset create accepts branchId without branch ownership validation), GAP-0083 P1 (expense approval updates client item IDs without claim membership predicate and without transaction), and GAP-0086 P2 (report payslip child reads omit employee company predicate).
- Findings appended to Phase 82 report, expected-reference manifest and provisional matrix. No new gap ID assigned; no canonical gap closed. No tests/runtime/DB/SQL/migration/payment/provider/destructive operations; no app source/test/schema/SQL changes; `main` untouched; `copyAllowed=false`.


### Phase 82 addendum — nested Employee and Performance

- Revalidated GAP-0082 P1: mounted address, education, family/nominee and previous-employment routes pass URL employee IDs into child services without a parent employee company guard; child services query by employee_id only.
- Reviewed Performance goal/appraisal paths: company employee/cycle guards are present in reviewed writers and team readers; no new gap assigned in this limited pass.
- Updated Phase 82 report, manifest and matrix. No tests/runtime/DB/SQL/migration/destructive operations; no app source/test/schema/SQL changes; `main` untouched; `copyAllowed=false`.


## 2026-11-30 — Cycle 01 Phase 83 Compliance and Automation review

- Revalidated GAP-0086 P2 across Compliance dashboard, PF, ESI, PT, TDS and LWF summaries: company-scoped payroll run is followed by payslip aggregate/child queries using payroll_run_id only. Form 16 is a positive control using employee.company_id.
- Expanded GAP-0088 P1 to both mounted root Automation and nested Management routers: task list/detail and captcha/OTP/confirm inputs are authenticated but not HR/creator-authorized; sensitive result/log/captcha fields are exposed.
- Expanded GAP-0089 P1: root and nested Management cancellation handlers both update by task ID only.
- Revalidated GAP-0090 P1 and GAP-0113 P1 in mounted KYC routes/worker path.
- Classified compliance_files as schema-only/dormant; PT slabs and LWF rules are global statutory reference data. TDS declaration identity relies on GAP-0046 user↔employee/company integrity.
- No new gap ID and no canonical gap closed. No tests/runtime/DB/SQL/migration/deployment/provider/credential/destructive operation; no application source/test/schema/SQL changed; `main` untouched; `copyAllowed=false`.


### Phase 84 — Employee self-service identity and shift reader review

- Expanded GAP-0094: both Attendance check-in and Leave working-day calculation read employee shift and include the shift without an explicit shift.company_id predicate; Settings assignment writer is company-validating. Both readers need deliberately mismatched-row tests.
- Expanded GAP-0046 acceptance: Payroll my-payslips and Compliance TDS declaration routes rely on req.user.employeeId and do not independently verify employee.company_id at their service boundary. Attendance/Leave sampled self-service paths do verify employee-company equality.
- No new gap ID assigned and no canonical gap closed. No tests/runtime/DB/SQL/migration/destructive operations; no app source/test/schema/SQL changes; `main` untouched; `copyAllowed=false`.


## 2026-11-30 — Cycle 01 Phase 85 complete Prisma reference-field inventory

- Parsed current `backend/prisma/schema.prisma` and `backend/prisma/central.prisma`: 82 operational and 17 Central models.
- Enumerated declared Prisma relation targets, FK field/reference pairs and onDelete/onUpdate actions, plus ID-like scalar candidates lacking relation fields. Full inventory is in Phase 85 report and appended to expected-reference manifest.
- Confirmed identity-domain cautions: Central central_user_index.company_id maps to tenants.id; central_kyc_records.employee_id is cross-database; ID-like actor/provider/object keys are not automatically FKs.
- This is schema declaration inventory only; no physical PostgreSQL DDL, deployed catalog, same-company equality or active-use claim. No Prisma validate/generate or DB/SQL execution.
- No app source/test/schema/SQL/migration changed; no new gap ID and no existing gap closed; `main` untouched; `copyAllowed=false`.


## 2026-11-30 — Cycle 01 Phase 86 Employee records, lifecycle and Settings review

- Confirmed employee document and bank-account active routes/services validate parent employee ID + authenticated company; bank reads require sensitive permission and employee detail masks account numbers.
- Confirmed employee update-request list/approve/reject paths scope audit rows by company and employee mutation by employee ID + company.
- Reviewed Settings company/branch/department/designation/holiday/shift writers; shift assignment is transactional and validates shift + active employees under company and rejects existing foreign-shift assignments.
- Classified `employees.exit.service.js` as dormant/unwired: no mounted route/controller/import found; current service methods accept employee ID without company argument. Do not expose until service contract is company-bound and authorized.
- No new gap ID assigned and no canonical gap closed. No tests/runtime/DB/SQL/migration/deployment/payment/provider/destructive operations; no app source/test/schema/SQL changes; `main` untouched; `copyAllowed=false`.


## 2026-11-30 — Cycle 01 Phase 87 Communication and dormant-reference review

- Revalidated GAP-0085 P3: notification config routers are mounted, but announcements controller is not; markRead helper remains unmounted and lacks company/audience validation.
- Revalidated GAP-0093 P2: no /api/v1/communication mount; announcements/surveys remain schema/docs and placeholder UI, not an active API.
- Reports currently mount only monthly attendance and payroll summary; no temp_exports persistence/signed-download flow found.
- Classified temp_exports, accounting_integrations, sync_conflict_logs and operational tenant_branding as schema/blueprint-only dormant references in reviewed backend. Central tenant branding fields are separate.
- No new gap ID and no canonical gap closed. No tests/runtime/DB/SQL/migration/deployment/provider/credential/destructive operations; no app source/test/schema/SQL changes; `main` untouched; `copyAllowed=false`.


## 2026-11-30 — Cycle 01 Phase 88 Leave and Attendance atomicity review

- Added **GAP-0122 P1**: Leave apply/approve/reject/cancel update application state, entitlement balances and attendance in separate operations; no transaction/conditional prior-status transition protects the multi-write workflow.
- Added **GAP-0123 P2**: Attendance regularization approval uses Promise.all for attendance + request status; overtime-to-comp-off updates attendance then balance separately; no transaction/idempotent accrual guard.
- Updated risk register, expected-reference manifest and provisional matrix. Existing company-scoping controls remain present; no cross-company incident asserted. No tests/runtime/DB/SQL/migration/payment/provider/destructive operations; no app source/test/schema/SQL changes; `main` untouched; `copyAllowed=false`.


## 2026-11-30 — Cycle 01 Phase 89 Authentication identity and session review

- Added **GAP-0124 P1**: platform-admin lookup in auth service and middleware queries Central user index by tenant-local operational user_id alone, without signed Central tenant binding; central schema has no global unique user_id constraint. Potential privilege misbinding across dedicated tenant DB UUID namespaces; no collision/exploit reproduced.
- Added **GAP-0125 P1**: logout writes refresh token hash to token_blacklist, but refresh never reads blacklist or consumes/revokes presented token during rotation; logged-out/rotated tokens remain usable until expiry.
- Added **GAP-0126 P2**: password-reset token is read unused, password updated, then token marked used in separate writes; concurrent replay can race.
- Updated risk register, expected-reference manifest and matrix. No login/token/reset/refresh calls or tests, no DB/SQL/migration/provider/destructive operations; no app source/test/schema/SQL changes; `main` untouched; `copyAllowed=false`.


## 2026-12-07 — Correction implementation plan finalized (Phase 141)

- Created `cycles/CYCLE-01-CORRECTION-IMPLEMENTATION-PLAN-PHASE-141.md` with ordered Wave 0–6 remediation sequence and stable HRMS-CORR-001–011 work-package IDs.
- Planning reconciles 154 historical GAP IDs into 143 canonical finding/workstream groups after duplicate/supersession adjudication. This is not an unresolved-defect count.
- GAP-0154 remains a historical alias of GAP-0089. No duplicate remediation task created.
- Phase 140 GAP-0120 remains Implemented — Awaiting Verification; exact-head PostgreSQL CI and bootstrap/upgrade behavior are the first gate.
- No application source, tests, schema, SQL or runtime data changed. Implementation has not started in this update; next task is HRMS-CORR-001.


## 2026-12-07 — Phase 141 Wave 0 / HRMS-CORR-001 verified
- Exact branch head: `104fed94052ac9384acdcd636dc1c093c999b020`.
- Fixed the fresh Central SQL bootstrap defects found by exact-head CI: corrected `prevent_tenant_migration_job_mutation()` dollar quoting; moved `update_updated_at_column()` before its first trigger; corrected that function's `AS $$ ... $$` delimiter; fixed an extra `)` in the Central KYC RLS integration test helper.
- GitHub Actions exact-head evidence: Backend Tests run 2096 passed — 300/300 tests, 0 failed, 0 skipped. Tenant Migration PostgreSQL Integration run 1444 passed. Both `Central KYC upgrade path enforces tenant CRUD isolation` and `Central KYC fresh bootstrap enforces tenant CRUD isolation` passed.
- KYC behavior verified against disposable PostgreSQL: application role is non-superuser, has no BYPASSRLS and does not own the table; tenant A/B isolation; own-row insert/update; foreign-tenant update denied; legacy NULL-tenant row visible only in platform-admin context; identical Aadhaar hash permitted across different tenants.
- GAP-0120 disposition updated to Verified Closed for source + disposable PostgreSQL CI. This does not constitute production DB role/catalog verification or authorize production migrations/deployment.
- Next execution: HRMS-CORR-002 P0 source disposition for GAP-0001–0006; first inspect canonical migration baseline, identity claims, signup/provisioning and shared-to-dedicated storage lifecycle. Preserve all production safety gates.


## 2026-12-12 — Cycle 01 Phase 109 shared Operational tenant-isolation audit

- Created `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-109-SHARED-OPERATIONAL-TENANT-ISOLATION.md`.
- Audited `tenantIdentity.js`, `tenantResolver.js`, tenant request middleware, `tenantSession.js`, `rls-tenant-isolation.test.js` and `ownership-regression.test.js` on the HRMS feature branch.
- Confirmed the Central/Operational identity helper separation is explicit. Also confirmed the existing RLS integration test exercises Central `tenant_modules`, while selected ownership regression tests use mocks and do not prove shared Operational PostgreSQL isolation.
- Shared Free/Trial `public` schema isolation still depends on exhaustive trusted `company_id` scoping and same-company relationship validation. No exploit was reproduced; evidence is insufficient to close GAP-0002 P0.
- This phase changed documentation only. No app source/tests/schema/SQL/database/deployment/payment/provider/credentials changed or accessed. PR #7 remains Draft; `main` untouched.
- Next: complete route/service/model/worker/export/raw-SQL inventory, remediate high-risk company-scope defects with focused tests, then add adversarial PostgreSQL A/B tests under the restricted application role. Do not claim shared-schema production readiness until the full acceptance matrix passes.


## 2026-12-12 — Phase 110 recruitment interview/offer ownership remediation

- Scoped interview detail, update and cancellation through the candidate's authenticated company; scoped offer acceptance/decline through the candidate's company; made offer decline's two writes transactional.
- Feedback now requires the authenticated user to be listed in the interview's assigned interviewer IDs. Controller methods pass the request-scoped tenant DB and trusted `resolveCompanyId(req)` context.
- Added `backend/test/recruitment-ownership.test.js` for foreign-company denial, unassigned-interviewer denial and controller wiring.
- Detailed record: `HRMS_Blueprint/cycles/CYCLE-01-REMEDIATION-PHASE-110-RECRUITMENT-OWNERSHIP.md`.
- Status: source changes and tests committed; exact-head CI is pending. GAP-0024 remains open pending CI, route-level and PostgreSQL integration evidence. No production DB or deployment operation.


## 2026-12-12 — Phase 111 recruitment feedback permission gate

- Re-reviewed the Recruitment feedback route after Phase 110. The route used redundant `auth` despite router-wide authentication and did not enforce the module's `edit` permission.
- Changed `POST /interviews/:id/feedback` to require `can('edit')`; added a regression assertion in `backend/test/recruitment-ownership.test.js`.
- Detailed record: `HRMS_Blueprint/cycles/CYCLE-01-REMEDIATION-PHASE-111-RECRUITMENT-FEEDBACK-PERMISSION.md`.
- Exact-head CI is rerunning; do not claim this latest change has passed until the new runs complete. GAP-0024 remains open pending authenticated route tests and disposable PostgreSQL A/B evidence.
- No production DB/data/deployment operation; PR #7 remains Draft and `main` untouched.


## 2026-12-14 — Phase 112 Operational PostgreSQL CI coverage audit

- Rechecked all five PR #7 CI workflows at head `c650772811fedb5d1b05613b7d69d1b796a97ea0`; all completed successfully.
- Distinguished Central RLS integration coverage from Operational company-ownership coverage. Operational payroll/compliance integration uses a disposable PostgreSQL database, while the workflow supplies its superuser URL; several module ownership suites are mock-based.
- Confirmed the existing Central RLS test does not prove Operational shared-public isolation. Added a required next tranche: two-company Operational PostgreSQL tests under a restricted application role, mandatory non-skippable CI execution, and coverage for relations, reports/exports, raw SQL and workers.
- Detailed record: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-112-OPERATIONAL-POSTGRES-CI-COVERAGE.md`.
- GAP-0002 remains P0 / OPEN. No app code, schema, database, production data or deployment was changed. PR #7 remains Draft; `main` untouched.


## 2026-12-14 — Phase 112 restricted Operational PostgreSQL test role (verification pending)

- Changed payroll and compliance PostgreSQL integration tests to connect as a dedicated `hrms_operational_app` role instead of the PostgreSQL superuser.
- Added a CI setup script granting schema usage and table/sequence DML, with fail-closed checks for superuser, database/role creation and `BYPASSRLS` flags.
- Added `backend/test/operational-restricted-role.integration.test.js` to verify the actual test connection is the expected non-owner role.
- CI is queued on exact head `64a168fd0da4d2dd5083adb20a5487e54dcfebab`; verification is pending. GAP-0002 remains P0 / OPEN; this is a partial test-quality improvement, not proof of complete shared-schema isolation.
- No production/customer DB or deployment was touched; PR #7 remains Draft and `main` untouched.


## 2026-12-14 — Phase 113 Employee module readiness and remediation

- Employee module status: Implemented — verification and P1 remediation in progress; not signed off complete/production-ready.
- Made education, family/nominee and previous-employment bulk replacement transactional; added success and injected-failure tests (GAP-0141 partial remediation).
- Added company-owned active Employee parent guard to nested address, education, family and previous-employment route groups (GAP-0082 partial remediation).
- Restricted Employee document metadata listing to `employees.view_sensitive` (GAP-0136 source remediation) and forced new document records to `is_verified=false` regardless of request payload (GAP-0137 partial remediation).
- Added `employee-extended-bulk-replace.test.js`, `employee-parent-ownership-routes.test.js` and `employee-document-security.test.js`.
- Detailed readiness report: `HRMS_Blueprint/cycles/CYCLE-01-EMPLOYEE-MODULE-READINESS-PHASE-113.md`.
- Remaining: full Operational two-company PostgreSQL proof (GAP-0002/GAP-0046), Employee export permission (GAP-0096), public photo access decision/remediation (GAP-0037), dedicated document verifier workflow (GAP-0137), XLSX route wiring (GAP-0038), PII log redaction (GAP-0147), complete payload validation and real DB rollback proof (GAP-0141), candidate conversion concurrency/rollback proof (GAP-0132). Exact-head CI is pending.
- Payroll may proceed in parallel; Employee-to-Payroll handoff gates remain open. No production DB/data/deployment changed; PR #7 remains Draft; `main` untouched.


## 2026-12-14 — Phase 114 Payroll processing atomicity remediation

- Moved Payroll `processRun` source reads, calculation, old-payslip deletion, replacement insertion, payroll-run totals/status update and leave-encashment paid-state update into one Prisma interactive transaction at Serializable isolation.
- Constrained payroll-run update by run ID + authenticated company ID and encashment finalization by the selected company employee ID set.
- Added a real PostgreSQL integration failure-injection case: force replacement payslip insert to fail after delete and verify old payslip + draft run state/totals survive rollback.
- Detailed report: `HRMS_Blueprint/cycles/CYCLE-01-REMEDIATION-PHASE-114-PAYROLL-PROCESSING-ATOMICITY.md`.
- GAP-0106 remains P1 / OPEN pending exact-head CI and concurrent/retry acceptance. Payroll remains in assessment; GAP-0138, GAP-0081, GAP-0086, GAP-0107, GAP-0139 and GAP-0145 remain open.
- No production salary/bank data, database, payment/email provider, migration or deployment was accessed or changed; PR #7 remains Draft; `main` untouched.


## 2026-12-14 — Phase 114 Payroll salary-structure ownership (GAP-0081)

- `setEmployeeSalary` now validates employee ownership and salary structure ownership (`salary_structures.id + company_id + deleted_at IS NULL`) before any salary-history mutation.
- Salary validation, previous-history close and new salary insert now run in one Serializable Prisma transaction. Added controller mapping for the new foreign/deleted structure error.
- Added `backend/test/payroll-salary-structure-ownership.test.js` covering foreign employee, foreign/deleted salary structure and successful company-scoped history write.
- GAP-0081 remains P1 / OPEN pending exact-head CI and defensive salary-history read validation. Payroll GAP-0106 remains P1 / OPEN pending exact-head CI and concurrent/retry evidence.


### Phase 113 exact-head verification addendum

- Employee remediation source/tests at commit `9265af70e85eec8be02b8fad7a625fc8c177e9fb` passed all five GitHub checks (Backend Tests, Frontend Build, Tenant Migration PostgreSQL Integration, Infrastructure Compose Validation and Tenant PostgreSQL Baseline Generation).
- This is CI verification of the committed changes, not closure of the underlying Employee gaps: authenticated A/B ownership/API proof, document role-matrix proof and real PostgreSQL rollback proof remain pending.


### Phase 114 GAP-0081 read-path addendum

- `getEmployeeSalary` now resolves the current salary structure separately using `id + authenticated company_id + deleted_at IS NULL`; mismatched/deleted structure metadata is returned as null. Added a negative read regression test. Exact-head CI pending.


## 2026-12-14 — Phase 115 Attendance and Payroll remediation

- Attendance GAP-0123: regularization approve/reject and overtime/comp-off approval now use Serializable transactions with conditional pending-state claims; repeated approvals cannot double-credit comp-off. Attendance shift readers constrain assigned shifts to the authenticated company and active shift rows.
- Payroll GAP-0138: manual LOP edits now reload the month-effective company-owned salary, recalculate paid days, prorated earnings, gross, PF/ESI, PT, deductions and net, then reconcile parent payroll-run aggregates in one Serializable transaction.
- Added regression tests: `attendance-approval-atomicity.test.js`, expanded `attendance-tenant-ownership.test.js`, and `payroll-lop-recalculation.test.js`.
- Exact-head CI is pending; see `cycles/CYCLE-01-REMEDIATION-PHASE-115-ATTENDANCE-PAYROLL-LOP-AND-APPROVALS.md`. Neither Attendance nor Payroll is production signed off. No production DB/deployment action; main untouched.


### Phase 115 exact-head verification closeout — 2026-12-14

- Verified code/test commit: `31590b58adc14d3bd30384b6480885e70790ea11`.
- Backend Tests: **503 passed, 0 failed, 0 skipped**; includes the new real disposable PostgreSQL manual-LOP recalculation/aggregate test and Attendance approval/audit regressions.
- Frontend Build, Tenant Migration PostgreSQL Integration, Tenant PostgreSQL Baseline Generation and Infrastructure Compose Validation: **all passed** on the same exact code/test commit.
- GAP-0138 manual LOP recalculation is now **Fixed — exact-head CI and disposable PostgreSQL integration verified**.
- GAP-0018 Attendance approval permission/company-scope defect is **Fixed — exact-head CI verified**. GAP-0123 remains open pending dedicated PostgreSQL concurrency/failure-injection acceptance.
- GAP-0106 transaction + rollback injection source/tests are CI verified; explicit concurrency/retry acceptance remains open. GAP-0081 source/tests are CI verified; authenticated API/two-company PostgreSQL acceptance remains open.
- Attendance bulk-mark audit now writes declared `new_values` and surfaces audit persistence failure. GAP-0112 remains open for remaining Leave writers. GAP-0094 Attendance reader fixed; Leave reader remains open.
- No production DB, migration, deployment, customer data or payment/email operation was touched. `main` remains untouched.


### Phase 115 final verification — 2026-12-14

- Final verified code/test commit: `4373e3519c08544b53de68b58515cc5a5e3b8793`.
- **All five CI checks passed:** Backend Tests **514 passed / 0 failed / 0 skipped**; Frontend Build passed; Tenant Migration PostgreSQL Integration passed; Tenant PostgreSQL Baseline Generation passed; Infrastructure Compose Validation passed.
- Attendance scoped remediation: GAP-0018 approval permission/company guard; GAP-0094 Attendance + Leave shift reader company scoping; GAP-0112 Attendance + Leave audit schema fields; GAP-0123 transactional regularization/overtime approvals with PostgreSQL rollback/concurrency replay tests. The broader Attendance legacy route/role-policy and HR workflow E2E remain open.
- Payroll scoped remediation: GAP-0106 draft-run claim + transaction rollback/concurrency tests; GAP-0107 encashment-to-payslip linkage; GAP-0138 full manual LOP recalculation + PostgreSQL aggregate reconciliation; GAP-0081 foreign salary-structure ownership; GAP-0086 Payroll and Compliance child-reader company scope; GAP-0145 conditional payslip email copy. GAP-0139 publication delivery idempotency remains open.
- Payroll and Attendance are not production signed off; shared Operational DB two-company relational integrity and other cross-module gates remain open. PR #7 remains Draft; protected `main` untouched; no production DB/deployment/migration action.


### Phase 116 — Payroll publication delivery and Attendance legacy guards — 2026-12-14

- Payroll GAP-0139: added `payroll_publication_deliveries` Prisma model + additive tenant SQL migration, per-payslip unique ledger, conditional claim tokens, five-minute leases, attempt tracking, sent/failed/skipped states, and retry counts in Publish API response. Successful rows are not resent on normal retry; SMTP-unconfigured/failed delivery remains retryable. Documented at-least-once guarantee and ambiguous SMTP-accepted/process-crash duplicate window.
- Added PostgreSQL isolated-schema migration test that runs the new migration twice; passed on code commit `96102a9e55c3b92f6b41616f6fbddddeaa2cb0fd` as part of all five passing CI checks.
- Payroll disposable PostgreSQL test verifies one transient email failure can be retried without resending successful payslips. Additional concurrent Publish test added at `8cfd72d5f3171717bc328eac5325586e2ce05cc6`; exact-head CI pending.
- Attendance GAP-0071/GAP-0073: extracted shared Settings admin-role guard, applied setup + role + Attendance permission checks to legacy shift/holiday writes, and delegated missing updateShift/deleteShift/loadNationalHolidays handlers to canonical Settings service. Tests cover role allowlist, Manager/employee denial, route guard presence and service delegation.
- Exact-head CI at `96102a9e55c3b92f6b41616f6fbddddeaa2cb0fd`: all five checks passed; Backend Tests **517 passed, 0 failed, 1 skipped**. Latest concurrency test commit is awaiting CI.
- No production/customer DB migration, deployment, payment or email delivery; `main` untouched.


### Phase 116 follow-up — Attendance role and shift calendar compatibility

- Follow-up code head: `657ce472b872586bdf4e10f5785c1a5cad6d2f72`; report/doc updates are in subsequent commits.
- Fixed seeded-role label normalization in the shared HR-admin guard: `HR Admin`, `HR Manager`, `Super Admin` and canonical slugs are handled consistently; Manager/Employee/Recruiter remain denied.
- Canonical Settings shift/holiday routes now enforce Attendance permission keys together with setup and HR-admin role guards. This avoids over-granting the broad Settings module (including database configuration) just to administer shifts/holidays.
- Leave day calculation now normalizes both named week-offs and numeric weekday values from Settings forms; regression test covers Saturday/Sunday as numeric values.
- GAP-0071/GAP-0073 remain open pending exact-head CI and complete legacy API compatibility/runtime role verification. No production action; main untouched.


### Phase 116 follow-up exact-head verification closeout

- Verified code/test commit: `657ce472b872586bdf4e10f5785c1a5cad6d2f72`.
- All five CI workflows passed: Backend Tests **519 passed / 0 failed / 1 skipped** (optional migration test is separately executed by the baseline workflow); Frontend Build passed; Tenant Migration PostgreSQL Integration passed; Tenant PostgreSQL Baseline Generation passed; Infrastructure Compose Validation passed.
- Dedicated PostgreSQL baseline job applied `20261214_payroll_publication_delivery_ledger.sql` twice in an isolated schema and migration test passed **1/1**.
- Attendance HR-admin label normalization and consistent Attendance permission checks passed regression tests. Leave numeric week-off normalization passed regression test.
- Subsequent commits through `760e534ff4a6ab31e1a9b235f8678eb518b68663` are documentation-only; executable source remains the verified code/test commit above.
- GAP-0071/GAP-0073 remain open for complete compatibility and deployed-runtime role verification; Payroll GAP-0139 remains open for SMTP provider idempotency / crash-window acceptance and operational retry monitoring. Neither module production signed off.


## Phase 117 — Leave atomicity and attendance provenance — 2026-12-14

- GAP-0122 source remediation: apply/approve/reject/cancel now run as Serializable transactions with conditional status claims and balance changes in the same transaction. Approval attendance writes are part of the same transaction; attendance write failures are no longer swallowed.
- Added `attendance.leave_application_id` + `pre_leave_status` with additive tenant migration `20261214_leave_attendance_provenance.sql`. Approved leave cancellation restores prior attendance or deletes rows created solely by the leave.
- Leave working dates now use same-company effective shift + holidays; both numeric and named week-offs supported. Half-day leave writes `half_day` for Payroll proration.
- Added disposable PostgreSQL lifecycle tests for concurrent application/approval, rejection/cancellation, attendance rollback injection, restoration, and half-day status. Added isolated-schema migration idempotency test.
- Code/test head `71189227600d28d75d5fe8f3654a2a271bf93d57`; exact-head CI pending. See `cycles/CYCLE-01-REMEDIATION-PHASE-117-LEAVE-ATOMICITY-AND-ATTENDANCE-PROVENANCE.md`. GAP-0122 remains Open until CI and authenticated HTTP E2E pass. No production DB/deployment; main untouched.


### Phase 117 concurrency-lock follow-up — latest code/test head `c317e6a09c8298524c568b4358243845b3826936`

- Replaced the advisory-lock attempt after disposable PostgreSQL showed it did not serialize concurrent application checks reliably.
- Added `employee_leave_locks` Prisma model + tenant migration `20261214_employee_leave_locks.sql`. The unique employee mutex row is upserted within the leave application transaction before overlap/balance checks.
- Added isolated-schema migration idempotency test and baseline workflow coverage; lifecycle integration test asserts one overlapping application/reservation and the committed mutex version.
- Exact-head CI has not yet appeared for `c317e6a09c8298524c568b4358243845b3826936`. GAP-0122 remains Open pending exact-head CI and authenticated HTTP E2E.


## Phase 118 — Bank-account sensitive-write authorization — 2026-12-14

- GAP-0143 source remediation: Employee bank-account POST/PUT/DELETE now require explicit `employees.edit_sensitive`, not ordinary `employees.edit`.
- Added middleware/route tests proving ordinary edit and view-sensitive-only permissions do not grant writes to HR Admin/HR Manager/Super Admin/Manager/Employee; explicit sensitive editor and trusted platform-admin contexts are covered.
- Remaining: audit actor/time and before/after metadata without plaintext account numbers; authenticated HTTP tests; API response masking; foreign child-ID and bank-transfer primary-account integration. GAP-0143 remains partially remediated pending exact-head CI.
- Report: `cycles/CYCLE-01-REMEDIATION-PHASE-118-BANK-ACCOUNT-SENSITIVE-WRITE-AUTHORIZATION.md`. No real transfer/payment or production operation.


### CI trigger support

- Added `workflow_dispatch` to all five validation workflows and exposed them as reusable workflows.
- Added `.github/workflows/full-validation.yml`, a one-click manual orchestrator that runs Backend Tests, Frontend Build, Tenant Migration PostgreSQL Integration, Tenant PostgreSQL Baseline Generation and Infrastructure Compose Validation on the selected branch.
- GitHub Actions has not automatically produced a run for the latest bot-authored branch commits. One manual `Run workflow` action on `Full HRMS Validation` is required to verify the latest code/test head. Do not merge/deploy until it passes.


### Phase 117 database overlap invariant — latest code/test head `87ef1d6650384aadf4c26eab647a05f7244cbe25`

- Added `20261214_leave_overlap_exclusion.sql`: PostgreSQL `btree_gist` exclusion constraint prevents overlapping active leave ranges for the same employee, while rejected/cancelled applications do not block reapplication. SQLSTATE 23P01 maps to HTTP 409.
- Added isolated PostgreSQL migration test for idempotency and overlap/non-overlap/status behavior. Lifecycle integration also tests concurrent non-overlapping requests against a one-day balance.
- Exact-head Full HRMS Validation is running; GAP-0122 remains Open until all five checks pass and authenticated HTTP E2E is completed.


## Phase 119 — Candidate onboarding relational integrity and consent-safe upload finalization — 2026-12-15

- Added company-scoped composite unique keys and foreign keys for job requisition → posting → candidate and candidate → invite/consent/document references, including document → employee provenance.
- Migration fails closed on existing cross-company rows and replaces legacy single-column relations idempotently. Disposable PostgreSQL integration applies it twice and tests positive same-company plus negative cross-company references.
- Candidate document finalization now locks invitation, candidate and active consent in one transaction, rechecks count/storage quotas under the candidate lock, and writes document metadata atomically. Existing MinIO cleanup handles transaction failure.
- Public candidate onboarding now fails closed if Recruitment entitlement context is absent or Recruitment is not enabled.
- Report: `cycles/CYCLE-01-REMEDIATION-PHASE-119-CANDIDATE-ONBOARDING-RELATIONAL-INTEGRITY-AND-CONSENT-RACE.md`.
- Exact-head Full HRMS Validation run `49435000628` on `a163496e39f12d9229556c4ac65479e76a097219`: all five jobs passed; Backend Tests **539 passed, 0 failed, 0 skipped**. The candidate migration integration, baseline generation, frontend build and infrastructure validation passed. GAP-0121 remains open pending authenticated route tests; GAP-0002/GAP-0003/GAP-0004 remain open P0 gates.
- No production/customer database, deployment or live migration operation.
