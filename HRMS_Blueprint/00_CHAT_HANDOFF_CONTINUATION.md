# CURRENT HANDOFF OVERRIDE — 2026-12-03 (Phase 139 continuation)

This block supersedes older branch-count and audit-status statements below when they conflict.

- Working branch: `architecture/postgres-tenant-isolation`. Fetch the live branch head before the next edit; do not reuse a stale SHA.
- Protected `main` remains untouched. Do not merge this branch; accumulated divergence requires a separate integration review.
- Canonical historical inventory: **154 IDs (GAP-0001–GAP-0154)**. This is not a unique root-cause or unresolved-defect count.
- Phase 138 recorded GAP-0154 P2, but Module 00 adjudicated it as a narrower duplicate/subset of existing GAP-0089 P1 (same KYC task cancellation without company/actor ownership predicates). Preserve GAP-0154 as a historical alias; one remediation remains under GAP-0089. Static review only; no cross-company HTTP request or task mutation.
- `41_CONSOLIDATED_MASTER_GAP_REGISTER.md` is reconciled to 154 primary historical IDs. `39_GAP_STATUS_MATRIX_DRAFT.md` contains 154 unique canonical IDs and 203 total GAP table rows including historical/phase addenda. GAP-0127–GAP-0154 remain inherited/static-review statuses, not fresh runtime verification.
- Phase 136–138 reports: GAP-0151 (Aadhaar XML signature validation), GAP-0152 (duplicate/shadowed KYC routes), GAP-0153 (SMTP outbound destination policy), and GAP-0154 (historical duplicate of GAP-0089 task cancellation ownership). Earlier GAP-0148/0149/0113 controls remain reinforced.
- Module 00 structural reconciliation is **Complete**. Detailed current source/test status adjudication remains open as full-project audit work; known duplicate/scope mappings are reconciled into 143 canonical finding/workstream groups; exact technical root-cause count remains unknown because broad findings may bundle multiple causes. All 154 historical IDs have a primary owner classification. Six are deliberately cross-cutting workstreams (GAP-0007, 0009, 0012, 0013, 0014 and 0019), not unassigned owners. GAP-0089 is assigned to Automation/KYC based on Phase 42 evidence. All module completion dimensions remain Not Assessed unless full evidence supports promotion.
- Phase 139 identified GAP-0120 P1: tenant-scoped KYC helpers conflicted with platform-admin-only bootstrap/final policies; the upgrade chain also retained a differently named tenant policy. It additionally identified global-vs-tenant-scoped Aadhaar uniqueness drift. See the historical Phase 139 report.
- Phase 140 implemented the correction: both fresh bootstrap and upgrade now use tenant-scoped KYC RLS (tenant match OR platform admin), with NULL-tenant legacy rows platform-admin-only. SQL bootstrap, Prisma and upgrade use `(tenant_id, aadhaar_hash)` uniqueness. `centralDb.js` tenant-scoped helper contract is preserved.
- Phase 140 added static parity checks and a disposable PostgreSQL upgrade-path integration test. CI applies the 2026-11-25 migration before the 2026-11-28 completion migration and seeds tenant A/B + legacy NULL rows. Status is **Implemented — Awaiting Verification**; exact-head CI was observed in progress, not passed. Fresh-bootstrap and upgrade-path non-owner PostgreSQL behavior tests are both wired into CI; exact-head pass and production catalog/role review remain pending.
- Phase 140 implementation report: `cycles/CYCLE-01-PHASE-140-KYC-RLS-CORRECTION.md`.
- No production/customer DB, SQL execution, backup, deployment or live migration was performed. Production-sensitive actions still require explicit approval.

# HRMS — Chat Continuation Handoff

**Purpose:** This is the durable handoff for continuing work in a new ChatGPT conversation without changing prior decisions, losing context, or repeating investigation. Read this file before making code changes.

**Repository:** `Krinki-dev/HRMS`  
**Working branch:** `architecture/postgres-tenant-isolation`  
**Protected branch:** `main` — do not modify it.  
**Current handoff date:** 2026-12-01 (Asia/Kolkata)


## LATEST AUTHORITATIVE OVERRIDE — 2026-11-25

This block supersedes older statements elsewhere in this handoff if they conflict.

- Master code/architecture audit: HRMS_Blueprint/33_MASTER_CODEBASE_ARCHITECTURE_AUDIT.md.
- Open product decisions: HRMS_Blueprint/34_OWNER_DECISIONS_AND_RECOMMENDATIONS.md.
- Git history verified: 477 reachable commits total; 378 commits from 2026-11-23 through 2026-11-25 are ahead of the common base with main; 99 older baseline commits are dated 2026-06-16 through 2026-08-21.
- Common base with main: cd400a602eb255029c1daeeae1d35f0c7b7ee948. Current head at the start of this audit: cce0117970b6d816e4a7880b4bad11edb21e05e2. Do not modify main.
- User-confirmed storage policy: PostgreSQL only; Free/Trial use tenant operational public schema; Paid tenants use their own UUID-derived schema; optional Enterprise dedicated PostgreSQL DB/instance only by separate approval; client-hosted/offline PostgreSQL remains required; hybrid synchronization is deferred.
- Central tenants.id and operational companies.id are distinct. Current token/context code overloads tenantId; fix this as P0 by carrying tenantId and companyId separately.
- The tenant storage config/resolver helpers and their tests reflect the public/Paid policy, but live tenant registration/routing still has old subdomain schema allocation, cloneSchema, hybrid/legacy engine paths and development fallbacks. Do not assume the policy is live.
- The tenant Prisma migration history still declares MSSQL and contains SQL Server syntax. Do not run backend npm migrate, migrate reset, blind db push or the legacy migration against PostgreSQL.
- Central migration backend/db-migrations/20261125_central_platform_schema_upgrade.sql has been applied on the correct Central HRMS DB; user supplied 12/12 verification checks as true. Tenant operational migrations have NOT been applied. Tenant inventory was read-only.
- Do not ask the user to run further SQL at this stage. Continue source audit and documentation first.
- No tenant schema deletion or operational data cleanup has been done. Even though the user permits eventual cleanup of dummy operational data, classify and restore-test first.
- The exact latest branch CI has not been verified by this audit. Prior CI results apply only to their recorded commits.
- Current priority is P0 identity mapping, public-schema isolation/RLS, single PostgreSQL resolver, Free/Trial signup routing, paid provisioning/promotion and a clean PostgreSQL migration baseline.

## 1. How to continue in a new chat

Paste this instruction in the new chat:

> Continue the HRMS project using `HRMS_Blueprint/00_CHAT_HANDOFF_CONTINUATION.md` from branch `architecture/postgres-tenant-isolation`. Read it first, preserve every existing decision and constraint, inspect the current branch head before editing, and resume from the “Immediate next actions” section. Do not restart the project, change architecture decisions, or ask me to repeat information already recorded. Make real code commits on the working branch and report only verified progress. Update this handoff file after each meaningful work session.

Always fetch the latest copy of this file from the working branch. The latest branch state and code are authoritative if this document becomes stale. Before code work, also read HRMS_Blueprint/33_MASTER_CODEBASE_ARCHITECTURE_AUDIT.md and HRMS_Blueprint/34_OWNER_DECISIONS_AND_RECOMMENDATIONS.md.

## 2. User's working preferences and communication

- User is not a developer and prefers concise, plain-language explanations.
- User expects implementation, not only advice or plans. Work across frontend, backend, API integration, schema/migrations and tests in parallel where dependencies allow.
- Do not ask “what next?” when a clear next action is already listed. Continue with the highest-priority safe task.
- Do not claim to be working in the background after a response. Tool-driven work happens during an active turn; after the response ends, no continuous coding is running unless an explicitly created automation is monitoring something. When work is resumed, make visible code changes and commits, and report the exact evidence.
- User is sometimes at the office and cannot access the project/database. **Do not ask them to perform local DB setup or run migrations until they say they are home and ready.** Continue source-code work meanwhile.
- Never ask the user to paste secrets into chat.
- Do not deploy, execute production migrations, run real payments, or alter credentials without explicit authorization and safe access.
- Do not address the user by name unless asked.
- Keep this file updated after each meaningful coding session so the user can move to a new chat without losing decisions.

## 3. Non-negotiable product and architecture decisions

### Customer onboarding order
1. Signup/registration and tenant provisioning.
2. Plan/trial/subscription and Razorpay payment.
3. First-time company setup.
4. Company document submission and review.
5. Operational HRMS modules.

Do not bypass the onboarding gates or mark steps complete when their data has not actually been saved.

### Payments
- Razorpay is the only enabled payment gateway for launch.
- PhonePe/JioPay/other gateways must remain disabled or explicitly “Coming soon” until separately verified.
- Subscription renewal is manual. Do not enable automatic recurring charges.
- Never trust client-supplied payment success/mock flags. Verify gateway-side order/payment/signature and bind payment to tenant, amount, currency, plan and purpose.
- Preserve payment ledger idempotency and atomic subscription activation/invoice creation.
- Do not run live transactions during development verification.

### GST/PAN
- Prefer official GST portal data.
- If CAPTCHA appears, display it and ask the user to solve it; never automate or bypass CAPTCHA.
- Support PAN-only registration for businesses without GST registration.

### Tenant isolation / database
- PostgreSQL is the target architecture.
- Tenant context and RLS boundaries must be explicit and fail closed.
- Central platform migration has been applied and verified 12/12 on the correct Central HRMS DB. Tenant operational migrations remain unapplied. Do not ask for another SQL run during source audit; wait for explicit user readiness before any tenant/staging migration.
- Do not treat source commits or CI as proof of live DB correctness.

### UI/theme
- User wants a macOS-inspired, readable, polished interface.
- Centralize typography, colors, spacing, sizes, radii, surfaces and related tokens in the theme system so a global change can be made centrally.
- Light theme is the default for new users; saved dark preference should continue to work.
- Theme foundation exists, but legacy screen styles still need gradual migration and visual verification.

## 4. Current branch / verification state

- Working branch: `architecture/postgres-tenant-isolation`.
- `main` must remain untouched.
- At the 2026-11-25 audit start, branch was **378 commits ahead, 0 behind** main; common base cd400a602eb255029c1daeeae1d35f0c7b7ee948. The branch has 477 reachable commits total, including 99 earlier baseline commits. Recheck the branch ref before future status reports.
- Latest code commit whose backend CI was checked: `4498f48ec900ebd30f147fc3e17f40e6a065a8b0` — Backend Tests succeeded.
- Frontend Build succeeded for commit `30460a891103d531cab91900650c23610542cc88` and earlier frontend changes including the marketing CTA commit `b4687906d93b3c98ac0e2b8f18d6c2997c0284f0`.
- Backend Tests also succeeded for `0f9d28e3f2f5757ad6ba73b80b961f5911b6403a`, `1d21aa1beac8f44fc9a2af6f4c4b52cc239b8d88`, `d6dfee46145a7f4cee1694f0085bf2682cc5f2da`, and `30460a891103d531cab91900650c23610542cc88`.
- The latest code commit `4498f48...` is backend-only and its backend test run succeeded. Re-run/check CI against the latest actual branch head before making any fresh verification claim.
- CI does not verify live database migrations, real Razorpay, MinIO/ClamAV infrastructure, browser E2E or production readiness.
- Do not claim production readiness.

## 5. Work already implemented

### Platform admin navigation
Nine main areas are wired in navigation and routes:
- Dashboard
- Clients
- Plans (Analytics)
- Pricing & Plans
- Domains
- Analytics
- Marketing
- Document Review
- Settings

The navigation paths and nested routes were checked against `frontend/src/App.jsx`. Continue testing the actual functionality and API response shapes, not only route presence.

### Central theme
Earlier commits:
- `bf1336d7ef3b7ea7bfa22bb8822c1e4f2ed7822f` — `frontend/src/styles/theme.css`, centralized macOS-inspired design tokens and light/dark palette.
- `5baf975d6263ade24bd0683851e907525c56d622` — `frontend/src/context/ThemeContext.jsx`, light default for users without saved preference; saved dark preference retained.
- `27e34cfa842e26879b17ada5393820abf46f9b22` — `frontend/src/styles/global.css`, shared typography/focus/reduced-motion defaults.
- Legacy CSS still contains hardcoded values; migrate screen-by-screen and verify.

### Document Review
- `frontend/src/pages/admin/AdminDocuments.jsx`: review queue, secure download, history, approve/reject/request-resubmission and refresh/polling.
- `frontend/src/services/adminApi.js`: review API wrappers.
- `frontend/src/App.jsx`: `/admin/documents` route.
- `frontend/src/components/admin/AdminLayout.jsx`: Document Review navigation entry.
- Backend review APIs in `backend/modules/platform/brand.routes.js`: review queue, review download, review history and review status update.
- Check exact API payload fields and UI behavior; no live storage workflow has been tested.

### Platform marketing
- Public read-only `GET /marketing` endpoint in `backend/modules/platform/brand.routes.js`, returning allowlisted non-secret fields from `platform_settings`.
- Landing page fetches configured hero content; default copy remains as fallback.
- Marketing admin saves hero content through the existing settings endpoint.
- Marketing plan preview now uses the actual platform catalog fields (paise, employee cap, popularity/badge) and directs price changes to Pricing & Plans.
- Bottom CTA panel is now editable: headline, supporting text and three button labels/URLs. Public endpoint allowlists and length-limits these values and only accepts internal paths beginning with a single slash.
- Public landing page renders the saved bottom CTA content.

### Pricing & Plans
- The dedicated plans router is mounted and contains the CRUD/pricing/discount/promo endpoints used by PricingManager. Earlier suspicion that these endpoints did not exist was incorrect.
- Fixed `backend/modules/platform/plans.service.js` to persist via configured `centralPrisma` rather than an undefined `db` variable.
- Added strict read-for-write behavior so failed settings reads do not silently replace the catalog with defaults. Public reads retain their safe default fallback.
- Added server-side validation for plan name/slug uniqueness, base price in paise, employee cap, excess employee price, trial days, sort order and supported module assignments.
- Added promo validation for code format, flat/percentage values, expiry and description length.
- Plan removal now deactivates the plan instead of physically deleting it; the free baseline plan is protected. UI labels the action Deactivate/Inactive.
- Recheck pricing calculator, public plan selector, trial eligibility, add-on IDs and checkout calculations before changing catalog schema. Do not save a catalog shape that the checkout service does not consume.

### Domains
- Removed misleading claim that every mapped custom domain already has active Certbot SSL.
- UI now shows domain mapping as unverified until DNS/SSL is actually verified.

### Admin settings
- Corrected SMS sender key to `smsSenderId` / `SMS_SENDER_ID`.
- GST mode UI only describes official GST portal assisted browser flow; paid GSP option removed.
- Clarified that saved theme/security settings do not automatically reconfigure live runtime.
- Theme defaults aligned with the light palette.

### Payment / billing / trial backend (important existing work)
- `backend/modules/platform/payment.controller.js`: Razorpay-only subscription checkout, server-side price calculation, order/payment validation, tenant/amount/currency/purpose binding, ledger idempotency and transaction-scoped activation.
- Subscription activation creates a paid invoice and links it to the payment order in the same transaction. Verify actual Prisma schema fields and arithmetic before live use.
- `backend/modules/platform/billing.service.js`: manual renewal only; no automatic payment attempt; monthly invoice insertion uses duplicate protection; free/trial tenants excluded.
- `backend/modules/platform/subscription.controller.js`: removed development fake trial success; trial activation uses guarded transaction and conflict handling.
- These flows have not been validated against a live/staging database or real Razorpay.

### Company document upload/review
- Pending migration `backend/db-migrations/20261124_company_document_workflow.sql`.
- Upload route uses MIME/magic-byte validation, size bound, SHA-256, ClamAV scan, private MinIO storage and tenant-scoped metadata.
- Download uses short-lived signed URLs; review APIs are platform-admin-only with review history.
- Fail closed if scanner/storage is unavailable.
- Infrastructure and migration are not yet deployed or tested.

### ClamAV / MinIO
- `backend/shared/utils/clamavScanner.js`: bounded ClamAV INSTREAM scanner, fail closed.
- `backend/shared/utils/minio.js`: private bucket readiness handling; no public object URL exposed.
- Requires environment setup, not yet verified in staging.

### Storage lifecycle / deletion safety
- Tenant deletion guard blocks physical deletion until restore verification/approval and only accepts correctly owned ready dedicated schemas.
- Shared schema and dedicated database deletion are blocked.
- PostgreSQL backup now fails closed rather than writing fake success output; dump uses safe process spawning and gzip streaming.
- Backup artifact checks are not a restore drill.
- Tenant storage resolver is not yet wired into request routing; tenant classification/migration are pending.

### Onboarding
- Onboarding wizard includes company document submission step.
- Compliance credentials were removed from generic wizard storage; secrets must use dedicated encrypted configuration.
- Backend onboarding progress endpoints exist, but step-specific persistence still needs review. Do not mark a step complete unless the underlying information was actually persisted.

## 6. Pending migrations — do not execute until user is home and ready

Migration order documented in `backend/db-migrations/README.md`:
1. `20261124_payment_order_ledger.sql`
2. `20261124_tenant_onboarding_progress.sql`
3. `20261124_tenant_storage_inventory.sql`
4. `20261124_tenant_storage_lifecycle.sql`
5. `20261124_company_document_workflow.sql`

Central migration backend/db-migrations/20261125_central_platform_schema_upgrade.sql HAS been applied to the correct Central HRMS database and its 12 expected checks were verified true by the user. Tenant operational migrations have NOT been applied. The inventory SQL was read-only. Later: review tenant state, classify schemas, backup and restore-test, build a PostgreSQL migration baseline, stage and verify, then obtain explicit approval before production.

## 7. Immediate next actions (resume from here)

1. Fetch latest branch head, compare against `main`, check newest CI runs. Do not trust old counts or statuses.
2. Inspect `backend/modules/platform/plans.service.js`, `plans.routes.js`, plan calculator and onboarding plan selector together. Verify plan schema compatibility end-to-end (admin edit -> saved catalog -> public selector -> checkout calculation -> invoice snapshot). Add focused tests for pure validation/plan behavior where practical.
3. Inspect Marketing admin and public landing page for all editable panels. Hero and bottom CTA are connected; verify Features and Testimonials actually persist and render. Fix any static panels that falsely imply editability.
4. Inspect Document Review frontend/backend response shape, reviewer note naming, state transitions, empty/error/loading states, and secure download handling.
5. Audit remaining platform admin menus (Dashboard, Clients, Plans analytics, Pricing, Domains, Analytics, Marketing, Settings, Documents) for real API connections, correct loading/error states, actions and permission enforcement.
6. Continue theme migration in admin pages and shared components using central tokens. Avoid a risky full rewrite; change in coherent batches and use CI.
7. Verify Razorpay subscription/invoice schema field names and transaction behavior against Prisma schema/migrations. Add unit tests for deterministic helpers; no live payment.
8. Review onboarding step persistence and signup tenant provisioning. Do not store secrets in generic progress JSON.
9. Update roadmap/progress docs and this handoff after each meaningful work session.
10. Keep migrations, database access, deployment and live payment activity on hold until user confirms they are home and ready.

## 8. Important files to inspect first

- `backend/modules/platform/plans.service.js`
- `backend/modules/platform/plans.routes.js`
- `backend/modules/platform/payment.controller.js`
- `backend/modules/platform/billing.service.js`
- `backend/modules/platform/brand.routes.js`
- `backend/modules/platform/admin.routes.js`
- `frontend/src/pages/admin/PricingManager.jsx`
- `frontend/src/pages/admin/AdminMarketing.jsx`
- `frontend/src/pages/admin/AdminDocuments.jsx`
- `frontend/src/pages/admin/AdminSettings.jsx`
- `frontend/src/pages/admin/AdminPlans.jsx`
- `frontend/src/components/admin/AdminLayout.jsx`
- `frontend/src/App.jsx`
- `frontend/src/pages/landing/LandingPage.jsx`
- `frontend/src/pages/onboarding/OnboardingWizard.jsx`
- `frontend/src/pages/onboarding/PlanSelectionStep.jsx`
- `HRMS_Blueprint/28_IMPLEMENTATION_PROGRESS.md`
- `backend/db-migrations/README.md`

## 9. Definition of honest progress

For every work session, report:
- Exact branch and latest commit SHA.
- Files actually changed and what changed.
- CI status for the exact commit (backend and frontend separately).
- What is not verified (DB, staging, payment, storage, browser E2E).
- What remains and the next concrete task.

A response saying “I will continue in the background” is not a valid status update. Do not imply background work is running after a turn ends. The user should be able to check GitHub commits and Actions to see real work.


## 2026-11-24 continued work — plan pricing hardening

- Latest work resumed from the Immediate next actions section and addressed the plan catalog → checkout calculator validation gap.
- `backend/modules/platform/plans.service.js`: added deterministic `calculatePriceFromCatalog`; only active plans are eligible; add-ons must be offered by the selected plan and cannot duplicate included modules; duplicate selections, unsupported billing periods, invalid employee counts, malformed module pricing and invalid discount configuration are rejected. Flat promo deductions cannot exceed the post-discount amount. A zero-price Free plan is calculated as zero; only null/undefined base prices return custom-quote mode.
- `backend/modules/platform/plans.routes.js`: price-selection/configuration errors are returned as HTTP 400 validation errors instead of generic HTTP 500.
- `backend/test/plan-pricing.test.js`: added focused unit coverage for price math, discounts/promos, Free/Custom plans, inactive plans, add-on eligibility and invalid catalog/request data.
- `HRMS_Blueprint/28_IMPLEMENTATION_PROGRESS.md` records this work.
- Commits: `eb382e86d4bc7de4151d0d001c25030af26b017d`, `ddcadae59973d88c52e21b12346bbb18443d5ed7`, `9a95c61467c3cdaf4bf7d9193cef9cdbb7431115`, `c0e5e034363e06112d4300a5404192869a4b0c75`, and progress-doc commit `d247c3f0ab3856cda65e9ce5932c9c010c22feea`.
- CI: Backend Tests passed for the calculator and route commits. The workflow for the new pricing test commit was in progress at the last check; verify the latest branch head and its workflow before claiming the tests passed. Frontend Build has not been re-run because this session changed backend code only.
- Remaining verification: confirm onboarding selector and payment controller send the expected request types and enforce the same server-side plan rules; inspect whether tenant pricing configuration preserves the selected plan's employee cap and add-on snapshot; add a regression test for these contract points.
- Live database, migrations, staging, and payment execution remain on hold. `main` remains untouched.

### Next task after this handoff update
Continue the end-to-end plan contract audit: compare `PlanSelectionStep.jsx`, `OnboardingWizard.jsx`, `payment.controller.js`, invoice snapshot fields and `saveSelectionToTenantConfig`. Correct mismatched payloads and ensure the saved tenant pricing config does not silently discard the selected employee cap/add-ons. Add tests where practical. Then recheck current branch CI and update this file again.


## 2026-11-24 continued work — onboarding selector and pricing tests

- Fixed a frontend pricing bug: `PlanSelectionStep.jsx` previously treated a legitimate zero-price Free plan as Custom because it used a truthiness check. It now treats only null/undefined base prices as Custom and allows the Free plan to be selected.
- Switching plans now clears previously selected add-ons and promo status so modules from the previous plan cannot accidentally remain in the checkout payload.
- Added a pure catalog calculator and validation tests. Backend CI passed on `d9871bd973c3fb641bdb63349a47efbd4346cea5`: 59 tests total, 56 passed, 0 failed, 4 skipped (RLS tests requiring a dedicated test database were skipped).
- Frontend Build passed for `88d9dc8a24a42015e5502705870e9c3ab23d23fb`. The subsequent plan-switch add-on reset is commit `743fc8f877fb6362787c31eb34b3b21430c52d05`; check its Frontend Build run before claiming the latest frontend head is green.
- The first test attempt failed because importing the service instantiated the central Prisma client without a CI datasource URL. The test now sets a dummy syntactically valid URL before import; no database connection is made by the pure calculator tests.
- Files changed in this follow-up: `backend/modules/platform/plans.service.js`, `backend/modules/platform/plans.routes.js`, `backend/test/plan-pricing.test.js`, `frontend/src/pages/onboarding/PlanSelectionStep.jsx`, and this progress/handoff documentation.
- Latest implementation commits include `eb382e86d4bc7de4151d0d001c25030af26b017d`, `ddcadae59973d88c52e21b12346bbb18443d5ed7`, `9a95c61467c3cdaf4bf7d9193cef9cdbb7431115`, `c0e5e034363e06112d4300a5404192869a4b0c75`, `d9871bd973c3fb641bdb63349a47efbd4346cea5`, `88d9dc8a24a42015e5502705870e9c3ab23d23fb`, and `743fc8f877fb6362787c31eb34b3b21430c52d05`.
- The full checkout contract audit is not complete. `verifySubscription` already snapshots plan/add-ons, activates tenant modules, writes the plan employee cap and creates the paid invoice in one transaction. Still inspect the complete transaction tail, verify the client/server payload contract and identify any price/invoice arithmetic mismatch. The older `saveSelectionToTenantConfig` helper appears to be a separate legacy path; do not refactor it until all callers are checked.
- No DB migration, staging deployment, or live payment was performed. `main` remains untouched.

### Immediate next actions (updated)
1. Check Backend Tests and Frontend Build for latest branch head after commit `743fc8f...` and the following documentation commits.
2. Finish audit of `PlanSelectionStep.jsx` → `OnboardingWizard.jsx` → `createSubscriptionOrder` → `verifySubscription`; ensure the server uses its own employee count and exact stored snapshot, and review invoice totals/line items.
3. Add tests around subscription snapshot verification and invoice arithmetic if a pure helper can be extracted safely.
4. Continue Marketing persistence/rendering audit and Document Review API/UI contract audit.
5. Keep DB migrations, staging, live payments and production changes on hold until user confirms readiness.


### CI and branch status refresh — 2026-11-24
- Frontend Build and Backend Tests both passed for code commit `743fc8f877fb6362787c31eb34b3b21430c52d05`.
- Backend pricing test suite passed on `d9871bd973c3fb641bdb63349a47efbd4346cea5`: 59 total, 55 passed, 0 failed, 4 skipped.
- Current branch comparison after the latest implementation/doc updates: 259 ahead of `main`, 0 behind. `main` remains untouched.
- Documentation commits after the last code commit trigger Backend Tests too; those documentation-head runs were still in progress at the time of this refresh. No claim is made that the newest documentation commit's run has completed.


## 2026-11-24 continuation session — subscription contract audit

- Re-opened this handoff from the live working branch before resuming. Live compare against `main`: **261 commits ahead, 0 behind**. `main` was not modified.
- Confirmed the current frontend onboarding contract: `PlanSelectionStep.jsx` passes plan slug, selected add-ons, billing months, manual renewal mode, promo code and a display-only price result. `OnboardingWizard.jsx` sends the paid order request to the server and does not treat the client price as authoritative.
- Confirmed `createSubscriptionOrder` derives the active employee count from the tenant database and recalculates the price server-side. It restricts launch checkout to Razorpay/manual renewal and rejects Free/Custom plans from paid checkout.
- Confirmed `verifySubscription` checks the Razorpay signature, fetches the order and payment from Razorpay, checks captured status, order/tenant/purpose/amount/currency binding, validates the stored server-generated order snapshot, then activates tenant plan/modules, writes tenant pricing configuration, creates a paid invoice and links it to the payment order in one transaction.
- **Confirmed unresolved Free-plan onboarding path:** `OnboardingWizard.handlePlanNext` advances directly to the Organisation step whenever `priceResult.total_paise === 0`. This includes the legitimate zero-price Free plan, not just a Custom quote. The Free plan is not activated through the paid order endpoint (which intentionally rejects it), and the Custom quote path should remain non-activating. The next implementation must distinguish Free from Custom and ensure Free plan entitlement/modules are correctly provisioned without creating a payment or invoice. Inspect signup provisioning and existing free-plan activation semantics before changing code.
- **Recurring promo configuration needs a focused audit:** paid verification persists `breakdown.promo_deduction_paise` into `tenant_pricing_configs.offer_flat_paise`. The legacy `subscriptionCalculator.js` applies `offer_flat_paise` during each calculation, while its comment describes a first-month offer. Before changing this, inspect the billing cron/service and promo expiry semantics to determine whether the discount is accidentally repeated on renewals or already cleared by the billing workflow.
- The onboarding UI currently has a `renewalMode` state defaulting to `manual`, and the UI explicitly communicates manual renewal. Keep this invariant; do not introduce recurring auto-charge.
- No source-code files were modified in this audit session. No migrations, database access, staging deployment, live payment or production action was performed. CI was not re-run in this read-only audit session; do not claim new CI verification.
- Handoff file itself is being refreshed to preserve the verified findings and exact next work.

### Immediate next actions (updated after contract audit)
1. Inspect tenant signup/provisioning and free-plan/module initialization. Implement a distinct, idempotent Free-plan activation path that grants only the Free catalog plan's included modules, writes the matching plan/cap configuration, and never creates a payment or invoice. Keep Custom quote as a sales/contact path and do not silently activate it.
2. Inspect `billing.service.js`, billing cron, `subscriptionCalculator.js`, and promo validation/storage to establish whether `offer_flat_paise` is applied once or on every renewal. Fix the persisted subscription discount model only after tracing the complete billing lifecycle; add regression tests.
3. Add focused tests for Free-plan activation/idempotency and promo renewal behavior. Run Backend Tests and Frontend Build on the resulting code commits.
4. Continue Marketing persistence/rendering audit and Document Review API/UI contract audit.
5. Recheck the current branch head, CI and main comparison before reporting progress. Keep all migrations, staging, live payments and production changes on hold until user confirms readiness.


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


## 10. 2026-11-25 — Production priority and manual renewal implementation

User priority: finish the remaining production-critical platform work as quickly and safely as possible, then move directly to HRMS module implementation. Do not spend time on optional polish while core modules remain to be audited/completed. Communicate estimates plainly; do not claim production readiness from code commits alone.

### Manual prepaid renewal source changes (committed; runtime verification pending)

- Added `backend/modules/platform/billingRenewal.js` with deterministic month-end-safe calendar arithmetic, renewal-period calculation, stable invoice-number generation, and max-expiry selection.
- Reworked `billing.service.js` so new renewal invoices are generated only when a paid subscription's `plan_expires_at` has actually arrived. The invoice period is anchored to the prepaid expiry, not the previous calendar month. It creates a one-month manual renewal invoice and uses a deterministic tenant + expiry-date invoice number so daily cron retries are idempotent.
- Legacy paid tenants with a null expiry are deliberately skipped for manual reconciliation; the system does not invent a billing date.
- Changed billing cron to run renewal invoice generation daily because subscriptions can expire on any calendar day. Overdue checks remain daily. No automatic charge is attempted.
- Updated invoice payment verification so only invoices explicitly marked `manual_subscription_renewal` extend `tenants.plan_expires_at`; the extension is calculated from the later of the current paid-through date and the invoice's immutable `renewalExpiresAt` snapshot. Initial subscription checkout invoices are not altered.
- A verified renewal payment clears suspension only when the suspension reason is the system-generated unpaid-invoice suspension; manual/admin suspensions are not silently lifted.
- Tenant middleware now permits suspended tenants through only the authenticated subscription invoice recovery endpoints (`pay`, `verify`, `my-invoices`, `my-subscription`). Other HRMS routes remain blocked.
- Added `backend/test/billing-renewal.test.js` covering early-invoice suppression, legacy null expiry, mid-month periods, month-end/leap-year clamping, deterministic invoice numbers, and expiry extension.
- Commits: helper `d291fceccdb091e88df4ee26a430a64fadc9a7be`; tests `17bedcb7f1533604318144ed5d343c786b21bcb7`; billing service `8982a36450b882ff2c48b683e8ee377e8c7ac402`; daily cron `ebb548706bd4168a2c2cd5cce634e62e7eb6b3b6`; payment renewal activation `6fc1dd6cd78ba7067622b80d40f46e197b20a3a6`; suspended billing recovery `e12e05bf899700f48927f098fa47b0cd5ef4aa6e`.

### Important verification and release caveats

- These are source changes only. No local Node test suite, Prisma validation/generation, PostgreSQL integration test, staging test, Razorpay sandbox transaction, migration, or production deployment was executed.
- The combined commit status lookup for the latest code commit returned no status entries; the workflow-run connector only returned PR-triggered runs and returned none. Do not state that CI passed.
- The renewal policy implemented is one-month manual renewal after the prepaid expiry. The invoice is generated on/after expiry, with a seven-day due window; the overdue job suspends access after the due date. The user can still access only billing recovery endpoints after suspension.
- Confirm invoice calculations against the actual plan catalogue and GST invoice policy in staging before launch. The renewal invoice uses the current monthly pricing configuration; it does not attempt to replay the previous prepaid invoice's promotional deduction.
- The daily job can only create invoices for active paid tenants with a valid non-null expiry and pricing configuration. Legacy paid tenants with null expiry need a reviewed migration/reconciliation list.
- Review the narrow suspended-tenant route exception and all proxy/host variants in integration tests before release.

### Production readiness estimate and next execution order

Planning estimate from source review (not a guaranteed calendar promise):
- Billing/renewal hardening and tests: 1–3 focused engineering days remain, primarily validation, webhook/ledger review, and reconciliation.
- Tenant provisioning/isolation, onboarding, access control and platform-admin verification: 2–4 focused days.
- Core HRMS module completion/integration: 5–10+ focused days depending on actual gaps found in Employees, Attendance, Leave, Payroll and Compliance.
- Security/regression/staging/deployment readiness: 3–5 focused days after the above.

Priority after renewal:
1. Verify billing and subscription lifecycle end-to-end (including webhook raw-body/signature, payment ledger idempotency, reconciliation, suspended recovery and renewal).
2. Verify tenant provisioning, PostgreSQL storage classification/resolver, RLS and onboarding persistence. No production migration until supervised staging and backup/restore verification.
3. Audit and complete core modules in dependency order: Employees → Attendance/Shift → Leave → Payroll → Compliance.
4. Then Recruitment, Performance, Training, Assets, Expenses, Reports, Notifications/Automation.
5. Run security, tenant-isolation, browser E2E, backup/restore and deployment gates.

User should not be asked to repeat technical decisions. Ask for their involvement only when staging/DB access, secrets configuration, legal/business policy confirmation, or production approval is genuinely required.


## 11. 2026-11-25 — HRMS module execution resumed

- A critical entitlement gap was found: `checkModuleEnabled` was a no-op and was not used on the primary module routers. Server-side module plan gating has now been implemented and mounted on Employees, Attendance, Leave, Payroll, Compliance, Recruitment, Performance, Training, Assets, Expenses and Reports.
- The gate trusts only `req.tenant.enabledModules` populated by tenant middleware; it does not trust client-supplied module lists or ordinary tenant-admin roles. Missing entitlement metadata fails closed. Platform-level admin can bypass for support/administration.
- Regression tests were added but not executed in this environment.
- Current audit shows the main HRMS modules already have substantial backend routes/controllers/services. Payroll and Compliance have integration tests requiring PostgreSQL. Their existing "Live" blueprint labels are not proof of end-to-end readiness.
- Immediate module task: audit Employees frontend + backend service/controller + database schema + ESS permissions + document storage; then trace Attendance and Leave into Payroll and Compliance. Check each workflow end-to-end rather than adding broad features blindly.
- Review remaining module routers and permission coverage, especially self-service Attendance/Leave, Automation, Notifications, Settings and Roles. Plan gating and per-user authorization are separate requirements.


## 12. 2026-11-25 — Frozen user requirement: CSV + relational multi-sheet Excel for every module

- User requires two first-class import/export options across all HRMS modules: standard CSV and advanced Excel workbook (.xlsx).
- XLSX is one workbook per module dataset with multiple logically related worksheets, not a collection of unrelated flat CSVs. Employee example: Basic/Employees, Contact, Family, Education, Employment History/Lifecycle, plus permission-gated sensitive sheets and controlled reference lists.
- Parent/child links must use stable employee codes and/or immutable record IDs, never row numbers or names. New IDs are server-generated and returned in an import result mapping. All references are resolved within the current tenant.
- Import is preview-first: parse, validate all sheets/references/duplicates/required fields, show sheet/row-level errors, allow confirmation, commit safely, and provide a downloadable error workbook and summary. Explicit create/update/upsert modes; no silent deletion/replacement.
- Export/import respect tenant isolation, module entitlements, role permissions and field-level sensitive data rules. Bank/salary/identity data excluded by default and separately authorised. Documents are represented by secure metadata/reference unless explicitly handled through a protected document workflow.
- Excel templates preserve useful formats, date/number formats, dropdowns, frozen headers, filters and instructions. No macros/external links; formulas are usability only and never trusted as imported source values.
- CSV remains supported; for relational datasets use separate CSVs or a documented ZIP bundle while keeping a simple CSV option.
- Apply to Employees, Attendance, Leave, Payroll, Compliance, Recruitment, Performance, Training, Assets, Expenses and all other applicable modules.
- Build reusable import/export engine and schema-driven templates during Employees; reuse the framework for each subsequent module. Include sample/template download links in UI and round-trip tests for CSV and XLSX.
- Detailed rules are recorded in `HRMS_Blueprint/32_PRODUCTION_READINESS_AND_MODULE_EXECUTION_PLAN.md`. This requirement is frozen; do not ask the user to repeat it.


## 13. 2026-11-25 — Employees workbook implementation checkpoint

- Current work remains on `architecture/postgres-tenant-isolation`; do not touch `main`.
- Employees source audit: current import/export is flat CSV only. Frontend parses CSV locally and sends rows to the bulk-import endpoint; the endpoint validates only a small subset and commits immediately. It does not yet provide the required backend preview/confirm workflow.
- Existing employee-related DB models include employees, employee_addresses, employee_family, employee_education, employee_prev_employment, employee_bank_accounts and employee_documents. Employee Code is unique per company; child rows reference employee IDs.
- Initial code added: `backend/modules/employees/employee-workbook.schema.js` (Employees, Addresses, Family, Education, PreviousEmployment relational sheet definitions) and reusable `backend/shared/import-export/workbookSchema.js` validation primitives. Stable Employee Code joins child tabs; optional immutable child UUIDs support later update workflows.
- Default workbook intentionally excludes bank account details and Aadhaar/PAN. Document binaries and private file URLs are not exported by the default workbook.
- Tests added in `backend/test/employee-workbook-schema.test.js`; they have not yet been run. CI status for the newest head has not yet been checked.
- Important: this is schema/validation groundwork, not a completed Excel feature. XLSX reader/writer, template formatting, API preview/commit, transaction-safe persistence, error workbook, UI options, and end-to-end tests remain.
- Next actions: (1) check current branch head and CI; (2) run focused tests in CI; (3) map each workbook sheet to existing Prisma models and permissions; (4) add XLSX reader/writer dependency and lockfile correctly; (5) implement backend preview then explicit commit transaction; (6) preserve and improve the existing CSV path; (7) integrate CSV + Excel options into EmployeeImportPage and export UI.


## 14. 2026-11-25 — Employees import/export and sensitive-data checkpoint

- Expanded the Employee workbook schema to include a separate ContactDetails sheet, alongside Employees, Addresses, Family, Education and PreviousEmployment. Child sheets link by Employee Code; optional immutable child UUIDs are reserved for updates.
- Audited the current CSV path: the frontend parses and previews rows locally, but the import button immediately commits; the API checks only first/last name and the service creates each employee in a separate write. Invalid department/designation/branch names silently become null. This is not a safe server-side preview/transaction workflow and must be replaced without removing CSV compatibility.
- Found that built-in tenant Admin/HR Admin roles bypass ordinary `checkPermission` actions. The old Aadhaar/PAN unmask and bank-account read routes used ordinary employee view permission. Added a separate strict `checkSensitivePermission` middleware that does not grant sensitive access merely because the user is a built-in tenant admin; it requires explicit `employees.view_sensitive` or platform-level access. Applied it to identity unmask and bank-account read routes.
- Added regression tests for the explicit sensitive permission boundary. GitHub Actions Backend Tests succeeded at commit `20ef9b709291eab9a80e33c785b8211e9fb8b06b`: 87 tests, 83 passed, 0 failed, 4 skipped. This run includes schema/validator and permission tests; it is not PostgreSQL/browser/staging certification.
- Fixed a pre-existing renewal test expectation: the one-month period from Nov 25 to Dec 25 ends on Dec 25 as a date-only value. CI then passed at `6668732d42531b430b969d3e78792481e35e9e14` (85 tests, 81 passed, 0 failed, 4 skipped).
- Remaining import/export work: choose and lock a secure XLSX library, workbook writer/parser with bounded upload/decompression, server-side preview and persisted import jobs, conflict checks, transactional parent/child commit, error workbook, ID mapping, side-by-side UI, CSV robustness and round-trip tests.


## 14. 2026-11-25 — Employees workbook validation/security follow-up

- Latest implementation adds ContactDetails as a separate worksheet; Employees sheet no longer duplicates contact/address fields. Relational sheets link by Employee Code.
- Shared validator resolves schema-declared references such as Manager Employee Code, validates parent-child links, supports only create-only/update-only/upsert, and requires child record UUIDs for update-only while forbidding them for create-only. It rejects formulas/non-primitive cells, invalid dates, duplicate keys and unknown worksheets.
- Sensitive employee import fields (Aadhaar, PAN, UAN, ESI and disability status) now require explicit employees.edit_sensitive permission when populated. Normal CSV import remains possible without sensitive permission. Default CSV template excludes these fields; CSV export already excludes them.
- Billing renewal invoice period_end bug found by CI was fixed: inclusive period_end is the calendar day before the paid-through expiry date. Backend CI run at 3388326dc14305f58487e26b578f2e613896bddb passed. The newest workbook/security commits still need a final green CI run; intermediate runs exposed validator/test issues which have since been corrected in commits 1016ea36c5c16b7a6da405511866255f012eacc3 and 9d93d7394e397c4f0b142d86a7daef0cd99267ba.
- XLSX parser/writer, template, import preview/confirm persistence, database conflict checks, transaction-safe commit, error workbook and UI are not implemented yet. Do not present the workbook feature as complete.

## 2026-11-25 — User-confirmed storage policy and source-audit continuation

This section supersedes older handoff statements wherever they conflict with the user's latest explicit clarification.

### User-confirmed architecture decisions

- PostgreSQL is the only supported database engine. Remove obsolete MySQL, SQL Server/MSSQL and SQLite compatibility code after tracing callers and documenting any required legacy-data conversion.
- Free and Trial customers share the tenant operational database's `public` schema.
- Every Paid customer receives an individually isolated PostgreSQL schema. The schema name must be generated from a stable tenant identifier, not customer-controlled input or a mutable subdomain.
- The user confirms that current tenant operational records are dummy/test data and may be cleaned or removed if required for the upgrade. This is permission to plan cleanup, not evidence that any deletion has occurred. Back up first and keep Central/platform records distinct from tenant operational test data.
- The user confirms that repeated HRMS table sets across schemas are intentional in principle: paid customers have their own schemas; Free/Trial share `public`. Do not treat every repeated schema as accidental duplication. Classify each schema before cleanup.
- During every module upgrade, perform a bounded code-cleanup pass: remove dead branches, obsolete database-engine compatibility, duplicate implementations, unused imports/helpers and stale comments only after reference checks and tests. Do not perform unrelated mass rewrites.
- Keep this file current after meaningful work. The user is non-technical; avoid asking them to run code or SQL while source-code work can proceed. Never ask for passwords or full connection strings.

### Tenant database inventory supplied by the user

Read-only inspection of the tenant operational database reported PostgreSQL 17.6 and schemas including `public`, `tenant_app`, `tenant_hrms`, `tenant_pcepl`, `tenant_rahultradeco`, and `tenant_syntern`, in addition to Supabase-managed `auth`, `realtime`, `storage`, and `vault` schemas. HRMS table names repeat across the tenant schemas. Estimated row counts showed a small number of announcement rows in `tenant_hrms` and `tenant_pcepl`; most listed HRMS tables showed zero estimated rows. These are PostgreSQL statistics estimates, not exact counts. The diagnostic found no `_prisma_migrations` table in the inspected database. Installed extensions included pgcrypto, pg_stat_statements, plpgsql, supabase_vault and uuid-ossp.

Do not drop Supabase-managed schemas. Do not infer that `tenant_app` or any customer schema is safe to delete solely from its name or estimated row count. Reconcile schema names against Central tenant records and the actual provisioning/routing code first. Central DB and tenant operational DB remain separate configuration roles (`CENTRAL_DATABASE_URL` and `DEV_TENANT_DATABASE_URL`); never run tenant SQL against Central or vice versa.

### Confirmed source findings on the working branch

Comparison from baseline commit `cd400a602eb255029c1daeeae1d35f0c7b7ee948` to reviewed commit `89a22e5e1c52dd001275c808be0caff54a53d959` reported 364 commits ahead and 0 behind. The reviewed head commit is dated 2026-11-25. This confirms the scale of the branch history; it does not mean all 364 commits have been individually diff-reviewed.

1. `backend/shared/middleware/tenant.js` still contains MySQL, MSSQL and SQLite URL branches, and a `hybrid` local-to-cloud connection fallback. That fallback is not synchronization.
2. `backend/modules/platform/platform.service.js` has a second URL resolver and duplicate MySQL/MSSQL branches. Its registration path still derives `tenant_<subdomain>` for cloud/external-cloud customers and clones a template schema regardless of Free/Trial/Paid plan.
3. Registration does not write `storage_tier` or `storage_status`; Central Prisma defaults those fields to `legacy_unclassified`. The registration path later writes a schema name, but the new storage lifecycle model is not yet integrated.
4. Paid subscription verification updates the plan, modules, pricing configuration, invoice and payment ledger transactionally, but does not provision/verify a dedicated schema or update storage lifecycle metadata. Free-plan and Trial activation paths also do not update storage assignment.
5. `tenantStorageConfig.js` and `tenantStorageResolver.js` currently require the shared schema name `shared_tenants`, which conflicts with the user's explicit requirement that Free/Trial use `public`. The resolver is not yet wired into `tenant.js`.
6. `tenantStorageResolver.js` deliberately blocks local mode at this stage even though client-hosted/offline PostgreSQL remains a documented product requirement. Implement and test PostgreSQL local URL construction before enabling that path.
7. `dbSchema.js` uses template cloning via `CREATE TABLE ... LIKE` plus separate sequence creation. This is not a complete versioned schema-provisioning process and must not be the canonical paid-schema provisioning mechanism.
8. The tenant Prisma schema has a distinct `companies.id` from Central `tenants.id`. Shared-`public` isolation must define the authenticated mapping and consistently scope company-owned records and child records. A prior real compliance cross-company data leak was fixed with `company_id` filters; treat this as a security-critical regression class and audit all modules.
9. `tenantDeletionGuard.js` blocks shared storage deletion, and `tenantDeletion.service.js` currently fails closed before physical deletion pending restore verification. Keep this protection; never drop/recreate `public` for one tenant.
10. The legacy tenant Prisma migration directory has a SQL Server migration lock and SQL Server-specific initial SQL. It is not a valid PostgreSQL migration history. Do not run it against PostgreSQL or use `migrate reset`.

### Documentation alignment required

- `HRMS_Blueprint/21_POSTGRES_TENANCY_MIGRATION_PLAN.md`, `22_SOURCE_AUDIT_AND_MIGRATION_IMPACT.md`, `23_FILE_BY_FILE_IMPLEMENTATION_BLUEPRINT.md`, `25_TENANT_STORAGE_RESOLVER.md`, `26_TENANT_STORAGE_INVENTORY_AUDIT.md`, `28_IMPLEMENTATION_PROGRESS.md`, `04_DATABASE.md`, `05_DATA_FLOW.md`, and `07_FROZEN_DECISIONS.md` need reconciliation with the explicit `public` shared-schema rule and the latest code.
- `tenantStorageConfig.js`, `tenantStorageResolver.js`, and their tests currently use `shared_tenants`; update the contract and tests to `public` as part of the controlled storage-resolver integration.
- The Blueprint index and this handoff refer to `08_STATUS_AND_CHANGELOG.md`, but fetching that path on the working branch returned 404. Confirm the intended status source and update the index/handoff references rather than asking a new chat to locate a missing file.
- The existing source-audit document contains useful findings but must be refreshed where current code has changed. In particular, registration now returns a provisioning error and leaves the tenant inactive when schema cloning or seeding fails; it still lacks a durable retry/state-machine workflow.

### Required implementation order

1. Finish a history/source audit of the 364-commit branch range, prioritizing database architecture, tenant middleware, registration, payment/subscription, storage lifecycle, deletion/backup, auth/company mapping, and security-sensitive module changes. Compare commit messages/diffs with current files; treat current branch source as authoritative.
2. Define the canonical storage contract: Free/Trial = `public`; Paid = UUID-derived dedicated schema; PostgreSQL only; client-hosted/offline PostgreSQL remains a separately validated deployment mode. Keep Central platform metadata and tenant operational data correctly separated.
3. Update pure storage configuration/resolver/tests from `shared_tenants` to `public`; define the mapping between Central tenant ID, business company ID and all tenant-owned child records.
4. Build one idempotent PostgreSQL provisioning/promotion service. Trial signup must route to `public`; verified paid activation must provision/migrate/copy/validate a dedicated schema before switching routing or paid entitlements. Preserve rollback source data until validation and retention checks pass.
5. Integrate the resolver into request middleware, background jobs, backups and deletion. Remove recognized-tenant development fallbacks that can silently route to another dataset. Ensure pool cache identity and lifecycle are safe.
6. Replace template cloning with versioned PostgreSQL migrations and a valid baseline. Do not run the old MSSQL migration history.
7. Audit every tenant module for company/tenant scoping, sensitive-field permissions, duplicate/dead code and obsolete database-engine branches. Add regression tests as each module is upgraded.
8. Update all architecture, database, data-flow, frozen-decision, progress and handoff documents to match implemented behavior.
9. Validate Prisma generation, backend tests, frontend build, disposable PostgreSQL integration, tenant isolation, paid promotion rollback, backup/restore and provider sandbox flows on exact commits. No production readiness claim until these gates pass.

### Current verification boundary

- The Central/platform additive schema upgrade was previously executed by the user on the correct Central database and all 12 verification checks returned true.
- The tenant database inspection was read-only. No tenant migration, schema deletion, data cleanup, routing change, payment or deployment has been performed as part of this update.
- The latest reviewed tenant inventory diagnostic fix is commit `89a22e5e1c52dd001275c808be0caff54a53d959`.
- CI for the latest reviewed branch commit must be checked again; earlier successful CI runs do not verify the current branch state.
- Do not ask the user to repeat the architecture decisions or rerun SQL at this stage. Continue source/history analysis and implementation on `architecture/postgres-tenant-isolation`; never modify `main`.

## 2026-11-25 — Public-schema policy alignment committed

### Changes committed on the working branch

- Updated `backend/shared/utils/tenantStorageConfig.js`: Free/Trial shared storage now resolves to `public`, not the obsolete `shared_tenants` name. Paid plans continue to derive their dedicated schema from the immutable tenant UUID.
- Updated `backend/shared/utils/tenantStorageResolver.js`: a ready shared tenant is accepted only when its schema is exactly `public`; paid dedicated schemas must still match the tenant UUID.
- Updated `backend/test/tenant-storage-resolver.test.js`: coverage now checks both Free and Trial routing to `public`, plan-to-storage descriptor allocation, and rejection of mismatched shared schemas.
- Updated `backend/test/tenant-deletion-guard.test.js`: shared-schema deletion guard test now uses `public`.
- Updated architecture documents `07_FROZEN_DECISIONS.md`, `21_POSTGRES_TENANCY_MIGRATION_PLAN.md`, `22_SOURCE_AUDIT_AND_MIGRATION_IMPACT.md`, `23_FILE_BY_FILE_IMPLEMENTATION_BLUEPRINT.md`, `25_TENANT_STORAGE_RESOLVER.md`, and `26_TENANT_STORAGE_INVENTORY_AUDIT.md` to record the confirmed public-schema rule.
- Updated this handoff with the user's architecture clarifications, tenant DB inventory summary, code findings and continuation order.

### Commit references

- Handoff clarification: `aab7ca848bde992e43d0d943ae55b6b8b73c99f9`
- Storage config: `7ca87aa923312982cd935ba466365760025390ed`, follow-up wording: `72843291d64f321a008f5bcd3ea11eb36af1f28d`
- Storage resolver: `26a8c1425558af7bb5a73ea576da1107e24d69b5`
- Resolver tests: `9427bc44d7cd2426aca3ed2676a6d2c83463a91e`, follow-up allocation coverage: `f9c2c417e1488e8cd1f762cd7221a55069e71d1d`
- Deletion guard test: `82db13ccc7c53044f12e346f2148099c7ad891e8`
- Frozen decisions: `193852fd4189fdca7888e8d35500415ae24e2df4`
- Tenancy plan: `98b34037f11306fd20d57a1e0b461907557023bc`
- Source audit: `db7e2735f69c915767b47a83a770babe11461401`
- File-by-file blueprint: `9bef951eecbab879c5ca415945033ddf8c31fce2`
- Inventory audit: `8a4f7af4047a701b10d565682a5e5c57e2bf991c`
- Resolver note: `a5a8a9aba01ee10753adf9e0aa27244677030001`

### Verification boundary

- These commits align the pure storage contract and tests with the user's public-schema decision. They do **not** yet route live requests through the new resolver.
- GitHub Actions workflow-run lookup returned no run for these direct commits. Node tests, Prisma validation/generation, frontend build and PostgreSQL integration tests have not been executed for these changes.
- Registration still needs to write storage tier/status correctly and keep Free/Trial in `public`; verified paid subscription activation still needs an idempotent dedicated-schema promotion workflow.
- The legacy engine branches, duplicate connection resolvers, old clone-based provisioning, local PostgreSQL resolver, tenant/company mapping and module-wide company scoping remain open work.
- No database migration, schema drop, dummy-data cleanup, live routing change, payment or deployment was performed.



## 2026-11-25 — Master codebase audit baseline and owner decision register

Created and committed:
- HRMS_Blueprint/33_MASTER_CODEBASE_ARCHITECTURE_AUDIT.md — source-verified architecture, database/storage lifecycle, P0/P1 findings, verification gates and remaining audit register.
- HRMS_Blueprint/34_OWNER_DECISIONS_AND_RECOMMENDATIONS.md — only business/product choices requiring owner direction, with recommended defaults.

Also updated:
- 00_INDEX.md to make the new audit and decision register the starting authority and remove the unavailable 08_STATUS_AND_CHANGELOG.md as the working status reference.
- 07_FROZEN_DECISIONS.md with an override section for PostgreSQL-only, Free/Trial public, Paid UUID schema, Razorpay-only and identity mapping.
- 32_PRODUCTION_READINESS_AND_MODULE_EXECUTION_PLAN.md with current blockers.
- This handoff with the verified Central migration result and current audit priorities.

Verified facts:
- 477 reachable commits in branch history; 378 dated 2026-11-23 to 2026-11-25; 99 earlier baseline commits dated 2026-06-16 to 2026-08-21.
- Branch compare at audit start: 378 ahead / 0 behind main, common base cd400a602eb255029c1daeeae1d35f0c7b7ee948.
- New documentation commits changed no application source code. Current-head CI status query returned no status records or workflow runs; do not claim a fresh CI pass.
- Central schema migration is applied and verified 12/12 by the user. Tenant operational migrations remain unapplied.
- No SQL, tenant data cleanup, schema deletion, production deployment or live payment was performed.

Important source findings to retain:
1. Current tenant routing/registration still bypasses the new pure storage allocation/resolver helpers; Free/Trial public and Paid UUID-schema are not yet live end-to-end.
2. Tenant/company IDs are overloaded: auth token tenantId currently comes from operational user.company_id, while platform billing code treats it as Central tenants.id.
3. Subscription employee pricing count does not filter company_id.
4. Tenant operational business tables lack a complete shared-public RLS protection set.
5. Tenant Prisma migration history declares MSSQL and includes SQL Server DDL; do not use current migrate script.
6. Local PostgreSQL URL construction is not supported by the new resolver yet.
7. Shared public per-tenant backup/restore is not implemented; deletion remains safely fail-closed.
8. Employee relational workbook contract exists, but full XLSX import/export pipeline is pending.

Resume from Section 10 of 33_MASTER_CODEBASE_ARCHITECTURE_AUDIT.md. Do not ask the user to repeat confirmed tenancy or CSV/XLSX decisions. Do not ask for another SQL run before source-code audit is complete. First resolve or get owner input on the items in 34_OWNER_DECISIONS_AND_RECOMMENDATIONS.md; then continue with P0 identity and shared-schema isolation.


### Additional findings from extended historical/source review — 2026-11-25

- Frontend access tokens are currently persisted to localStorage by authStore.js and api.js. This conflicts with the frozen security rule. Move access tokens to memory-only state; keep refresh token only in the httpOnly cookie.
- Central user index uniqueness is (email, company_id), but email/phone/employee-ID login lookup can query across tenants with LIMIT 1. Require explicit tenant context or tenant choice and add cross-tenant duplicate identity tests.
- Unauthenticated lookup endpoints return tenant metadata; employee-ID lookup also returns email. IP rate limiting exists, but data minimization and enumeration defenses need review.
- Current auth middleware directly queries central_user_index without withPlatformAdminRLS; complete the Central RLS call-site audit.
- Current BillingConfigTab.jsx retains a fabricated mock subscription checkout branch; backend rejects mock activation. Remove stale front-end path once automated test dependencies are checked.
- Historical Git commits included an old backend/.env snapshot with database-URL-shaped values and an old frontend/certs/server.key file. Current tree/.gitignore no longer includes these, but old public commit history can retain them. User previously described .env values as dummy; live validity of those values/key was not verified. Rotate anything that was ever real. Do not expose values in chat/docs.
- App.jsx routes tenant hosts through the legacy HRAppLayout while the wider module UI route tree is under IS_PLATFORM_ROOT; verify intended tenant host routes with E2E before calling every module available.
- frontend/src/router/clientRoutes.jsx is not imported by current App.jsx and is a dead-code candidate, but delete only after reference/build audit.
- migrate_user_index.js is an operator-only one-off script that reads tenant connection fields; never add it to automatic startup or run it without allowlist/dry-run/secret-handling review.
- Historical deployment code made canonical migration failure non-fatal to server start; require migration-compatible readiness rather than treating process startup as deployment success.

Extended historical commit review continues. The 99 old commits are not all claimed as individually line-by-line reviewed; continue source patch review for remaining unresolved areas before declaring the legacy audit complete.

### Encryption and deployment migration blockers — verified 2026-11-25

- backend/shared/utils/encryption.js still includes a static fallback key if ENCRYPTION_KEY is absent. Current server startServer() does require ENCRYPTION_KEY and production length >=16, but helper scripts/dev processes that import encryption without server startup could still use the fallback. Remove fallback; use one canonical key format and validate everywhere.
- backend/shared/utils/piiEncryption.js uses a different ENC:<base64> ciphertext format and strict 32-byte key requirement. Search found no live Employee service using decryptPII(); current Employee services use shared/utils/encryption.js colon-separated GCM/CBC format.
- backend/scripts/migrate-pii-encryption.js rewrites employee Aadhaar/PAN/bank fields into ENC:. This is incompatible with the live Employee decrypt() function and may make the fields unreadable in the app. **Do not run this script** until a compatibility migration is redesigned and round-trip tested.
- backend/scripts/apply_canonical_schema_migration.js catches migration errors and continues server startup. This was intentionally introduced historically. Treat migration success as a separate hard readiness gate; process startup is not schema readiness.
- migrate_user_index.js and other full-tenant sweeps are operator-only; require a tenant allowlist, dry-run, backup, audit and secret-safe handling. Never add them to startup.

## Session update — 2026-11-25 (new chat continuation)

- Re-read this handoff, the master audit (33), owner decisions (34), implementation progress, and the relevant source files from the working branch.
- Confirmed current branch head before this session's change was `a00e885a7b35a531a1df788821ba5b0518e71f9c` (docs-only encryption/migration safety update). `main` remains untouched.
- Rechecked exact-head Backend Tests run `45607022296`: 94 tests, 89 passed, 1 failed, 4 skipped. The only reported failure was a stale assertion in `backend/test/tenant-storage-config.test.js` expecting `shared_tenants`, while the approved policy and implementation both require `public`.
- Corrected that test expectation and test title to `public` and committed as `62d56b43dec7d51f38863d10661fa1ca4428577d` (`test: align shared tenant schema expectations with public`). This is a test alignment only; it does not change runtime behavior.
- CI for the new commit has not yet been observed; do not claim the test suite is green until a workflow run for the exact new HEAD completes.
- Reconfirmed high-priority source gaps: auth token currently assigns `tenantId: user.company_id`; auth lookup uses `LIMIT 1` for email-to-tenant resolution; storage resolver is not integrated into legacy tenant middleware and explicitly blocks local PostgreSQL mode; signup path still contains legacy dbMode/schema-clone logic; tenant operational Prisma migration history still declares MSSQL.
- No tenant operational migration, live database operation, real payment, deployment, or production data cleanup was performed.
- Resume next: verify CI for commit `62d56b43...`; complete the plans catalog -> public selector -> checkout -> invoice compatibility audit; then implement P0 identity mapping and storage lifecycle integration in isolated, tested changes. Preserve all safety gates and do not modify `main`.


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

## Latest continuation handoff — 2026-11-26

- Added Central tenant provisioning lease schema foundation: migration `backend/db-migrations/20261126_tenant_provisioning_leases.sql`; Prisma and fresh-install schema fields: `storage_lease_token`, `storage_lease_expires_at`, `provisioning_attempts`; static test: `backend/test/tenant-provisioning-lease-schema.test.js`.
- Latest test-source commit: `14867ea8bc01d6771d788bf1d98702a972f47efc` (initial test commit `4133d6c6f5e83b7e831a3e5f5202884bf8e49c43`). No CI checks were visible for this commit at handoff; do not mark verified. No DB migration was run.
- Critical: lease fields are groundwork only. Registration does not yet use them. Next implement token-guarded atomic lease claim/reclaim, strict matching of existing tenant/admin identity and DB configuration, detection of already-committed operational seed, token-guarded final activation, and concurrency/crash-window tests. Keep production migration blocked until implementation and verification are complete.
- Continue only on `architecture/postgres-tenant-isolation`; do not modify `main`.


## Latest continuation handoff — 2026-11-27

- Branch head before this increment was 0d8c0e3966002fe555af9648d718a526b28bf580; Backend Tests and Tenant Migration PostgreSQL Integration both passed at that exact head (runs 45753835869 and 45753835839).
- Initial registration now owns a 30-minute provisioning lease; seed failure and final activation are guarded by the exact lease token. Admin-index activation is checked in the same Central transaction as tenant activation.
- Implementation commit: 8aebab5bc4e8eb6b6e466064fea058adf5380d66; regression tests commit: 43ca254d928d2e75aabb5473a0d57d29a7695735.
- CI must be rechecked for the latest test/docs commit before claiming this increment passes. The migration is still unapplied. No production database or main changes.
- Remaining: design a safe ownership-proof flow for retry; claim expired/failed tenant atomically; reuse exact Central IDs only after matching tenant/admin identity and DB configuration; detect already committed operational seed and reuse it without changing passwords; add crash/concurrency integration tests. Do not expose retry to unauthenticated public callers until email ownership is proven.


## Latest continuation handoff — 2026-11-27 (security gate + payment regression)

- Latest branch head at start of this increment was e6f727440f7e2d81c9808472b7993bc38efc3d12; both Backend Tests and Tenant Migration PostgreSQL Integration passed at that exact head.
- Customer-managed PostgreSQL registration (local/external_cloud) is now disabled by default. It returns CUSTOMER_DATABASE_CONNECTIONS_DISABLED unless CUSTOMER_DATABASE_CONNECTIONS_ENABLED=true. Do not enable until outbound network policy is independently verified; application flag alone does not prevent SSRF/DNS rebinding. Managed-cloud signup remains enabled.
- Added tests for strict opt-in and public signup gate. Commits: 6fd45c2b6cc1428aa1acf33aaa46ed951dbbd2f0, 7db722cbe54b888dff4f24e5c21a9823fef59eb8, 83a51e37d53d9a2cd2d2858cd5b745bae46410a2, a78f656211ce71ed654e9a315d78344c4c928745.
- Re-verified current Razorpay verifyPayment rejects client mock mode before signature verification or ledger mutation; added a regression test and corrected the stale P0 audit note. Commits: 2cf1b45cd2a3a5e6d7f59c5da2e2a321002b2471, da41e250c1cfbc20e01c4075f0b1998a51171a1a.
- Progress docs commit 013dbaf25277056dccdf74ae99bfd2c91fe33a10; backup guide commit 5844f08a5f4edf1319550ef0d4a9105ae05713df; final audit/progress docs commit 284617476dac0c3482d7de8f149ebeab41e61781.
- CI was green through commit 013dbaf25277056dccdf74ae99bfd2c91fe33a10 (Backend Tests run 46019981940; PostgreSQL integration run 46019981623). Latest payment test/docs commits have runs pending; recheck before claiming final green.
- No production DB migrations, deployment, live payment actions or changes to main.


## 2026-11-27 continuation — auth metadata lifecycle guard

- Verified branch head before editing: 0567761db8e194af81c932d05cbe5d12c9bf1a7d; latest Backend Tests and Tenant Migration PostgreSQL Integration were both successful on that exact SHA. main remained cd400a602eb255029c1daeeae1d35f0c7b7ee948 and was not modified.
- Found a defensive lifecycle gap in authService.getTenantInfo(): unlike the main auth lookup, it did not require the tenant to be active and storage-ready. Added both predicates and retained the non-deleted condition.
- Added a source regression test covering active + ready + non-deleted metadata lookup.
- Code commit: 1eddcec53390bd14ed92f2d6fc749f4bafc89403; test commit: 6d5b7ca9e473ca0045d4fa8bc75755c83e9b2c9e; progress-document commit: 145a3e959dbbf3a129a7911f918965fdbbde8954.
- CI for these new commits is pending verification. No DB, migration, deployment or payment action was taken. main remains untouched.
- Next: verify exact-head CI; then prioritize registration recovery design only after email ownership proof and retry idempotency are established. In parallel, review RLS database-role bypass and auth-to-company/employee smoke path. Do not expose a public retry endpoint or enable customer-managed DB connections without verified egress policy.


---

## LATEST CONTINUITY OVERRIDE — 2026-11-27

**Mandatory first read:** `HRMS_Blueprint/35_MASTER_PROJECT_EXECUTION_AND_CONTINUITY_PLAN.md`.

The user has explicitly adopted a full-product, document-driven continuous improvement cycle:
`Full audit → Gap register → Improvement plan → Plan verification → Implementation → Tests → Full re-analysis → Next cycle`.

- Audit all product modules and six streams; do not focus indefinitely on one subsystem.
- Balance implementation by dependencies, customer impact and risk. P0 safety work remains mandatory, but core HR and product modules must not be neglected.
- No implementation batch starts until its plan, dependencies and acceptance criteria are verified.
- After implementation, re-analyze the whole codebase and update the tracker/gap register.
- Every task needs a stable ID, evidence, scope, numbered steps, acceptance criteria, tests, safety/rollback notes and commit/test results.
- New chat/device/model recovery: read master plan first, then this handoff, index, frozen decisions, owner decisions, latest architecture audit, progress log, active cycle plan/verification/report and module tracker. Verify current branch SHA and CI before claiming status.
- Do not rely on chat history; repository documents are the continuity source of truth.
- First full fresh audit and verified Cycle 01 plan are still pending. Do not claim they are complete.
- Master plan commit: `93ca847d95e3f74e681795ceb22d69f123c9f413`.
- Pre-documentation code head: `005d34d3d060e66d73ab12163866a0111d9e277b`. Pre-documentation CI runs #46020780777 and #46020780783 passed on that SHA only. Re-check after documentation commit/current head.
- `main` remains untouched. Production migrations/deployment, live payments and destructive/customer-data actions remain approval-gated.


## DOCUMENT-DRIVEN CONTINUITY SETUP — 2026-11-27

The project now has these governance records on the working branch:
- `HRMS_Blueprint/35_MASTER_PROJECT_EXECUTION_AND_CONTINUITY_PLAN.md` — mandatory full-product cycle and new-chat recovery protocol.
- `HRMS_Blueprint/36_MASTER_MODULE_COMPLETION_TRACKER.md` — complete module/dimension tracker; all dimensions intentionally start Not Assessed pending fresh audit.
- `HRMS_Blueprint/37_MASTER_GAP_AND_RISK_REGISTER.md` — initial inherited risks to revalidate; not automatically confirmed current.
- `HRMS_Blueprint/00_INDEX.md` — updated navigation.

Documentation commits created in this session:
- Master plan: `93ca847d95e3f74e681795ceb22d69f123c9f413`
- Handoff update: `2fbccd2d77ae2cca7222a5047d82eb4216ca535e`
- Initial module tracker: `bd988fbdfe446d6cd64f5d2e69c0e06af7352d8d`
- Initial gap register: `81c367894b5c1f1716d01d3cd15ef484afb0acf9`
- Index update: `c9b8b2cfd967a984c523cc9b93c38744834f3110`

Latest CI runs were triggered for these documentation commits and were still in progress at handoff time:
- Backend Tests run `46023109646` for tracker commit `bd988f...`
- Backend Tests run `46023115991` for gap register commit `81c367...`
- Tenant Migration Integration run `46023109809` for tracker commit `bd988f...`
- Tenant Migration Integration run `46023116077` for gap register commit `81c367...`
Do not report these as passed until their final conclusions are fetched. Also check CI for latest index/handoff head.

**Next exact action:** start Cycle 01 fresh full source inventory and module audit under Section 13 of the master plan. Do not implement feature changes until Cycle 01 plan is complete and plan verification passes. No production operations are authorized.


---

## LATEST AUTHORITATIVE OVERRIDE — 2026-11-27 (Cycle 01 audit started)

This block supersedes older branch/CI statements above where they conflict.

- Latest verified source baseline at audit start: 6625b93733e726140c44ff633cef351abd3d4d9d on architecture/postgres-tenant-isolation.
- Exact-head GitHub checks on that SHA: Backend Tests run 46023203389 = success; Tenant Migration PostgreSQL Integration run 46023203475 = success.
- Do not overstate these checks: current workflows do not run a frontend build/browser E2E. The PostgreSQL integration workflow runs only the tenant migration inventory classifier test against synthetic schemas. Several RLS/auth/payroll DB integration tests skip unless explicit DB URLs are configured.
- Cycle 01 Phase 1 source audit is recorded at HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-1.md. It is partial; no module completion is claimed.
- New findings GAP-0015 through GAP-0019 are recorded in 37_MASTER_GAP_AND_RISK_REGISTER.md:
  - Tenant-domain HR pages call legacy /hr APIs not mounted by backend/server.js.
  - Tenant HR sidebar paths do not match active App.jsx routes.
  - ESS nested absolute route paths require React Router runtime verification.
  - Attendance approval/rejection endpoints lack explicit permission checks; rejectRegularization update omits company_id.
  - CI lacks frontend build/browser E2E and does not execute all optional DB integration tests.
- GAP-0003 (legacy Prisma migration history) is confirmed: backend/prisma/migrations     11223/migration_lock.toml declares provider = mssql. Never run this migration history against PostgreSQL.
- Explicit positive source facts: tenantResolver.js separates companyId from centralTenantId; tenantStorageResolver.js rejects unclassified/not-ready storage; Central RLS helper uses one transaction for context + protected query. All callers/table coverage and DB role assumptions still need audit.
- Latest docs commits after audit report: d327c6b (audit report), 228091f (gap register), 1341006 (tracker activity), 5c3b006 (index). Re-fetch actual branch head and CI before next work; these are documentation commits only.
- Immediate next task: continue the full Cycle 01 route → controller → service → Prisma → tests audit for every module, plus Central provisioning/billing, RLS/table ownership, imports/files, backup/restore and operations. Only after that draft and independently verify CYCLE-01-PLAN.md. Do not start application implementation before plan verification.
- No production migrations, deployment, real payments, destructive customer-data changes or credential changes were performed.


## CYCLE 01 PHASE 2 UPDATE — 2026-11-27

- Focused source audit Phase 2 is recorded in HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-2.md at source SHA 341704d3192d6d8ddd4391bad9b8a2967b75672e.
- GAP-0020 (P0 candidate): notifications.service.js pushToCompany(companyId, payload) ignores companyId and broadcasts to every registered WebSocket connection. server.js registers sockets with userId only. This creates a cross-company notification disclosure risk. Require company-bound socket identity and cross-company broadcast tests.
- GAP-0021 (P0 candidate): subscription.routes.js registers paymentController.handleWebhook, but payment.controller.js does not export handleWebhook. server.js requires this route module directly. Run a deterministic backend boot/route-registration smoke test before assuming the server starts.
- Positive controls confirmed in platform.service.js / tenantDeletion.service.js / backupService.js: customer-managed PostgreSQL registration is gated while outbound-network controls are unverified; new tenant activation checks the original provisioning lease token and expiry; physical deletion fails closed pending restore validation; shared/legacy tenant backup targets are refused.
- Gap register now contains GAP-0015 through GAP-0021. Tracker and index link Phase 1 and Phase 2 audit evidence.
- Latest docs commits include d357df7 (Phase 2 report), f3a3164 (gap register), db4cbdd (index), eda010f (tracker). Verify current branch head and CI again before future status claims.
- Next: continue module-by-module source tracing and validate the two P0 candidates with safe test harnesses. Do not start application implementation until the full audit, Cycle 01 plan and independent plan verification are complete.


## CYCLE 01 PHASE 3 UPDATE — 2026-11-27

- Focused Leave + Recruitment source audit is recorded in HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-3.md at source SHA 181a4ee3fee3cc581d5cd59b6c52bfe16b026fe0.
- GAP-0022: Leave GET / lists company-wide leave applications without leave.view permission; the service filters by company but not caller employee.
- GAP-0023: Leave balances controller calls the service without req.db (signature mismatch) and accepts req.query.employeeId without a permission gate. Fix must separate self-service from HR cross-employee lookup.
- GAP-0024: Recruitment interview feedback and accept/decline offer paths lack full company ownership checks; feedback also does not verify interviewer assignment.
- Static route scan across Leave, Compliance, Recruitment, Performance, Training, Assets, Expenses, Reports, Roles, Settings and Notifications shows a mixture of explicit module permission routes and auth-only self-service routes. These modules are not security-cleared until each service method is traced for company/actor ownership.
- Latest phase 3 docs commits: 5df85f2 (audit), 3c202a6 (gap register), 27f4074 (index), c8ce486 (tracker). Re-fetch actual branch head and CI before status claims.
- Next: continue service-level and data-model audit for Performance, Training, Assets, Expenses, Compliance, Payroll, Reports, Settings and Notifications; then complete tenant/RLS, billing, file/import/export and operations audits. Cycle 01 plan remains not yet written or verified.


## CYCLE 01 PHASE 4 UPDATE — 2026-11-27

- Focused Performance/Training/Assets/Expense upload audit is recorded in HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-4.md at source SHA 8caa1cfaf153563a22269f6a3bca11fb60e5ef3b.
- GAP-0025: Performance close-cycle, approve-goal and finalize-appraisal mutations do not consistently enforce company ownership.
- GAP-0026: Training service operations accept companyId but several methods ignore it for deletion, nominations, attendance and feedback.
- GAP-0027: Asset allocation does not validate employee company; return and by-employee lookup omit company scoping.
- GAP-0028: Expense receipt upload uses unbounded Multer memory storage, has no content filter, and bypasses the available ClamAV scanner.
- The above are source-level findings; no application fixes or live uploads were performed.
- Latest phase 4 docs commits: d730105 (audit), dcc9ca1 (gap register), 54ab40e (index), de65788 (tracker). Re-fetch branch head/CI before making status claims.
- Next audit targets: Payroll, Compliance, Notifications, Settings, Central tenancy/RLS, billing, company documents, CSV/XLSX, backup/restore and operations. Cycle 01 plan remains pending.


## CYCLE 01 PHASE 5 UPDATE — 2026-11-27

- Payroll/Compliance source audit is recorded in HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-5.md at source SHA e008b95f718a17458152428535bde74ae5cd2d84.
- GAP-0029: Payroll controller calls for getPayslip, updatePayslip and removeBonus omit req.db and do not match the service signatures; those endpoints are expected to fail. Correcting signatures must also enforce company/run/bonus ownership.
- Positive observations: payroll run processing/locking/publishing/deletion generally verify companyId; self-service payslips bind to req.user.employeeId and published state; Compliance administrative routes are permission-gated and TDS declarations bind to the authenticated employee.
- Latest Phase 5 docs commits: bce71fa (audit), e624b73 (gap register), 07c9173 (index), 75fb869 (tracker). Verify actual branch head/CI before status claims.
- Next: complete Settings/Notifications/Reports service checks; inspect full Central tenant lifecycle, billing webhook, RLS policies and table ownership, file/document storage, import/export, backup/restore and deployment operations. No Cycle 01 implementation plan yet.


## AUDIT CORRECTION — FRONTEND BUILD WORKFLOW

- Correction to the earlier Phase 1 statement: .github/workflows/frontend-build.yml exists. It runs npm ci and npm run build in frontend on frontend/** changes to main or architecture/postgres-tenant-isolation. The earlier audit scan missed this workflow.
- Correct current CI finding: frontend production build is covered by its own path-triggered workflow; browser-based E2E is not present. The Backend Tests workflow still does not configure the optional RLS/auth/payroll/compliance PostgreSQL test URLs, so those tests skip there.
- Phase 1 report, GAP-0019 and tracker wording were corrected in commits 014e9d7, 3a52be1 and 53a054a. The correction supersedes earlier wording.


## CYCLE 01 PHASE 6 UPDATE — 2026-11-27

- PostgreSQL RLS/table-isolation audit is recorded in HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-6.md at source SHA 8b99f8a40311d81f5e200700562effb06ced0255.
- GAP-0030 (P0): inspected SQL RLS migrations cover Central/platform tables, not operational HR tables. backend/test/README.md explicitly says payroll integration uses company_id as the only isolation boundary and has no per-company RLS. Shared public operational schema remains a hard release gate until table coverage and a non-owner runtime DB role are verified.
- GAP-0031 (P1): standard backend CI does not set the RLS/auth/payroll/compliance integration DB URLs; those tests skip. The separate PostgreSQL workflow runs only the synthetic tenant migration inventory classifier.
- Positive correction retained: frontend-build.yml exists and runs npm ci + npm run build on frontend changes; browser E2E remains absent.
- Latest Phase 6 docs commits: e01fd66 (audit), 5153cd4 (gap register), d13cf81 (index), 25909a5 (tracker). Re-fetch exact branch head and CI before status claims.
- No production DB migration, DB-role change or deployment was performed. Continue audit of Central tenant lifecycle/billing, document workflow, import/export, backups and deployment before writing Cycle 01 plan.


## CYCLE 01 PHASE 7 UPDATE — 2026-11-27

- Onboarding/document/settings API contract audit is recorded in HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-7.md at source SHA 8b99f8a40311d81f5e200700562effb06ced0255.
- GAP-0032: OnboardingWizard calls /platform/onboarding/progress, /save-step and /complete, plus /payroll/salary-components; the mounted backend route inventory has no corresponding endpoints (payroll has /salary-structures instead).
- GAP-0033: CompanyDocumentsStep/AdminDocuments call /platform/company-documents endpoints, but the mounted platform/admin route inventories do not expose them. Central document metadata tables exist; upload/review/scanning/storage API workflow is not implemented in the inspected backend.
- GAP-0034: Frontend settingsApi calls /settings/notifications; server mounts notification config routes at /config/notifications with /notifications path, not the frontend URL.
- Latest Phase 7 docs commits: e04e0e4 (audit), 4548638 (gap register), 1be18e0 (index), 2556fd0 (tracker). Verify exact branch head/CI before status claims.
- Next: audit billing/payment verification, Central RLS coverage and lifecycle, remaining Settings/Notifications/Reports service paths, import/export, backup/restore and deployment. No Cycle 01 plan yet.


## CYCLE 01 PHASE 8 UPDATE — 2026-11-27

- Billing/backup/deletion audit is recorded in HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-8.md at source SHA a9c5f094e145afb95d93fcf136643058c4fb95db.
- Paid checkout uses a server-side Razorpay order snapshot, HMAC verification, gateway-side order/payment fetch, conditional order claim and transactional entitlement/invoice activation. Manual renewal is enforced.
- The paidStorageGuard blocks checkout until dedicated storage is already verified. No complete public shared-schema → UUID-derived dedicated-schema data migration/provisioning workflow was found; paid upgrade remains blocked pending this prerequisite (inherited GAP-0004).
- Backup uses pg_dump + gzip and uploads directly to Google Drive/OneDrive; no application-layer encryption of backup bytes was found (GAP-0035).
- Backup target guard blocks shared/legacy/unready and unsupported dedicated-database storage. No restore function/drill was found. Permanent physical deletion remains fail-closed (inherited GAP-0006).
- Latest Phase 8 docs commits: 6e0afac (audit), 2c20a57 (gap register), 3866ee6 (index), 43f53ce (tracker). Re-fetch current branch head and CI before claims.
- Gap register Cycle 01 disposition now records Phase 1–8, new findings GAP-0015 through GAP-0035, and confirms the improvement plan is not drafted/verified. Continue remaining audit and consolidate root causes before planning.


## CYCLE 01 PHASE 9 UPDATE — 2026-11-27

- Employee sensitive-data/photo audit is recorded in HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-9.md at source SHA 3fe4bf85d9539e4568882495efeab376d7358a3a.
- GAP-0036: Employee bank-account update/delete and document-delete service queries accept companyId but do not use it to verify employee ownership. Other sibling methods do verify companyId, so the inconsistency is concrete.
- GAP-0037: Employee photos are written under backend/uploads/employees and saved as /uploads/...; server.js serves the entire uploads directory through unauthenticated express.static before tenant/auth middleware. The upload is size/MIME restricted, but reads are public. Product owner must confirm whether this is intentional; default recommendation is private access.
- Latest Phase 9 docs commits: aee3d2c (audit), fa1d7cc (gap register), 9150241 (index), 61aadb9 (tracker). Verify current head/CI before future status claims.
- Continue audit with remaining core route/service contracts, import/export, and final deployment/operations. The module tracker remains Not Assessed until full evidence is available.


## CYCLE 01 PHASE 10 UPDATE — 2026-11-27

- Import/export audit is recorded in HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-10.md at source SHA 60c8c37f5603220897a94ae40b1a1b9ba3d1289b.
- GAP-0038: Employee route currently accepts JSON rows and provides CSV template/export. Relational employee XLSX schema and validation contract exist, but shared/import-export/workbookSchema.js only validates in-memory sheet data; no actual XLSX parser/writer, preview, transactional import or round-trip export is wired.
- GAP-0039: Employee CSV export quotes values but does not neutralize formula-leading/control characters. Apply spreadsheet-safe serialization to untrusted fields and test it.
- Positive controls: employee bulk import is capped at 1,000 JSON rows and protects sensitive fields; CSV export query is company-scoped.
- Latest Phase 10 docs commits: 8d94b2e (audit), 483331c (gap register), f4cd817 (index), 0780f9a (tracker). Re-fetch current branch head and CI before status claims.
- Cycle 01 audit now has 10 phase documents and findings through GAP-0039. Remaining coverage includes final whole-repo inventory/reconciliation, full auth/employee/attendance route-service tracing, frontend browser/runtime verification, operational runbooks/deployment and consolidation of common root causes. Do not draft implementation tasks until the audit is complete.


## CURRENT EXECUTION SNAPSHOT — 2026-11-27

- Branch head at this snapshot: 15b178e1ab524dd6c7ca217c405b8ced56fa9060 on architecture/postgres-tenant-isolation.
- Cycle 01 source audit has 10 phase reports (PHASE-1 through PHASE-10); master gap register currently lists GAP-0015 through GAP-0039 in addition to inherited GAP-0001 through GAP-0014.
- The audit remains IN PROGRESS. Findings have not been implemented or closed. Some candidates (ESS route-tree invariant and undefined Razorpay webhook handler) still require runtime/boot reproduction; root-cause deduplication and independent prioritization are pending.
- Latest exact-head checks at snapshot: Backend Tests run 46027335412 = in_progress; Tenant Migration PostgreSQL Integration run 46027335592 = in_progress. Do not claim latest-head checks passed until these complete.
- Most recent preceding Backend Tests on 674483fd0e9bdc0eaf0ca093eaa9117d36c1fb40 passed (run 46027270700). Its Tenant Migration PostgreSQL Integration run 46027270452 was still in_progress at snapshot.
- No application code was changed in this audit; commits are documentation-only. No production DB migration, deployment, real payment, destructive customer-data operation or credential change was performed.
- Immediate next step: complete remaining source/test coverage and verify provisional P0/P1 findings with safe boot/browser/database harnesses; then consolidate duplicates/root causes, draft Cycle 01 plan and independently verify it before any code implementation.


## 2026-11-27 continued work — Cycle 01 Phase 11

- Added `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-11.md` (auth identity and attendance controller/service contract reconciliation).
- Re-fetched current branch files before inspection. Key source blob SHAs and detailed evidence are recorded in Phase 11.
- Auth trace confirmed current token signers emit separate `companyId` and `centralTenantId`; `tenantIdentity.js`, auth middleware and existing identity tests include legacy-token and host-mismatch safeguards. Full login/refresh/company-selection runtime coverage remains outstanding.
- New GAP-0040 (P2): attendance controller passes `companyId` as the third argument to `checkIn`, but service's third argument is `data`. Request body becomes an unused fourth argument, so latitude/longitude/IP metadata is not persisted. Fix only after plan verification; add controller/service contract and self-service ownership tests.
- Reconfirmed GAP-0037 public uploads mount in `server.js`; no duplicate finding created.
- No application code changed; no tests, boot, browser, DB, staging, migration, payment or deployment operation was performed.
- Audit remains In Progress. Root-cause consolidation, remaining whole-repo coverage, runtime verification, Cycle 01 plan drafting and independent plan verification are still pending.
- Communication preference: keep chat updates short and user-relevant; state active phase/task and verified completion/blockers. Do not imply background execution after a turn ends.


## CURRENT HANDOFF — Cycle 01 Phase 12 (2026-11-27)

- Working branch: architecture/postgres-tenant-isolation. Never modify main.
- Latest documented application source inspected: cd400a602eb255029c1daeeae1d35f0c7b7ee948. Documentation continuation commits follow this source inspection; re-fetch branch head before any next source audit or CI claim.
- New audit record: HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-12.md.
- Phase 12 revalidated GAP-0020, GAP-0021, GAP-0031, GAP-0022, GAP-0029 and GAP-0040 against exact-head source. All remain open; boot/runtime/integration verification is still required.
- Latest inspected SHA had two successful external Railway status contexts but no GitHub Actions runs returned. This is not proof that tests passed.
- No application implementation, production migration, deployment, live payment or customer-data operation was performed.
- Exact next work: continue full route/controller/service/model/test audit and operational table/FK/RLS matrix; safely reproduce boot/browser/DB candidates where isolated execution is available; reconcile duplicate/root causes; only then draft and independently verify Cycle 01 plan. No implementation before plan verification.
- User expects concise plain-language progress updates and explicit statements of completed work, blockers and next task.

## CURRENT HANDOFF — Cycle 01 Phase 13 (2026-11-27)

- Working branch: architecture/postgres-tenant-isolation. Never modify main.
- New audit record: HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-13.md (commit d2fa4d9e4f1f55283f2937f5344f987eb14ae1ee).
- Phase 13 recorded GAP-0041: tenant Prisma schema targets PostgreSQL, but documented legacy tenant migration history is MSSQL/SQL Server and must not be run against PostgreSQL. A safe PostgreSQL baseline/replay strategy is still required.
- Tenant migration inventory is intentionally read-only/inventory-only with copyAllowed=false; do not claim data copy or cutover is implemented.
- GAP-0020 WebSocket broadcast and GAP-0021 missing Razorpay handler remain source-confirmed/open; runtime verification not performed.
- No tests, server boot, browser, database, migrations, payments, deployments or customer-data operations were performed. main untouched; application source unchanged.
- Next: continue full operational schema/FK/index/RLS matrix; inspect migration inventory tests and lifecycle callers; then frontend/API and backup/restore audit. Cycle 01 plan only after complete audit; independently verify before implementation.


## CURRENT HANDOFF — Cycle 01 Phase 14 (2026-11-27)

- Working branch: architecture/postgres-tenant-isolation. Never modify main.
- New audit record: HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-14.md (creation commit 154594e60f3fdc1bdbd94eb6c16676d7a0f8651c).
- Phase 14 recorded GAP-0042 (P1 security review): customer DB connection enablement helper exists but is not directly enforced in inspected tenant storage resolver; SSRF exploitability remains unproven until DB-config write permissions, provisioning paths, flag state and outbound network policy are checked.
- Positive controls noted: auth tenant-context match, fail-closed storage resolver, UUID-derived schema names and transaction-scoped central RLS helpers. Runtime DB tests were not executed; CI skip concern GAP-0031 remains.
- No application source, tests, server, browser, DB, customer network, payment or deployment was changed/exercised. main untouched.
- Next session: trace DB-config write routes and provisioning lifecycle; verify feature flag + egress policy; continue schema/FK/index/RLS and frontend/ops audits. Only after audit complete draft and independently verify Cycle 01 plan.



## CURRENT HANDOFF — Cycle 01 Phase 15 (2026-11-28)

- Working branch: `architecture/postgres-tenant-isolation`. Never modify `main`.
- New audit record: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-15.md`.
- Phase 15 corrects GAP-0042: new tenant registration does gate customer-managed DB modes using `CUSTOMER_DATABASE_CONNECTIONS_ENABLED`.
- New open findings: GAP-0043 (legacy Settings DB connection-test endpoint bypasses feature flag and accepts request-supplied destinations), GAP-0044 (legacy DB credentials stored/read without adequate protection), GAP-0045 (legacy Settings DB config writes a separate table not used by canonical tenant routing and exposes non-PostgreSQL options).
- Do not call SSRF exploitability confirmed. Deployment flag value and provider-level egress controls are not known. Keep customer-managed DB connections disabled until verified.
- Registration source shows lease-based lifecycle, but separate recovery worker and full retry lifecycle are not verified.
- No application source changed; no tests, boot, browser, DB, network, migration, payment or deployment operation was performed. main untouched.
- Next: complete PostgreSQL schema/FK/index/RLS matrix, then frontend/API and backup/restore/deployment audit; reconcile duplicates/root causes; draft Cycle 01 plan only after audit completion and independently verify it before implementation.



## CURRENT HANDOFF — Cycle 01 Phase 16 (2026-11-28)

- Working branch: `architecture/postgres-tenant-isolation`. Never modify `main`.
- New audit report: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-16.md`.
- GAP-0046: single-column operational FKs do not enforce same-company parent/child relationships for multiple company-owned relations.
- GAP-0047: reviewed central RLS migrations do not cover legacy tenant-specific backup_config/tenant_db_config; payment_webhook_events and billing_events need explicit access classification.
- GAP-0048: central_schema.sql fresh-install bootstrap contains no RLS policies; separate policy migrations must be guaranteed and verified.
- GAP-0049: static scan found 30 FK columns without declared indexes among 55 operational relations; actual catalog/query plan review required.
- Operational DB intentionally has no RLS; isolation depends on database/schema routing plus explicit company_id filters. Production central DB role must be checked for owner/BYPASSRLS.
- No DB connection, test, runtime, migration, deployment, customer-data operation or app-code change performed. main untouched.
- Next: finish ownership/FK and central RLS matrix; inspect backup/restore, frontend/API and deployment runbooks; reconcile all findings before drafting Cycle 01 plan. Independent plan verification is mandatory before implementation.


## CURRENT HANDOFF — Cycle 01 Phase 17 (2026-11-28)

- Working branch: `architecture/postgres-tenant-isolation`. Never modify `main`.
- Latest completed audit: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-17.md`.
- **GAP-0050:** backup scheduler is not started in inspected server bootstrap; scheduler checks `backup_time` while Prisma/SQL define `schedule_time`.
- **GAP-0051:** Railway start command runs a Central schema SQL script every deployment; the script catches errors and exits successfully, so the app can start after migration failure.
- **GAP-0052:** tenant backup only handles ready dedicated DB/schema. Central DB and MinIO files are not included; `include_files` is unused; no restore implementation/drill exists. Permanent deletion correctly fails closed pending independently verified restore and approval.
- **GAP-0053:** gzip dump artifact is not application-layer encrypted before cloud upload (revalidates GAP-0035).
- **GAP-0054:** frontend notification settings endpoint does not match backend router mounts (revalidates GAP-0034).
- Phase 17 was source-only. No app code, test, server, database, backup, restore, migration, deployment, payment or customer-data operation was performed. Current-HEAD CI success was not verified.
- Next: complete the wider frontend-to-backend route/payload/permission matrix for auth, platform admin, employees, attendance, leave, payroll, documents, billing and onboarding. Then reconcile all findings into a prioritized Cycle 01 improvement plan and subject it to independent verification before any implementation. Do not ask the user to repeat documented decisions or run DB tasks during the source audit.


## CURRENT HANDOFF — Cycle 01 Phase 18 (2026-11-28)

- Latest completed audit: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-18.md`.
- GAP-0055: frontend employee address-list call has no matching backend route.
- GAP-0056: expense receipt upload frontend path and multipart field mismatch backend path/field.
- GAP-0057: employee photo upload method mismatch (frontend POST vs backend PUT).
- Core API service prefixes were compared against route mounts for major HR modules. Static path matching is not runtime verification; full payload/response, permission, object ownership and browser mapping remains incomplete.
- Phases 17 and 18 were source-only; no app code, tests, browser, DB, backup, restore, migration, deployment, payment or customer-data operation performed. Keep main untouched.
- Next: complete platform-admin, onboarding, billing, documents and remaining frontend page API mapping; reconcile duplicate and superseded findings; then draft and independently verify the Cycle 01 P0/P1 implementation plan before changing application code.


## CURRENT HANDOFF — Cycle 01 Phase 19 (2026-11-28)

- Latest completed audit: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-19.md`.
- GAP-0058: Billing page sends the wrong subscription-order request fields; Billing and onboarding double-read the response after Axios unwrapping.
- GAP-0059: onboarding payroll setup calls missing `POST /payroll/salary-components`.
- GAP-0060: global API interceptor unwrapping conflicts with dashboard/onboarding/Billing consumers.
- Correction: GAP-0032 onboarding progress/save-step/complete routes are present; only salary-components remains missing.
- Correction: GAP-0033 company document upload/list/review endpoints are present and mounted; source-level route absence is superseded, runtime storage/review checks pending.
- No app code, tests, browser, payment, DB, migration or deployment operation performed. Keep main untouched.
- Next: final cross-cutting source audit of request/response contracts, permissions/object ownership, jobs, file storage and deployment; reconcile duplicate/stale findings; draft and independently verify Cycle 01 improvement plan before any app-code implementation.


## CURRENT HANDOFF — Cycle 01 Phase 20 (2026-11-28)

- Latest completed audit: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-20.md`.
- GAP-0061: KYC automation queue is in-process memory only; pending persisted task rows are not recovered on restart.
- GAP-0062: environment template omits active runtime settings for ClamAV, customer DB gate, cloud tenant DB URL and Central direct URL; Razorpay documentation is stale.
- GAP-0063: MinIO credentials fall back to well-known minioadmin defaults and are not rejected by production startup validation.
- `/health` only confirms process response, not DB/object-store/scanner/worker readiness.
- No application code, tests, services, DB, queue, backup, restore, migration, payment or deployment operation performed; main untouched.
- Next: reconcile all findings and finish any remaining high-risk source audit. Then build a prioritized Cycle 01 improvement plan with task IDs, dependencies, rollback/safety controls and measurable acceptance tests. Have the plan independently verified before changing app code.


## CURRENT HANDOFF — Cycle 01 Phase 21 (2026-11-28)

- Latest completed audit: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-21.md`.
- GAP-0064: encryption helper contains a hard-coded fallback key; server startup validation does not protect direct helper scripts/workers.
- GAP-0065: multi-tenant email resolution uses unordered `LIMIT 1` and returns one arbitrary workspace instead of explicit selection.
- Positive correction: current authStore excludes accessToken from persistence and clears legacy localStorage tokens; preserve this behavior and test it.
- No application code, credentials, DB, test, browser, migration or deployment operation performed; main untouched.
- Next: reconcile full findings register, create Cycle 01 prioritized P0/P1 plan, then independently verify plan before application changes.


## CURRENT HANDOFF — Cycle 01 Phase 22 (2026-11-28)

- Latest completed audit: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-22.md`.
- GAP-0020 P0 is still source-confirmed: company WebSocket broadcasts are not scoped by companyId.
- GAP-0021 P0 is still source-confirmed: subscription router references missing paymentController.handleWebhook export; boot failure expected but not run.
- GAP-0030 corrected: operational tables intentionally have no RLS under frozen design; shared public isolation relies on tenant routing + company_id filters. GAP-0002 remains P0 until proved.
- Duplicate findings consolidated in the Phase22 report and master register.
- No app code, tests, server boot, DB, webhook, payment, migration or deployment operation performed; main untouched.
- Next: prepare Cycle 01 improvement plan from consolidated findings, then independently verify it before any code implementation.


## CURRENT HANDOFF — Cycle 01 plan verified (2026-11-28)

- Plan: `HRMS_Blueprint/cycles/CYCLE-01-PLAN.md`.
- Verification: `HRMS_Blueprint/cycles/CYCLE-01-PLAN-VERIFICATION.md` — Round 1 corrections applied; Round 2 **VERIFIED**.
- Reviewed plan blob SHA: `7c3895a58e6553edaa4fdc346ed41be6e0ce4f4b`.
- Full traceability matrix maps all GAP-0001 through GAP-0065. Duplicates and superseded findings are explicitly marked.
- Next safe implementation tasks: HRMS-C-002 (missing webhook handler/server boot) and HRMS-D-001 (company-scoped WebSocket) with isolated tests; HRMS-D-003 identity contract must be coordinated with WebSocket ticket identity. No production database, deployment, real payment, deletion, customer DB connection or key rotation without explicit approval.
- No application code has been changed by the plan/review process. Keep main untouched.


## CURRENT HANDOFF — Cycle 01 Phase 23 (2026-11-28)

- Latest implementation report: `HRMS_Blueprint/cycles/CYCLE-01-IMPLEMENTATION-PHASE-23.md`.
- HRMS-D-001: tenant/company-scoped WebSocket tickets and notification delivery implemented; focused unit tests pass. Still requires real WebSocket integration test.
- HRMS-C-002: Razorpay webhook handler export and subscription router callable test now pass. CI discovered and fixed a separate unterminated disabled PhonePe handler; GAP-0066 verified closed.
- Plan: `HRMS_Blueprint/cycles/CYCLE-01-PLAN.md`; verification Round 2 plus Round 3 addendum in `CYCLE-01-PLAN-VERIFICATION.md`. Traceability now includes GAP-0001–GAP-0066.
- Backend CI run 46103433237 passed on SHA `97c60ad1ed3549d4c780c8506f871ada8e7cd1bb` (171 discovered, 166 pass, 0 fail, 5 skipped). This is not latest HEAD; later auth/session commits and docs updates require fresh CI.
- Next: finish live WebSocket integration test; verify current multi-tenant login/OTP/refresh implementation and tests (D-003); then continue D-004 table ownership/Central RLS and D-005 migration baseline. Do not use production DB or real payments.
- `main` untouched.


## CURRENT HANDOFF — Cycle 01 Phase 24 (2026-11-28)

- Latest implementation report: `HRMS_Blueprint/cycles/CYCLE-01-IMPLEMENTATION-PHASE-24.md`.
- HRMS-D-003 explicit tenant selection and signed tenant/company refresh binding are implemented with regression tests. GAP-0001 and GAP-0065 are Fixed — Awaiting real login/OTP/refresh E2E verification.
- Backend Tests passed at SHA `3f495f016e8e56ecb6fc63770c836fc6e292ac7c` (177 tests, 172 pass, 0 fail, 5 skipped); Frontend Build passed at SHA `2b27b3c8a319f02a16b01f2fb9fd092d0cff380b`.
- Central RLS policy/bootstrap parity is the current next gate; latest test run had one assertion failure, corrected with an explicit application-role ownership/BYPASSRLS migration comment. Latest rerun is pending.
- Next: review Central RLS migration/bootstrap parity and test results; do not apply migration to production. Then continue D-004 operational ownership/query-scope and D-005 PostgreSQL migration baseline audit.
- `main` untouched.


## CURRENT HANDOFF — Cycle 01 Phase 25 (2026-11-28)

- Latest implementation report: `HRMS_Blueprint/cycles/CYCLE-01-IMPLEMENTATION-PHASE-25.md`.
- Central RLS migration: `backend/db-migrations/20261128_central_rls_policy_completion.sql`.
- Fresh-install parity: `backend/prisma/central_schema.sql` includes the same policies for all 17 Central Prisma models.
- Static backend CI passed at SHA `865d5f5d567f49b70967dbd82923047e7a870311`: 183 discovered, 178 pass, 0 fail, 5 skipped.
- Do not execute the migration yet. Deployed Central DB role ownership/BYPASSRLS and live policy catalog are unknown. Legacy Settings DB-config endpoints use a direct Prisma client without tenant RLS context and must be migrated/disabled first.
- No live DB, production migration, deployment or customer-data operation performed; main untouched.
- Next: complete operational query ownership/scoping audit, then prepare PostgreSQL tenant migration baseline. Continue D-005 only after D-004 live verification preconditions are satisfied.


## CURRENT HANDOFF — Cycle 01 Phase 25 (2026-11-28)

- Latest report: `HRMS_Blueprint/cycles/CYCLE-01-IMPLEMENTATION-PHASE-25.md`.
- Central RLS policies now cover all 17 Central models in migration and bootstrap. Real RLS pooling test uses non-owner `hrms_app` in disposable PostgreSQL CI.
- Backend CI now runs all five previously skipped DB suites. Run 46104242869 passed 210/210, zero skipped at SHA `c3790b43c30b5895fd2eb9b156ef939a54db2055`; tenant migration integration run 46104242863 passed.
- GAP-0031 backend CI skip issue fixed; GAP-0047/0048 source parity fixed, live role/catalog and clean-install verification pending.
- **Do not apply Central RLS migration to production yet:** legacy Settings direct Prisma access to `tenant_db_config` lacks RLS context; deployed DB role owner/superuser/BYPASSRLS status is unknown.
- Next: complete HRMS-D-004 operational model/query ownership audit and remediate legacy Settings path; then D-005 PostgreSQL migration baseline. Keep main untouched.


## CURRENT HANDOFF — Cycle 01 Phase 26 (2026-11-28)

- Latest migration audit: `HRMS_Blueprint/cycles/CYCLE-01-IMPLEMENTATION-PHASE-26.md`.
- No valid PostgreSQL Prisma migration history exists at the expected path. The legacy directory is literally `migrations     11223`, with `provider = "mssql"` and SQL Server DDL.
- Tenant and Central schemas target separate PostgreSQL databases; plan independent migration histories and baseline paths.
- Railway app start invokes `apply_canonical_schema_migration.js`; that script catches migration errors and allows server startup to continue. No deploy config changed.
- No DB connection, baseline generation, migration, deployment or customer data operation performed.
- Next: complete the remaining operational ownership review and harden source-level RBAC/IDOR findings. Then implement the Central/tenant migration directory split with disposable PostgreSQL CI. Do not execute production migration/deploy without explicit approval.

---

## CURRENT AUTHORITATIVE HANDOFF — Cycle 01 Phase 28 (2026-11-28)

- Latest source implementation report: `HRMS_Blueprint/cycles/CYCLE-01-IMPLEMENTATION-PHASE-28.md`.
- Working branch: `architecture/postgres-tenant-isolation`; `main` untouched.
- Phase 28 code commit: `2254f855b884deb51f7f7783d6acae17fd6523c3`.
- Changes: attendance holiday deletion now checks company ownership; employee bank/document child mutations validate parent employee ownership; payroll controller passes the tenant DB correctly and payslip/bonus operations bind run + employee ownership; training detail filters foreign-company employee joins.
- Backend CI run 46105770148 passed 258/258, 0 skipped. Tenant PostgreSQL migration integration run 46105770068 passed 1/1, 0 skipped.
- Frontend Build run 46104588048 passed at `cb3ebff3cc1fabd0c189ece8df09a01efcf82bd5`; no frontend source changed since.
- HRMS-A-010 remains In Progress; only the Phase 28 subpaths are fixed in source and CI-tested. HRMS-D-004 remains In Progress: full operational query ownership matrix, composite same-company FK review, live Central catalog and deployed app-role ownership/BYPASSRLS remain open.
- New residual from full re-analysis: forgot-password fallback in `backend/modules/auth/auth.routes.js` still chooses an unordered `LIMIT 1` Central membership when request tenant context is absent. Extend GAP-0065. Login selection/refresh binding have Phase 24 source fixes; real auth E2E remains pending.
- **Next exact task:** HRMS-D-003 forgot-password explicit workspace selection and multi-membership tests; then resume D-004 operational ownership matrix.
- No production DB connection, migration, deployment, real payment, destructive tenant operation or customer-data modification occurred. No owner decision is needed for the next source-only task.


---

## CURRENT AUTHORITATIVE HANDOFF — Cycle 01 Phase 29 (2026-11-28)

- Working branch: `architecture/postgres-tenant-isolation`; protected `main` untouched.
- Source implementation report: `HRMS_Blueprint/cycles/CYCLE-01-IMPLEMENTATION-PHASE-29.md`.
- Resumed the exact Phase 28 next task: `HRMS-D-003` forgot-password explicit workspace selection; finding `GAP-0065`.
- Source commits:
  - Helper: `3a6a8f8d388c28346fb139a5f307afa1c7102328`.
  - Regression tests: `ffca840d666112c3bcf63bdb08f86b0e24ce3be7`.
  - Backend route: `1b3bc154b44b9bb796aaa7d6ce810ea5c01eea34`.
  - Frontend workspace chooser: `2891a1107b66a754d7319dda0d43604465416272`.
  - Clear stale workspace selection on email edit: `e644c3b5e233257c1359ed53b2daef4a1aa9dd5d`.
- Forgot-password no longer uses an unordered Central membership `LIMIT 1`; ambiguous memberships require an eligible explicit workspace. Request-host/body mismatch is rejected. Reset token creation and email delivery use the same selected tenant database.
- New tests cover one/multiple workspaces, explicit selection, request tenant binding, mismatch and invalid selection, plus source guards for the route.
- Frontend now shows workspace choices for multi-membership email and clears selection if the email changes.
- **Verification:** tests have been committed but have NOT yet been run in this environment. Exact-head backend CI, frontend build and authenticated password-reset E2E are **Pending / Not Verified**. A blank combined-status response and a PR-only workflow-run query are not CI pass evidence.
- **Next exact task:** resume `HRMS-D-004` operational model/query ownership matrix, then composite same-company FK feasibility/data review. HRMS-D-003 remains In Progress until exact-head CI and login/OTP/refresh/password-reset E2E evidence pass.
- No production/customer DB connection, SQL, migration, deployment, real payment, credential change, destructive operation or customer-data modification occurred.


---

## CURRENT AUTHORITATIVE HANDOFF — Cycle 01 Phase 30 (2026-11-28)

This Phase 30 handoff supersedes the Phase 29 next-task line.

- Working branch: `architecture/postgres-tenant-isolation`; `main` untouched.
- Latest Phase 30 report: `HRMS_Blueprint/cycles/CYCLE-01-IMPLEMENTATION-PHASE-30.md`.
- Ownership inventory: `HRMS_Blueprint/cycles/CYCLE-01-POSTGRES-OWNERSHIP-INVENTORY-PHASE-30.md`.
- Plan and verification: `CYCLE-01-PLAN-PHASE-30.md`, `CYCLE-01-PLAN-VERIFICATION-PHASE-30.md`.
- Phase 30 resumes HRMS-D-004 and discovers GAP-0067: OTP records used raw email + purpose in shared public operational storage. Source fix namespaces OTP identifiers by immutable Central tenant UUID + normalized email for both create and verify.
- Code commits: helper `e884c37ad792c9f7c6c96797f5ba26761d83251e`; service `9c73d007630c3447c7b7b7cb56ecad421233ba50`; route `5d51ff1ff06c4616f64974f57d5c88565b9b0c5a`; tests `9e0432b1520622a5661874b492076f7186ec16c5`.
- Static ownership inventory: 82 operational models (33 direct company_id, 29 employee_id, 13 parent/user-owned, 7 root/auth/reference/unresolved) and 17 Central models.
- GAP-0067 is **Fixed — Awaiting Verification**. Six tests are committed but have not been executed in this session; exact-head backend CI and authenticated OTP E2E remain pending.
- Phase 29 GAP-0065 forgot-password fix also remains awaiting exact-head CI/auth E2E. Do not close HRMS-D-003.
- **Next exact work:** continue HRMS-D-004 query-by-query operational ownership audit across controllers/services, background workers, reports/exports and WebSockets; prepare disposable PostgreSQL cross-company tests and composite same-company FK feasibility checks.
- Central production role owner/superuser/BYPASSRLS and live catalog evidence remain pending. Static RLS parity is not deployed-role proof.
- No production/customer DB connection, SQL, migration/DDL, deployment, real payment, deletion, credential rotation or customer-data operation was performed.


---

## CURRENT AUTHORITATIVE HANDOFF — Cycle 01 Phase 31 (2026-11-28)

This supersedes the Phase 30 next-task line.

- Working branch: `architecture/postgres-tenant-isolation`; `main` untouched.
- Phase 31 report: `HRMS_Blueprint/cycles/CYCLE-01-IMPLEMENTATION-PHASE-31.md`.
- Phase 31 plan and verification: `CYCLE-01-PLAN-PHASE-31.md`, `CYCLE-01-PLAN-VERIFICATION-PHASE-31.md`.
- Source now resolves password login, OTP and forgot-password through the selected Central tenant's `central_user_index.user_id`, then validates operational `company_id`. OTP identifier includes tenant UUID + company UUID + normalized email.
- Important correction: do NOT enumerate operational users by email from shared public storage. Those rows do not contain Central tenantId and can belong to multiple SaaS tenants. Final source does not use this unsafe approach.
- GAP-0067: tenant+company OTP namespace committed; Fixed — Awaiting Verification.
- GAP-0068: same email across multiple operational companies is not fully selectable because Central index has one user_id per email/tenant. Open / Blocked on explicit Central membership mapping and legacy backfill under HRMS-D-005.
- HRMS-D-003 remains In Progress. HRMS-D-004 remains In Progress with the 82-model inventory complete but query-by-query audit pending. HRMS-D-005 remains blocked on canonical PostgreSQL migration baseline.
- Isolated Node helper smoke: 4/4 passed. Full repository tests, exact-head CI and authenticated E2E have not been run/verified.
- Next exact task: design the Central tenant-user-company membership mapping and backfill/adoption requirements as part of HRMS-D-005 without applying a migration; then complete Phase 31 auth E2E plan. After identity mapping is resolved, resume D-004 query-by-query ownership audit.
- No production/customer DB connection, SQL, migration/DDL, deployment, real payment, deletion, credential rotation or customer-data operation.


---

## CURRENT AUTHORITATIVE HANDOFF — Cycle 01 Phase 32 design checkpoint (2026-11-28)

This supersedes the Phase 31 next-task line.

- Working branch: `architecture/postgres-tenant-isolation`; `main` untouched.
- Phase 31 implementation report: `cycles/CYCLE-01-IMPLEMENTATION-PHASE-31.md`.
- Phase 32 Central membership mapping design: `cycles/CYCLE-01-CENTRAL-TENANT-COMPANY-MEMBERSHIP-DESIGN-PHASE-32.md`.
- Phase 32 plan/verification: `CYCLE-01-PLAN-PHASE-32.md`, `CYCLE-01-PLAN-VERIFICATION-PHASE-32.md`.
- Final auth source binds login, OTP and forgot-password to Central `central_user_index.user_id` for the selected tenant, then validates operational companyId. OTP identity includes tenant + company + normalized email.
- GAP-0067 Fixed — Awaiting Verification. GAP-0068 Open / Blocked: the current Central index supports only one operational user per email/tenant. The proposed new Central tenant-user-company mapping is design-only; no DDL or migration exists.
- The proposed mapping requires decisions on whether one user can belong to multiple companies, whether one company can belong to multiple Central tenants, membership lifecycle and trusted legacy backfill authority. These are not silently frozen by the design.
- Full backend tests, frontend build, exact-head GitHub CI and authenticated login/OTP/refresh/password-reset E2E remain unverified. Only isolated OTP helper smoke passed 4/4.
- **Next exact task:** resolve/document the membership semantics and legacy backfill owner decisions; then incorporate the approved mapping into the D-005 canonical PostgreSQL migration baseline plan. No DDL until explicit approval and baseline verification.
- HRMS-D-003 remains In Progress; HRMS-D-004 remains In Progress; HRMS-D-005 remains Blocked on migration baseline.
- No production/customer DB connection, SQL, migration/DDL, deployment, real payment, deletion, credential rotation or customer-data operation.


### Phase 32 owner-decision status update

- Proposed defaults are recorded (not approved/frozen) in `HRMS_Blueprint/34_OWNER_DECISIONS_AND_RECOMMENDATIONS.md`.
- Pending confirmation: one operational user ID belongs to one company; one operational company maps to one Central tenant; membership activation/revocation lifecycle; manual verified reconciliation for null/ambiguous legacy user_id.
- Until owner confirmation, continue design and tests only. Do not create the membership table or migration.


---

## CURRENT AUTHORITATIVE HANDOFF — Cycle 01 Phase 33 (2026-11-28)

This block supersedes the Phase 32 next-task line above.

### Current checkpoint
- Working branch: `architecture/postgres-tenant-isolation`; protected `main` remains untouched.
- Phase 32 membership mapping design is complete as a proposal only. Owner defaults in `34_OWNER_DECISIONS_AND_RECOMMENDATIONS.md` remain **not approved / not frozen**. Do not create DDL or migration until the owner decides.
- Phase 33 found and corrected a positional-argument defect in forgot-password: the helper requires `(activeDb, tenantId, email, requestedCompanyId)`; the handler now passes `(activeDb, tenantId, normalizedEmail, requestedCompanyId)`.
- Added an exact ordered-argument regression assertion to `backend/test/auth-company-selection.test.js`.
- Phase 33 artifacts:
  - Plan: `cycles/CYCLE-01-PLAN-PHASE-33.md`
  - Plan verification: `cycles/CYCLE-01-PLAN-VERIFICATION-PHASE-33.md`
  - Implementation report: `cycles/CYCLE-01-IMPLEMENTATION-PHASE-33.md`
- Relevant commits: route fix `3ea6243b82d7233cace326d55e4525263af720aa`; regression test `5fcb3f7d36bcc392cb5f14837ac6aee2dbb82d45`; report `07d5973b6fcd4d989c6a890671d6e07684ef77df`; gap register `5e9cf995f50bdbacf03b6b4e5da2b2e4415d705d`; progress `d438fed8491c89edea199b8667969ca94a2a6c66`; architecture audit `0dff49308538ffb30db485fa287e871740599318`; index `a6cb6416d876b8ae8f581a14f472397e700efa70`; master continuity plan `b27f4cdddab46e1b088c257b22bc908de94e9376`.
- **GAP-0069 (P1): Fixed — Awaiting Verification.** Post-commit source re-fetch confirmed the corrected call, old call absent, and regression assertion present. Node test runner/full backend suite/frontend build/exact-head CI/authenticated password-reset E2E have not been run or verified. Do not claim tests passed.
- **GAP-0068 remains Open / Blocked** on Central tenant-user-company membership mapping and trusted legacy backfill. Phase 33 does not implement multi-company membership.
- HRMS-D-003 remains In Progress. HRMS-D-004 remains In Progress; the 82-model inventory exists but query-by-query service/worker/report/export audit remains incomplete. HRMS-D-005 remains Blocked on the canonical PostgreSQL migration baseline and owner decisions.
- Next safe task: verify current live branch head and exact-head CI; then run focused auth test and backend suite from an executable checkout. After that, continue D-004 query-by-query ownership audit. Do not proceed with DDL without owner approval and verified migration baseline.
- No DB connection, SQL, DDL, migration, production deployment, payment transaction, credential change, destructive operation or customer-data mutation occurred. `main` untouched.

### Resume instruction
Read the master continuity plan, this handoff, index, frozen decisions, owner decisions, current audit/progress/tracker/gap register and Phase 33 report. Verify the actual branch head and CI again before further claims. Continue from Phase 33 verification; do not restart completed work.


---

## CURRENT AUTHORITATIVE PRODUCT-OWNER CHECKPOINT — 2026-11-30

This product-decision checkpoint supplements the Phase 33 engineering checkpoint above.

- Owner direction: 90-day Trial, all standard features enabled, shared public schema; on paid conversion migrate to dedicated schema; on non-purchase downgrade to Free and retain data in shared storage.
- Recommended guardrails: server-side trial clock; feature parity without unlimited infrastructure consumption; verified payment + dedicated schema readiness + migration/integrity verification before paid activation; no automatic data deletion on expiry.
- Owner's multi-location preference: branches/locations under a common legal entity should be managed together. Recommended modelling separates Central Tenant/Workspace, Legal Entity/Operational Company, Branch/Location and statutory registrations. PAN difference generally represents a separate legal-entity record; different GSTIN/TAN/EPF/ESIC codes alone do not automatically mean a new SaaS tenant.
- Hosting recommendation: Syntern Cloud and customer-managed cloud/on-prem server with application and PostgreSQL together. Intranet-only and single-PC profiles require explicit scope; no offline/cloud synchronization is implemented or promised.
- Enterprise custom pricing by size, throughput and service requirements is accepted as recommended direction; define measurable capacity/SLA rather than vague “speed”.
- A7: owner requests India-law-aligned compliance. The recommended privacy/retention baseline and legal commencement caveats are recorded in 34_OWNER_DECISIONS_AND_RECOMMENDATIONS.md. Final retention schedule/terms require Indian legal counsel.
- Remaining decisions requested from owner: (1) group legal entities with different PANs in one workspace or separate tenants; (2) one login across multiple authorized companies; (3) intranet/LAN requirement at launch; (4) backup destinations; (5) fixed employee bands vs per-active-employee pricing; (6) company-admin approval for new membership; (7) audited revoke/regrant for transfers.
- Phase 32 membership defaults are not frozen. No membership DDL/migration is authorized. Do not implement schema changes until owner confirms identity/membership rules and D-005 migration baseline is verified.
- Engineering status remains: Phase 33 GAP-0069 source fix awaiting runtime test verification; GAP-0068 membership mapping remains blocked; full backend tests/CI/auth E2E still need verification.
- No code change, database operation, migration, deployment or customer-data operation was performed for this owner-decision response. Main remains untouched.


---

## FINAL OWNER DECISIONS — 2026-11-30

All seven pending owner questions have now been answered and approved:

- Same parent/group owner with different PANs: one Syntern workspace, separate legal companies.
- One person across companies: one login, explicit company switcher, separate permissions.
- Commercial launch: Syntern Cloud + secure internet/VPN self-hosting; no LAN/intranet-only requirement at launch.
- Backup destinations: Syntern-managed encrypted backup + Google Drive + OneDrive.
- Pricing: fixed plans with **no employee-count limit in any plan** and no employee-count overage. Feature/module tiers and measurable infrastructure/service capacity—not headcount—differentiate plans. Enterprise custom quotes remain available for exceptional infrastructure/SLA/support requirements.
- New company membership: authorized company administrator approval required.
- Company transfer: revoke old membership, approve new membership separately, preserve history.

Important pricing correction: an earlier assistant recommendation mentioned employee-count bands. The owner has explicitly rejected employee limits. Do not implement or recommend employee-count bands, caps, or per-employee overage as the subscription model. Existing active-employee billing logic and old plan copy must be audited and reconciled. Actual fixed prices, feature matrix and transparent infrastructure fair-use thresholds remain open.

Next safe product/architecture task: revise the Phase 32 membership design against the approved decisions, including pending/approved/revoked lifecycle, admin authorization, company switching, token/session revocation, audit history and safe legacy backfill. GAP-0068 remains open. Owner approval of semantics is not authorization for DDL; D-005 canonical migration baseline and implementation safety gates still apply.

No code or database changes are implied by this documentation checkpoint. Keep `main` untouched and continue on `architecture/postgres-tenant-isolation`.


---

## CURRENT AUTHORITATIVE HANDOFF — Cycles 34–36 (2026-11-30)

### Verified current work
- Phase 34 Attendance source audit: GAP-0070 Prisma schema contract drift; GAP-0071 duplicate Attendance route/frontend contract drift; GAP-0072 missing employee-company validation in shift assignment.
- Phase 35 fixed GAP-0070 without DDL.
- Phase 36 fixed GAP-0072 with transactional company-scoped employee validation and aligned ShiftAssignmentPage to the canonical Settings API.
- Source head at verification: 32573389b9e1a5cfee00d24a54ff4dade179aa08.
- Exact-head CI: Backend Tests 296 passed, 0 failed, 0 skipped (run 46314175038); Tenant Migration PostgreSQL Integration 1/1 passed (run 46314175021); Frontend Build passed (run 46314175073).
- GAP-0070 and GAP-0072 Fixed — CI verified. GAP-0071 partially addressed/open; duplicate Attendance controller endpoints still need caller inventory and safe delegation/deprecation.

### Overall project state
- HRMS-D-003 In Progress; GAP-0068 remains Open/Blocked on Central multi-company membership mapping and trusted legacy backfill. GAP-0069 code regression is covered by backend CI; authenticated password-reset E2E remains outstanding.
- HRMS-D-004 In Progress; 82-model schema ownership inventory exists, but query-by-query audit across all remaining modules/workers/reports/exports/WebSockets, composite same-company FK feasibility and Central deployed-role/catalog proof remain open.
- HRMS-D-005 Blocked on canonical PostgreSQL migration baseline and adoption/backfill design.
- Owner decisions from 2026-11-30 are recorded and approved; fixed plans must have no employee-count ceiling or employee-count overage. Phase 32 membership design is updated to company-admin approval and revoke/re-approve transfer with history.

### Next exact task
1. Finish GAP-0071 caller inventory and reconcile the duplicate Attendance shift/holiday endpoints; do not remove routes until consumers are known.
2. Continue HRMS-D-004 query-by-query ownership audit across remaining operational modules and background workers, with negative cross-company tests.
3. Review composite same-company FK feasibility and prepare Central deployed app-role/catalog evidence path.
4. Only then return to D-005 canonical migration baseline design; no DDL until that baseline is independently verified.

No production DB, SQL, DDL, migration, deployment, payment, credential change or customer-data mutation occurred. Keep main untouched.


---

## CURRENT AUTHORITATIVE HANDOFF — Phase 37 (2026-11-30)

This block supersedes earlier next-task instructions where they conflict.

### Repository safety and branch state
- Repository: `Krinki-dev/HRMS`.
- Continue only on `architecture/postgres-tenant-isolation`.
- Protected `main` remains untouched. Latest comparison observed before Phase 37 docs: branch was 1,236 commits ahead and 0 behind main. Recheck after further commits.
- Latest Phase 37 audit report: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-37.md`.
- Phase 37 documentation commit: `8de2be1a71b13489948f328bc3083d9b5c0dd1ad`; follow-on gap-register update: `fb2df177e98611a803e8179e2c4ec218d97875b2`.

### Phase 37 outcome — GAP-0071
- The current ShiftAssignmentPage uses `GET /settings/shifts` and `POST /settings/shifts/:id/assign`.
- The current SettingsPage uses canonical Settings shift and holiday routes.
- The inspected AttendanceDashboardPage calls only attendance-record methods from attendanceLeaveApi; it does not call shift/holiday helpers.
- attendanceLeaveApi still exports legacy shift/holiday helpers. A complete branch-wide call-site inventory and external-client compatibility check are not yet proven.
- Attendance controller methods for updateShift, deleteShift and loadNationalHolidays call functions absent from attendance.service.js. Equivalent Settings service/routes exist.
- GAP-0071 remains **Open**. Do not remove legacy routes or helpers yet. Finish branch-wide caller inventory and decide compatibility adapter versus planned deprecation. Do not duplicate business logic.
- No application source changed in Phase 37; it was source inspection and documentation only.

### CI evidence
- Docs checkpoint `8c963c8e5b057307440a6a735796a1aac8aa317f`: Backend Tests run `46314386450` completed successfully; Tenant Migration PostgreSQL Integration run `46314386447` completed successfully.
- Phase 36 source head `32573389b9e1a5cfee00d24a54ff4dade179aa08`: Backend Tests 296 passed, 0 failed, 0 skipped; Tenant Migration PostgreSQL Integration 1 passed; Frontend Build passed.
- Do not infer a Phase 37 frontend build is needed because Phase 37 made no frontend or backend source changes. Do not claim GAP-0071 is closed.

### Overall project state
- GAP-0070 and GAP-0072: Fixed — exact-head CI verified.
- GAP-0071: Open; narrowed as described above.
- HRMS-D-003: In Progress. GAP-0068 remains Open/Blocked on Central tenant-user-company membership mapping and trusted legacy backfill. GAP-0069 regression code is included in passing backend CI; authenticated password-reset E2E remains outstanding.
- HRMS-D-004: In Progress. The 82-model inventory exists; query-by-query ownership audit across remaining services/workers/reports/exports/WebSockets, composite same-company FK feasibility and Central deployed-role/catalog evidence remain outstanding.
- HRMS-D-005: Blocked on canonical PostgreSQL migration baseline. No DDL until independently verified.
- Owner-approved pricing rule: fixed plans with **no employee-count ceiling and no employee-count overage**. Differentiate plans by features/modules and measurable infrastructure/service capacity. Audit existing active-employee billing and old plan copy before changing pricing implementation.
- Other approved owner rules remain: one workspace can contain multiple legal companies; one login with explicit company switcher and company-specific permissions; company-admin approval for new membership; transfer revokes old membership and separately approves new membership with history; Syntern + Google Drive + OneDrive backup; cloud and secure internet/VPN self-hosting for launch, no LAN-only requirement.

### Next exact work
1. Finish a branch-wide consumer inventory for legacy `/attendance/shifts` and `/attendance/holidays` routes and attendanceLeaveApi helper exports.
2. Check route documentation, tests and any published/external API contract.
3. Decide and test one compatibility/deprecation strategy; only then change/remove legacy routes.
4. Continue HRMS-D-004 query-by-query ownership audit across remaining modules, background workers, reports, exports and WebSockets.
5. Review composite same-company FK feasibility and gather Central deployed app-role/catalog evidence.
6. Return to D-005 only after the canonical PostgreSQL migration baseline is independently verified.
7. Revisit plan pricing logic: no employee-count caps or per-employee overage.

No production database, SQL, DDL, migration, deployment, payment, credential change, destructive operation or customer-data mutation was performed. Keep `main` untouched.


### Copy/paste prompt for the next ChatGPT conversation
```text
Continue the Syntern HRMS engineering and architecture audit from the latest committed handoff in GitHub repository Krinki-dev/HRMS. Work only on branch architecture/postgres-tenant-isolation; never modify protected main.

First read HRMS_Blueprint/00_CHAT_HANDOFF_CONTINUATION.md, 35_MASTER_PROJECT_EXECUTION_AND_CONTINUITY_PLAN.md, 33_MASTER_CODEBASE_ARCHITECTURE_AUDIT.md, 37_MASTER_GAP_AND_RISK_REGISTER.md, 36_MASTER_MODULE_COMPLETION_TRACKER.md, 28_IMPLEMENTATION_PROGRESS.md, 34_OWNER_DECISIONS_AND_RECOMMENDATIONS.md, and cycles/CYCLE-01-SOURCE-AUDIT-PHASE-37.md. Verify the actual branch head and CI before making claims.

Resume with GAP-0071: finish the branch-wide caller inventory for legacy /attendance/shifts and /attendance/holidays routes and attendanceLeaveApi helper exports; inspect tests, API documentation and external compatibility; then recommend a safe compatibility adapter or deprecation plan. Do not remove routes or helpers until this inventory is complete. After that continue HRMS-D-004 query-by-query ownership audit across remaining operational modules, workers, reports, exports and WebSockets; review composite same-company FK feasibility and Central deployed app-role/catalog evidence.

Current state: GAP-0070 and GAP-0072 are fixed with exact-head CI evidence. GAP-0071 remains open. HRMS-D-003 is in progress; GAP-0068 remains blocked on Central tenant-user-company membership mapping and trusted backfill; authenticated password-reset E2E is outstanding. HRMS-D-004 is in progress; 82-model inventory exists but full query audit is incomplete. HRMS-D-005 is blocked on independent verification of the canonical PostgreSQL migration baseline. No DDL or migration until that gate is satisfied.

Owner decisions are binding: one workspace may contain multiple legal companies; one login with explicit company switcher and company-specific permissions; new company membership requires authorized company-admin approval; company transfer revokes old membership and separately approves new membership with history; Syntern + Google Drive + OneDrive backups; launch hosting is Syntern Cloud plus secure internet/VPN self-hosting, not LAN-only. Fixed plans must have NO employee-count ceiling and NO employee-count overage. Differentiate plans by modules/features and measurable infrastructure/service capacity.

No production DB, DDL, migration, deployment, payment, credential change, destructive operation or customer-data mutation. Keep main untouched. Maintain plain-language progress updates and update the handoff, gap register, tracker and audit documents as work advances. Do not claim overall analysis complete or production-ready.
```


---

## CURRENT AUTHORITATIVE HANDOFF — Phase 38 (2026-11-30)

This is the latest audit checkpoint and supersedes prior next-task lists where they conflict.

- Latest audit report: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-38.md`.
- Phase 38 adds **GAP-0073 (P1, Open / In Analysis)**: legacy Attendance shift/holiday write routes and canonical Settings routes enforce different role, permission and setup-completion policies. Role names in the auth payload, seed role labels, permission middleware bypass names and Settings route allowlist do not align. Role-service Manager template permissions also differ from seed Manager permissions.
- This is a confirmed source-level policy inconsistency, not proof of a live exploit. No production role assignment or live database was inspected. Verify the intended role matrix and add route-level tests before changing code.
- GAP-0071 remains Open. Phase 37 shows current first-party shift/holiday screens use canonical Settings APIs, but legacy helpers/routes remain. Complete branch-wide caller and external compatibility inventory before removing or redirecting them.
- GAP-0070 and GAP-0072 remain Fixed — exact-head CI verified.
- HRMS-D-003 remains In Progress; GAP-0068 is blocked on Central tenant-user-company mapping and trusted backfill; authenticated password-reset E2E remains outstanding.
- HRMS-D-004 remains In Progress; the 82-model inventory exists but full query-by-query ownership review is incomplete. Include route policy consistency and cross-company negative tests.
- HRMS-D-005 remains Blocked pending independent verification of the canonical PostgreSQL migration baseline. No DDL or migration before that gate.
- Owner pricing constraint remains absolute: fixed plans must have **no employee-count ceiling and no employee-count overage**.
- Continue only on `architecture/postgres-tenant-isolation`; keep `main` untouched. No production DB, DDL, migration, deployment, payment, credential change or customer-data operation has occurred.

### Next exact work after Phase 38
1. Inspect role-management UI and persistence to establish whether the role-service templates or seed permission sets are used in actual onboarding/admin flows.
2. Define a stable role-key/permission policy and test the actual JWT role values against Settings and Attendance routes.
3. Complete legacy shift/holiday caller and external API compatibility inventory; then select one shared authorization/service path or controlled deprecation.
4. Continue the remaining HRMS-D-004 service, worker, report, export, WebSocket and database ownership audit.
5. Recheck CI and branch head before making any status claims.

### Latest copy/paste resume prompt
```text
Continue the Syntern HRMS audit from GitHub repository Krinki-dev/HRMS. Work only on architecture/postgres-tenant-isolation; never modify main.

Read HRMS_Blueprint/00_CHAT_HANDOFF_CONTINUATION.md and the master continuity plan, architecture audit, owner decisions, gap register, module tracker, implementation progress, plus cycles/CYCLE-01-SOURCE-AUDIT-PHASE-37.md and PHASE-38.md. Verify the actual branch head and CI.

Resume with GAP-0073 and GAP-0071. First inspect the role-management UI and persistence to determine whether roles.service templates or prisma/seed.js permission sets govern real user roles. Verify exact JWT role values and compare the route guards on /attendance/shifts and /attendance/holidays with /settings/shifts and /settings/holidays. Build a role matrix and route-level test plan. Then finish the branch-wide legacy API caller/external compatibility inventory. Do not remove routes or helpers or implement a role-policy change until the intended policy and tests are clear.

Current status: GAP-0070 and GAP-0072 fixed with exact-head CI evidence; GAP-0071 open; GAP-0073 P1 open/in analysis. HRMS-D-003 in progress, GAP-0068 blocked on Central tenant-user-company membership mapping/backfill, authenticated password-reset E2E outstanding. HRMS-D-004 in progress; 82-model inventory exists but complete query-by-query audit remains unfinished. HRMS-D-005 blocked pending independent verification of the canonical PostgreSQL migration baseline. No DDL or migration until that gate is satisfied.

Owner decisions: one Syntern workspace can contain multiple legal companies; one login with company switcher and company-specific permissions; company-admin approval for new membership; transfers revoke old and separately approve new membership with history; encrypted Syntern + Google Drive + OneDrive backups; Syntern Cloud plus secure internet/VPN self-hosting at launch, no LAN-only requirement. Fixed plans must have no employee-count ceiling and no employee-count overage. Differentiate by features/modules and measurable infrastructure/service capacity.

No production DB, SQL, DDL, migration, deployment, payment, credential change, destructive operation or customer-data mutation. Keep main untouched. Do not claim analysis complete or production-ready. Maintain plain-language updates and update the handoff and audit docs as work advances.
```


### Phase 38 verification addendum — role UI path confirmed
- RolesPage consumes `GET /roles` templates, the controller returns `roles.service.getTemplates()`, and create persists the selected permissions. The Manager template grants attendance.create/edit but settings permissions are false. This confirms the template mismatch is reachable through the first-party UI, not merely dead helper code.
- A Manager role created from that template can pass legacy Attendance shift/holiday create permission checks, while canonical Settings routes reject it under their role/Settings permission policy. Seeded labels `Super Admin`, `HR Admin`, `HR Manager` also do not match the Settings allowlist `company_admin`, `hr_manager`, `super_admin`; auth payload uses role.name directly.
- GAP-0073 remains Open / In Analysis. This is source-level authorization-policy drift; runtime HTTP tests and deployed role-data verification remain required before asserting a live production exploit.
- Next: build route-level tests for seeded and UI-created role cases; define stable role keys and one shared policy before remediation. Do not patch the route guard ad hoc.


---

## CURRENT AUTHORITATIVE HANDOFF — Phase 39 (2026-11-30)

- Latest report: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-39.md`.
- GAP-0006: the per-tenant backup guard refuses shared storage. Free/Trial tenants use shared public schema, so this backup service cannot create their tenant-specific backups. Keep the guard; design a tenant-aware shared backup/restore path.
- GAP-0035: inspected backup worker gzip-compresses SQL dumps and uploads them without application-layer encryption. Encryption of OAuth credentials does not encrypt dump files.
- GAP-0074 (P1 Open): OneDrive code gets a client-credentials app-only token but uses Microsoft Graph `/me/drive` upload/list endpoints, which require delegated user context. Official Microsoft Learn evidence is linked in Phase 39 report.
- GAP-0075 (P1 Open / evidence gap): UI/service path only supports Google Drive and OneDrive; Syntern-managed backup destination is not evidenced in this application path. Verify any separate infrastructure-managed backups.
- Permanent deletion is intentionally fail-closed: `permanentlyDeleteTenant` throws `RESTORE_VERIFICATION_REQUIRED` before database URL resolution or backup execution. Do not remove this gate.
- GAP-0073 (P1 Open / In Analysis): role UI consumes Manager template granting attendance.create/edit while canonical Settings routes use different role/permission/setup gates; source-level policy mismatch confirmed, runtime HTTP tests outstanding.
- GAP-0071 remains Open; full branch-wide legacy shift/holiday consumer and compatibility inventory is incomplete.
- GAP-0070 and GAP-0072 remain Fixed — exact-head CI verified.
- HRMS-D-003 In Progress; GAP-0068 blocked on Central multi-company membership mapping/backfill; authenticated password-reset E2E outstanding.
- HRMS-D-004 In Progress; 82-model inventory exists but query-by-query audit remains incomplete. HRMS-D-005 Blocked pending independent verification of canonical PostgreSQL migration baseline.
- Owner pricing constraint remains absolute: no employee-count ceiling or employee-count overage in any fixed plan.
- Continue only on `architecture/postgres-tenant-isolation`; keep `main` untouched. No production DB, DDL, migration, deployment, payment, credential change or customer-data operation.

### Latest resume prompt for a new chat
```text
Continue the Syntern HRMS audit from GitHub repository Krinki-dev/HRMS. Work only on branch architecture/postgres-tenant-isolation; never modify main.

Read HRMS_Blueprint/00_CHAT_HANDOFF_CONTINUATION.md, 35_MASTER_PROJECT_EXECUTION_AND_CONTINUITY_PLAN.md, 33_MASTER_CODEBASE_ARCHITECTURE_AUDIT.md, 34_OWNER_DECISIONS_AND_RECOMMENDATIONS.md, 37_MASTER_GAP_AND_RISK_REGISTER.md, 36_MASTER_MODULE_COMPLETION_TRACKER.md, 28_IMPLEMENTATION_PROGRESS.md, and source audit reports PHASE-37.md, PHASE-38.md and PHASE-39.md. Verify the actual branch head and latest CI before claims.

Resume with GAP-0074/GAP-0075 and GAP-0006/GAP-0035: verify the OneDrive app-only path against Microsoft Graph and design a supported app-only /users/{id}/drive integration or delegated alternative; define backup coverage for shared Free/Trial, dedicated schema, dedicated DB and customer-managed PostgreSQL; establish Syntern-managed backup evidence; design application-layer authenticated encryption and restore-key management. Do not weaken the shared-storage backup guard or permanent-deletion restore-verification gate.

Then continue GAP-0073/GAP-0071: inspect role templates and seeded roles, establish stable role identifiers and one authorization policy for Attendance/Settings shift/holiday operations, add route-level role matrix tests, and complete the branch-wide legacy API consumer/external compatibility inventory before removing routes.

Overall state: GAP-0070 and GAP-0072 fixed with exact-head CI evidence. GAP-0071 open. GAP-0073 P1 open/in analysis. GAP-0074 P1 open (OneDrive app-only endpoint mismatch). GAP-0075 P1 open (Syntern-managed backup path not evidenced). GAP-0006 shared-tier backup coverage open; GAP-0035 dump encryption open. HRMS-D-003 in progress; GAP-0068 blocked on Central tenant-user-company membership mapping/backfill; authenticated password-reset E2E outstanding. HRMS-D-004 in progress; 82-model inventory exists but full query audit is unfinished. HRMS-D-005 blocked pending independent verification of canonical PostgreSQL migration baseline. No DDL or migration before that gate.

Owner decisions: one workspace can contain multiple legal companies; one login with company switcher and company-specific permissions; new company membership requires authorized company-admin approval; transfer revokes old and separately approves new membership with history; backups should include Syntern-managed encrypted storage plus Google Drive and OneDrive; launch hosting is Syntern Cloud plus secure internet/VPN self-hosting, not LAN-only. Fixed plans must have no employee-count ceiling and no employee-count overage.

No production DB, cloud drive, SQL, DDL, migration, deployment, payment, credential change, destructive operation or customer-data mutation. Keep main untouched. Do not claim analysis complete or production-ready. Continue auditing, document findings, and give plain-language progress updates.
```


---

## CURRENT AUTHORITATIVE HANDOFF — Phase 40 (2026-11-30)

This section supersedes the Phase 39 next-task list where it adds verified findings.

- Latest report: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-40.md`.
- Source head audited: `e9953447c885e29adf2d2a507720faca23957bba`.
- **GAP-0076 (P1, Open):** the standard backend `npm start` path enters `backend/server.js`; it starts automation and billing schedulers but does not start the exported `backupService.scheduleAll()`. No separate backup worker entry point appears in the inspected repository tree. External deployment scheduling or infrastructure backups remain unverified.
- **GAP-0077 (P1, Open):** backup scheduler cron runs at minute 00 each hour but matches exact `HH:mm`; any configured backup time with a non-zero minute cannot run.
- These are source-level findings. Do not state that external backups do not exist, and do not wire the scheduler into production before lifecycle, locking, time-zone, missed-run and idempotency design plus tests.
- GAP-0006, GAP-0035, GAP-0074 and GAP-0075 remain Open. Keep the shared-schema backup guard and `RESTORE_VERIFICATION_REQUIRED` permanent-deletion gate.
- GAP-0073 and GAP-0071 remain Open. GAP-0070 and GAP-0072 remain Fixed — exact-head CI verified.
- HRMS-D-003 remains In Progress; GAP-0068 is blocked on Central tenant-user-company mapping/backfill; authenticated password-reset E2E remains outstanding.
- HRMS-D-004 remains In Progress; full query-by-query ownership audit remains incomplete. HRMS-D-005 remains Blocked pending independent verification of the canonical PostgreSQL migration baseline.
- Owner pricing constraint remains absolute: fixed plans have no employee-count ceiling and no employee-count overage.
- At source head `e9953447c885e29adf2d2a507720faca23957bba`, Backend Tests run `46327509480` and Tenant Migration PostgreSQL Integration run `46327509588` succeeded. These do not establish scheduler runtime, restore verification or production readiness.
- No production DB, cloud drive, SQL, DDL, migration, deployment, payment, credential change or customer-data mutation. Keep `main` untouched.

### Next work after Phase 40

1. Verify deployment-level scheduling and any infrastructure-managed backup service without assuming the application scheduler runs.
2. Prepare a verified design/plan for backup scheduler lifecycle, distributed locking, missed-run behavior, time-zone correctness and schedule tests before implementation.
3. Continue Phase 39 backup design: shared Free/Trial tenant-aware backup/restore, authenticated artifact encryption/key custody, OneDrive app-only Graph resource path, Syntern-managed backup evidence and restore drills.
4. Continue GAP-0073 role-policy alignment and GAP-0071 legacy Attendance API compatibility inventory.
5. Continue HRMS-D-004 remaining service, worker, report, export, WebSocket and database ownership audit.
6. Keep D-005 blocked until the canonical PostgreSQL migration baseline is independently verified.

### Latest resume prompt

```text
Continue Syntern HRMS from GitHub repository Krinki-dev/HRMS. Work only on architecture/postgres-tenant-isolation; never modify main.

Read HRMS_Blueprint/00_CHAT_HANDOFF_CONTINUATION.md, 35_MASTER_PROJECT_EXECUTION_AND_CONTINUITY_PLAN.md, 33_MASTER_CODEBASE_ARCHITECTURE_AUDIT.md, 34_OWNER_DECISIONS_AND_RECOMMENDATIONS.md, 37_MASTER_GAP_AND_RISK_REGISTER.md, 36_MASTER_MODULE_COMPLETION_TRACKER.md, 28_IMPLEMENTATION_PROGRESS.md, and source audit reports PHASE-37.md through PHASE-40.md. Verify the actual branch head and exact-head CI before claims.

Resume from Phase 40. GAP-0076 confirms that the standard backend server bootstrap does not start backupService.scheduleAll(); external deployment scheduling/infrastructure backups remain unverified. GAP-0077 confirms the hourly minute-00 cron only matches backup_time values ending :00. First verify deployment-level backup scheduling evidence if available; do not claim no backups exist. Design scheduler lifecycle, distributed locking, missed-run behavior, time-zone correctness and tests before implementation or production activation.

Continue the backup/recovery work: GAP-0006 shared Free/Trial tenant-aware backup/restore, GAP-0035 authenticated backup artifact encryption and key custody, GAP-0074 supported OneDrive app-only Graph path, GAP-0075 Syntern-managed backup evidence and restore drills. Never weaken the shared-storage guard or RESTORE_VERIFICATION_REQUIRED deletion gate.

Then continue GAP-0073 Attendance/Settings role-policy alignment, GAP-0071 legacy shift/holiday API consumer and compatibility inventory, HRMS-D-004 full ownership audit, GAP-0068 multi-company membership mapping/backfill, and D-005 canonical PostgreSQL migration baseline.

Owner decisions remain binding: one workspace may contain multiple legal companies; one login with company switcher and company-specific permissions; company-admin approval for new memberships; transfers revoke old and separately approve new membership with history; Syntern + Google Drive + OneDrive backups; cloud plus secure internet/VPN self-hosting at launch; fixed plans with no employee-count ceiling or overage.

No production DB, cloud drive, SQL, DDL, migration, deployment, payment, credential change, destructive action or customer-data mutation. Keep main untouched. Do not claim analysis complete or production-ready. Report exact branch, commit, files, CI and remaining blockers.
```


- **GAP-0078 (P1, Open):** `railway.json` runs `backend/scripts/apply_canonical_schema_migration.js` before `node server.js`. The script reads the legacy Central GST/backup-config compatibility SQL, can select `CENTRAL_DIRECT_URL`, executes statements as separate Prisma calls without guaranteed single-connection transaction semantics, and catches failures without failing startup. This is not the D-005 tenant PostgreSQL baseline. No deployment or SQL was executed; runtime impact is unknown. Remove schema mutation from ordinary startup and create an explicit, approved, transactionally safe migration stage with failure gating before deployment.


### Phase 40 deployment-safety addendum — GAP-0078

The Phase 40 report was extended after inspecting the Railway deployment command and migration runner.

- `railway.json` runs `backend/scripts/apply_canonical_schema_migration.js` before the application server.
- The runner reads `20260813_gst_canonical_columns_and_backup_config.sql`, can select `CENTRAL_DIRECT_URL`, executes each parsed statement via a separate Prisma call, and catches errors without failing the startup command.
- The SQL file is a Central GST/backup-config compatibility migration, not the tenant PostgreSQL migration baseline required by D-005.
- Transaction atomicity is not guaranteed by the runner; no live Railway execution or production DB was inspected.
- GAP-0078 is P1 / Open. Do not trigger deployment or run the script. Plan to remove schema mutation from ordinary server startup and use a separately approved, observable migration stage with explicit transaction/ledger/failure semantics.

For new-chat continuation, the Phase 40 priority sequence is:
1. Verify deployment-level backup/scheduler evidence through Railway if the owner connects the Railway workspace. Until then, external scheduling and infrastructure backups are Unknown / Not Verified.
2. Plan scheduler lifecycle, locking, time-zone handling, missed-run recovery and tests; do not activate the current scheduler.
3. Plan remediation for GAP-0078 before any future Railway deployment; keep D-005 tenant migration baseline separate.
4. Continue backup design for GAP-0006/GAP-0035/GAP-0074/GAP-0075 and retain the deletion restore-verification gate.
5. Continue GAP-0073/GAP-0071, HRMS-D-004 and the blocked GAP-0068/D-005 work.

Latest exact source commit before this documentation addendum: `e9953447c885e29adf2d2a507720faca23957bba`. Documentation updates after it must be rechecked for their own exact-head CI; do not carry forward old run IDs as current-head evidence.


## 2026-11-30 — Phase 41 current-source reconciliation and next work

**Current verified source baseline:** `architecture/postgres-tenant-isolation`, commit `30e5451ac1344337e2698b455aa9bed2761fd93c`; branch is 1,275 ahead / 0 behind `main` (common base `cd400a602eb255029c1daeeae1d35f0c7b7ee948`). `main` remains untouched.

**Exact-head CI:** Backend Tests run `46328159791` (#1248) success; Tenant Migration PostgreSQL Integration run `46328159792` (#596) success. No frontend source changed in the docs-only commits; no frontend build result is claimed for this head.

### Phase 41 current-source corrections

- `backend/shared/middleware/tenant.js` now imports and uses `resolveTenantStorageTarget`; signup uses storage descriptor, a provisioning lease, atomic operational seed and lease-guarded activation. Local PostgreSQL URL construction exists. Customer-managed connection enablement remains gated; outbound network security is unverified. Legacy classification, provisioning recovery/reclaim, paid promotion/cutover and canonical tenant migration baseline remain open.
- Auth token signing now carries Central `tenantId` separately from operational `companyId`. GAP-0068 remains open because the Central index does not yet support the approved multiple operational-company memberships for one login/workspace.
- GAP-0077: Central Prisma defines `schedule_time`, but backup scheduler reads `backup_time`; the hourly minute-zero cron cannot honor non-zero-minute times and ignores the daily/weekly/monthly cadence. Standard server startup does not activate it.
- GAP-0079: plan catalog/save/calculation still permits employee caps and overage, contrary to the owner-approved fixed-plan policy. Checkout uses operational employee count; monthly renewal uses Central `max_employees`. Audit and remove the inconsistent legacy behavior without rewriting historical invoices/customer pricing blindly.
- Central RLS policy source covers 17 Central models; deployed app-role owner/BYPASSRLS/grant evidence is still not verified. Operational company ownership audit remains open.

### Phase 41 documents

- Source reconciliation: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-41.md`
- Consolidated roadmap: `cycles/CYCLE-01-PLAN-PHASE-41.md`
- Plan verification: `cycles/CYCLE-01-PLAN-VERIFICATION-PHASE-41.md`

**Plan disposition:** Verified as a controlled audit-completion and implementation-planning baseline. The full project audit is **not complete**: module tracker dimensions remain Not Assessed until route/service/data/security/import-export/test/integration/E2E/operations evidence is gathered. Resume with WP-0 / HRMS-41-001, then HRMS-41-002 (82 operational model ownership/query trace) and the remaining module audits. Do not claim production readiness.

### Railway access boundary

The connected Railway workspace `syntern-code's Projects` currently exposes zero projects. Do not infer that no deployment exists. Deployment-level cron/backup/start-command/log evidence remains Unknown / Not Verified until the correct Railway project/workspace is accessible.

### Safety boundary

No application code changed in Phase 41 documentation work. Do not execute production/customer DB migrations, SQL/DDL, data movement, deployment, real payment, credential changes, customer DB connectivity, destructive cleanup or permanent deletion without the explicit approval and required evidence. Do not ask the user to repeat recorded decisions or run local DB commands while they are at work.


### Phase 41 additional finding — GAP-0080

The approved Trial policy is full-feature access for 90 days. Current `buildTrialPlanEntitlements()` only grants selected plan modules plus explicitly selected add-ons; the onboarding UI initializes add-ons as empty. This does not automatically grant all launch-supported features. GAP-0080 is P1 / Open; see Phase 41 report and task HRMS-41-033. Trial expiry must convert to Free without data loss and without changing shared-public storage.


## Final Phase 41 checkpoint — documentation head and CI state (2026-11-30)

- Latest documentation commit before this checkpoint: `8cabeb274b6e47d2660c5fbad327a697330a2e7f`; the preceding audited application-source baseline remains `30e5451ac1344337e2698b455aa9bed2761fd93c`.
- Branch compare at this checkpoint: 1,289 commits ahead / 0 behind `main`; common base `cd400a602eb255029c1daeeae1d35f0c7b7ee948`.
- Exact-head Backend Tests run `46338094277` (#1265) and Tenant Migration PostgreSQL Integration run `46338094196` (#613) were **in progress** at last observation. Do not claim they passed until their completed conclusions are checked.
- Earlier documentation checkpoint `68bbaa63bcae8693fa3817a40cd0ac1c39624371` did pass Backend Tests run `46337997871` (#1257) and Tenant Migration PostgreSQL Integration run `46337997910` (#605). These are not the latest head.
- Phase 41 added GAP-0080: Trial entitlements are selected plan modules plus opt-in add-ons, not all launch-supported features as owner-approved. HRMS-41-033 was added to the verified roadmap.
- Full project audit remains incomplete; WP-0 is still the next task. No application source code changed in Phase 41.


## 2026-11-30 — Phase 42 resumed work checkpoint

- Branch: `architecture/postgres-tenant-isolation`; current compare remains 1,293 commits ahead / 0 behind `main`; `main` untouched.
- Added `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-42.md` (commit `c3218e3de736f04939745dd9f0eb1cbe033a8fcf`). It records a partial source trace of Attendance, Leave, Payroll, Recruitment and Training with blob SHAs.
- Strengthened GAP-0024 for Recruitment interview/feedback/offer object authorization; added GAP-0081 for Payroll salary-structure company validation. GAP-0022/GAP-0023 and GAP-0026 appear addressed in current Leave/Training source and tests, pending CI/E2E verification.
- No application source code, tests, database, migration, deployment, payment, credential or customer data was changed. No tests were executed in this batch.
- Next: continue WP-0 with Employees, Organization, Assets, Expenses, Performance, Documents, Notifications and Reports; then finish worker/raw SQL/export/WebSocket/platform-admin tracing and the full 82-model ledger. Do not start implementation until audit and task-level plan verification are complete.


## 2026-11-30 — Phase 42 resumed work checkpoint (batch 2)

- Branch: architecture/postgres-tenant-isolation; main untouched. Current branch comparison and exact-head CI must be rechecked after the documentation commits.
- Added HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-42-BATCH-2.md, source-only review of Employees extended APIs, Assets, Expenses, Performance, Notifications and Reports.
- Added GAP-0082 through GAP-0086: employee extended child records lack parent company guard (P1); expense approval accepts item IDs without binding to authorized claim (P1); asset create accepts unvalidated branchId (P2); notification markRead lacks company/audience validation and route mount is unverified (P2); payroll report does not constrain payslip employee to company (P2 conditional).
- Performance primary ownership paths reviewed are generally company-bound; this is partial only.
- No application code, tests, database, migration, deployment, payment, credentials or customer data changed. No tests executed in this batch.
- Next: trace remaining modules and complete the 82-model ledger; then workers, raw SQL, exports, WebSockets, platform-admin paths, integration/E2E evidence and roadmap verification. No implementation until audit and task-level plan verification are complete.


- Phase 42 route-tree refinement: backend/server.js mounts /api/v1/notifications to notifications.routes.js (configuration endpoints); notifications.controller.js markRead handler is not mounted in the inspected standard server route tree. GAP-0085 downgraded to P3 dormant-code hazard, not a reachable HTTP vulnerability. employees.exit.service.js also appears unreferenced/unmounted and contains company-blind employeeId methods; future wiring must add company context.


- Phase 42 batch 3: added cycles/CYCLE-01-SOURCE-AUDIT-PHASE-42-BATCH-3.md. Settings/Organization CRUD is generally company-scoped; GAP-0087 records missing settings.view guards on GET departments/designations/branches. Roles service validates company ownership of role and target user; role permission payload policy remains open under GAP-0073. Employee exit/FnF helper appears unmounted and company-blind; future wiring must add company context.


- Phase 42 batch 4: reviewed Compliance, Automation and Central KYC. Compliance run lookups are company-scoped, but payslip children in summaries need same-company employee filters (GAP-0086 strengthened). Added GAP-0088 task output authorization, GAP-0089 unscoped task cancel, GAP-0090 unguarded KYC contact verification, GAP-0091 KYC link without operational-company employee validation. Evidence: cycles/CYCLE-01-SOURCE-AUDIT-PHASE-42-BATCH-4.md. No app code/tests/DB/deployment changes.


## 2026-11-30 — Phase 42 resumed multi-batch checkpoint

- Latest documentation commit: 4f4f50deea1793370f77ee4d8c2061874e9b5b30 (Phase 42 progress tracker update).
- Branch comparison: 1,322 commits ahead / 0 behind main; common base cd400a602eb255029c1daeeae1d35f0c7b7ee948. main untouched.
- Latest commit combined status returned no status entries; commit-associated PR workflow run query returned no runs. CI is therefore **Not Verified** for this documentation head; do not state tests passed.
- Phase 42 added four bounded source-audit reports: batch 1 (Attendance/Leave/Payroll/Recruitment/Training), batch 2 (Employees extended/Assets/Expenses/Performance/Notifications/Reports), batch 3 (Settings/Organization/Roles), batch 4 (Compliance/Automation/Central KYC). New/strengthened risk entries: GAP-0081 through GAP-0091; GAP-0085 refined to P3 dormant handler not mounted in the inspected server route tree.
- Findings include missing company guard in Employee extended child APIs (GAP-0082), foreign expense item approval ID risk (GAP-0083), unvalidated asset branch reference (GAP-0084), dormant notification markRead helper (GAP-0085), conditional payslip/run/employee relational integrity (GAP-0086), missing Settings view guards (GAP-0087), automation task result authorization and cancel scoping (GAP-0088/0089), KYC contact oracle and company-unvalidated KYC link (GAP-0090/0091).
- No application source or tests were changed; no test commands executed; no DB/DDL/migration/deployment/payment/credential/customer-data operation.
- Next: finish remaining module and 82-model query trace, especially Communications/Surveys, dashboards, integrations, remaining employee-owned child tables, background jobs/raw SQL/exports/WebSockets and platform admin paths. Then consolidate and verify WP-0 completion before any implementation.


- Phase 42 batch 5: added dashboard and communication review. GAP-0092 (P1) records unscoped dashboard counts, birthdays and audit activity; GAP-0093 (P2) records announcement/survey feature wiring not found in standard server route tree. Evidence: cycles/CYCLE-01-SOURCE-AUDIT-PHASE-42-BATCH-5.md. No application changes or test execution.


## Final Phase 42 session checkpoint — 2026-11-30

- Latest source-audit/progress commit: 2cb4d6fe855e3c75a86d085c72dec790766ce491. Branch compare at this check: 1,329 ahead / 0 behind main; common base cd400a602eb255029c1daeeae1d35f0c7b7ee948.
- Exact-head combined status returned no status entries and commit-associated PR workflow-run lookup returned no runs. CI for this docs checkpoint is Not Verified; no tests were executed in this session.
- Phase 42 reports now cover five batches: core operational ownership, employee extended/assets/expenses/performance/notifications/reports, Settings/Organization/Roles, Compliance/Automation/Central KYC, Dashboard/Communication. GAP-0081 through GAP-0093 have been added/strengthened as documented in the master risk register.
- Next session should resume with remaining module audits and the 82-model query ledger; prioritize query traces for every employee-owned child, raw SQL, scheduled workers, imports/exports, WebSockets and platform-admin paths. Do not implement findings until the source audit and task-level plan verification are complete.
- Full analysis is still incomplete; no application code or DB changes were made. main untouched.


## 2026-11-30 — Phase 43 resume checkpoint

- Added `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-43.md`: static inventory of 82 operational Prisma models, including 31 models with `employee_id`, plus focused service traces for Attendance, Leave, Payroll, Performance, Training, Assets and Expenses.
- Added GAP-0094 (P2): employee_shifts has no declared employee relation/company key; Attendance and Leave shift lookups do not constrain the related shift by company. The standard Settings writer was previously reviewed as company-validating; no current foreign-company row is proven.
- Strengthened GAP-0046 relational-integrity coverage, GAP-0081 salary structure read/write checks, and GAP-0083 expense employee-summary scoping.
- The 31-model field inventory is not complete query-path certification. HRMS-D-004 and the overall source audit remain In Progress.
- No application source or tests changed; no tests were executed. No database, SQL/DDL, migration, deployment, payment, credential, customer-data or infrastructure operation. `main` untouched.
- Exact-head CI must be checked again after documentation commits; do not carry forward older CI results. Next: finish the 82-model query trace, then raw SQL, scheduled/background workers, import/export, WebSocket and platform-admin paths.


## 2026-11-30 — Phase 44 resume checkpoint

- Added `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-44.md` for Automation queue, server startup, billing cron and backup scheduler lifecycle.
- GAP-0061 strengthened: queue/active-worker state is process-local; enqueue starts work in memory; startWorker only logs; persisted task rows are not recovered. Restart can strand non-terminal task rows and concurrency is per process, not global.
- GAP-0076/GAP-0077 revalidated: no backup scheduler activation in standard server startup; scheduler reads `backup_time` instead of current `schedule_time` and ignores cadence.
- Billing cron source registers daily jobs but no explicit timezone; deployment timezone, replica count and runtime execution remain Not Verified.
- No application code/tests/DB/SQL/DDL/migration/deployment/payment/credential/customer-data change. No tests executed. `main` untouched.
- Continue from Phase 44. Finish 82-model query paths, raw SQL, imports/exports, WebSockets and platform-admin operations. HRMS-D-004/full audit remain In Progress; no implementation until audit and task-level plan verification.

## 2026-11-30 — Phase 45 resume checkpoint

- Added `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-45.md` for platform-admin authorization, WebSocket ticketing/notification scope, employee import/export and selected Central raw SQL paths.
- GAP-0095 P1: tenant-created role named `super_admin` can satisfy platform-admin middleware because it accepts JWT role name as an alternative to the Central platform-admin flag. Treat as a release blocker; no runtime exploit executed.
- GAP-0096 P1: employee CSV export checks view instead of export permission and exposes employee personal data. GAP-0097 P2: formula injection neutralization missing. GAP-0098 P2: WebSocket ticket Map is process-local and multi-replica routing can fail closed. GAP-0099 P2: unauthenticated branch-link request can create pending duplicate GSTIN reservation without proof of target-tenant authority.
- GAP-0046 strengthened for direct employee create/update branch/department/designation references without same-company parent validation.
- Employee workbook schema files are not wired to an XLSX endpoint in the inspected standard server route tree. Selected Central SQL builders use parameter binding/fixed identifiers; full repository SQL audit remains open.
- No application source/tests/DB/SQL/DDL/migration/deployment/payment/credential/customer-data action. No tests executed; `main` untouched.
- Continue from Phase 45. HRMS-D-004 and full audit remain In Progress; no implementation until audit and task-level plan verification complete.


## Latest continuation — Cycle 01 Phase 46 (2026-11-30)

- Branch: `architecture/postgres-tenant-isolation`; latest documentation report: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-46.md`.
- Phase 46 strengthened GAP-0095: plan admin and Central company-document review routes repeat the tenant-controlled JWT role `super_admin` alternative to Central `is_platform_admin`.
- Added GAP-0100 P1: subscription admin endpoints accept tenant role `Admin` and arbitrary URL tenantId, then set Central RLS context from that unverified ID. Cross-tenant pricing/invoice read and pricing update risk; static source finding, no runtime exploit executed.
- No app code or tests changed; no tests executed; no DB/SQL/DDL/migration/deployment/payment/credential/customer-data operation. `main` untouched.
- Next: repository-wide inventory of platform-level role checks, `restrictTo`, and `withTenantRLS` uses with request-controlled target IDs; continue Central raw SQL and remaining operational query-path audit. Do not implement until audit completion and independent task-level plan verification.


## Latest continuation — Cycle 01 Phase 47 (2026-11-30)

- Report: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-47.md`.
- Added GAP-0101 P2: initial paid subscription activation uses `Date.setMonth`; month-end overflow can create an incorrect paid-through date (Jan 31 + one month may become Mar 3 in a non-leap year). Renewal helper already clamps months; unify policy and test.
- Revalidated GAP-0100 P1: tenant Admin can reach platform subscription administration with caller-supplied target tenantId; bind to Central identity or require platform-admin authority.
- Positive static Razorpay controls: server-created persisted order snapshot, gateway-side captured payment checks, raw-body webhook signature verification and durable event inbox. No live payment/webhook tested.
- No tests executed; no code, DB, SQL/DDL, migration, deployment, payment, credentials or customer data changed. `main` untouched.
- Next: continue platform route/request-target authorization, admin raw SQL/service review, tenant lifecycle/configuration paths, and remaining operational query-path ledger. No implementation before full audit and task-level plan verification.


## Latest continuation — Cycle 01 Phase 48 (2026-11-30)

- Report: `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-48.md`.
- Added GAP-0102 P2: migration inventory scans declared PostgreSQL FKs for cross-tenant relations but does not reconcile scalar logical references lacking FK constraints. Existing examples include `assets.branch_id` and `employee_shifts.employee_id/shift_id`. Add reviewed expected-reference manifest and same-company checks; keep copy disabled.
- Positive controls: migration inventory hard-codes inventory-only/copy-disallowed; permanent deletion fails closed before tenant DB URL resolution, backup or destructive SQL.
- No tenant DB connection or inventory execution; no tests, app code, DB, SQL/DDL, migration, deployment, payment, credentials or customer data changed. `main` untouched.
- Next: continue 82-model query-path ledger, scalar-reference manifest, remaining platform lifecycle/import-export/raw SQL/worker paths. Do not implement before full audit and independent plan verification.


## Latest continuation — Cycle 01 Phase 49 (2026-11-30)

- Report: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-49.md`.
- Added GAP-0103 P2: platform tenant notification GET/PUT/test handlers use unqualified `notification_config.findFirst()`; create path may fall back to Central tenantId as operational companyId. Require explicit validated company selection or a separate tenant-wide config model and two-company tests.
- Revalidated GAP-0095 P1 platform role-name bypass and GAP-0100 P1 subscription admin target-tenant binding; both remain open.
- Selected admin Central raw SQL builders use fixed fragments/allowlisted columns and bound values; no injection found in inspected subset. Repository-wide SQL review remains incomplete.
- No tests executed; no application code, DB, SQL/DDL, migration, deployment, payment, credentials or customer data changed. `main` untouched. Full audit remains In Progress.
- Next: continue the 82-model query-path and expected-reference ledger, then inspect remaining raw SQL consumers and import/export/worker/platform route wiring. Do not implement until the full audit and task-level plan verification are complete.


## Latest continuation — Cycle 01 Phase 50 (2026-11-30)

- Report: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-50.md`.
- Schema-led scan found 29 candidate models with scalar ID-like fields lacking local Prisma relation declarations. This is discovery only; do not treat it as a reviewed expected-reference manifest.
- Added GAP-0104 P1: Recruitment requisition create/update accepts foreign-company department/designation/branch IDs; candidate conversion copies department/designation IDs into employee rows under the current company.
- Added GAP-0105 P2: Training creation accepts trainer employee and target department IDs without same-company validation.
- Positive controls: Recruitment parent requisition lookup is company-scoped; Training nominations validate employee company. These do not cover the new scalar references.
- No tests executed; no application code, DB, SQL/DDL, migration, deployment, payment, credentials or customer data changed. `main` untouched.
- Next: continue the remaining scalar-reference candidate ledger and query-path trace, prioritizing employee_shifts, regularization/compoff, leave encashment, payroll bonus/FnF, compliance files, expenses, audit logs and employee organization references. Keep unknown/dormant references explicitly unverified; no implementation before full audit and task-level plan verification.


## Latest continuation — Cycle 01 Phase 51 (2026-11-30)

- Report: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-51.md`.
- Added GAP-0106 P1: Payroll `processRun` performs payslip delete/create, payroll-run update and leave-encashment status writes separately without a transaction. Require atomicity, concurrency/state controls and fault-injection/reprocessing tests.
- Added GAP-0107 P2: consumed eligible encashments are marked paid but are not linked to the generated payslip via their `payslip_id`. Encashment creation currently fails closed, so affected rows, if any, are legacy/pre-existing and Unknown / Not Verified.
- Positive controls: regularization submit/approve/reject and overtime approval validate employee ownership; pending regularization SQL uses a company-filtered employee join; bonus create/remove validates run and employee company.
- `compoff_records` is dormant in searched executable code; active comp-off accrues leave_balances. Employee exit/FnF helper is unmounted/unreferenced and company-blind; do not wire without company context and ownership checks. GAP-0094 and GAP-0081 remain open.
- No tests executed; no app code, DB, SQL/DDL, migration, deployment, payment, credentials or customer data changed. `main` untouched.
- Next: continue the scalar-reference audit through employee direct-create/update parent IDs, expense/payslip references, compliance_files/filing_id, audit_logs user/record references, announcement_reads/survey_responses, notification/backup external IDs; review actual mounted writers and consumers before adding gaps. Verify the remaining source references and refresh current CI evidence; do not implement until audit and task-level plans are verified.


## Latest continuation — Cycle 01 Phase 52 (2026-11-30)

- Report: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-52.md`.
- Starting head verified: `281751c2bb73fb513e478ab58b5ac3c199af31a1`; all reads were from `architecture/postgres-tenant-isolation`. Documentation commits now advance only this branch; `main` remains untouched.
- Added GAP-0108 P1: mounted audit-log root list/count query omits `company_id = req.user.companyId`; export and detail endpoints are scoped. This is the new confirmed active finding from Phase 52.
- Revalidated GAP-0046 P1: employee create/update still accepts department/designation/branch/reporting-manager references without same-company validation; bulk import's company-filtered lookup maps are a separate positive control.
- Revalidated GAP-0102 P2: migration inventory is based on declared/validated foreign keys and company-owned columns; scalar logical references (e.g. compliance_files.filing_id, expense_claims.payslip_id, audit user/record IDs, communication user/employee IDs) are not automatically certified. Inventory remains `inventoryOnly: true`, `copyAllowed: false`.
- Expense claim create/delete/approval checks were reviewed; detail allows same-company claim reads for any `expenses.view` holder. Whether that is intended HR reviewer behavior remains Unknown / Not Verified pending the approved role/permission matrix. Expense-to-payslip linkage remains Unknown / Not Verified.
- Compliance filing handlers are company-scoped; no compliance_files CRUD path was found in the inspected mounted module. Announcement mark-read helper exists but its controller is not mounted by the standard notification router. Surveys module/routes were not found in the inspected standard module list/route tree; treat schema/helper references as dormant/unwired, not active endpoints.
- Backup helper still receives an argument named companyId then resolves Central `tenants.id`; backup scheduler was previously found unmounted and mismatched to current `schedule_time` field. Do not activate before ID mapping and schedule reconciliation.
- CI check at the exact starting head returned no combined status entries and no PR-associated workflow runs. No tests executed. No app source, DB, SQL/DDL, migrations, deployments, payments, credentials, destructive actions or customer data accessed. No backup or provider API called.
- Full audit, the 82-model logical-reference manifest and task-level implementation plans remain In Progress. No application implementation is authorized yet.
- **Next:** continue Phase 53 with exhaustive expense/payslip writer-consumer trace; audit all audit-log writers/platform contexts; search every actual caller of notifications controller/service; complete remaining scalar-ID read/write ledger and migration inventory coverage. Inspect test files and exact route mount reachability. Keep all unknown/dormant paths explicitly marked. Do not edit application code until the full audit and task-level implementation plans are independently verified.


## Latest continuation — Cycle 01 Phase 53 (2026-11-30)

- Report: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-53.md`.
- Starting head verified: `8098197786e023033b5f03177941bac4852f6c8c`; all Phase 53 source reads targeted `architecture/postgres-tenant-isolation`. Documentation commits only; `main` untouched.
- Expense-to-payslip reimbursement: the inspected mounted payroll `processRun` does not query `expense_claims`, add reimbursement earnings, or write `expense_claims.payslip_id`/`reimbursed_at`. It does process leave encashments and bonuses. Expense payslip fields appear schema/blueprint-only in this path; whether the feature remains launch scope is Unknown / Not Verified. No new gap ID.
- Active inspected audit writers in employee service/update requests, attendance bulk-mark, automation/KYC set company and actor IDs. Automation index and server mount root automation plus KYC. Generic `shared/utils/auditLog.js` lacks company ID and uses obsolete field names relative to current Prisma audit_logs schema; no branch-local caller was established, so retain as legacy/dormant.
- Event notifier calls notification service `create` with tenant/company context and company-filtered stakeholder recipients. Standard server does not mount `notifications.controller.js`; markRead remains dormant/unwired and must validate announcement company/audience before future wiring.
- Inspected payroll integration and notification WebSocket scope tests, not executed. Payroll test does not test expense reimbursement linkage.
- GAP-0108 P1, GAP-0046 P1, GAP-0102 P2 and GAP-0107 P2 remain open. Full audit and task-level implementation plans remain incomplete. No application code, DB, SQL/DDL, migration, deployment, payment, credential, provider or destructive operation. No tests run.
- **Next:** Phase 54 should continue exhaustive audit-writer inventory across all backend modules, including platform/Central contexts and nullable company IDs; trace KYC Central tenant identity vs operational company identity; continue remaining scalar-reference candidates across the 82 operational models; review test coverage and exact-head CI. Keep expense reimbursement scope as an owner decision, not an assumed feature. Do not implement application changes until the full audit and task-level implementation plans are verified.

## Latest continuation — Cycle 01 Phase 54 (2026-11-30)

- Starting head verified: `cac0a06bcab885d4cfd32e3e190a7349dd30fda0`; Phase 54 report: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-54.md`.
- Added **GAP-0109 P1**: mounted KYC employee-link handlers accept caller-supplied employee UUIDs without verifying same-company ownership in the operational DB. Central KYC stores the employee UUID without operational company context. This is a cross-company ownership risk in a multi-company workspace; implementation and regression tests are pending.
- Positive controls: auth middleware and `tenantResolver.js` keep `centralTenantId` separate from `companyId`; Central KYC lookups use tenant predicates and transaction-scoped RLS.
- Both nested KYC and legacy root automation route trees contain the same link handler; the automation index/server mount makes these paths reachable. Both require the same fix or reviewed consolidation.
- GAP-0108 P1, GAP-0046 P1, GAP-0102 P2 and GAP-0107 P2 remain Open. Full audit-writer inventory and the 82-model scalar-reference ledger remain incomplete.
- Central KYC and migration inventory tests inspected but not run. Exact starting-head combined CI status had no entries and no workflow runs. No runtime/DB/migration/test operation performed.
- No application code changed; documentation only. `main` untouched.
- **Next Phase 55:** continue exhaustive audit-writer inventory across backend modules and platform/Central contexts; continue scalar-reference ledger and trace active platform/automation ownership checks. Keep implementation blocked until the full audit and task-level implementation plans are verified.

## Latest continuation — Cycle 01 Phase 55 (2026-11-30)

- Starting head: `6d7ab3818c382b8153624e6a7cbdfbf8b4f2651d`. Report: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-55.md`.
- Added **GAP-0110 P2**: both Razorpay invalid-signature call sites in `payment.controller.js` have already resolved the Central tenant ID, but `logInvalidSignature` accepts no tenantId and the billing events are persisted with `tenant_id = null`. Fix design: pass tenantId through wrapper and both call sites; add unit tests for invoice/subscription invalid-signature attribution.
- Revalidated **GAP-0095 P1**: `admin.routes.js` guard accepts tenant role label `super_admin` as an alternative to Central-sourced `is_platform_admin`. Keep open; route authorization must rely solely on Central platform identity.
- Positive controls: platform billing renewal invoices set tenant_id; plan catalog is intentionally global; migration jobs persist tenant_id and requester email. Stable actor UUID requirement for platform job audit remains unspecified; no gap assigned.
- GAP-0109 P1, GAP-0108 P1, GAP-0046 P1, GAP-0102 P2 and GAP-0107 P2 remain open. Full writer inventory and 82-model scalar-reference ledger remain incomplete.
- No tests executed. No runtime/DB/migration/payment/provider or destructive operation. No app code changed; `main` untouched.
- **Next Phase 56:** continue exhaustive writer inventory across remaining backend modules, inspect all platform/admin authorization alternatives and route mounting, and continue scalar-reference reader/writer ledger. No app implementation until full audit and task-level plans are independently verified.


## Latest continuation update — Phase 56 (2026-11-30)

- Latest source-audit report: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-56.md`.
- Phase 56 reviewed additional active audit writers in Employees, Employee Update Requests, Attendance, Leave and Automation/KYC; inspected Audit Logs list/export/detail and platform-admin route authorization.
- Revalidated GAP-0095, GAP-0100, GAP-0102 and GAP-0108; no duplicate gap added. GAP-0110 remains from Phase 55.
- The expected-reference ledger and repository-wide audit-writer certification are still incomplete. Continue Phase 57 with employee shifts, leave encashments, payroll bonuses, FnF, compliance files and interview feedback; then finish route-by-route platform admin authorization inventory.
- Latest known docs-only commit before this handoff update: `0ed2b87a94bbfe86bbfe6204e1285cdbe5e09c50`. Re-fetch branch head before any further work. No tests executed; no app code or DB changed; `main` untouched.


## Latest continuation update — Phase 57 (2026-11-30)

- Latest reports: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-56.md` and `...PHASE-57.md`.
- Phase 57 revalidated GAP-0024 (Recruitment interview feedback), GAP-0094 (employee shift read), GAP-0106 (payroll atomicity), GAP-0107 (leave encashment payslip linkage) and GAP-0102 (scalar-reference ledger incomplete).
- FnF service remains dormant/unwired in the standard employee routes; no mounted compliance-file CRUD path was established. No new gap ID assigned.
- Next: finish the remaining scalar candidates listed in the Phase 57 report, complete platform admin authorization inventory, then reconcile the whole backend/frontend audit and create the improvement plan. Implementation remains blocked pending complete audit and independent plan verification.
- Latest known report commit: `bade5b07ec3401e977f1032732a41782a61e5bee`; re-fetch branch head before next action. No tests executed; no app code/DB changes; `main` untouched.


## Latest continuation update — Phase 58 (2026-11-30)

- Latest report: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-58.md`.
- Revalidated GAP-0028, GAP-0046, GAP-0083, GAP-0084 and GAP-0105. No new gap ID assigned. GAP-0026 has source-level ownership checks and focused tests but still awaits exact-head CI/E2E; GAP-0027 needs return-corruption coverage.
- Key evidence: expense claim creation does not independently validate the employee/company reference; approval trusts item IDs without proving they belong to the selected claim; upload lacks Multer bounds/content filtering and ClamAV. Asset create does not validate branch ownership. Training create does not validate trainer employee/target department.
- Selected compliance filing/TDS paths were company/identity anchored. Announcement-read helper/controller appears unmounted. Auth OTT tenant-binding trace remains next follow-up.
- Next: complete OTT tenant binding; search remaining survey/sync-conflict/comp-off/training certificate/backup provider candidates; finish platform-admin authorization and audit-writer inventories; reconcile frontend/API route mapping.
- Report commit `1749cbd125825f34cd24c80a1cbd5d7cb887c4ae`; re-fetch latest branch head before continuing. No tests executed; no app code/DB changes; `main` untouched.


## Latest continuation update — Phase 59 (2026-11-30)

- Latest report: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-59.md`.
- Added **GAP-0111 P1**: OTT create accepts a caller-supplied user ID without comparing it to the authenticated principal; exchange ignores stored subdomain, queries the target DB by user ID alone, and can mint a fresh session without validating explicit approved company membership. The handler also has a client-supplied token fallback. Live exploitability not runtime-tested.
- Remediation must bind OTT to authenticated user + immutable Central tenant + selected operational company, revalidate approved membership at exchange, never return client-supplied token, and guarantee atomic one-time consumption across replicas.
- No OTT-specific backend test file found in inspected test tree. No tests executed; no app code/DB changes; `main` untouched.
- Next: search remaining schema candidates (survey, sync-conflict, comp-off, training certificates, backup provider), continue platform-admin auth review and audit-writer inventory. Re-fetch branch head before continuing.


## Latest continuation update — Phase 60 (2026-11-30)

- Latest report: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-60.md`.
- Classified comp-off, surveys, sync-conflict logs, training certificates, announcement-read helpers and duplicate backup_config schema. No new gap ID assigned. Several records are schema-only/unwired in the inspected standard module tree; do not infer active API functionality or safe migration references.
- Backup scheduler/config mismatch remains under GAP-0050/GAP-0052/GAP-0006. GAP-0102 remains open for complete expected-reference manifest.
- Latest report commit `7b32a13a951a16f6ba5c7d5e3b16f6857c667786`; re-fetch branch head before next action. No tests executed; no app code/DB changes; `main` untouched.


## Latest continuation update — Phase 61 (2026-11-30)

- Latest report: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-61.md`.
- GAP-0095 is confirmed across three duplicated guards: `admin.routes.js`, `plans.routes.js` and `brand.routes.js` document reviewer. All accept JWT role string `super_admin` as an alternative to Central `is_platform_admin`.
- GAP-0100 remains confirmed: subscription admin routes accept JWT role `Admin`/`super_admin` and URL target tenant IDs without caller/target binding.
- A future fix must consolidate all guards, use Central platform-admin identity, and add route tests including Central lookup failure and cross-tenant target attempts. No implementation yet.
- Report commit `46e600b9be1eb1b7b99ea0f6adc67db87dd419c9`; re-fetch latest branch head before continuing. No tests executed; no app code/DB changes; `main` untouched.


## Latest continuation update — Phase 62 (2026-11-30)

- **Verified starting branch HEAD:** `2459598f26fd253856f19d25a1e7f19b1641cba7`. GitHub compare of that SHA with `architecture/postgres-tenant-isolation` returned identical (0 ahead / 0 behind). The supplied last-verified commit was therefore the exact branch head at session start.
- **Phase 62 report:** `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-62.md`; report commit `55018477c6652ac8dbdc79351b144a6f7372fd22`.
- **Master risk register:** added GAP-0112 P2 for Attendance and Leave audit writers passing nonexistent Prisma `audit_logs.meta`; register commit `80f8da8466ae3c2acfc7cf7f462896f2d34db62b`.
- **Module tracker:** recorded partial audit coverage only; no module dimension marked complete or runtime/test verified. Commit `651740eab9f921df9f253a59dd12f81754c472ca`.
- **Implementation progress tracker:** Phase 62 checkpoint added. Commit `a93c906807a4177c63f524cc9b977195854817af`.
- **Revalidated:** GAP-0110 (Razorpay invalid-signature events lose known Central tenant ID); GAP-0095 (three platform-admin role-name bypasses); GAP-0100 (subscription target-tenant authorization); GAP-0099 (unauthenticated branch-link target); GAP-0108 (audit list/count company scope); GAP-0109 (KYC employee company ownership); GAP-0111 (OTT user/tenant/company binding); GAP-0046 (employee parent references).
- **New GAP-0112 P2:** `attendance.service.js` bulk-mark and `leave.service.js` manual-accrual audit writers send `meta`, absent from current Prisma `audit_logs`; both writes are caught and lost. Attendance suppresses the error silently; Leave logs it.
- **Migration actor attribution:** `tenant_migration_jobs` stores `requested_by_email` only; no stable actor UUID. Central billing_events also lacks actor-principal fields. Stable actor namespace/retention requirements remain an owner-approved audit-contract decision; no schema change or new gap assigned for that design limitation.
- **Audit-writer inventory:** expanded across employee service, employee update requests, attendance, leave, automation/KYC duplicate route trees, generic legacy helper and audit-log readers. It is not yet certified repository-wide. The available GitHub code-search function searches the default branch, so branch-specific completeness still requires a full tree/source sweep.
- **Exact starting-head CI:** combined status returned no entries; associated PR workflow-runs lookup returned no runs. No tests executed in Phase 62. Do not claim CI/tests passed.
- No application code/tests changed or executed. No database, SQL/DDL, migration, backup/restore, deployment, payment/provider, credential or destructive customer-data operation. `main` untouched.
- **Next:** finish branch-specific exhaustive backend audit-writer inventory and reader/writer cross-reference; define actor attribution contract with owner before any schema design; continue remaining tenant/company target checks and expected-reference ledger; then reconcile full audit into task-level implementation roadmap and independently verify it. Implementation remains blocked until the source audit and roadmap are complete and independently verified.


## Latest continuation update — Phase 63 (2026-11-30)

- **Verified starting HEAD:** `21e63f04a83dc7d73623486765b7f7f93a2b19ef`; GitHub compare with the working branch returned identical before Phase 63 documentation work.
- **Phase 63 report:** `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-63.md`; report commit `d3f8d6e9d1a3f339ab48051cc319ac2679d47bad`.
- **Master risk register:** Phase 63 revalidation appended; commit `417a7d95401f006b35e03b9ecbf2af7dab790bc2`.
- **Module tracker:** mounted operational writer/Central event inventory recorded; commit `19bdadedd4f42e67bd04557580283f3951956ec7`.
- **Implementation progress tracker:** Phase 63 checkpoint recorded; commit `0800c8887445625097fe0574626e70b7a1230801`.
- Mounted operational writer inventory now explicitly includes employee service, employee update requests, attendance, leave, root automation/KYC, nested automation/KYC, and mounted audit-log reader. Legacy generic helper remains dormant in inspected caller context. Both KYC implementations are mounted via `automation/index.js` under separate route prefixes.
- Central billing_events has one application writer (`billingLogger.log`) and two observed call sites (Razorpay invalid-signature only). No successful billing lifecycle event producer was found in inspected branch source. Whether the stream is security-only or full lifecycle telemetry remains an owner-approved event-taxonomy decision; no new gap assigned.
- Central billing_events lacks actor principal fields; migration jobs persist requester email only; Central company-document review records reviewer UUID. Actor namespace/retention remains an owner decision.
- Revalidated GAP-0095, GAP-0100, GAP-0099, GAP-0108, GAP-0110 and GAP-0112. No new numbered gap.
- Phase 63 did not execute tests or CI. No application source/test code changed. No DB/SQL/DDL/migration/deployment/payment/provider/credential/destructive operation. `main` untouched.
- **Next Phase 64:** branch-tree-based exhaustive inventory of remaining direct audit/billing writes and worker/scheduler call sites; finish tenant/company authorization route matrix and reconcile remaining scalar references. Then consolidate the implementation roadmap and independently verify it. Application implementation remains blocked until audit and roadmap verification are complete.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 64 (2026-11-30)

This section supersedes any older next-action, branch-head, audit-phase or implementation-status statement above when it conflicts.

- **Working branch:** `architecture/postgres-tenant-isolation`.
- Latest continuation update: Phase 138 source review recorded GAP-0154 (P2), an unscoped KYC automation task cancellation update; see `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-138.md`.
- Canonical historical ID inventory is now 154 IDs (GAP-0001–GAP-0154); this is not a unique root-cause or unresolved-defect count. The Phase 137 153-ID structural-completeness note below is historical and superseded by this Phase 138 addendum. **Protected branch:** `main`; do not modify it.
- **Phase 64 starting HEAD:** `7cc91f07c03c83ad95741c12b6fefa4c02613b82` (verified identical to the branch before this phase).
- **Phase 64 report:** `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-64.md` — commit `b63c6be8ebaeab99f803edc577d2c0d3e2fa6fdb`.
- **Phase 64 risk register update:** commit `432d01abeb8c395254fa224486a260c952332028`.
- **Phase 64 module tracker update:** commit `8de864906ec94b1e04210a645aa3820341e69ca9`.
- **Phase 64 progress update:** commit `a6da76c90b87911dcf6ec9cc028fb3c59ed5429e`.
- This handoff update follows those commits; verify its resulting SHA and branch HEAD after the update.

### Phase 64 results
- Enumerated working-branch backend module/shared/script/middleware/test trees and traced the active Automation queue/KYC worker and Billing cron/service startup paths.
- **GAP-0061 P1** revalidated: KYC queue is process-local; startup does not reclaim persisted tasks; concurrency is per process.
- **GAP-0088 P1** strengthened: authenticated/company-scoped task list/detail responses include persisted KYC result payloads (UID/reference identifiers, name, DOB, contact fragments, address, photo and share code) without HR/creator-level authorization or sufficient output minimization.
- **GAP-0089 P1** revalidated: task cancellation updates by ID only, without company/actor predicate.
- **GAP-0076 P1** revalidated: standard server does not start the backup scheduler.
- Billing cron uses Central platform-admin RLS, manual renewal and duplicate invoice protection; it does not call `billingLogger`.
- Root and nested KYC routes use different DB URL fallback rules. If the queue receives no URL, it passes a null DB helper and the worker constructs a default PrismaClient. Trace the actual tenant resolver/deployment datasource before classifying a new risk; no cross-tenant incident is asserted.
- No new gap ID assigned. No app code/tests changed. No tests/CI or runtime requests executed. No DB, SQL/DDL, migrations, backup/restore, deployment, payments/provider calls, credentials or destructive operations.

### Next safe work
1. Trace `req.db` and tenant datasource resolution through tenant middleware/resolver for both KYC start routes; determine whether either fallback can bypass the approved tenant storage context.
2. Continue branch-specific direct Prisma/raw SQL write inventory for `audit_logs`, `billing_events`, `payment_webhook_events` and other event stores.
3. Complete the remaining tenant/company authorization route matrix and expected-reference ledger.
4. Consolidate the final implementation roadmap and independently verify every dependency, acceptance test and source claim.
5. Do not start application implementation until the complete source audit and roadmap are independently verified. Preserve all owner-approved decisions; do not modify `main`, run migrations, touch production DBs, deploy, or run live payments.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 65 (2026-11-30)

This section supersedes older next-action, branch-head, audit-phase or implementation-status statements above when they conflict.

- **Working branch:** architecture/postgres-tenant-isolation. **Protected branch:** main; do not modify it.
- **Phase 65 starting HEAD:** 35a86dc2febe1cf3f5c79f54db569e5388b8dd52 (verified identical to the branch before this phase).
- **Phase 65 report:** HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-65.md — commit a53e367a2cb398b77f267d563373f7b7ec51c253.
- **Phase 65 risk register update:** commit e235465ae339511ec45787ebf119cd88f9ce80b5.
- **Phase 65 module tracker update:** commit d1a286c2986855b77297fad820177234cc4b72e1.
- **Phase 65 progress update:** commit b7bbc578ef5bee46d85d82c0757120992f4b2f08.
- This handoff update follows those commits; verify its resulting SHA and branch HEAD after the update.

### Phase 65 results
- Added **GAP-0113 P1**: both mounted KYC start routes attempt to inspect undocumented Prisma req.db._datasources and fall back to global/default environment URLs. Tenant middleware has already resolved the correct storage URL but does not explicitly propagate it to the queue.
- The operational Prisma schema uses DEV_TENANT_DATABASE_URL as its datasource default. Root KYC falls back to that variable; nested KYC falls back to DATABASE_URL then DEV_TENANT_DATABASE_URL.
- Queue constructs a second PrismaClient from the selected URL; worker uses it for task input polling and status/result writes. Those task operations use task ID without company predicate.
- No runtime cross-tenant access was demonstrated. This is a source-confirmed wrong-datasource propagation defect with runtime effect/deployment environment still unverified.
- Existing GAP-0061, GAP-0088 and GAP-0089 remain separate and open.
- Prisma lockfile pins @prisma/client 6.19.3. Official Prisma v6 documentation supports datasource URL override through the PrismaClient constructor, not a public _datasources getter.
- No app source/tests changed. No tests/CI/runtime requests, database/SQL/DDL/migrations, backup/restore, deployment, payments/provider calls, credentials or destructive operations. main untouched.

### Next safe work
1. Continue branch-specific inventory of direct audit_logs, billing_events, payment_webhook_events and raw SQL writes.
2. Complete the tenant/company authorization route matrix and expected-reference ledger.
3. Review remaining migration/reference and central/operational datasource boundaries.
4. Consolidate the final implementation roadmap and independently verify dependencies, acceptance tests, source claims and sequencing.
5. Do not start application implementation until the complete source audit and roadmap are independently verified. Preserve owner-approved architecture; do not modify main or perform production operations.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 66 (2026-11-30)

This section supersedes older next-action, branch-head, audit-phase or implementation-status statements above when they conflict.

- **Working branch:** architecture/postgres-tenant-isolation. **Protected branch:** main; do not modify it.
- **Phase 66 starting HEAD:** dbfc32f73f6f5af3857ccdcf603a350c541b086c (verified identical to branch before this phase).
- **Phase 66 report:** HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-66.md — commit 87839df72cbf4b515d48c1b86619c80874527c77.
- **Phase 66 risk register update:** commit a7ea1e1d5717fb54c03021225768c5d1b71106b1.
- **Phase 66 module tracker update:** commit 12eed92f7dcb1edfaadfc9fb74fd5edc039ceef4.
- **Phase 66 progress update:** commit 2651c10ca82464e2bf288ad7960c41e4832626ea.
- This handoff update follows those commits; verify its resulting SHA and branch HEAD after the update.

### Phase 66 results
- Enumerated the exact working-branch repository tree: 526 blobs, recursive tree not truncated.
- Revalidated operational audit writer inventory: Employees, Employee Update Requests, Attendance, Leave, root Automation/KYC and nested KYC. Audit Logs and Dashboard paths are readers; legacy generic audit helper remains dormant in inspected caller context.
- GAP-0108 P1 and GAP-0112 P2 remain open.
- Central billing_events remains one writer (billingLogger) and two observed invalid-signature Razorpay call sites; GAP-0110 P2 remains open. Successful billing lifecycle taxonomy remains an owner decision.
- payment_webhook_events has one active writer path in payment.controller.handleWebhook. Inbox operations use withPlatformAdminRLS; settlement uses tenant-scoped transactions and conditional state transitions. No new functional defect assigned.
- Selected Central raw SQL writes in platform.service, plans.service and admin.routes use withPlatformAdminRLS; tenant registration seed writes use a separate tenant DB transaction.
- End-to-end webhook inbox/idempotency/concurrency/RLS tests were not found; include them in implementation acceptance tests. No tests executed.
- GAP-0113 P1 from Phase 65 remains open. No new numbered gap in Phase 66.
- No application source/test code changed; no tests/CI/runtime requests, DB/SQL/DDL/migrations, backup/restore, deployment, payments/provider calls, credentials or destructive operations. main untouched.

### Next safe work
1. Finish the tenant/company authorization route matrix against every mounted route and relevant data mutation.
2. Complete the expected-reference ledger and reconcile scalar IDs, operational-company references and Central tenant references.
3. Reconcile the remaining migration/schema/runtime datasource boundaries and unresolved owner decisions.
4. Consolidate the final implementation roadmap and independently verify dependencies, acceptance tests, source claims and sequencing.
5. Do not start application implementation until the complete source audit and roadmap are independently verified. Preserve owner-approved architecture; do not modify main or perform production operations.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 67 (2026-11-30)

This section supersedes older next-action, branch-head, audit-phase or implementation-status statements above when they conflict.

- **Working branch:** architecture/postgres-tenant-isolation. **Protected branch:** main; do not modify it.
- **Phase 67 starting HEAD:** d1566ac72eaee870392b79ee97df1cf8066b211f (verified identical to branch before this phase).
- **Phase 67 report:** HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-67.md — commit 7e1eed71492f881ef879c6211a03ca7c98c22717.
- **Phase 67 risk register update:** commit f084e79a4f17b4295f114b3af79349272713ddd5.
- **Phase 67 module tracker update:** commit 7c4929a4b47ce8c74d8e884fd39b7de908919e6e.
- **Phase 67 progress update:** commit 434eac3d5f3581ae7a2163d7d5b874f340627fd5.
- This handoff update follows those commits; verify its resulting SHA and branch HEAD after the update.

### Phase 67 results
- Enumerated the working-branch tree: 614 blobs, recursive tree not truncated. Reviewed server.js and all 27 discovered module route files.
- Standard server applies tenantMiddleware and tenantSessionMiddleware to /api/v1 before mounting routes. Tenant resolution is not user authentication or authorization.
- Recorded module-level auth, module/action permission, self-service and public route patterns. Sampled Leave, Performance and Settings service ownership controls.
- Revalidated GAP-0095, GAP-0099, GAP-0100, GAP-0108, GAP-0109, GAP-0111 and GAP-0113. No finding closed.
- GST routes have no route-level auth. Public access may be intentional; owner must confirm. GST save paths accept req.body.tenantId for optional gst_lookup_log attribution when ENABLE_GST_AUDIT_LOG=true. This is caller-controlled on unauthenticated routes; authenticated attribution must come from verified identity, and anonymous events should remain unattributed.
- No new numbered gap assigned pending GST public API contract decision.
- Route inventory is static; service ownership is sampled, not certified for all endpoints. No runtime two-company tests or tests/CI executed.
- No application source/test code changed. No DB/SQL/DDL/migrations, backups, deployments, provider calls, payments, credentials or destructive operations. main untouched.

### Next safe work
1. Finish actor/target ownership review for auth-only self-service and public routes (including Recruitment feedback, Training feedback, Expenses upload, Compliance declaration, Auth recovery/OTT, GST and platform public endpoints).
2. Complete the expected-reference ledger for scalar IDs, cross-company relationships, operational-company references and Central tenant references.
3. Reconcile remaining migration/schema/runtime datasource boundaries and unresolved owner decisions.
4. Consolidate the final implementation roadmap and independently verify every source claim, dependency, acceptance test and sequence.
5. Do not start application implementation until the complete source audit and roadmap are independently verified. Preserve owner-approved architecture; do not modify main or perform production operations.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 68 (2026-11-30)

This section supersedes older branch-head, audit-phase, next-action or implementation-status statements above when they conflict.

- **Working branch:** architecture/postgres-tenant-isolation. **Protected branch:** main; do not modify it.
- **Phase 68 starting HEAD:** a48983668002bbaab1aa58801bb485eab87a9870 (verified identical to branch before this phase).
- **Phase 68 report:** HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-68.md — commit 001db589b88cfff65fef6d23d923de7a3213dc50.
- **Phase 68 risk register update:** commit 53bb59b6ed35f301cdf615fc30d4af4c0a4d1116.
- **Phase 68 module tracker update:** commit e809c84f98cf0531cf95bdc7db11f365e5e9c700.
- **Phase 68 progress update:** commit b57e1a28bc4102a32d60068a3adb7064f33bae0b.
- This handoff update follows those commits; verify its resulting SHA and branch HEAD after the update.

### Phase 68 results
- Recursive working-branch tree at start: 528 blobs, not truncated. Parsed operational Prisma schema (83 models) and Central Prisma schema (17 models); compared Central SQL baseline and selected additive migrations.
- Added an initial expected-reference ledger, separating operational companies.id from Central tenants.id, employee IDs, actor IDs, cross-database references, polymorphic IDs and opaque JSON/string ID lists.
- Central central_user_index.company_id and Central backup_config.company_id / tenant_db_config.company_id point to tenants.id, not operational companies.id, despite their column names.
- Numerous operational scalar references lack Prisma relation declarations. This does not automatically make every field a defect: active writer/reader, actual DDL, dormant/schema-only status and approved product scope must be reconciled.
- Single-column FK/Prisma relations do not enforce same-company equality. GAP-0046, GAP-0084, GAP-0105 and other related findings remain open.
- Central KYC baseline global Aadhaar uniqueness is migration-dependent: 20261125_central_kyc_tenant_isolation.sql replaces it with (tenant_id, aadhaar_hash), matching central.prisma. Baseline alone is not final schema.
- Central payment_orders has SQL FKs for tenant_id and invoice_id although Prisma declares scalar fields without relation properties; service must still ensure invoice and order tenant equality.
- GAP-0102 remains Open; no new gap assigned and no existing risk closed. This is an initial classification, not a certified migration-ready manifest.
- No tests, CI, Prisma validation, database catalog query or tenant inventory run. No application/schema/SQL/migration changes. main untouched.

### Next safe work
1. Reconcile each scalar reference against active source writers/readers and actual DDL; classify as enforced FK, app-validated logical relation, cross-database reference, global/system identifier, opaque ID collection, dormant/schema-only, or owner-decision required.
2. Compare all checked-in SQL schema/migration scripts with both Prisma schemas and identify the authoritative ordered provisioning baseline/upgrade sequence.
3. Reconcile Central and tenant datasource lifecycle, storage modes, provisioning/migration state, generated clients and worker/background connections.
4. Complete the migration-ready expected-reference manifest with explicit exemptions and acceptance tests; keep inventory copy disabled until all ownership paths are verified.
5. Consolidate and independently verify the final implementation roadmap. Do not start application implementation until the complete source audit and roadmap are independently verified. Preserve owner-approved architecture; do not modify main or perform production operations.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 69 (2026-11-30)

This section supersedes older branch-head, audit-phase, next-action or implementation-status statements above when they conflict.

- **Working branch:** architecture/postgres-tenant-isolation. **Protected branch:** main; do not modify it.
- **Phase 69 starting HEAD:** ccd6d839ca32d0ab9b0d5986dfd928e3b7d80766 (verified identical to branch before this phase).
- **Phase 69 report:** HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-69.md — commit dbd9362583c20632e58e7875686092fddf6f5436.
- **Phase 69 risk register update:** commit d61f45d1e726cc876282dd59fe38faf2d2e96eae.
- **Phase 69 module tracker update:** commit 3b4e397f2df8b023aa7a43bdbaa8ce8134db6593.
- **Phase 69 progress update:** commit 538aad4934a2814d10fdfc96ac8e5a66bcbf89d0.
- This handoff update follows those commits; verify its resulting SHA and branch HEAD after the update.

### Phase 69 results
- Targeted active scalar-reference traces covered Assets, Expenses, Payroll, Recruitment, Training, Employees, Attendance and Leave.
- **GAP-0114 P2 added:** six mounted Recruitment interview/offer controller actions omit request-scoped Prisma db when calling service functions whose first argument is db. Affected actions: get interview, update interview, cancel interview, submit feedback, accept offer and decline offer. This is a source/signature mismatch; runtime was not executed.
- Required remediation includes correct db wiring and operational company/object ownership predicates. A parameter-only fix could expose cross-company by-ID paths. No exploit is claimed.
- GAP-0024 P1 feedback authorization/assigned-interviewer/company ownership remains a separate open concern.
- Revalidated GAP-0027, GAP-0028, GAP-0046, GAP-0083, GAP-0084, GAP-0094, GAP-0102, GAP-0105, GAP-0106 and GAP-0107; all remain open. No existing gap closed.
- Positive controls observed in selected paths: asset allocation validates employee company; training nomination/attendance/feedback validates training and employee company; leave validates employee and leave type company; payroll selects company employees and filters attendance by employee company.
- No tests, CI or runtime DB checks. No app source/test/schema/SQL changes. main untouched.

### Next safe work
1. Continue scalar-reference writer/reader reconciliation for active routes and workflows, especially Recruitment requisition organization references and payroll/expense/asset actor/target relationships.
2. Compare all checked-in SQL DDL and standalone migration scripts against both Prisma schemas; establish the authoritative ordered provisioning sequence and drift-control policy.
3. Reconcile Central and operational datasource lifecycle, storage modes, provisioning/migration state, generated clients, queues and background workers.
4. Complete the migration-ready expected-reference manifest with explicit owner-approved exemptions and acceptance tests; keep inventory copy disabled until every ownership path is verified.
5. Consolidate and independently verify the final implementation roadmap. Do not start application implementation until the complete source audit and roadmap are independently verified. Preserve owner-approved architecture; do not modify main or perform production operations.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 70 (2026-11-30)

This section supersedes older branch-head, audit-phase, next-action or implementation-status statements above when they conflict.

- **Working branch:** `architecture/postgres-tenant-isolation`. **Protected branch:** `main`; do not modify it.
- **Phase 70 starting HEAD:** `8704209140a2253e4047b2a6138388b0557dbbfd` (verified identical to branch before this phase).
- **Phase 70 report:** `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-70.md` — commit `fe3545bc31d31c862849c6c28be976042f31ccd1`.
- **Phase 70 risk register:** `HRMS_Blueprint/37_MASTER_GAP_AND_RISK_REGISTER.md` — final update commit `7738b490933c32b1d53dfa056383e717272b14ff`.
- **Phase 70 module tracker:** `HRMS_Blueprint/36_MASTER_MODULE_COMPLETION_TRACKER.md` — commit `d7c805864693783eb36fd5b1ab5c5b7899ff135d`.
- **Phase 70 progress tracker:** `HRMS_Blueprint/28_IMPLEMENTATION_PROGRESS.md` — commit `6e543eee44a75b2bbc52999ca93b10d4043a64d2`.
- This handoff update follows those commits; verify its resulting SHA and branch HEAD after the update.

### Phase 70 results
- Enumerated the exact working-branch tree: 617 entries, recursive tree not truncated.
- Compared 17 Central Prisma models against 17 Central bootstrap SQL table declarations. Static field-name comparison found no missing model columns. The Central RLS completion artifact enables RLS on all 17 Central tables. This does not prove live catalog state, SQL type/constraint equivalence or deployed DB role safety.
- **GAP-0115 P1 added:** malformed PL/pgSQL dollar-quote delimiter in `backend/db-migrations/20261125_tenant_migration_jobs.sql` line 40 and `backend/prisma/central_schema.sql` line 618. Both immutable audit trigger functions use `AS $` / `$;` rather than a valid matching delimiter. The dedicated migration transaction cannot complete; the fresh-install bootstrap fails at this function definition. Neither script was executed.
- **GAP-0003 P0 revalidated:** operational Prisma targets PostgreSQL, but the only checked-in tenant migration history remains locked to `mssql` and contains SQL Server syntax. No canonical PostgreSQL operational baseline/upgrade chain exists. The package `migrate` script still invokes `prisma migrate dev`; do not run it until the history and guarded workflow are replaced.
- Central KYC global Aadhaar uniqueness in the bootstrap is replaced by tenant-scoped uniqueness in `20261125_central_kyc_tenant_isolation.sql`, matching current `central.prisma`. Fresh installs require the post-baseline migration; legacy null-tenant rows must not be assigned by guessing.
- Central platform upgrade, KYC isolation, employee link, migration-job table, provisioning lease and RLS completion are separate artifacts with dependencies. A single authoritative versioned migration manifest and schema-drift gate remain required.
- No new operational Prisma/DDL field-name mismatch established in this phase. No existing risk closed.
- No tests, Prisma validate/generate, SQL execution, database catalog query, migrations, backup/restore, deployment, provider calls, payments, credential changes or destructive operations. No application/schema/SQL/migration changes. `main` untouched.

### Next safe work — Phase 71
1. Reconcile Central and operational datasource lifecycle end-to-end: Prisma client factories, request middleware, authentication lookups, platform-admin tenant access, background workers, queues, cron/scheduler and any direct PrismaClient construction.
2. Verify every worker receives the already-resolved tenant datasource explicitly; no undocumented Prisma internals or global/default fallback. Revalidate GAP-0113.
3. Continue active scalar-reference writer/reader review, especially Recruitment requisition organization references and payroll/expense/asset actor/target relationships; complete expected-reference ledger and owner-approved exemptions.
4. Consolidate a canonical Central migration manifest (dependencies, targets, status, checksums, postconditions) and the operational PostgreSQL baseline plan. Keep inventory copy disabled until all ownership paths and backup/restore acceptance are verified.
5. Independently verify the final implementation roadmap, source claims, dependencies and acceptance tests. Do not start application implementation until the complete source audit and roadmap are independently verified.
6. Preserve owner-approved architecture; do not modify `main`, run migrations, touch production databases, deploy, run live payments or perform destructive operations.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 71 (2026-11-30)

This section supersedes older branch-head, audit-phase, next-action or implementation-status statements above when they conflict.

- **Working branch:** `architecture/postgres-tenant-isolation`. **Protected branch:** `main`; do not modify it.
- **Phase 71 starting HEAD:** `6f0c3984a2e02afbb4630923a454a44fb176f508` (verified identical to branch before this phase).
- **Phase 71 report:** `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-71.md` — commit `47e6142ac2487d693a9f50fb736daea1045da91e`.
- **Phase 71 risk register:** `HRMS_Blueprint/37_MASTER_GAP_AND_RISK_REGISTER.md` — final update commit `b509cca262e8492bd0f2512ea5162ae41d0e3916`.
- **Phase 71 module tracker:** `HRMS_Blueprint/36_MASTER_MODULE_COMPLETION_TRACKER.md` — commit `539cd84c04ee4f1cb84a811ed99184eb6a85c4ac`.
- **Phase 71 progress tracker:** `HRMS_Blueprint/28_IMPLEMENTATION_PROGRESS.md` — commit `93508283dbadfa8479acbc63de10e711c61d854c`.
- This handoff update follows those commits; verify its resulting SHA and branch HEAD after the update.

### Phase 71 results
- Revalidated **GAP-0113 P1**: middleware resolves tenant storage but does not expose a supported explicit datasource descriptor; both KYC start routes inspect private Prisma `_datasources` and fall back to environment URLs. Queue creates a second Prisma client; worker defaults to `new PrismaClient()` when no db handle is provided. No runtime cross-tenant access demonstrated.
- **GAP-0116 P2 added:** tenant middleware caches one PrismaClient per unique full URL indefinitely, with no upper bound, eviction, active-use tracking, disconnect-all export or shutdown cleanup. Dedicated-schema and customer-managed DB URLs are tenant-specific. Three separate Central Prisma singleton factories target the same Central URL. Runtime exhaustion is not demonstrated.
- Auth and platform-admin temporary tenant clients generally disconnect in inspected paths; standardize cleanup through finally-based helpers and test exception paths.
- `tenantSessionMiddleware` is intentionally a no-op because operational isolation uses tenant DB/schema routing and Central RLS uses transaction-scoped helpers. No defect assigned for this design.
- GAP-0061 process-local queue, GAP-0005 provisioning recovery, GAP-0088 sensitive KYC result authorization and GAP-0089 task cancellation scoping remain open.
- No tests, Prisma validation, runtime requests, DB probes, SQL/DDL/migrations, backup/restore, deployment, payments/provider calls, credentials or destructive operations. No app source/test/schema/SQL changes. `main` untouched.

### Next safe work — Phase 72
1. Continue active scalar-reference writer/reader reconciliation for the remaining modules and routes; focus on actor/target ownership, recruitment requisition department/designation/branch, payroll bonus/run/employee binding, expense claim/item ownership, asset branch/allocation ownership and attendance shift/employee links.
2. Complete the expected-reference manifest with each field classified as enforced FK, app-validated same-company relation, cross-database link, global/system identifier, opaque ID collection, dormant/schema-only or owner-decision required.
3. Add migration-copy blockers and acceptance tests for every unvalidated logical reference. Keep `copyAllowed: false` until all relationships are verified or explicitly owner-exempted.
4. Consolidate a single Central Prisma factory and a bounded tenant-client lifecycle into the implementation roadmap; do not implement until the source audit and roadmap are independently verified.
5. Independently verify the final implementation roadmap, dependency order and acceptance tests. Preserve owner-approved architecture; do not modify `main`, run migrations, touch production DBs, deploy, run live payments or perform destructive operations.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 72 (2026-11-30)

This section supersedes older branch-head, audit-phase, next-action or implementation-status statements above when they conflict.

- **Working branch:** `architecture/postgres-tenant-isolation`. **Protected branch:** `main`; do not modify it.
- **Phase 72 starting HEAD:** `5ffe05dcb3d0cddb23b3682d7fc6ec8bd7a4f6ae` (verified identical to branch before this phase).
- **Phase 72 report:** `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-72.md` — commit `09dc4b336e78abdb1ce6fd9f7f9cec5d02d7f505`.
- **Phase 72 risk register:** `HRMS_Blueprint/37_MASTER_GAP_AND_RISK_REGISTER.md` — final update commit `d0855bd3037ce607c3232a7d837f7b77f453a6a0`.
- **Phase 72 module tracker:** `HRMS_Blueprint/36_MASTER_MODULE_COMPLETION_TRACKER.md` — commit `1210992a467c5cf5b37fedf1f7ed02ba495d0cbc`.
- **Phase 72 progress tracker:** `HRMS_Blueprint/28_IMPLEMENTATION_PROGRESS.md` — commit `46c211817e712e0847ee9979f934f6992e07abe2`.
- This handoff update follows those commits; verify its resulting SHA and branch HEAD after the update.

### Phase 72 results
- **GAP-0117 P1 added:** mounted Employee extended routes for address, education, family and previous employment accept request-path employee IDs but do not bind the parent employee to authenticated companyId. Controller passes req.params.id directly; service queries and writes child rows by employee_id only. In shared operational public schema, a caller with Employees permission and knowledge of a foreign employee UUID may read or mutate nested HR data. Family rows include sensitive personal/family/nominee details. No runtime exploit was executed.
- Affected operations: address list/upsert/copy-local; education list/create/update/delete/bulk; family list/create/update/delete/bulk/nominee-check; previous-employment list/create/update/delete/bulk.
- GAP-0009 P1 full object-ownership audit and GAP-0046 P1 same-company relational integrity remain separate and open.
- Compliance `updateUAN` uses employee ID + company ID (positive control). Payroll-dependent payslip reads remain an integrity test under GAP-0046/GAP-0102.
- Notifications feed controller was not found mounted in standard server route tree; active event-notifier service derives recipients from company-scoped lookups. Employee exit/FnF service has no active mounted caller established; retain as dormant/schema-only pending caller evidence.
- No existing risk closed. No tests/runtime/DB/SQL/migration/deployment operations. No app source/test/schema/SQL changes. `main` untouched.

### Next safe work — Phase 73
1. Continue active scalar-reference writer/reader reconciliation for Payroll and Expenses, then Recruitment requisition organization references, Training, Assets and Attendance. Verify both route/controller and service; do not infer safety from a Prisma relation alone.
2. Complete the expected-reference manifest with explicit active writer/reader evidence, company/tenant domain, DB constraint, app ownership predicate, dormant status and migration-copy blocker for each logical reference.
3. For each dependent row, verify parent and child company equality in read, create, update, delete, bulk and background paths. Keep `copyAllowed: false` until all paths are verified or explicitly owner-exempted.
4. Consolidate the implementation roadmap with GAP-0115 SQL correction, GAP-0116 bounded Prisma client lifecycle, GAP-0113 explicit worker datasource propagation and GAP-0117 nested employee ownership tests. Do not implement before independent audit/roadmap verification.
5. Preserve owner-approved architecture; do not modify `main`, run migrations, touch production DBs, deploy, run live payments or perform destructive operations.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 73 (2026-11-30)

This section supersedes older branch-head, audit-phase, next-action or implementation-status statements above when they conflict.

- **Working branch:** `architecture/postgres-tenant-isolation`. **Protected branch:** `main`; do not modify it.
- **Phase 73 starting HEAD:** `697adcd3144b7a55276857ba7f15f05cdef973ef` (verified identical to branch before this phase).
- **Phase 73 report:** `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-73.md` — commit `1e4b8a00926cbd6d91490afdfd5b318ca7d73f73`.
- **Phase 73 risk register:** `HRMS_Blueprint/37_MASTER_GAP_AND_RISK_REGISTER.md` — commit `314bb8bad0b71a0175bb60ae53bd06ab86fe3e1d`.
- **Phase 73 module tracker:** `HRMS_Blueprint/36_MASTER_MODULE_COMPLETION_TRACKER.md` — commit `0b7475b4f6143cdc84c4dea00ee89234d72be8a2`.
- **Phase 73 progress tracker:** `HRMS_Blueprint/28_IMPLEMENTATION_PROGRESS.md` — commit `cafa30a06fd92837700c9c4ea7349457201a8bf9`.
- This handoff update follows those commits; verify its resulting SHA and branch HEAD after the update.

### Phase 73 results
- No new gap ID assigned.
- GAP-0046 P1 revalidated: expense claim creation writes the authenticated token employeeId without companyId validation; payroll employee salary assignment validates employee company but not supplied salary_structure_id company ownership.
- GAP-0083 P1 revalidated: expense approval verifies parent claim company but updates caller-supplied item IDs by ID alone without proving item.claim_id matches the approved claim; multi-write approval remains non-transactional.
- GAP-0028 P1 revalidated: Expenses upload uses unbounded Multer memory storage, no file filter and no ClamAV scan. Mounted upload route has auth/module middleware but no explicit Expenses permission guard; expected permission policy requires owner confirmation.
- GAP-0102 P2 revalidated for payroll bonus/run/employee, payslip/run/employee and salary/employee/structure same-company relationships.
- GAP-0106 P1 and GAP-0107 P2 remain open: payroll multi-write transaction and consumed encashment-to-payslip linkage.
- Positive controls: payroll run/bonus/employee checks, salary structure CRUD company checks and expense parent claim company checks.
- No existing risk closed. No tests/runtime/DB/SQL/migration/deployment operations. No application source/test/schema/SQL changes. `main` untouched.

### Next safe work — Phase 74
1. Reconcile Recruitment requisition department/designation/branch references and all job/candidate/interview/offer dependent reads/writes; revalidate GAP-0024, GAP-0102 and GAP-0114.
2. Reconcile Training trainer/target-department and nomination/attendance/feedback/certificate references; revalidate GAP-0026 and GAP-0105.
3. Reconcile Assets branch/allocation/return and Attendance shift/employee references; revalidate GAP-0027, GAP-0084 and GAP-0094.
4. Update the expected-reference manifest with active writers/readers, DB constraints, same-company app predicates, dormant status and explicit copy blockers. Keep `copyAllowed: false`.
5. Independently verify the final implementation roadmap, migration manifest and acceptance tests. Do not start application implementation until the full audit and roadmap are independently verified. Preserve owner-approved architecture; do not modify `main`, run migrations, touch production DBs, deploy, run live payments or perform destructive operations.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 74 (2026-11-30)

This section supersedes older branch-head, audit-phase, next-action or implementation-status statements above when they conflict.

- **Working branch:** `architecture/postgres-tenant-isolation`. **Protected branch:** `main`; do not modify it.
- **Phase 74 starting HEAD:** `f2a4c1f45a2cc7943737103a4c4e8ba34ddcdd6e` (verified identical to branch before this phase).
- **Phase 74 report:** `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-74.md` — commit `69fa9282fee16a6d86035f5eee1aa5e7cf8acc92`.
- **Phase 74 risk register:** `HRMS_Blueprint/37_MASTER_GAP_AND_RISK_REGISTER.md` — commit `e47f949c3b1dea8cc846e8c4ba6ffc0c567886ce`.
- **Phase 74 module tracker:** `HRMS_Blueprint/36_MASTER_MODULE_COMPLETION_TRACKER.md` — commit `8107564af7dc9f1f206ec0fed16ea45df983f43a`.
- **Phase 74 progress tracker:** `HRMS_Blueprint/28_IMPLEMENTATION_PROGRESS.md` — commit `29edb85c9474568a5cdfd81225cd07ab841385e0`.
- This handoff update follows those commits; verify its resulting SHA and branch HEAD after the update.

### Phase 74 results
- No new gap ID assigned.
- GAP-0102 P2: Recruitment requisition create/update copies department_id, designation_id and branch_id without same-company validation; candidate conversion copies requisition department/designation into employee.
- GAP-0114 P1: six Recruitment interview/offer controller methods still omit req.db for service methods requiring db first. After argument wiring, interview detail/update/cancel/feedback and offer accept/decline still need company/object ownership scope.
- GAP-0024 P1: feedback must prove interview company and assigned-interviewer authorization.
- GAP-0105 P2: Training create does not validate trainer_employee_id and target_dept_id; selected nomination/attendance/feedback paths validate employee company.
- GAP-0084 P2: Asset create does not validate branch_id against active same-company branch.
- GAP-0027 P1: Asset return scopes asset but does not independently verify active allocation employee company.
- GAP-0094 P1: Attendance check-in/check-out shift assignment lookup does not assert shift.company_id.
- GAP-0112 P2: Attendance bulkMark still writes nonexistent audit_logs.meta and swallows the error.
- Positive controls: Recruitment postJob/candidate creation, Training selected employee paths, Asset allocate, Attendance regularization company join.
- No existing finding closed. No tests/runtime/DB/SQL/migration/deployment operations. No application source/test/schema/SQL changes. `main` untouched.

### Next safe work — Phase 75
1. Review remaining active scalar-reference paths and schema-only candidates: TDS declarations, employee update requests, notifications event recipients, onboarding drafts, survey/compliance candidates, actor IDs and polymorphic audit references.
2. Consolidate a draft expected-reference manifest across operational and Central domains, with columns for model.field, identity domain, physical FK, Prisma relation, active writer/reader, company/tenant predicate, owner decision, status and migration-copy blocker.
3. Reconcile every active reference against DDL and migration order; classify dormant references separately and do not invent product semantics.
4. Independently verify the final migration-ready roadmap, acceptance suite, connection lifecycle and SQL fixes. Keep `copyAllowed: false` and implementation blocked until audit and roadmap are independently verified.
5. Preserve owner-approved architecture; do not modify `main`, run migrations, touch production DBs, deploy, run live payments or perform destructive operations.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 75 (2026-11-30)

This section supersedes older branch-head, audit-phase, next-action or implementation-status statements above when they conflict.

- **Working branch:** `architecture/postgres-tenant-isolation`. **Protected branch:** `main`; do not modify it.
- **Phase 75 starting HEAD:** `106bf3924bd3e72f60e359982c21af1a3e3c1d4c` (verified identical to branch before this phase).
- **Phase 75 report:** `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-75.md` — commit `f4abab2435fbf0e6d06cfd9c2d04c22746829f9d`.
- **Phase 75 risk register:** `HRMS_Blueprint/37_MASTER_GAP_AND_RISK_REGISTER.md` — final update commit `d307069aaab7c443b50e340af0e3410bd4e5fd03`.
- **Phase 75 module tracker:** `HRMS_Blueprint/36_MASTER_MODULE_COMPLETION_TRACKER.md` — commit `b397113870023607ffec6c662f6c0788e868f5c7`.
- **Phase 75 progress tracker:** `HRMS_Blueprint/28_IMPLEMENTATION_PROGRESS.md` — commit `cb878eec3856a0d792ba872f936b4bc1e7df6e82`.
- This handoff update follows those commits; verify its resulting SHA and branch HEAD after the update.

### Phase 75 results
- **GAP-0118 P2 added:** mounted onboarding draft save-step accepts optional request-body employeeId. Service scopes the draft by company but writes employee_onboarding_draft.employee_id without validating the employee's company. Prisma has only a single-column employee FK. This creates a cross-company draft-to-employee link and migration-copy integrity risk; no direct employee disclosure is asserted.
- GAP-0046 P1 / GAP-0102 P2 revalidated: onboarding draft employee_id is an active same-company reference; TDS self-service relies on JWT employeeId and users.employee_id/company_id integrity, while TDS service itself does not re-check employee company.
- Employee update-request submit/approval paths positively validate employee id + company_id and scope audit logs by company.
- Active event-notifier recipients are company-filtered; WebSocket delivery checks Central tenant + operational company. Legacy in-app feed, compliance-file and survey references remain unmounted/dormant pending caller evidence.
- No existing finding closed. No tests/runtime/DB/SQL/migration/deployment operations. No application source/test/schema/SQL changes. `main` untouched.

### Next safe work — Phase 76
1. Assemble the draft expected-reference manifest from Phase 68 ledger plus Phases 69–75 deltas. Preserve Central tenant UUID vs operational company UUID as distinct domains.
2. Include for each field: model.field, type/domain, physical FK, Prisma relation, active writers/readers, same-company predicate, background worker, dormant status, owner decision and migration-copy blocker.
3. Cross-check all gap IDs and source claims against the risk register; ensure no duplicate, stale or incorrectly closed findings.
4. Review migration inventory SQL and expected-reference coverage against the complete operational/Central schemas. Keep `copyAllowed: false` until every active relation is validated or explicitly owner-exempted.
5. Independently verify the final implementation roadmap and acceptance suite. Do not start application implementation until the full source audit and roadmap are independently verified. Preserve owner-approved architecture; do not modify `main`, run migrations, touch production DBs, deploy, run live payments or perform destructive operations.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 76 (2026-11-30)

This section supersedes older branch-head, audit-phase, next-action or implementation-status statements above when they conflict.

- **Working branch:** `architecture/postgres-tenant-isolation`. **Protected branch:** `main`; do not modify it.
- **Phase 76 starting HEAD:** `98bfa54ab832be7ec607b388504f6bbfbfdfa3bd` (verified identical to branch before this phase).
- **Phase 76 report:** `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-76.md` — commit `10a18a6cec87ff936d3f5bc7b0775b683327268f`.
- **Expected-reference manifest draft:** `HRMS_Blueprint/38_EXPECTED_REFERENCE_MANIFEST_DRAFT.md` — commit `1a9ec5a2eab66280c931598f9050c7f9bcf0d870`.
- **Phase 68 erratum:** `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-68.md` — commit `d2d67b6c1f3c0224f2bc312c53c69e6b77ff5e7f`.
- **Phase 76 risk register:** `HRMS_Blueprint/37_MASTER_GAP_AND_RISK_REGISTER.md` — commit `7fb392df56d518054197c109e55245d980cc206f`.
- **Phase 76 module tracker:** `HRMS_Blueprint/36_MASTER_MODULE_COMPLETION_TRACKER.md` — commit `e943ec6d81195d335344791bac744693946de6ee`.
- **Phase 76 progress tracker:** `HRMS_Blueprint/28_IMPLEMENTATION_PROGRESS.md` — commit `6fd187c3363d41962b3e0472228ecf15eb618835`.
- This handoff update follows those commits; verify its resulting SHA and branch HEAD after the update.

### Phase 76 results
- Consolidated the Phase 68 expected-reference ledger with Phases 72–75 active writer/reader evidence into `38_EXPECTED_REFERENCE_MANIFEST_DRAFT.md`. It is a draft, not a copy allowlist.
- Corrected Phase 68 model count: operational Prisma has 82 model declarations, not 83. The earlier count included the scalar field `assets.model`. Central Prisma has 17 declarations. Phase 68 report has an appended erratum.
- Inventory remains read-only and returns `inventoryOnly=true`, `copyAllowed=false`. It classifies direct company_id roots and dependent validated FK paths, but does not consume the manifest and cannot prove scalar/no-FK, JSON, polymorphic, cross-database or every same-company equality reference.
- The PostgreSQL integration test is conditional on `TENANT_MIGRATION_TEST_DATABASE_URL`; no tests or CI were run.
- No new gap ID assigned. GAP-0102 remains open; GAP-0115–GAP-0118 remain open. No existing risk closed.
- No tests/runtime/DB/SQL/migration/deployment operations. No app source/test/schema/SQL changes. `main` untouched.

### Next safe work — Phase 77
1. Independently reconcile every open GAP ID in the master risk register against its originating phase report, current source path/line, severity, status and acceptance criteria. Identify stale, duplicate, missing or contradictory evidence.
2. Reconcile the draft manifest row-by-row with all 82 operational and 17 Central model declarations, the SQL baseline and every additive migration. Separate direct company roots, FK-dependent rows, same-company logical refs, cross-database refs, global/system data, actor IDs, opaque collections and dormant models.
3. Verify each manifest row against active writers/readers and background workers; mark any unresolved path as a migration blocker.
4. Verify migration inventory code/test coverage against the manifest. Keep `copyAllowed=false`; do not implement copy.
5. Build the final roadmap with dependency order, code areas, acceptance tests, rollback/recovery, release gates and owner decisions. Independently review it before application implementation.
6. Preserve owner-approved architecture; do not modify `main`, run migrations, touch production DBs, deploy, run live payments or perform destructive operations.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 77 (2026-11-30)

This section supersedes older branch-head, audit-phase, next-action or implementation-status statements above when they conflict.

- **Working branch:** `architecture/postgres-tenant-isolation`. **Protected branch:** `main`; do not modify it.
- **Phase 77 starting HEAD:** `f8ad7589623040f4e6a53f1aaa0cf2d0be6ffe28` (verified identical to branch before this phase).
- **Phase 77 report:** `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-77.md` — commit `741ded5be14cca5edb263430f3e3e1de7666877a`.
- **Risk register duplicate/status correction:** `HRMS_Blueprint/37_MASTER_GAP_AND_RISK_REGISTER.md` — commit `11b4d08c0d50ddd1aa47c9be22917687f2a8697e`.
- **Phase 72–75 errata:** supplemental source reports now cross-reference canonical gap IDs; the expected-reference manifest was updated to canonical references.
- This handoff update follows those commits; verify its resulting SHA and branch HEAD after the update.

### Phase 77 results
- Risk register contains 118 unique historical IDs (GAP-0001 through GAP-0118), but its initial structured table has only 40 rows; later findings are largely in narrative appendices. A complete normalized status/evidence matrix remains necessary.
- **GAP-0117 is Superseded as a duplicate of canonical GAP-0082** (Employee nested-resource ownership). Phase 72 report is supplemental evidence, not a separate remediation item.
- **GAP-0041 is Superseded as a duplicate of canonical GAP-0003** (PostgreSQL operational migration baseline).
- Consolidations reaffirmed: GAP-0053→GAP-0035, GAP-0054→GAP-0034, GAP-0059→GAP-0032; GAP-0052 expands GAP-0006; GAP-0030 superseded/not a defect; GAP-0033 superseded at source level.
- Cross-references corrected: GAP-0081 salary-structure writer; GAP-0086 payroll report/Compliance payslip reader; GAP-0104 Recruitment requisition writer; GAP-0093 communication/survey feature wiring; GAP-0085 dormant announcement-read helper.
- No canonical open finding closed. No tests/runtime/DB/SQL/migration/deployment operations. No app source/test/schema/SQL changes. `main` untouched.

### Next safe work — Phase 78
1. Normalize all active canonical findings into a 118-ID status/disposition matrix, preserving duplicate/superseded links and separating Fixed — Awaiting Verification from Verified Closed.
2. For each active P0/P1 and migration blocker, fetch current source and test evidence, verify the recorded source path still exists, and identify any stale findings or changed root causes.
3. Complete remaining status reconciliation for inherited GAP-0001–GAP-0014 and findings GAP-0041–GAP-0118; owner decisions remain explicit, not inferred.
4. Reconcile the normalized gap matrix against the expected-reference manifest and the final implementation roadmap. No duplicate tasks, no silent closures.
5. Keep `copyAllowed: false`; do not modify `main`, run migrations, touch production DBs, deploy, run live payments or perform destructive operations. Application implementation remains blocked pending independent roadmap verification.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 78 (2026-11-30)

This section supersedes older branch-head, audit-phase, next-action or implementation-status statements above when they conflict.

- **Working branch:** `architecture/postgres-tenant-isolation`. **Protected branch:** `main`; do not modify it.
- **Phase 78 starting HEAD:** `fbf347f69d8702cef44401492c85fc961f13d8f7`. At start, branch comparison showed 1,531 commits ahead of main and 0 behind.
- **Phase 78 report:** `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-78.md` — commit `00e589c43da13f670eec812abeb01d47dbbbe27d`.
- **Phase 78 risk register:** `HRMS_Blueprint/37_MASTER_GAP_AND_RISK_REGISTER.md` — commit `4d1eed744786872c920c0cee5acee21349354b49`.
- **Phase 78 module tracker:** update commit `b13c1a684dcc13b12e373b228f477eae4374b489`.
- **Phase 78 progress tracker:** update commit `421ce9ca4eeb83523cd0980f780669933e9dc653`.
- **Phase 78 handoff:** this file is updated in the current documentation increment; its final commit is recorded by the resulting branch HEAD.
- Phase 77 duplicate dispositions are canonical in the risk register/manifest: GAP-0117 → GAP-0082; GAP-0041 → GAP-0003. Do not create duplicate remediation tasks.
- **GAP-0119 P2 added:** migration inventory counts nullable FK rows as both orphan and nullable. The existing integration fixture explicitly expects both counts for the same NULL attendance.employee_id row. Correct classification is still pending; no source/test change was made.
- **Continuity correction:** Phase 77 checkpoint entries and its dedicated report are present in the risk register, manifest, module tracker, progress tracker and earlier handoff sections. The report was retrieved from its recorded creation commit after an earlier lookup returned 404; this was a transient retrieval failure, not a missing artifact.
- **Safety:** `copyAllowed=false`; no tests or runtime, SQL parser, DB/catalog access, migrations, backup/restore, deployment, payment/provider calls, credentials or destructive operations. No application source/test/schema/SQL changes. `main` untouched.

### Next safe work — Phase 79

1. Complete independent row-by-row expected-reference reconciliation against all 82 operational and 17 Central Prisma model declarations, physical SQL DDL and ordered additive migrations.
2. For every reference record exact physical FK columns/actions/validation, Prisma relation, identity domain, active route/controller/service/worker writer and reader, same-company/tenant predicate, lifecycle status, owner decision, migration blocker and positive/negative acceptance test.
3. Reconcile every canonical open P0/P1/P2 finding to current source and acceptance criteria; preserve superseded IDs only as historical cross-references.
4. Produce the final dependency-ordered implementation roadmap with code areas, acceptance suite, rollback/recovery, release gates and owner decisions; independently verify it.
5. Do not start application implementation, migration copy, production DB work, deployment, live payments or destructive operations before all audit/roadmap gates and explicit owner approvals are satisfied.


### Phase 77 final verification metadata correction

- Final risk register commit after status-precedence clarification: `5dde341848e6c0c3079ff3ea2614c31f5c4f5a22` (supersedes the earlier Phase 77 risk-register commit listed above).
- Phase 72 erratum: `605e7f582549d799dce8ce5c3ff381f52af6316f`.
- Phase 73 erratum: `f97ba3ef18723b404e0d6ba8cdfc1eade0a29497`.
- Phase 74 erratum: `acb705f2274a885cb3f071194287ed9ec6e60294`.
- Phase 75 erratum: `f4ff04b5ea3f481701295b024abdb1e7ee227e62`.
- Expected-reference manifest cross-reference correction: `fbf347f69d8702cef44401492c85fc961f13d8f7`.
- Phase 76 report erratum: `3a18fbb6cddc9f7c46caa21b56436adda8f8ed0f`.
- The initial status table is historical; later dispositions supersede it. A normalized current status matrix remains a required next deliverable.


### Phase 78 continuity correction — Phase 77 report restored

- The dedicated Phase 77 report is now present on the current branch and was re-fetched: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-77.md`, file SHA `13817464d12be37d5d4793a1cdbe4f533a301b58`.
- The Phase 78 report's earlier statement that Phase 77's report was not retrievable is historical and no longer describes the current branch.
- GAP-0119 remains Open: nullable FK rows are counted in both orphan and nullable-reference diagnostics. The inventory remains read-only and `copyAllowed=false`.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 79 (2026-11-30)

This section supersedes older branch-head, audit-phase, next-action or implementation-status statements above when they conflict.

- **Working branch:** `architecture/postgres-tenant-isolation`. **Protected branch:** `main`; do not modify it.
- **Phase 79 starting HEAD:** `8b371d130556ec3f05fe0a8afd71dd00f597f4d5` (verified identical to branch before this phase).
- **Phase 79 report:** `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-79.md` — commit `916d86de33e057439e04da1f19d3da8f6f4fed78`.
- **Gap status matrix draft:** `HRMS_Blueprint/39_GAP_STATUS_MATRIX_DRAFT.md` — commit `292a84598d4641c8c4df31a3879fca18bb84f05b`, later priority/status refinement included in branch.
- **Phase 79 risk register:** `HRMS_Blueprint/37_MASTER_GAP_AND_RISK_REGISTER.md` — commit `5a2d50755d1e9e2c0a0ee89a15c75f36ae13bcd9`.
- **Phase 79 module tracker:** `HRMS_Blueprint/36_MASTER_MODULE_COMPLETION_TRACKER.md` — commit `d556cee6d2449c321c544c32ec6a070e069356e2`.
- **Phase 79 progress tracker:** `HRMS_Blueprint/28_IMPLEMENTATION_PROGRESS.md` — commit `f3d27b821a73b08015e91992ddb9b0e89bdfd788`.
- This handoff update follows those commits; verify its resulting SHA and branch HEAD after the update.

### Phase 79 results
- Created a provisional 119-row gap status/disposition matrix for GAP-0001 through GAP-0119. It is a triage draft; current source/test re-fetch is still required for every active P0/P1 and migration blocker.
- GAP-0119 independently revalidated: a NULL dependent attendance.employee_id is counted as both orphan_rows and nullableReferenceRows; integration fixture expects both. Diagnostic categories overlap. GAP-0119 remains Open; no code/test was executed or changed.
- GAP-0117 remains Superseded duplicate of canonical GAP-0082. GAP-0041 remains Superseded duplicate of canonical GAP-0003. Other historical consolidations are recorded in the risk register.
- Refined provisional status for GAP-0031, GAP-0042, GAP-0047 and GAP-0048; no closure was inferred.
- Phase 77 report is present; Phase 78 missing-report note is corrected.
- No new gap ID assigned and no canonical open finding closed. No tests/runtime/DB/SQL/migration/deployment operations. No application source/test/schema/SQL changes. `main` untouched.
- Working branch comparison at Phase 79 review: 1,564 commits ahead of `main`, 0 behind; no `main` changes.

### Next safe work — Phase 80
1. Revalidate current source and acceptance evidence for inherited P0 blockers: GAP-0001, GAP-0002, GAP-0003, GAP-0004 and GAP-0006, including their dependencies.
2. Revalidate remaining canonical P1 findings, prioritizing authentication/tenant membership, storage lifecycle, backup/recovery, RLS, KYC, payroll, Employee ownership, Recruitment and Attendance.
3. Update the 119-row matrix with exact source paths, current status, evidence commit, test proof, owner decision and acceptance criteria. Do not treat provisional defaults as verified status.
4. Reconcile matrix and manifest against 82 operational / 17 Central models, SQL DDL and migration order.
5. Independently verify the final dependency-ordered implementation roadmap and acceptance suite. Keep `copyAllowed=false`; do not begin app implementation, migrations, production DB work, deployment, live payments or destructive operations.


### Phase 79 Central reference reconciliation addendum

- Added a Central-domain reference tranche to `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-79.md` and `38_EXPECTED_REFERENCE_MANIFEST_DRAFT.md`.
- Key verified identity rule: Central `backup_config.company_id` and `tenant_db_config.company_id` reference Central `tenants.id`, not operational `companies.id`.
- Payment order/invoice tenant equality and company document review/document tenant equality are not guaranteed by their separate physical FKs; preserve service invariants and require negative tests.
- Central KYC `employee_id` remains a cross-database operational UUID; never infer ownership for legacy NULL tenant rows.
- Central migration order and RLS gate are recorded in Phase 79. GAP-0115 and GAP-0003 remain open; no new gap assigned and no canonical gap closed.
- Phase 79 remains in progress. The 82-operational / 17-Central full matrix and current source revalidation of the 119-row gap matrix remain incomplete. `copyAllowed=false`.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 80 (2026-11-30)

This section supersedes older branch-head, audit-phase, next-action or implementation-status statements above when they conflict.

- **Working branch:** `architecture/postgres-tenant-isolation`. **Protected branch:** `main`; do not modify it.
- **Phase 80 starting HEAD:** `915bf6721a6b3bbce37214266675c17baa36a1b0` (verified identical to branch before this phase).
- **Phase 80 report:** `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-80.md` — commit `f1da7065ebe24500ad3aa1c62eb80b695b9c9ca3`.
- **Phase 80 matrix update:** `HRMS_Blueprint/39_GAP_STATUS_MATRIX_DRAFT.md` — commit `cbc5e02e5832bd13456fac97d4d79f5508aff29a`.
- **Phase 80 risk register:** `HRMS_Blueprint/37_MASTER_GAP_AND_RISK_REGISTER.md` — commit `40e8a9f4611448a049cd0a90dab090bf8ed33d6c`.
- This handoff update follows the above commits; verify its resulting SHA and branch HEAD after the update.

### Phase 80 results
- GAP-0001 P0 remains Fixed — Awaiting real login/OTP/refresh E2E; current tests inspect source patterns and helper functions.
- GAP-0002 P0 remains Open; operational isolation uses company_id predicates plus tenant DB/schema routing, but no exhaustive two-company PostgreSQL/HTTP suite was established.
- GAP-0003 P0 remains Open; checked-in migration folder has a whitespace suffix, migration lock says MSSQL and initial SQL is SQL Server syntax.
- GAP-0004 P0 remains Partially Implemented / Open; resolver, registration preflight/lease and paid checkout guard exist, but automated paid promotion/data copy is absent.
- GAP-0005 P1 remains Open; no provisioning recovery worker or failure-injection retry E2E.
- GAP-0006 P0 and GAP-0076 P1 remain Open; dedicated backup helper only, shared backup/restore absent, standard server does not start scheduleAll.
- No new gap ID assigned and no canonical open P0 closed. No tests/runtime/DB/SQL/migration/backup/restore/deployment/payment operations. No application source/test/schema/SQL changes. `main` untouched.

### Next safe work — Phase 81
1. Revalidate P1 tenant identity/membership and Central RLS boundaries (GAP-0095 through GAP-0101, GAP-0108 through GAP-0111).
2. Revalidate KYC queue, worker datasource, task authorization and tenant/company scoping (GAP-0061, GAP-0088, GAP-0089, GAP-0109, GAP-0113).
3. Revalidate backup scheduler/config/restore dependencies and Central SQL artifacts (GAP-0050, GAP-0052, GAP-0076, GAP-0115).
4. Update matrix with exact source/test evidence; do not close based on static inspection alone.
5. Keep `copyAllowed=false`; do not modify `main`, run migrations, touch production DBs, deploy, run live payments or perform destructive operations.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 81 checkpoint (2026-11-30)

- **Working branch:** `architecture/postgres-tenant-isolation`; protected `main` remains untouched.
- **Phase 81 report:** `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-81.md` (created in commit `e7a5e3292e5ab39c1e910c3614ea074893d43597`).
- **New canonical finding:** GAP-0120 P1 — Central KYC RLS policy differs between fresh bootstrap and upgrade chain. See report and risk register for exact policy names, paths and acceptance criteria.
- **Revalidated open P1s:** GAP-0088 task confidentiality/authorization; GAP-0089 unscoped cancel; GAP-0090 unguarded KYC contact-verification oracle; GAP-0091 cross-company KYC employee link; GAP-0113 worker datasource propagation. No status closures.
- **Owner decision needed before remediation:** whether tenant HR users should access tenant-owned KYC rows or KYC must be platform-admin-only. Current KYC helper uses withTenantRLS; fresh bootstrap has platform-admin-only policy; upgrade migration leaves prior tenant policy in place. Do not silently broaden access. Preserve NULL legacy KYC rows as platform-admin-only unless a verified backfill is approved.
- Updated risk register, provisional 126-row gap matrix and expected-reference manifest. Statuses remain provisional until full current-source and exact-head test proof is complete.
- No tests, runtime HTTP, SQL parsing/execution, DB/catalog query, migration, backup/restore, deployment, payments/provider, credential or destructive operation. No application source/test/schema/SQL changes. `copyAllowed=false`.
- **Next:** continue revalidating tenant membership/platform privilege and Central RLS findings GAP-0095–GAP-0101 and GAP-0108–GAP-0111; then finish KYC task lifecycle/worker and backup migration gates. Keep `main` untouched and implementation blocked pending independent roadmap verification.


### Phase 81 platform privilege and tenant-binding addendum

- Revalidated GAP-0095: platform admin guard accepts role claim and tenant roles can be created/assigned with arbitrary names; Central `is_platform_admin` must be sole authority.
- Revalidated GAP-0100: subscription admin path accepts tenant Admin and caller-selected tenantId for RLS context; cross-tenant access remains open.
- Revalidated GAP-0111: OTT create/exchange still lacks principal/target membership binding and uses unverified token fallback with process-local storage.
- Revalidated GAP-0108: audit list/count omit company_id while export is scoped.
- Exact paths and acceptance criteria are in Phase 81 report and manifest. These remain open; no additional gap ID assigned. GAP-0120 remains new and open.


### Phase 81 employee export, branch-link and billing addendum

- Revalidated GAP-0096 (employee CSV export permission), GAP-0097 (CSV formula injection), GAP-0098 (process-local WebSocket tickets), GAP-0099 (unauthorized public branch-link request), GAP-0101 (month-end paid activation expiry arithmetic) and GAP-0110 (billing event tenant attribution). All remain Open; exact paths and acceptance criteria are in the Phase 81 report/manifest.
- No additional gap ID assigned. GAP-0120 remains the only new Phase 81 finding. No tests/runtime/DB/SQL/migration/payment/provider/destructive operation; `copyAllowed=false`.


## Phase 81 estimate refresh — based on completed source work (2026-11-30)

- The previously quoted remaining source-audit estimate was 3–5 focused sessions. Phase 80's P0/backup review and the Phase 81 current-source P1/KYC/RLS/identity/export/billing tranches are now recorded and verified on this branch.
- **Revised remaining source-audit estimate: 2–4 focused sessions.** This reduction is for completed source-review work only; the full 82 operational / 17 Central reference matrix, remaining active finding reconciliation, owner decisions and PostgreSQL runtime proof are still outstanding. This is an estimate, not a guarantee.
- Other estimates remain: final roadmap 1–2 sessions; independent roadmap verification 1 session; P0/P1 implementation 27–40 sessions; integration/recovery/release verification 3–5 sessions.
- **Revised overall remaining estimate: 34–52 focused sessions**, down from 35–53 solely because one source-audit tranche has been completed. Re-estimate when the row-by-row manifest and owner decisions are complete.
- No action needed from the user now. When a disposable PostgreSQL environment or explicit KYC access-policy owner decision is required, ask before proceeding. `copyAllowed=false`; no implementation, production DB, migration or deployment work authorized.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 82 checkpoint (2026-11-30)

- **Working branch:** `architecture/postgres-tenant-isolation`; protected `main` untouched.
- **Phase 82 report:** `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-82.md`.
- **Scope completed:** first operational reference tranche for company, branch, department, designation, employee, user, employee shifts, attendance, leave types, balances, applications and onboarding drafts.
- **Revalidated:** GAP-0046 P1 (employee parent refs lack same-company validation), GAP-0094 P2 (Attendance reader lacks shift.company_id predicate although Settings writer validates), GAP-0118 P2 (onboarding saveStep writes body employeeId without employee-company validation). All remain Open; no new gap ID assigned.
- **Schema limitation:** 82 operational Prisma models declare PostgreSQL, but checked-in operational migration history remains MSSQL. No physical PostgreSQL FK action/validation claim can be made; GAP-0003 P0 remains a hard gate.
- No tests, Prisma validation, SQL parsing/execution, DB/catalog query, migrations, backup/restore, deployment, payments/provider, credential or destructive operation. No application source/test/schema/SQL changes. `copyAllowed=false`.
- **Next:** continue Payroll, Recruitment, Performance, Training, Assets, Expenses, Compliance, Automation and Employee nested-resource reference reconciliation; then normalize the 126-row gap matrix and finish the roadmap gates.


### Phase 82 Payroll and Recruitment addendum

- Revalidated GAP-0081 (salary structure company check), GAP-0086 (payslip report employee scope), GAP-0104 (requisition parent IDs), GAP-0106 (non-atomic payroll processing), GAP-0107 (encashment/payslip traceability) and GAP-0024 (interview ID-only service lookups).
- Added **GAP-0121 P1**: candidate creation accepts job posting ID without same-company validation; list/detail and conversion follow that relation. See Phase 82 report, risk register and manifest.
- Full Payroll/Recruitment reference matrix and PostgreSQL runtime tests remain pending under GAP-0003 P0. `copyAllowed=false`.


### Phase 82 Training, Assets, Expenses and Compliance addendum

- Revalidated GAP-0105 (training trainer/target department references), GAP-0084 (asset branch reference), GAP-0083 (expense approval item-to-claim binding/atomicity) and GAP-0086 (report payslip employee-company scope). All remain Open; details in Phase 82 report and manifest.
- No new gap ID assigned. No tests/runtime/DB/SQL/migration/provider/destructive operation. `copyAllowed=false`.


### Phase 82 nested Employee and Performance addendum

- Revalidated GAP-0082 P1: mounted address/education/family/previous-employment routes do not verify URL parent employee belongs to authenticated company before child service access. Keep Open and apply parent guard to every read/write/bulk route.
- Performance sampled paths use company employee/cycle checks; no new gap assigned. Full Performance sign-off remains pending.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 83 checkpoint (2026-11-30)

- **Working branch:** `architecture/postgres-tenant-isolation`; protected `main` untouched.
- **Phase 83 report:** `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-83.md`.
- **Scope:** Compliance statutory/payroll references, TDS self-service identity, Automation route topology and worker task references.
- **Revalidated/expanded:** GAP-0086 (Compliance payslip child scope), GAP-0088 (root + nested Management task authorization/data minimization), GAP-0089 (both root + nested Management cancel ID-only writes), GAP-0090 (KYC contact-verification HR gate), GAP-0113 (KYC worker datasource propagation). No new canonical gap ID; no existing gap closed.
- `compliance_files` is schema-only/dormant in reviewed current backend; do not treat blueprint flow documents as proof of a live storage implementation. TDS declaration identity relies on GAP-0046 employee/company binding; PT/LWF rule tables are global statutory reference data.
- No tests/runtime HTTP/SQL/DB/migration/backup/restore/deployment/provider/credential/destructive operation. No application source/test/schema/SQL changed. `copyAllowed=false`.
- **Next:** finish remaining operational reference rows and route inventory; then reconcile all 126 canonical findings and prepare final dependency-ordered roadmap after PostgreSQL baseline and owner decisions are verified.


### Phase 84 employee self-service identity and shift-reader addendum

- GAP-0046 acceptance now explicitly covers Payroll my-payslips and Compliance TDS declarations, which rely on req.user.employeeId without a local employee.company_id check. Require active employee + company equality before read/write.
- GAP-0094 acceptance covers both Attendance check-in and Leave calculateDays shift readers; each must verify shift.company_id despite the Settings writer's existing company validation.
- No new gap ID assigned; no existing finding closed. No tests/runtime/DB/SQL/migration. `copyAllowed=false`.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 85 checkpoint (2026-11-30)

- **Working branch:** `architecture/postgres-tenant-isolation`; protected `main` untouched.
- **Phase 85 report:** `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-85.md`.
- **Scope completed:** deterministic full text inventory of 82 operational + 17 Central Prisma model declarations, relation targets, FK field/reference pairs, declared onDelete/onUpdate actions and ID-like scalar candidates without relation declarations. Full table is appended to the expected-reference manifest.
- **Important:** schema declaration inventory only; it is not proof of physical PostgreSQL DDL, deployed catalog state, same-company ownership or active route use. Operational baseline GAP-0003 P0 remains a hard blocker. Central `central_user_index.company_id` maps to tenants.id; Central KYC employee_id is cross-database.
- No app source/test/schema/SQL/migration changed; no Prisma validate/generate, DB/catalog query, SQL execution, backup/restore, deployment/provider/payment/credential/destructive operation. `copyAllowed=false`.
- **Next:** reconcile each scalar candidate against mounted routes/services/workers and migration DDL, then finish the remaining 121-gap source/test reconciliation and dependency-ordered roadmap.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 86 checkpoint (2026-11-30)

- **Working branch:** `architecture/postgres-tenant-isolation`; protected `main` untouched.
- **Phase 86 report:** `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-86.md`.
- **Scope:** Employee documents/bank accounts, employee update requests, Settings writers and exit/FnF route wiring.
- Employee document/bank-account services validate parent employee ID + company; bank read route requires sensitive permission and employee detail masks account number. Update-request handlers scope audit row and employee mutation by company. Reviewed Settings writers use company scope; shift assignment is transactional and validates both sides.
- Employee exit/FnF service exists but is **dormant/unwired** (no mounted route/controller/import found). Its methods accept employee ID without company argument; do not mount before company-bound service redesign and authorization.
- No new gap ID assigned; no existing finding closed. No tests/runtime/DB/SQL/migration/deployment/payment/provider/destructive operation. `copyAllowed=false`.
- **Next:** reconcile remaining operational scalar references (communication, exports, audit/system actors, integrations and tenant config), then complete the 121-finding evidence matrix and implementation roadmap.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 87 checkpoint (2026-11-30)

- **Working branch:** `architecture/postgres-tenant-isolation`; protected `main` untouched.
- **Phase 87 report:** `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-87.md`.
- **Revalidated:** GAP-0085 P3 (announcement markRead helper remains unmounted and lacks company/audience check); GAP-0093 P2 (Communication/announcements/surveys remain not wired; no communication server mount, announcements UI placeholder).
- Reports currently mount only monthly attendance and payroll summary. temp_exports, accounting_integrations, sync_conflict_logs and operational tenant_branding are schema/docs-only in reviewed backend. Do not advertise these as implemented.
- No new gap ID and no closure. No tests/runtime/DB/SQL/migration/deployment/provider/credential/destructive operation. `copyAllowed=false`.
- **Next:** complete remaining system/reference candidate reconciliation, then independently verify all 126 findings and prepare the dependency-ordered roadmap.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 88 checkpoint (2026-11-30)

- **Working branch:** `architecture/postgres-tenant-isolation`; protected `main` untouched.
- **Phase 88 report:** `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-88.md`.
- **New findings:** GAP-0122 P1 — Leave application/balance/attendance mutations are multi-write and non-transactional; GAP-0123 P2 — Attendance regularization and overtime-to-comp-off approvals are non-atomic. Both require transaction, conditional status transition, idempotency and fault-injection/concurrency tests.
- Updated risk register, expected-reference manifest and provisional gap matrix. Canonical gap count is now **123** (GAP-0001 through GAP-0123); historical IDs and duplicate/superseded dispositions remain cross-referenced.
- No tests/runtime/DB/SQL/migration/deployment/payment/provider/credential/destructive operation. No application source/test/schema/SQL changes. `copyAllowed=false`.
- **Next:** continue remaining operational scalar-reference reconciliation, then independently verify all 126 findings and complete dependency-ordered roadmap.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 89 checkpoint (2026-11-30)

- **Working branch:** `architecture/postgres-tenant-isolation`; protected `main` untouched.
- **Phase 89 report:** `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-89.md`.
- **New findings:** GAP-0124 P1 (platform-admin lookup is not bound to Central tenant); GAP-0125 P1 (refresh ignores token blacklist and does not invalidate old token during rotation); GAP-0126 P2 (password-reset token consumption is not atomic).
- Updated risk register, expected-reference manifest and matrix. Canonical count now **126** (GAP-0001 through GAP-0126); prior duplicate/superseded relationships remain cross-referenced.
- No login/OTP/refresh/logout/reset attempts, token replay, tests, DB/SQL/migration/deployment/credential/destructive operations. No application code changed. `copyAllowed=false`.
- **Next:** continue auth/system-reference reconciliation; then independently verify all 126 canonical findings and the final implementation dependency roadmap.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 90 checkpoint (2026-12-01)

- **Working branch:** `architecture/postgres-tenant-isolation`; protected `main` untouched.
- **Phase 90 report:** `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-90.md`.
- **Scope:** Independent source re-fetch of auth identity/session paths, platform-admin route guard, OTP identity positive controls and audit-document completeness.
- **Revalidated:** GAP-0095 P1 (tenant/JWT `super_admin` role still bypasses Central-only platform admin authority); GAP-0124 P1 (platform-admin lookup not bound to signed Central tenant); GAP-0125 P1 (refresh ignores blacklist and does not revoke old token during rotation); GAP-0126 P2 (password-reset token consumption non-atomic).
- OTP tenant + company + normalized-email namespace remains a positive source control; tests inspected but not executed.
- No new canonical finding; no finding closed or downgraded. Canonical IDs remain **126 (GAP-0001 through GAP-0126)**.
- **Audit completeness warning (as of Phase 90):** matrix had 126 IDs. Phase 90 first counted 111 generic historical rows; subsequent P0 and selected Phase 47–90 normalization replaced 33 rows with specific status/evidence/acceptance gates, leaving **78 generic rows**. Phase 91 later normalized those remaining rows; see the newer checkpoint below. This historical Phase 90 count is not the current matrix count.
- No tests/runtime HTTP/token replay/concurrency, Prisma validation, SQL/DB/catalog query, migration, backup/restore, deployment, payment/provider, credential or destructive operation. No application source/test/schema/SQL changed. `copyAllowed=false`.
- **Next at Phase 90:** normalize the remaining 78 generic rows, prioritize P0/P1 and then produce the final dependency-ordered roadmap and explicit blocked runtime-verification list. Phase 91 supersedes this next-action list.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 91 checkpoint (2026-12-01)

- **Working branch:** `architecture/postgres-tenant-isolation`; protected `main` untouched.
- **Phase 91 report:** `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-91.md`.
- **Matrix normalization:** 169 historical/phase rows, 126 unique canonical IDs (GAP-0001 through GAP-0126), no missing IDs, and **0 generic placeholder rows**. Repeated rows are phase evidence addenda, not extra findings.
- **Important correction:** GAP-0032's progress/save-step/complete endpoints are present in mounted `brand.routes.js`; only `/payroll/salary-components` remains missing. GAP-0059 is residual under GAP-0032. GAP-0043/0044 are narrowed because legacy Settings DB-config GET/PUT/test handlers now return HTTP 410. GAP-0097 is a probable duplicate candidate of GAP-0039 pending formal reconciliation. GAP-0109 is superseded by GAP-0091.
- **No new finding and no closure** in Phase 91. All statuses remain scoped; fixed-at-source and awaiting-verification are not verified closed. The matrix remains a draft.
- **Audit still In Progress:** exact-head CI, authenticated browser/API E2E, disposable PostgreSQL clean-install/upgrade catalog checks, deployed app-role verification, owner decisions and independent dependency-roadmap verification remain outstanding.
- **Safety boundary:** documentation-only updates. No application source/test/schema/SQL changes; no tests, server boot, HTTP/browser requests, database/SQL/migration, backup/restore, deployment, payment/provider, credential or destructive operations. `copyAllowed=false`.
- **Next:** stop matrix placeholder normalization (complete). Begin independent source-to-test reconciliation of P0 blockers, then P1 identity, tenant isolation, authorization, data integrity and migration safety. Do not close findings without actual test/runtime evidence.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 92 checkpoint (2026-12-01)

- **Working branch:** `architecture/postgres-tenant-isolation`; protected `main` untouched.
- **Phase 92 report:** `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-92.md`.
- **P0 source-to-test crosswalk:** current test/source evidence was reviewed for GAP-0001, GAP-0002, GAP-0003, GAP-0004, GAP-0006 and GAP-0020. These six active P0 blockers remain In Progress/Open/awaiting verification. GAP-0021 and GAP-0066 remain closed only for their narrow syntax/export defects; GAP-0030 remains superseded/not a defect.
- **Key evidence:** auth identity tests are mostly source/pure-helper assertions, with a separate real Central PostgreSQL middleware test; selected Payroll/Compliance integration tests use disposable PostgreSQL but do not prove exhaustive operational isolation; the operational Prisma migration lock is `mssql` and the init SQL is T-SQL despite the current PostgreSQL schema; storage/provisioning tests are helper/source assertions; backup is dedicated-only with no restore implementation and the standard server does not start the backup scheduler; `ws-ticket.test.js` covers helper identity and one-time consume/replay, while fake-socket tests cover service broadcast scoping—real HTTP upgrade, TTL expiry and multi-replica integration remain absent.
- **CI configuration:** backend workflow provisions disposable PostgreSQL 16 and configures five DB-dependent test URLs. Workflow configuration was inspected only; no run result or test pass count is claimed.
- **Matrix:** 175 table rows at Phase 92 (169 historical/phase rows plus 6 P0 crosswalk rows), 126 unique IDs, no missing IDs, zero generic placeholders. This is documentation normalization only.
- **No new finding or closure.** No app source/test/schema/SQL changes; no tests, server boot, HTTP/browser request, DB/catalog/SQL/migration, backup/restore, deployment, payment/provider, credential or destructive operation. `copyAllowed=false`.
- **Next:** independently validate the PostgreSQL baseline and two-company operational isolation harness first; then full authentication E2E, real signup/provisioning lifecycle, backup/restore proof and real WebSocket integration. Do not close any P0 without actual disposable-environment evidence.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 93 checkpoint (2026-12-01)

- **Working branch:** `architecture/postgres-tenant-isolation`; protected `main` untouched.
- **Phase 93 report:** `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-93.md`.
- **P1 source/test crosswalk:** re-fetched current source for GAP-0090, GAP-0091, GAP-0092, GAP-0095, GAP-0096, GAP-0108, GAP-0110, GAP-0113, GAP-0114, GAP-0115 and GAP-0116. Matrix now records exact source/test coverage and acceptance.
- **Important refinements:** GAP-0090's verify-contact route lacks an HR/KYC guard, but current SELECT fields do not substantiate the earlier alleged contact-hash oracle; GAP-0091's KYC link helper does not validate the target employee's operational company; Dashboard stats/activity and Audit list/count omit company predicates; platform-admin route guard accepts the tenant role string; employee CSV export uses view permission; invalid-signature billing logs default to NULL tenant; KYC worker, Recruitment controller, migration trigger SQL and Prisma client cache have no dedicated test in the current backend test inventory.
- **No new finding and no closure.** GAP-0097 remains a probable duplicate candidate of GAP-0039; GAP-0109 remains superseded by GAP-0091.
- **Matrix:** 175 table rows at Phase 92 (169 historical/phase rows plus 6 P0 crosswalk rows), 126 unique IDs, no missing IDs, zero generic placeholders.
- **Safety:** documentation-only updates. No application source/test/schema/SQL changes; no tests, server boot, HTTP/browser request, database/catalog/SQL/migration, backup/restore, deployment, payment/provider, credential or destructive operation. `copyAllowed=false`.
- **Next:** continue independent source-to-test reconciliation for P1 tenant isolation, RBAC, operational data integrity and async worker paths. Prioritize the highest-impact company-scope gaps and avoid repeating already completed Phase 90–93 reviews.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 94 checkpoint (2026-12-01)

- **Working branch:** `architecture/postgres-tenant-isolation`; protected `main` untouched.
- **Phase 94 report:** `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-94.md`.
- **P1 workflow review:** GAP-0025, GAP-0027, GAP-0081, GAP-0083, GAP-0088, GAP-0089, GAP-0104, GAP-0106 and GAP-0121 revalidated; GAP-0122 Leave atomicity also reconciled. GAP-0025's parent checks are present at source and await focused regression tests. Expense item approval is not claim-bound; salary structure, asset allocation employee, Recruitment references and automation task authorization/cancellation need hardening; Payroll and Leave multi-write workflows need transactions and conditional state transitions.
- **No new finding and no closure.** Tests were inspected, not run. No application source/test/schema/SQL changes; no database/migration/deployment/provider/backup/restore operation. `copyAllowed=false`.
- **Next:** continue P1 cross-module source-to-test reconciliation, prioritizing authorization and foreign-parent references, then inspect test/CI evidence. Do not modify application code or claim runtime verification.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 95 checkpoint (2026-12-01)

- **Working branch:** `architecture/postgres-tenant-isolation`; protected `main` untouched.
- **Phase 95 report:** `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-95.md`.
- **Security review:** GAP-0100 subscription admin role/path-tenant authority, GAP-0111 OTT caller-controlled identity/access-token fallback and local-only token store, GAP-0120 Central KYC helper/policy incompatibility and Aadhaar uniqueness parity, and GAP-0042 customer DB feature-flag caller coverage were revalidated.
- **Critical KYC detail:** 20261128 Central RLS completion SQL changes KYC access to platform-admin-only, while centralDb KYC CRUD helpers use tenant RLS context. Correction after direct comparison: central_schema.sql and the final 20261128 completion migration both define platform-admin-only KYC RLS; the 20261125 migration temporarily installs tenant policy, later superseded. The remaining helper mismatch is that centralDb KYC CRUD uses withTenantRLS despite final platform-only policy. A separate schema mismatch remains: bootstrap global Aadhaar UNIQUE versus upgraded composite (tenant_id, aadhaar_hash) uniqueness. No live catalog check was performed.
- **No new finding and no closure.** Static source/SQL inspection only; no tests, HTTP requests, database/catalog operations or migrations. No application source/test/schema/SQL changes. `copyAllowed=false`.
- **Next:** continue P1 cross-tenant authorization, Central RLS policy/helper parity and shared-schema object ownership. Preserve all P0/P1 findings until disposable-environment tests prove acceptance.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 96 checkpoint (2026-12-01)

- **Working branch:** `architecture/postgres-tenant-isolation`; protected `main` untouched.
- **Phase 96 report:** `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-96.md`.
- **Payment:** GAP-0008 is Partially addressed. Razorpay webhook HMAC, provider event ID, unique event inbox/payload hash, gateway amount/currency/tenant checks and conditional transactional settlement exist. Dedicated duplicate/concurrency/out-of-order/partial-retry tests are missing; PhonePe only acknowledges and JioPay/payout callbacks are disabled.
- **Backup:** GAP-0074 OneDrive app-only token flow calls /me/drive; GAP-0076 backup scheduler is not started by standard server bootstrap; GAP-0077 reads backup_time although Central Prisma declares schedule_time and schedule.
- **KYC correction from Phase 95:** final bootstrap and post-completion policy are both platform-admin-only; KYC helper/policy context and Aadhaar uniqueness semantics remain inconsistent. See corrected Phase 95 report/matrix.
- **No new finding and no closure.** Static source/schema inspection only; no tests, server boot, HTTP, DB/catalog, SQL/migration, provider, payment, backup/restore or deployment operation. No application source/test/schema/SQL changes; `copyAllowed=false`.
- **Next:** continue P1 source/test reconciliation for remaining identity, data integrity, upload/download and async queue findings. Preserve release blockers until exact-head CI and disposable-environment evidence is produced.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 97 checkpoint (2026-12-01)

- **Working branch:** `architecture/postgres-tenant-isolation`; protected `main` untouched.
- **Phase 97 report:** `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-97.md`.
- **Upload/security review:** GAP-0011 ClamAV helper exists but is not invoked by reviewed upload paths; scanner tests are limited to missing configuration/invalid buffer. GAP-0028 Expenses upload uses unbounded Multer memory storage, lacks explicit permission guard/content scan and returns a presigned URL without established parent-record authorization. GAP-0037 employee photos are MIME-header checked only and served from public /uploads. GAP-0063 MinIO defaults to minioadmin credentials.
- **No new finding and no closure.** Static source/test inspection only; no tests, uploads, storage/scanner calls or database operations. No application source/test/schema/SQL changes; `copyAllowed=false`.
- **Next:** continue P1 source-to-test reconciliation for remaining cross-company ownership, async queue recovery and operational authorization; preserve all release blockers pending exact-head CI and disposable-environment proof.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 98 checkpoint (2026-12-01)

- **Working branch:** `architecture/postgres-tenant-isolation`; protected `main` untouched.
- **Phase 98 report:** `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-98.md`.
- **Employee ownership:** GAP-0082 remains Open. Extended Employee address/education/family/previous-employment controllers pass URL employee IDs directly to child services; parent employee company ownership is not checked in the reviewed path. Existing core bank/document tests do not cover these nested routes.
- **Automation queue:** GAP-0061 remains Open. KYC queue is process-local; startWorker only logs and does not recover persisted tasks after restart. GAP-0113 remains Open: route paths inspect private Prisma datasource internals and use environment fallbacks; queue constructs a second Prisma client and worker can default to new PrismaClient.
- **No new finding and no closure.** Static source/test inspection only; no tests, worker, HTTP, DB, migration or deployment operations. No application source/test/schema/SQL changes; `copyAllowed=false`.
- **Next:** continue P1 reference integrity, role authorization and background task lifecycle reviews; retain the P0/P1 blockers until exact-head CI and disposable-environment acceptance evidence exists.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 99 checkpoint (2026-12-01)

- **Working branch:** `architecture/postgres-tenant-isolation`; protected `main` untouched.
- **Phase 99 report:** `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-99.md`.
- **GAP-0095 expansion:** three active platform-only guards still allow JWT role string super_admin as an alternative to Central-derived req.user.is_platform_admin: Admin routes, Plans routes and Company Document Review. Central auth middleware sources the boolean from central_user_index, but the guards also trust decoded.role. No dedicated route-level guard test was found.
- **GAP-0100 remains separate:** subscription admin routes use restrictTo role strings and caller-selected path tenant ID as RLS context.
- **No new finding and no closure.** Static source/test inspection only; no tests, HTTP, database, migration or deployment operations. No application source/test/schema/SQL changes; `copyAllowed=false`.
- **Next:** continue P1 source/test reconciliation, especially RBAC policy/route coverage and remaining object-level ownership gaps. Preserve all release blockers pending exact-head CI and disposable-environment acceptance.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 100 checkpoint (2026-12-01)

- **Working branch:** `architecture/postgres-tenant-isolation`; protected `main` untouched.
- **Phase 100 report:** `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-100.md`.
- **GAP-0073:** Attendance shift/holiday mutations use Attendance module permission checks without the setup-complete/admin-role gate applied by Settings equivalents; role labels and allowlists are inconsistent.
- **GAP-0087:** Settings GET /departments, /designations and /branches have no settings.view guard. Their service queries are company-scoped; this is a same-company permission gap, not evidence of cross-company disclosure.
- **No new finding and no closure.** Static source/test inspection only; no tests, HTTP, DB, migration or deployment operations. No application source/test/schema/SQL changes; `copyAllowed=false`.
- **Next:** continue P1/P2 source-to-test reconciliation, then consolidate a dependency-ordered implementation roadmap and a separate exact-head verification checklist. Keep the P0/P1 release blockers open until verified.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 101 checkpoint (2026-12-01)

- **Working branch:** `architecture/postgres-tenant-isolation`; protected `main` untouched.
- **Phase 101 report:** `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-101.md`.
- **Owner-policy reconciliation:** GAP-0079 still implements employee-count overage despite owner-approved fixed plans/no employee caps or overage. GAP-0080 Trial entitlements still use selected plan modules/add-ons and employee caps rather than all standard features/no employee cap. GAP-0101 initial paid activation uses Date.setMonth; the clamped helper is currently used for renewals only.
- **No new finding and no closure.** Static source/test inspection only; no tests, payment, HTTP, database, migration or deployment operations. No application source/test/schema/SQL changes; `copyAllowed=false`.
- **Next:** continue the remaining P1/P2 source-to-test audit and then produce a prioritized implementation roadmap that follows the owner's frozen product decisions. P0 blockers remain release-blocking.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 102 checkpoint (2026-12-01)

- **Working branch:** `architecture/postgres-tenant-isolation`; protected `main` untouched.
- **Phase 102 report:** `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-102.md`.
- **Frontend contract:** GAP-0015 five legacy HR pages call /hr/* endpoints that are not mounted by server.js. GAP-0016 tenant HR navigation points to /leave but tenant route tree declares /leaves. GAP-0017 ESS child paths /leave-apply and /payslips are absolute under /ess. Frontend package scripts and CI have build only, no route tests/browser E2E.
- **No new finding and no closure.** Static inspection only; no build, browser, HTTP, DB, migration or deployment operations. No application source/test/schema/SQL changes; `copyAllowed=false`.
- **Next:** continue P1 source-to-test reconciliation for core workflow and release readiness. After remaining high-risk findings are reconciled, consolidate the dependency-ordered implementation roadmap and exact verification gates.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 103 checkpoint (2026-12-01)

- **Working branch:** `architecture/postgres-tenant-isolation`; protected `main` untouched.
- **Phase 103 report:** `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-103.md`.
- **GAP-0004:** registration has PostgreSQL/schema preflight, 30-minute lease, inactive Central index, atomic company/role/admin seed and guarded activation. Full disposable DB signup/first login and paid promotion proof remain absent.
- **GAP-0005:** no expired-lease recovery worker or admin retry path. Crash-left provisioning rows are not reclaimed; handled seed failures are marked failed and release lease, but duplicate subdomain/email checks block a new registration attempt. Current tests assert source/schema patterns, not actual lifecycle/recovery.
- **No new finding and no closure.** Static inspection only; no tests, signup, HTTP, DB/catalog, SQL/migration or deployment operations. No application source/test/schema/SQL changes; `copyAllowed=false`.
- **Next:** continue remaining P1/P2 audit work, then consolidate the dependency-ordered implementation plan and exact verification checklist. P0/P1 blockers remain release-blocking.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 104 checkpoint (2026-12-01)

- **Working branch:** `architecture/postgres-tenant-isolation`; protected `main` untouched.
- **Phase 104 report:** `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-104.md`.
- **GAP-0009:** Recruitment controller omits the required `req.db` argument for getInterview, updateInterview, cancelInterview, submitFeedback, acceptOffer and declineOffer, while service signatures expect the DB first. Interview and offer service operations are ID-only without company binding; feedback does not verify company ownership or assigned-interviewer membership, and offer acceptance/decline does not bind the actor to the candidate/company. Feedback route uses auth only. No dedicated Recruitment test file was found in backend/test.
- **No new GAP ID and no closure.** Static source/test-inventory inspection only; no tests, server boot, HTTP/browser request, database/catalog access, SQL/migration or deployment operations. No application source/test/schema/SQL changes; `copyAllowed=false`.
- **Next:** continue Phase 105 with the next unverified high-risk P1 source/test area. GAP-0009 and other P0/P1 blockers remain open; full audit and release readiness are In Progress.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 105 checkpoint (2026-12-01)

- Working branch: architecture/postgres-tenant-isolation; protected main untouched.
- Phase 105 report: HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-105.md.
- GAP-0046: Payroll GET /my-payslips and GET /my-payslips/:month/:year query using JWT employeeId without checking Employee.company_id. Compliance TDS declaration GET/POST use employeeId from req.user and query by employee_id only. Token signing copies user.employee_id/company_id; auth middleware does not verify linked Employee company/status. Existing payroll integration and ownership tests do not cover the self-payslip routes; no TDS declaration-specific test was identified.
- No new GAP ID and no closure. Static source/test-inventory inspection only; no tests, server boot, HTTP/browser request, database/catalog access, SQL/migration or deployment operations. No application source/test/schema/SQL changes; copyAllowed=false.
- Next: continue Phase 106 with another high-priority unverified source-to-test area. GAP-0046 and other P0/P1 blockers remain open; full audit and release readiness are In Progress.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 106 checkpoint (2026-12-01)

- Working branch: architecture/postgres-tenant-isolation; protected main untouched.
- Phase 106 report: HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-106.md.
- GAP-0086: Payroll monthlyReport, bankTransferReport, pfStatement and esiStatement scope payroll_runs by company_id but payslip child queries filter only by payroll_run_id (plus PF/ESI amount). Sensitive bank, UAN and ESI fields can be included if the child employee/run relationship is inconsistent. Existing payroll integration test covers processRun isolation but not deliberately mismatched child rows/report readers. This extends the existing GAP-0086; no new ID.
- No finding closed. Static source/test-inventory inspection only; no tests, server boot, HTTP/browser request, database/catalog access, SQL/migration or deployment operations. No application source/test/schema/SQL changes; copyAllowed=false.
- Next: continue Phase 107 with another high-priority source-to-test area. GAP-0086 and other P0/P1 blockers remain open; full audit and release readiness are In Progress.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 107 checkpoint (2026-12-01)

- Working branch: `architecture/postgres-tenant-isolation`; protected `main` untouched.
- Phase 107 report: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-107.md`.
- GAP-0020: current notification service now registers sockets with userId + tenantId + companyId and filters user/company fan-out by the exact tenant/company pair. Existing fake-socket tests cover service-level isolation. Remaining P0 acceptance: real authenticated `/auth/ws-ticket` endpoint + HTTP upgrade tests, expiry/replay/reconnect, unexpected path/untrusted Origin rejection, and multi-replica ticket-store or verified sticky-routing behavior. Ticket storage is a process-local Map with 15-second TTL; real cross-replica consumption is not supported by that store.
- No new GAP ID and no finding closed. Static source/test-inventory inspection only; no tests, server boot, HTTP/socket request, database/catalog access, SQL/migration, deployment, payment/provider or backup/restore operation. No application source/test/schema/SQL changes; `copyAllowed=false`.
- Next: continue Phase 108 with the next highest-risk unverified P0/P1 source-to-test area; preserve GAP-0020 and all other P0/P1 blockers until exact-head CI and disposable-environment acceptance evidence exists.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 108 checkpoint (2026-12-01)

- Working branch: `architecture/postgres-tenant-isolation`; protected `main` untouched.
- Phase 108 report: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-108.md`.
- GAP-0124 P1 remains Open: `isPlatformAdmin(userId)` and auth middleware query Central `central_user_index` by tenant-local user ID only; no signed Central tenant binding. Existing middleware integration fixture has one tenant and no duplicate-UUID cross-tenant test.
- GAP-0125 P1 remains Open: logout writes refresh-token hash but swallows write failure; refresh does not consult blacklist or consume/revoke old token. No replay/concurrent rotation tests.
- GAP-0126 P2 remains Open: reset-password lookup, password update and used-flag update are separate operations; no concurrent consume/rollback tests.
- GAP-0127 P1 new: OTP verification reads and validates a live OTP then deletes separately; two concurrent requests can both pass before deletion, and login purpose issues a session per successful request. Attempt counter is also read-then-set. Existing OTP tests cover namespacing only.
- Phase 108 was static source/test-inventory inspection. No tests, login/OTP/reset/refresh/logout requests, replay/concurrency simulation, server boot, database/catalog access, SQL/migration, deployment, payment/provider or customer-data operation. No application source/test/schema/SQL changes; `copyAllowed=false`.
- Master register now has 127 distinct GAP IDs. Module tracker has 29 module/capability rows; all dimensions remain Not Assessed pending complete module-wide evidence. No module is certified complete.
- Next: Phase 109 should continue high-priority Leave/Attendance transaction integrity and authorization source-to-test review, then return to unresolved P0 tenant/migration/backup gates. Preserve all P0/P1 blockers pending exact-head CI and disposable-environment acceptance.


---

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 109 checkpoint (2026-12-01)

- Working branch: `architecture/postgres-tenant-isolation`; protected `main` untouched.
- Phase 109 report: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-109.md`.
- GAP-0122 P1 remains Open: Leave apply creates the application then separately reserves pending balance; approve/reject/cancel update application state and balance (plus attendance for approval) through independent writes. Concurrent apply can pass overlap/balance reads; concurrent state transitions can apply duplicate deltas. Require one transaction, conditional prior-state transitions, balance serialization and fault-injection/concurrency tests.
- GAP-0123 P2 remains Open: regularization approval uses Promise.all for attendance + request status; overtime approval updates status then separately increments comp-off balance and does not require `ot_status = pending`. Repeated comp-off approval can increment accrual more than once. Require atomic claim + transaction + exactly-once accrual tests.
- Existing company/employee ownership predicates and route permission gates were observed; this phase found no new cross-company disclosure path. Static source/test-inventory review only; no tests, HTTP, database/catalog, SQL/migration, business-data mutation or deployment operation. No application source/test/schema/SQL changes; `copyAllowed=false`.
- Next: Phase 110 should continue the next highest-priority unresolved source-to-test tranche (remaining operational reference integrity / core HR sensitive readers), then reconcile all release blockers and exact-head CI evidence. Preserve all P0/P1 gates until disposable-environment acceptance.


## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 110 checkpoint (2026-12-01)

- Working branch: `architecture/postgres-tenant-isolation`; protected `main` untouched.
- Phase 110 report: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-110.md`.
- Deduplication: 127 distinct GAP IDs through GAP-0127 is not a unique root-cause count. Explicit superseded duplicate IDs include GAP-0041 → GAP-0003, GAP-0109 → GAP-0091 and GAP-0117 → GAP-0082. GAP-0053/0054 are consolidated and GAP-0059 is residual under GAP-0032. GAP-0030/GAP-0033 have separate superseded dispositions. Exact canonical root-cause count remains unverified.
- Revalidation discipline: Phase 108 revalidated auth findings and added GAP-0127; Phase 109 revalidated GAP-0122/0123 and added no ID. Reports payroll child scoping maps to GAP-0086; Expense item/claim binding maps to GAP-0083; receipt upload to GAP-0028; employee linkage to GAP-0046; Settings GET permissions to GAP-0087. Do not create duplicate IDs for these.
- New GAP-0128 P1: shared email transport and notification test-email route disable SMTP TLS certificate verification. Require standard certificate/hostname validation or explicit trusted-CA support.
- New GAP-0129 P2: shared SMTP transporter cache key omits password and TLS mode; notification config updates do not invalidate cache. Require versioned cache identity or explicit invalidation.
- Phase 110 is static source/document review only. No tests, provider sends, HTTP, DB/catalog, SQL/migration, deployment or customer-data operations. No application source/test/schema/SQL changed; `copyAllowed=false`.
- Module tracker remains 29 rows; no module promoted to complete. Continue with a genuinely unassessed stream/module, not another isolated revalidation. Record source-audited vs automated/integration/E2E verified separately.

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 111 checkpoint (2026-12-01)

- Phase 111 report: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-111.md`; working branch remains `architecture/postgres-tenant-isolation`; `main` untouched.
- New GAP-0130 P1: Dashboard `/stats` reads active employees, attendance, leave, requisitions and upcoming birthdays without applying authenticated companyId. Shared tenant operational DB can leak other-company totals and employee birthday identities. No two-company HTTP reproduction executed.
- New GAP-0131 P2: DashboardPage invokes optional `getRecentActivities` and `getUpcomingBirthdays` methods absent from dashboardApi; both sections silently fall back to empty arrays despite backend payloads being available.
- GAP-0108 expanded: Dashboard `/activity` audit_logs query has no company scope; no duplicate ID created.
- Dashboard-specific backend test file was not present in the inspected test directory. No tests/browser/HTTP/DB/SQL/migration/deployment operations; no application source/test/schema/SQL changes; `copyAllowed=false`.
- Dashboard remains Not Assessed pending company-isolation HTTP tests, frontend tests and browser E2E.

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 112 checkpoint (2026-12-01)

- Phase 112 report: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-112.md`; branch `architecture/postgres-tenant-isolation`; `main` untouched.
- New GAP-0132 P1: Candidate Detail exposes conversion, but `recruitment.service.js::convertToEmployee` writes `candidate_id` to `employees.create()` while checked-in Prisma `employees` model has no such field/relation. Prisma Client generated from schema rejects this argument; runtime reproduction not executed.
- Conversion lifecycle also has separate employee create, candidate-stage update, stage-history insert and requisition filled_count increment; no encompassing transaction/idempotency. Employee code is count+1 and race-prone against unique `(company_id, employee_code)`. Keep these as acceptance scope under GAP-0132 for now.
- Existing related findings: GAP-0121 foreign-company candidate job reference; GAP-0102/GAP-0104 requisition organization references; GAP-0024 interview/offer object authorization; GAP-0114 interview/offer controller DB contract. No duplicate IDs created.
- No tests, Prisma validation/generation, HTTP/browser/DB/SQL/migration/deployment operations; no app source/test/schema/SQL changed; `copyAllowed=false`. Recruitment remains Not Assessed.

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 113 checkpoint (2026-12-01)

- Phase 113 report: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-113.md`; branch `architecture/postgres-tenant-isolation`; `main` untouched.
- New GAP-0133 P2: Performance self/manager appraisal submission is findFirst then create/update; no unique employee/cycle/type constraint, so concurrent first submissions can duplicate and concurrent resubmission can overwrite.
- New GAP-0134 P2: goal weightage is summed and checked before a separate create; concurrent requests can exceed 100%.
- GAP-0025 remains open; selected ownership tests do not prove concurrency, complete authorization or E2E.
- Static source/schema/test inventory only; no tests, HTTP/browser/DB/SQL/migration/deployment operations; no application source/test/schema/SQL changes; `copyAllowed=false`. Performance remains Not Assessed.

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 114 checkpoint (2026-12-01)

- Phase 114 report: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-114.md`; branch `architecture/postgres-tenant-isolation`; `main` untouched.
- New GAP-0135 P2: asset allocation is check → create allocation → update asset status without transaction/CAS or a DB one-active-allocation constraint. Concurrent requests can create multiple active holders. Delete has a related active-check/soft-delete interleaving risk.
- GAP-0027 remains for return allocation employee/company integrity; GAP-0084 remains for create-time branch ownership. No duplicate IDs.
- Static source/schema/test-inventory only; no tests, HTTP/browser/DB/SQL/migration/deployment operations; no app source/test/schema/SQL changes; `copyAllowed=false`. Assets remains Not Assessed.

## LATEST AUTHORITATIVE OVERRIDE — Cycle 01 Phase 115 checkpoint (2026-12-01)

- Phase 115 report: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-115.md`; branch `architecture/postgres-tenant-isolation`; `main` untouched.
- New GAP-0136 P1: Employee document GET requires ordinary employees.view and returns raw document_number/file_url; unlike bank/unmask routes, no view_sensitive gate or field redaction.
- New GAP-0137 P2: Employee document create requires ordinary employees.edit and trusts caller isVerified, allowing self-asserted verification.
- GAP-0037 public employee photo exposure remains separate. Company ownership guards are present in document service, but do not solve confidentiality/verification authority.
- Static source/schema/test-inventory only; no tests, HTTP/browser/DB/SQL/migration/deployment operations; no app source/test/schema/SQL changes; `copyAllowed=false`. Employee document security remains Not Assessed.

## LATEST HANDOFF — Cycle 01 Phase 116 (2026-12-01)

- Latest completed audit: Phase 116, Payroll manual adjustment and publication lifecycle.
- New findings: GAP-0138 P1 (manual LOP adjustment does not recalculate dependent payslip components/run aggregates); GAP-0139 P2 (repeat publish can resend employee payslip emails).
- Existing Payroll findings remain open: GAP-0106 processing atomicity; GAP-0107 encashment traceability; GAP-0081 salary-structure company ownership; GAP-0086 report/Compliance child reader scoping. No duplicate IDs.
- Test inventory: one dedicated Payroll integration file found; it covers initial calculation/proration, PF/ESI, multi-company isolation and basic lifecycle, but not manual adjustment/reconciliation, repeated/concurrent publish, delivery idempotency or failure injection. It skips without PAYROLL_TEST_TENANT_DATABASE_URL. No tests executed in this audit.
- No application code/test/schema/SQL changed; documentation-only commit; main untouched; copyAllowed=false.
- Next: prioritize unresolved PostgreSQL tenant lifecycle/RLS and backup/restore P0 gates, then finish remaining statutory calculation and module-wide Payroll/Compliance acceptance evidence. Do not claim module completion or release readiness.

## LATEST HANDOFF — Cycle 01 Phase 117 (2026-12-01)

- Latest completed audit: Phase 117, backup retention and restore safety.
- New GAP-0140 P2: provider retention cleanup ignores pagination for both Google Drive and OneDrive; older backups beyond first page may remain.
- Existing backup blockers revalidated: GAP-0006 P0 (restore drill/shared storage/Central+MinIO coverage/deletion gate), GAP-0035 dump encryption, GAP-0050/GAP-0052 scheduler/coverage, GAP-0074 OneDrive app-only /me mismatch, GAP-0075 managed backup provider evidence, GAP-0076/GAP-0077 scheduler activation and schema/schedule mismatch.
- Safe controls: shared/legacy/unready targets refused; dedicated schema bound to tenant UUID; permanent deletion still fails closed pending independently verified restore.
- No tests/provider/backup/restore/DB/SQL/migration/deployment operations; no app source/test/schema/SQL changes; main untouched; copyAllowed=false.
- Next: audit P0 PostgreSQL tenant lifecycle/RLS identity and policy assumptions against current source and disposable-CI evidence. Keep production/DB operations out of source-only audit.
## LATEST HANDOFF — Cycle 01 Phase 118 (2026-12-01)

- Latest completed audit: Phase 118, PostgreSQL tenant identity/routing/Central RLS revalidation; no new GAP ID.
- Revalidated P0: GAP-0002 operational companyId isolation still lacks exhaustive real two-company PostgreSQL + authenticated HTTP proof; GAP-0003 has no canonical PostgreSQL operational migration history (legacy lock is MSSQL); GAP-0004 shared-to-dedicated paid promotion and provisioning recovery remain incomplete.
- Revalidated Central RLS: GAP-0047/GAP-0048 live role/catalog and upgrade/bootstrap verification pending; GAP-0120 stale central_kyc_records_tenant_policy can survive upgrade; GAP-0124 central_user_index platform-admin lookup by user_id alone remains ambiguous across tenants.
- GAP-0030 remains superseded/not a defect under frozen architecture; operational tables intentionally use tenant DB/schema routing plus company_id predicates, not operational RLS.
- Positive controls: tenant and company IDs separated; resolver fails closed for unclassified/non-ready storage; RLS helper wraps context and protected query in one transaction.
- CI evidence remains limited: db push builds disposable schemas, tenant migration workflow runs inventory-only test, and no production role/catalog or actual migration/upgrade was verified. No tests executed in audit.
- No app source/test/schema/SQL changed; copyAllowed=false; main untouched. Next: map migration dependency graph and create acceptance matrix; do not run production migrations.
## LATEST HANDOFF — Cycle 01 Phase 119 (2026-12-01)

- Latest completed audit: Phase 119, migration inventory and dependency-order review; no new GAP ID.
- Operational Prisma migration directory contains only legacy MSSQL history/lock; no canonical PostgreSQL baseline/upgrade chain. Do not run package migrate (prisma migrate dev) against current history.
- Central SQL includes component migrations and a consolidated Central upgrade. README says not to rerun component migrations separately after the consolidated upgrade. No machine-enforced Central migration ledger/manifest found.
- Revalidated GAP-0003, GAP-0047/GAP-0048, GAP-0078, GAP-0115, GAP-0120 and GAP-0004. Railway startup helper applies only one Central compatibility file statement-by-statement and swallows errors (GAP-0078).
- Read-only inventory/preview SQL is not a migration. No SQL, migration, db push, database/catalog, server or deployment operation executed. No app source/test/schema/SQL changed; copyAllowed=false; main untouched.
- Next: schema-only comparison and safe PostgreSQL baseline strategy; then P0 identity and paid tenant promotion acceptance gates.
## LATEST HANDOFF — Cycle 01 Phase 120 (2026-12-01)

- Latest completed audit: Phase 120, operational Prisma schema vs legacy migration inventory; no new gap ID.
- GAP-0003 P0 strengthened: current Prisma schema declares 82 models; only legacy initial migration has 76 CREATE TABLE declarations. Six models absent from that migration: backup_config, employee_addresses, employee_education, employee_family, employee_prev_employment, employee_onboarding_draft.
- The legacy migration lock is MSSQL and SQL is SQL Server dialect; no canonical PostgreSQL operational baseline/upgrade chain. CI db push is not a migration chain. Never run package migrate against current legacy history or an existing data-bearing DB.
- Static name-level comparison only; does not prove live database table absence. No DB/catalog, migration, db push, test, deployment or customer-data operation; no app source/test/schema/SQL changed; copyAllowed=false; main untouched.
- Next: trace six missing models to active writers/readers and build the complete 82-model schema/reference matrix.
## LATEST HANDOFF — Cycle 01 Phase 121 (2026-12-01)

- Latest completed audit: Phase 121, trace of models missing from the legacy initial migration; no new gap ID.
- Five missing models are active in Employee routes/services: employee_addresses, employee_education, employee_family, employee_prev_employment and employee_onboarding_draft. They must be included in a safe PostgreSQL baseline/migration reconciliation.
- operational backup_config exists in tenant Prisma schema, but active backup executor reads Central backup_config through centralPrisma. Treat tenant model as uncertain/dormant until complete usage classification; do not blindly create/copy it.
- GAP-0003 P0, GAP-0082 P1 and GAP-0118 P2 remain open. No dedicated nested Employee ownership test file found in backend/test; no tests executed.
- Static source/schema/test inventory only; no DB/SQL/migration/Prisma generation/deployment/backup/restore operation; no app source/test/schema/SQL changes; copyAllowed=false; main untouched.
- Next: continue company-owned reference and parent-child matrix across the remaining operational models.
## LATEST HANDOFF — Cycle 01 Phase 122 (2026-12-01)

- Latest completed audit: Phase 122, Employee child bulk-replacement atomicity.
- New GAP-0141 P1: education, family/nominee and previous-employment bulkReplace soft-delete current active rows then insert sequentially without transaction. Insert failure can leave old rows hidden and replacement partial. Fix with full validation + transactional swap and failure-injection rollback tests.
- GAP-0082 parent employee ownership is separate and remains open; GAP-0046/GAP-0102 and GAP-0118 remain open.
- Workbook schema test does not cover API bulkReplace transaction rollback; no dedicated extended Employee service bulk test found; no tests executed.
- Static review only; no app source/test/schema/SQL changes; copyAllowed=false; main untouched.

## LATEST HANDOFF — Cycle 01 Phase 123 (2026-12-01)

- Latest completed audit: Phase 123, Employee/company reference matrix across Leave, Attendance and Payroll; report `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-123.md`.
- No new GAP ID. Revalidated GAP-0046 (same-company FK integrity), GAP-0081 (salary-structure company ownership), GAP-0086 (Payroll report child readers), GAP-0094 (shift-reader company predicate), GAP-0106 (Payroll processing atomicity), GAP-0122 (Leave application/balance/attendance atomicity), GAP-0123 (Attendance regularization/overtime atomicity) and GAP-0002 (exhaustive two-company isolation proof).
- Positive source controls: Leave validates employee and leave-type company ownership in key self-service/write paths; Attendance validates employee ownership in selected check-in/out/regularization/bulk paths; Payroll scopes run, employee and attendance selection by company. These do not replace composite DB integrity or complete endpoint tests.
- Existing focused tests cover selected Leave and Attendance ownership predicates; Payroll integration test is real-PostgreSQL conditional on `PAYROLL_TEST_TENANT_DATABASE_URL`. No tests executed in this phase.
- Static source/schema/test-inventory review only; no app source/test/schema/SQL changes; copyAllowed=false; protected main untouched. Leave, Attendance and Payroll remain Not Assessed.
- Next: continue the reference matrix through employee transfers/exits, Training, Performance, Assets and Expenses; map any defects to existing GAP-0046 where they share the same DB-level company-reference root cause.


## LATEST HANDOFF — Cycle 01 Phase 124 (2026-12-01)

- Latest completed audit: Phase 124, workforce company-reference matrix across Employee exit/FnF, Training, Performance, Assets and Expenses; report `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-124.md`.
- No new GAP ID. Revalidated GAP-0046 (same-company DB relational integrity), GAP-0027 (Asset return employee ownership), GAP-0083 (Expense item-to-claim binding and atomicity), GAP-0084 (Asset branch ownership), GAP-0105 (Training trainer/department ownership), GAP-0133/GAP-0134 (Performance concurrency) and GAP-0135 (Asset allocation lifecycle atomicity). GAP-0026 Training ownership status remains Fixed — Awaiting CI/E2E verification.
- Positive controls: Training validates company-owned training and employees in selected nomination/attendance/feedback paths; Performance guards selected employee/cycle operations; Asset allocation validates asset and employee; Expense approval scopes claim to authenticated company before item processing.
- Residuals: Performance dashboard aggregates child rows by cycle ID without independently filtering employee company; Expense approval still updates supplied item IDs without claim binding; Asset return does not independently validate active allocation employee company; Training create does not validate trainer/department parent ownership. All map to existing GAP IDs.
- Employee exit/FnF service uses employee-ID-only access but standard route/controller exposure was not found in the inspected tree; classify as dormant/unverified, not a confirmed active endpoint defect.
- Dedicated Training/Performance/Assets ownership tests exist; no dedicated Expenses ownership/transaction test file found. No tests executed.
- Static source/schema/test inventory only; no app source/test/schema/SQL changes; copyAllowed=false; protected main untouched. Modules remain Not Assessed.
- Next: audit Compliance, onboarding and import/export workforce references, then reconcile expected references against active writers/readers. Preserve P0 release gates.


## LATEST HANDOFF — Cycle 01 Phase 125 (2026-12-01)

- Latest completed audit: Phase 125, Compliance, onboarding draft and employee import/export review; report `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-125.md`.
- Added **GAP-0142 P2**: mounted Compliance PUT /pf/uan accepts a non-empty updates array then performs sequential `employees.update` calls scoped by employee ID + authenticated company_id, without prevalidating all rows or using a transaction. A later invalid/foreign ID or DB failure can leave earlier UAN updates committed while the endpoint returns 500. Fix with full validation + transaction or an explicit per-row partial-success API contract; add rollback and foreign/missing ID tests.
- Revalidated **GAP-0086 P2**: Compliance and Reports resolve a company-owned payroll run but fetch payslips by payroll_run_id only, without employee.company_id equality. Existing compliance integration fixture validates company-specific run lookup but does not deliberately mismatch payslip employee company.
- Revalidated **GAP-0118 P2**: onboarding draft saveStep accepts caller-supplied employeeId after checking draft company only; employee company/active-state validation remains missing.
- Revalidated **GAP-0096 P1** (employee CSV export uses employees.view rather than employees.export), **GAP-0097 P2** (CSV formula injection), and **GAP-0046 P1** (direct employee parent references).
- Standard employee JSON bulk import is intentionally row-level partial success with explicit success/failed/errors result; it uses company-filtered organization-name maps. Workbook validator exists but no active standard XLSX route was found; classify as Not Wired / Not Verified.
- No dedicated updateUAN batch atomicity test found. No tests executed. No app source/test/schema/SQL changes; docs only; copyAllowed=false; protected main untouched. Compliance, Employees and Reports remain Not Assessed.
- Next: shared import/export engines, bulk Attendance/Leave/Payroll operations and route-to-permission coverage; classify all-or-nothing versus explicit partial-success contracts precisely.


## LATEST HANDOFF — Cycle 01 Phase 126 (2026-12-01)

- Latest completed audit: Phase 126, shared bulk-operation contract review plus Attendance, Leave and Payroll; report `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-126.md`.
- No new GAP ID. Revalidated GAP-0046 (self-payslip user/employee company binding), GAP-0081 (salary structure ownership), GAP-0086 (payroll report child employee scope), GAP-0094 (shift reader ownership), GAP-0106 (Payroll processRun atomicity), GAP-0112 (Attendance audit_logs.meta swallowed error), GAP-0122 (Leave transition atomicity), GAP-0123 (Attendance approval atomicity), GAP-0138/GAP-0139 (Payroll correction/publication) and GAP-0142 (Compliance UAN batch).
- Bulk semantics: Employee JSON import and Attendance bulkMark expose per-row partial success; this is an explicit result contract. Compliance UAN endpoint instead performs sequential writes and returns overall 500 on a later failure, already captured as GAP-0142. Payroll processRun deletes/recreates payslips and updates run/encashment state without one transaction (GAP-0106). Leave application/status/balance/attendance transitions remain non-atomic (GAP-0122); Attendance regularization/overtime remain non-atomic (GAP-0123).
- Route review: Attendance admin actions use attendance view/create/edit guards while self-service check-in/out/regularization use authenticated employee context. Leave self-service paths are similarly auth-bound; approval/type/accrual actions have leave permission guards. Payroll run and admin mutations use create/edit/delete permissions; self-payslip routes are authenticated self-service.
- Attendance/Leave shift readers still require explicit shift.company_id defense (GAP-0094); Payroll salary structure references remain GAP-0081; self-payslip user/employee company binding remains GAP-0046.
- Attendance, Leave and Payroll ownership/integration test files exist but no tests were executed. Static review only; no app source/test/schema/SQL changes; docs only; copyAllowed=false; protected main untouched. Modules remain Not Assessed.
- Next: route-to-controller-to-service contract coverage across all mounted modules, including permission parity, principal/company binding, parameter ownership and positive/negative test mapping.


## LATEST HANDOFF — Cycle 01 Phase 127 (2026-12-01)

- Latest completed audit: Phase 127, mounted route, permission and service-contract matrix; report `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-127.md`.
- No new GAP ID. Revalidated GAP-0009 (full RBAC/self-service policy), GAP-0024 (Recruitment interview feedback), GAP-0025 (Performance ownership), GAP-0026 (Training awaiting CI/E2E), GAP-0028 (Expense upload controls), GAP-0087 (Settings GET permission omissions), GAP-0088/0089 (Automation authorization), GAP-0095 (platform-admin role-name escalation), GAP-0096 (employee export permission), GAP-0099 (public branch-link requester proof), GAP-0108 (audit company scope), GAP-0130 (Dashboard scope and permission policy).
- Standard server mounts the principal business modules; Audit and Automation use safeUse wrappers that log-and-skip module load errors rather than aborting server startup. No load error was induced; no defect assigned.
- Positive controls: Performance goal create/update/delete are auth-only self-service but service binds to authenticated employee and company-owned cycle; Training feedback/my-training paths use employee/training checks. Do not misclassify these as unscoped writes.
- Route policy gaps: Expenses receipt upload has auth + module entitlement but no explicit expenses.create guard; determine whether this is intentionally employee self-service and bind it to employee/claim workflow. Roles and Audit entitlement policy require explicit product/plan decision. Dashboard has auth only and lacks explicit module/action guard; GAP-0130 remains canonical. Recruitment feedback remains auth-only without assigned-interviewer gate (GAP-0024). Settings department/designation/branch GETs still omit settings.view (GAP-0087).
- module-entitlements.test.js tests middleware functions; ownership-regression.test.js covers selected service/controller contracts. No comprehensive route matrix test exists in inspected backend/test inventory. No tests executed; no HTTP requests; no source/test/schema/SQL changes; docs only; copyAllowed=false; main untouched. Route-level RBAC sign-off is not granted.
- Next: principal-to-active-employee binding and sensitive-response field matrix across bank, tax, identity, documents, KYC, payslips and automation outputs. Keep broad GAP-0009 open until each route has documented policy and positive/negative tests.


## LATEST HANDOFF — Cycle 01 Phase 128 (2026-12-01)

- Latest completed audit: **Phase 128**, Sensitive financial-data write authorization; report `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-128.md`.
- **GAP-0143 P1 added:** Employee bank-account POST/PUT/DELETE routes use ordinary `employees.edit`, while GET requires `employees.view_sensitive`. Account creation accepts an account number and defaults the new account to primary; Payroll bank-transfer reporting consumes the primary account. This is a source-confirmed sensitive-write authorization gap. No actual bank transfer/diversion was performed or claimed.
- Phase 128 revalidated without duplicates: GAP-0009, GAP-0046, GAP-0088, GAP-0090, GAP-0091, GAP-0136 and GAP-0137. Existing service-level company/employee/bank-child ownership checks are positive controls; they do not replace sensitive permission enforcement.
- Latest audit sequence now runs through Phase 128. Latest canonical register: `HRMS_Blueprint/37_MASTER_GAP_AND_RISK_REGISTER.md`; GAP-0143 and the Phase 128 disposition were appended. No application source, tests, schema or SQL were changed.
- Constraints unchanged: continue on `architecture/postgres-tenant-isolation`; keep `main` untouched; audit/documentation only; no code implementation, test execution, database access, SQL/migrations, deployment, payments, provider operations, backup/restore or customer-data operations without explicit authorization.
- **Next audit: Phase 129** — continue the sensitive-response matrix with Payroll payslip detail versus list response fields, TDS self-service authenticated employee/company/active-state binding, and KYC task/detail response authorization. Reuse GAP-0046, GAP-0088, GAP-0090 and GAP-0136 where applicable; assign a new ID only for a demonstrably distinct root cause.
- Test evidence remains inventory-only: no tests were executed in Phase 128. No module receives formal sign-off from static source review alone.


## LATEST HANDOFF — Cycle 01 Phase 129 (2026-12-01)

- Latest completed audit: **Phase 129**, Payroll, TDS and KYC sensitive-response principal binding; report `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-129.md`.
- Canonical register contains **143 unique sequential GAP IDs**, GAP-0001 through GAP-0143, with no missing numbers. This is a count of unique IDs ever recorded, not the count of currently open defects; superseded, duplicate and historical/closed records are included. Current canonical status must be determined from each GAP's latest disposition, not by treating every ID as open.
- Phase 128 introduced GAP-0143 P1 for missing dedicated sensitive-write permission on Employee bank-account POST/PUT/DELETE routes. Phase 129 assigned no new GAP ID and revalidated GAP-0046, GAP-0088, GAP-0089, GAP-0090, GAP-0091 and related response-minimization context.
- Latest completed audit phase is **129**. Continue with Phase 130; do not restart or repeat earlier phases.
- Constraints unchanged: continue on `architecture/postgres-tenant-isolation`; keep `main` untouched; audit/documentation only; no code implementation, test execution, database access, SQL/migrations, deployment, payments, provider operations, backup/restore or customer-data operations without explicit authorization.
- Next: remaining sensitive-response surfaces outside Employees/Payroll/KYC: reports and exports, PDF/CSV downloads, employee document/photo storage access, audit-log payloads and notifications. Reuse canonical findings where the root cause matches; assign new IDs only for demonstrably distinct defects.
- Phase 129 was static source/schema/test-inventory review only. No tests were executed; no application source/test/schema/SQL changed; docs only; `copyAllowed=false`; protected `main` untouched. No module sign-off granted.


## LATEST HANDOFF — Cycle 01 Phase 130 (2026-12-01)

- Latest completed audit: **Phase 130**, Reports, employee file visibility, audit logs and notifications; report `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-130.md`.
- No new GAP ID. Scope-expanded **GAP-0108 P1** to include mounted Audit Log list/count queries missing company_id; existing Dashboard activity scope issue remains same root cause. Revalidated GAP-0086, GAP-0037, GAP-0136, GAP-0137, GAP-0096, GAP-0097, GAP-0009 and GAP-0098.
- Positive controls: Reports routes require authentication/module entitlement/reports.view; notification configuration is company-scoped and encrypted secrets are not returned; WebSocket delivery matches full tenant/company tuple. Notification feed helper/controller appears unwired in standard server mounts and must not be treated as a live endpoint without finding a mount.
- Employee photos remain under a public static /uploads path (GAP-0037); employee document metadata response remains overly broad (GAP-0136); document verification is caller-assertable (GAP-0137). Reports payroll summary child payslip predicate remains GAP-0086.
- Latest completed audit phase is **130**. Continue with Phase 131: Expenses receipt upload/download, Assets attachments, Recruitment/application documents, Training certificates, backup/export artifacts and shared storage middleware. Trace upload/read authorization, tenant/company binding, validation, retention and deletion; reuse canonical GAPs.
- Constraints unchanged: continue on `architecture/postgres-tenant-isolation`; keep `main` untouched; audit/documentation only; no implementation, test execution, database access, SQL/migrations, deployment, payments, provider operations, backup/restore or customer-data operations without explicit authorization.
- Phase 130 was static source, server-mount, service and test-inventory review only. No tests executed; no application source/test/schema/SQL changed; docs only; `copyAllowed=false`; protected `main` untouched. No module sign-off granted.



## LATEST HANDOFF — Cycle 01 Phase 131 (2026-12-01)

- Latest completed audit: **Phase 131**, File ingress/egress, shared storage and backup artifacts; report `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-131.md`.
- No new GAP ID. Revalidated **GAP-0028 P1** (Expenses receipt upload bounds/content validation/ClamAV and company-bound receipt URL), **GAP-0009** (receipt upload lacks explicit expenses.create policy), **GAP-0035 P1** (backup dump not application-layer encrypted), **GAP-0074 P1** (OneDrive /me/drive with app-only token), **GAP-0076 P1 / GAP-0077 P1** (backup scheduler startup and minute precision).
- Positive MinIO controls: private bucket policy, UUID company/module object key and one-hour presigned GET. Runtime storage configuration and default credential status remain unverified. Assets attachment and Training certificate routes were not found; Training certificate table is schema-only in inspected module. Recruitment stores candidate resume_url metadata but no app-managed upload/download route was found.
- Latest completed audit phase is **131**. Continue Phase 132 with platform/company documents, PDF generation/download controllers, payroll payslip PDFs, compliance attachments, object-store read/delete routes and backup restore tooling. Trace access-control principal, company/object binding, signed URL issuance, encryption, retention and deletion.
- Constraints unchanged: continue on `architecture/postgres-tenant-isolation`; keep `main` untouched; audit/documentation only; no implementation, test execution, database access, SQL/migrations, deployment, payments, provider operations, backup/restore or customer-data operations without explicit authorization.
- Phase 131 was static source/schema/server-mount/test-inventory review only. No tests executed; no application source/test/schema/SQL changed; docs only; `copyAllowed=false`; protected `main` untouched. No module sign-off granted.



## LATEST HANDOFF — Cycle 01 Phase 132 (2026-12-01)

- Latest completed audit: **Phase 132**, Platform invoices, payslips, compliance filings and Form 16 output; report `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-132.md`.
- **GAP-0144 P1 added:** `POST /api/v1/compliance/tds/form16` requires `compliance.create` but returns bulk employee identity and annual salary/tax aggregates. Require a dedicated sensitive-export permission. PAN is encrypted on employee write; Form16 passes the stored value through unchanged, so do not claim plaintext PAN exposure; fix output correctness in the same remediation.
- Revalidated GAP-0009, GAP-0046, GAP-0086 and GAP-0136 response-minimization context. Platform invoice PDF is tenant-bound under tenant RLS and platform-admin guarded. Payroll `pdf_url` exists in schema/raw detail but no active Payroll PDF generation/download route was found. Compliance filing file_url is metadata only in the inspected route/service; no upload/download handler found.
- Latest completed audit phase is **132**. Continue with Phase 133: remaining sensitive export/communication paths — employee exports, dashboard/report payloads, notification/email templates, payroll publication emails, Form16 delivery/rendering and statutory filing artifacts. Reconcile classification, permission tier, recipient selection, redaction, logging and tenant/company binding.
- Constraints unchanged: continue on `architecture/postgres-tenant-isolation`; keep `main` untouched; audit/documentation only; no implementation, test execution, database access, SQL/migrations, deployment, payments, provider operations, backup/restore or customer-data operations without explicit authorization.
- Phase 132 was static source/schema/route/permission review only. No tests executed; no application source/test/schema/SQL changed; docs only; `copyAllowed=false`; protected `main` untouched. No module sign-off granted.



## LATEST HANDOFF — Cycle 01 Phase 133 (2026-12-01)

- Latest completed audit: **Phase 133**, Employee exports, dashboard payloads and payroll/email delivery; report `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-133.md`.
- **GAP-0145 P2 added:** Payroll publishRun calls sendPayslip without pdfBuffer; email claims a PDF is attached but no attachment is added. Generate and pass the employee-specific PDF or correct the email copy.
- **GAP-0146 P2 added:** shared email templates interpolate user-controlled employee names/reasons into HTML without contextual escaping. Add common escaping and malicious-input regression tests.
- Expanded **GAP-0086 P2** to cover payroll publication's runId-only payslip/employee recipient query, in addition to Reports/Compliance child readers. Revalidated GAP-0139, GAP-0096, GAP-0039/GAP-0097, GAP-0108, GAP-0130 and GAP-0144.
- Latest completed audit phase is **133**. Continue with Phase 134: logger payloads and exception paths, audit before/after values, email/SMS provider error responses, upload/URL logging and user-controlled HTML/URL fields across remaining modules. Reuse canonical GAPs where root cause matches.
- Constraints unchanged: continue on `architecture/postgres-tenant-isolation`; keep `main` untouched; audit/documentation only; no implementation, test execution, database access, SQL/migrations, deployment, payments, provider operations, backup/restore or customer-data operations without explicit authorization.
- Phase 133 was static source/route/service/template review only. No tests executed; no application source/test/schema/SQL changed; docs only; `copyAllowed=false`; protected `main` untouched. No module sign-off granted.



## LATEST HANDOFF — Cycle 01 Phase 134 (2026-12-01)

- Latest completed audit: **Phase 134**, Logging, audit payloads and provider error handling; report `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-134.md`.
- **GAP-0147 P2 added:** application logs include unmasked employee names, email addresses and phone numbers in routine/error paths; Winston has no central PII/secret redaction. Mask identifiers and sanitize nested error/provider metadata.
- Revalidated **GAP-0128 P1 / GAP-0129 P2** SMTP TLS verification and transporter cache; revalidated **GAP-0146 P2** email HTML escaping. Legacy generic auditMiddleware stores full req.body but no active caller/mount was found; treat as dormant. Active employee audit writer records selected values; unmask logs field names only.
- Latest completed audit phase is **134**. Continue with Phase 135: inbound trust boundaries and user-controlled URL/HTML fields — webhook payload/error handling, import parsers, KYC upload temp-file lifecycle, user profile links, external URL consumers, redirects and provider callbacks. Reuse canonical GAPs where root cause matches.
- Constraints unchanged: continue on `architecture/postgres-tenant-isolation`; keep `main` untouched; audit/documentation only; no implementation, test execution, database access, SQL/migrations, deployment, payments, provider operations, backup/restore or customer-data operations without explicit authorization.
- Phase 134 was static logger/audit-helper/provider-error review only. No tests executed; no log files, emails/SMS/provider/SMTP, DB/audit data or deployment filesystem accessed; no application source/test/schema/SQL changed; docs only; `copyAllowed=false`; protected `main` untouched. No module sign-off granted.



## LATEST HANDOFF — Cycle 01 Phase 135 (2026-12-01)

- Latest completed audit: **Phase 135**, KYC uploads, GST public endpoints and inbound trust boundaries; report `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-135.md`.
- **GAP-0148 P1 added:** KYC Multer disk write runs before HR-role check; non-HR authenticated requests and multiple early-return paths leave temp files. Move role check before upload and guarantee finally cleanup.
- **GAP-0149 P1 added:** KYC ZIP parser reads expanded XML fully into memory with no expanded-size, entry-count or compression-ratio limits.
- **GAP-0150 P1 added:** GST router is mounted without authentication/rate limits; Playwright trigger tasks remain in an unbounded Map; task status has no owner binding; optional audit tenant attribution accepts caller-supplied tenantId.
- Positive control: Razorpay webhook verifies raw-body HMAC and uses durable event inbox/payload digest. Revalidated GAP-0099 as related but distinct public endpoint abuse.
- Latest completed audit phase is **135**. Continue with Phase 136: import parsers, redirects/callback URLs, user-configured webhooks, external URL fetches, KYC worker browser navigation/downloads and remaining task-status endpoints. Reuse canonical GAPs where root cause matches.
- Constraints unchanged: continue on `architecture/postgres-tenant-isolation`; keep `main` untouched; audit/documentation only; no implementation, test execution, database access, SQL/migrations, deployment, payments, provider operations, backup/restore or customer-data operations without explicit authorization.
- Phase 135 was static source/middleware-order/parser review only. No tests executed; no uploads/ZIP parsing/GST/browser/webhook/provider/DB/audit-data operations; no application source/test/schema/SQL changed; docs only; `copyAllowed=false`; protected `main` untouched. No module sign-off granted.


- **Duplicate crosswalk update:** seven confirmed duplicate IDs have one remediation each, including GAP-0154→GAP-0089; GAP-0052 remains scope expansion under GAP-0006; GAP-0059 remains residual under GAP-0032; GAP-0030 is not a defect under frozen architecture; GAP-0033 is source-superseded with runtime acceptance separate.
- **Module 00 reconciliation closure:** 154/154 IDs mapped; 143 canonical finding/workstream groups after explicit duplicate/scope/supersession crosswalk; 6 intentional cross-cutting workstreams. Source/test/runtime status revalidation remains a separate full-audit task; no module or finding is newly verified closed.


## LATEST AUTHORITATIVE HANDOFF — Correction implementation plan finalized (2026-12-07)

- Working repository: `Krinki-dev/HRMS`; working branch: `architecture/postgres-tenant-isolation`; protected `main` remains untouched.
- Correction implementation plan: `HRMS_Blueprint/cycles/CYCLE-01-CORRECTION-IMPLEMENTATION-PLAN-PHASE-141.md`.
- Plan covers Waves 0–6: exact-head/Phase 140 verification; P0 tenant identity, PostgreSQL migration, isolation, provisioning and backup/restore; P1 auth/RBAC/KYC; transaction integrity; files/imports/exports/privacy/egress; P2 modules; release gates.
- Inventory reconciliation: 154 historical GAP IDs → 143 canonical finding/workstream groups after duplicate/scope/supersession crosswalk. Do not treat 143 as 143 open bugs. Revalidate source/status before each implementation task.
- GAP-0154 is a historical alias/subset of GAP-0089; do not create a second KYC cancellation fix.
- Phase 140 GAP-0120: implementation and CI wiring recorded; status remains Implemented — Awaiting Verification. Exact-head Backend Tests and Tenant Migration PostgreSQL Integration and disposable PostgreSQL bootstrap/upgrade behavior must pass before closure.
- **Implementation has not started in this planning session.** Next exact task: HRMS-CORR-001 — refresh branch head, inspect Phase 140 diff, verify exact-head CI; fix failures before moving to P0 corrections.
- No app source/tests/schema/SQL/database/deployment/provider/payment/customer data changed or accessed in this planning session. No module sign-off granted.
- Continue with the existing PostgreSQL-only modular monolith and owner-approved product decisions. Keep main untouched. Production DB migration, deployment, live payment, destructive action and credential changes require separate explicit approval.


## 2026-12-07 — Phase 141 Wave 0 implementation completed; P0 Wave 1 resumed
- Latest verified source/test code SHA for HRMS-CORR-001: `104fed94052ac9384acdcd636dc1c093c999b020`.
- Fixes: `backend/prisma/central_schema.sql` — corrected immutable trigger function dollar quoting, moved `update_updated_at_column()` before its first trigger, corrected its dollar quoting; `backend/test/central-rls-policy-upgrade.integration.test.js` — removed an extra closing parenthesis that prevented the RLS integration test file from parsing.
- Exact-head CI: Backend Tests run 2096 success (300/300, 0 failed, 0 skipped); Tenant Migration PostgreSQL Integration run 1444 success. Both Central KYC upgrade-path and fresh-bootstrap CRUD/isolation tests passed. GAP-0120 is Verified Closed for source + disposable PostgreSQL CI only. No production DB/catalog, deployment or live migration was accessed.
- Documentation updated: consolidated GAP register, implementation progress, module completion tracker, Phase 141 plan, master execution continuity plan and index.
- HRMS-CORR-002 / P0 revalidation started. Current checked source: operational Prisma schema declares PostgreSQL; backend package still exposes `migrate: npx prisma migrate dev`; `backend/db-migrations/README.md` clearly separates Central and tenant-operational databases and says tenant-operational migrations are not yet applied. GAP-0003 remains Open until the exact migration directory/history is inventoried and a reviewed PostgreSQL baseline + fresh-install/upgrade test exists. Do not run `migrate dev`, `migrate reset`, `db push`, or any migration against customer/production databases.
- Current P0 register: GAP-0001 Fixed — Awaiting real HTTP/PostgreSQL/browser auth E2E; GAP-0002 Open pending exhaustive two-company isolation; GAP-0003 Open pending canonical PostgreSQL migration baseline; GAP-0004 Partially implemented pending full disposable Central+tenant lifecycle and paid-promotion proof; GAP-0006 Open pending shared-tenant backup/restore strategy and restore drill. GAP-0005 is P1 and remains open for expired-lease recovery/retry.
- Next safe task: continue HRMS-CORR-002 source inventory for migration history, identity/storage provisioning and recovery; no production DB operation is authorized.


## LATEST AUTHORITATIVE HANDOFF — Cycle 01 Phase 142 (2026-12-14)

- Current canonical branch: `main`; audited source SHA: `0f2c639b56d8ccfbb106b0000ba0308b64617bdc`. The 2026-12-10 engineering handover supersedes older branch references in historical audit notes.
- Latest source review: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-142.md`, HRMS-CORR-002 P0 tenant/identity/migration/recovery disposition.
- GAP-0001 remains Fixed — Awaiting real HTTP/PostgreSQL/browser E2E. GAP-0002 remains Open pending exhaustive two-company operational coverage. GAP-0003 remains Open P0: 82 Prisma models vs 76 legacy T-SQL CREATE TABLE statements; six models absent; no canonical PostgreSQL tenant migration history. GAP-0004 remains Partially implemented: signup/lease/seed/activation exists, paid shared-to-dedicated path remains inventory-only. GAP-0005 is Partially implemented: manual Platform Admin recovery queue/retry exists, but no autonomous worker or database-backed crash/concurrency proof. GAP-0006 remains Open P0: shared/Central/MinIO backup and verified restore are absent; deletion remains fail-closed.
- Corrected stale source documentation: the storage resolver is wired into tenant middleware; `npm run migrate` uses the PostgreSQL migration guard (which blocks because canonical history is absent), not `prisma migrate dev`.
- Exact audited SHA CI: Backend Tests run 48542040766 success; Tenant Migration PostgreSQL Integration run 48542040733 success. These are pre-Phase-142 docs-only runs and do not close the listed acceptance gaps.
- Phase 142 was static source/schema/migration-history/test-inventory review only. No tests were executed in this session; no application source/test/schema/SQL/migration changed; no DB, backup, restore, deployment, payment/provider or customer-data operation. No module sign-off granted.
- Next: continue HRMS-CORR-002 by generating and reviewing a candidate PostgreSQL baseline in an isolated disposable build, then add clean-install/upgrade tests and two-company isolation/lifecycle integration coverage. Never run legacy MSSQL history or an unreviewed migration against customer/production databases.


## Phase 142 follow-up — baseline workflow and missing-model classification
- Verified `.github/workflows/postgres-baseline.yml` already provides a manual review-only candidate generator: Prisma validate → `migrate diff --from-empty` → disposable PostgreSQL 16 apply → schema equivalence diff → artifact upload. It was not triggered for the audit SHA and no candidate SQL was inspected.
- Refined the six-model legacy migration mismatch: `employee_addresses`, `employee_education`, `employee_family`, `employee_prev_employment`, and `employee_onboarding_draft` are referenced by active mounted Employee routes/services. The operational `backup_config` model is not used by the active backup service path reviewed, which queries Central `backup_config`; classify explicitly before baseline approval.
- This addendum is source/test-inventory only. No tests, DB operations, migration, backup, restore or deployment were performed.


## Phase 142 CI follow-up — 2026-12-14
- Documentation follow-up commit `05e7d50a7abedf9bc0a7e4d264f7aa3fddf9cbe3` preserved all application source/tests/schema/SQL; GitHub Actions ran on this code-identical source state.
- Backend Tests run **49201689532**: **411 passed, 0 failed, 0 skipped**.
- Tenant Migration PostgreSQL Integration run **49201689439**: success; PostgreSQL migration inventory integration, Platform Admin audit RLS integration and provisioning queue PostgreSQL integration steps all succeeded.
- Subsequent commits `ddc42a803302a5d5be47872c2a1e5c462ce9cd26` and `92af2f5d622632581ee58f0b43c4da51d62dd02a` only align documentation/branch policy and refresh the index date; no application code changed after the tested commit.
- These green suites are useful regression evidence, but they do not create the missing canonical tenant migration baseline, exhaustive two-company isolation suite, full signup/paid-promotion lifecycle proof or backup restore drill. GAP-0001–0006 dispositions remain unchanged.
