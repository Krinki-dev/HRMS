# Cycle 01 — Phase 101: P1 subscription pricing, Trial entitlements and calendar expiry review

**Date:** 2026-12-01  
**Repository:** Krinki-dev/HRMS  
**Branch:** architecture/postgres-tenant-isolation  
**Scope:** Static source/test review reconciled against explicit owner product decisions for pricing, Trial entitlements and subscription expiry. No tests or payment operations.

## 1. Executive result

Phase 101 re-fetched plan pricing, Trial entitlement builder, subscription activation, calendar renewal helper, relevant tests and the owner decision record. Three canonical findings were refined: GAP-0079, GAP-0080 and GAP-0101.

The current source still conflicts with explicit owner direction:
- fixed plans with no employee-count caps or overage;
- 90-day Trial with all standard HRMS features enabled and no employee-count cap;
- clamped calendar-month expiry behavior should be consistent for initial activation and renewals.

No new finding was created and no finding was closed.

## 2. GAP-0079 — Fixed plan pricing versus employee overage

Owner decision A1/A2/A5 in 34_OWNER_DECISIONS_AND_RECOMMENDATIONS.md explicitly supersedes older pricing text: fixed subscription plans, no employee-count limit in any plan, and no employee overage or automatic plan upgrade based on employee count.

Current plans.service.js still stores employee_cap and per_employee_excess_paise in plan definitions and calculatePriceFromCatalog adds excessPaise whenever employeeCount exceeds employee_cap. The pricing helper therefore contradicts the approved product policy even though the existing tests do not directly assert the overage calculation.

**Acceptance:** remove employee-count caps and overage from plan catalog, checkout, renewals, invoices and UI. Keep transparent infrastructure fair-use limits separate from employee count; allow separately quoted Enterprise capacity where measurable infrastructure needs justify it. Add tests proving employee count never changes fixed plan price.

## 3. GAP-0080 — Full-feature 90-day Trial

Owner decision A1/A2 states a 90-day Trial with all product features enabled, no feature restrictions and shared operational public storage.

Current buildTrialPlanEntitlements selects only the paid catalog plan's included_modules plus caller-selected add-ons. It also persists that plan's employee_cap and per_employee_excess_paise. activateTrial applies exactly those modules and pricing settings. The current subscription-entitlements.test.js explicitly expects the selected plan modules plus selected add-ons, rather than the full standard feature set.

The controller comment also says registration controls trial duration (90 days managed cloud, 14 days self-hosted). The current owner record's 90-day direction should be reconciled with the supported deployment modes and represented consistently in the product policy; this phase did not infer approval to alter self-hosted duration beyond the recorded owner decision.

**Acceptance:** derive Trial entitlements from the complete approved standard module/feature catalogue, not the selected paid plan. No employee cap or overage during Trial. Keep Trial in shared public storage, enforce server-side 90-day expiry for the owner-approved scope, and retain infrastructure fair-use controls separately. Add tests for all standard features enabled, no employee cap, expiry and paid-only infrastructure gating.

## 4. GAP-0101 — Initial subscription calendar-month overflow

Initial paid activation in payment.controller.js computes expiry using Date.setMonth. JavaScript can overflow dates such as January 31 into March when adding one month. The shared billingRenewal.addCalendarMonthsClamped helper correctly clamps month-end dates and is covered by billing-renewal.test.js, but initial activation does not use it and has no corresponding edge-case test.

**Acceptance:** use the shared clamped calendar-month helper for initial activation and renewals. Test January 29–31, leap day, short months, 1/6/12/24-month terms and UTC/timezone boundaries.

## 5. Test evidence and limitations

- plan-pricing.test.js covers catalog/add-on/discount validation but does not assert the owner-approved no-employee-overage rule.
- subscription-entitlements.test.js asserts selected plan modules plus add-ons and employee pricing fields for Trial, which conflicts with the full-feature/no-cap owner decision.
- billing-renewal.test.js proves clamped renewal helper behavior, but not initial paid activation.
- Tests were inspected, not run.

## 6. Safety

No application source, test, Prisma schema, SQL or migration file was changed. Only audit documentation was updated. No tests, server boot, HTTP request, database operation, SQL execution, migration, live payment/provider call, backup/restore, deployment, credential access or destructive operation occurred. main remains untouched; copyAllowed=false.

**Phase 101 conclusion:** fixed pricing and full-feature Trial requirements remain unimplemented in the current source; initial paid expiry still lacks month-end clamping. Full audit and release readiness remain In Progress.
