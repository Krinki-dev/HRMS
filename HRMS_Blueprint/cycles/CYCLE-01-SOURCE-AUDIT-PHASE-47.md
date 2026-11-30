# Cycle 01 — Phase 47 Source Audit: Billing, Razorpay Settlement and Subscription Calendar Arithmetic

**Date:** 2026-11-30  
**Branch:** `architecture/postgres-tenant-isolation`  
**Scope:** Trace standard subscription/payment route wiring, authenticated tenant resolution, Razorpay order and webhook settlement, invoice-payment verification, and paid-through date calculation.  
**Method:** Static source inspection only. No gateway requests, HTTP requests, payment actions, tests, database connections or mutations were performed.

## 1. Executive result

The mounted Razorpay subscription flow contains several positive controls: tenant identity is resolved from authenticated Central identity for ordinary users; payment orders are persisted; browser verification checks the signature and independently fetches order/payment state from Razorpay; the server-created order snapshot is checked; and webhook payload signatures are verified against captured raw bytes with a durable event inbox.

One additional billing correctness issue was confirmed:

- **GAP-0101 (P2) — Subscription paid-through date can roll into the wrong calendar month.** `verifySubscription` computes expiry with JavaScript `Date.setMonth`. When the current day does not exist in the target month, JavaScript rolls the date into the following month (for example, January 31 + one month can become March 3 in a non-leap year). The billing-renewal module already contains a clamped calendar-month helper, but the initial paid-subscription activation path does not use it. This can grant an unintended term length and make the stored expiry/invoice period inconsistent with the intended billing duration.

Phase 46 GAP-0100 remains open: the tenant Admin role and caller-selected tenant ID issue in platform subscription administration was revalidated in the mounted route/controller chain.

## 2. GAP-0101 (P2) — Month-end rollover in paid subscription expiry

**Status:** Open — source-confirmed date-arithmetic defect; tests not run.

### Evidence

- `backend/modules/platform/payment.controller.js`, `exports.verifySubscription`: after server-side Razorpay order/payment and stored-snapshot validation, the code computes:
  `const expiry = new Date(); expiry.setMonth(expiry.getMonth() + Number(snapshot.billingMonths));`
- The computed value is persisted as `tenants.plan_expires_at` and as the paid invoice `period_end`.
- `backend/modules/platform/billingRenewal.js` already implements `addCalendarMonthsClamped(value, months)`, which clamps the target day to the last valid day of the target month and uses UTC calendar arithmetic.
- The renewal path uses that helper, while initial paid activation uses native `setMonth`, so first-term and renewal date arithmetic are inconsistent.

### Impact

A payment verified on a month-end date can receive an expiry that spills into the month after the intended target month. The effect is not a payment-integrity bypass, but it can alter entitlement duration, suspension/renewal timing and invoice period dates. The exact number of affected historical subscriptions is Unknown / Not Verified.

### Required correction

- Use one canonical, explicitly defined calendar-month policy for initial paid activation and subsequent renewal.
- Reuse or adapt `addCalendarMonthsClamped` with a deliberate timezone contract (prefer UTC or a documented billing timezone); do not mix local-time `setMonth` with UTC renewal calculations.
- Add deterministic tests for Jan 29/30/31 into February (leap and non-leap years), 30th/31st into 30-day months, year boundaries, 1/6/12/24-month terms, and timezone/DST boundaries.
- Verify invoice `period_start`/`period_end`, tenant `plan_expires_at`, renewal invoice start/end and subsequent expiry all use the same policy.
- Preserve existing paid invoice/order snapshots; any correction to existing customer expiry dates requires a separate owner-approved reconciliation plan. No historical billing records were changed.

## 3. Razorpay route and settlement review

### Mounted route evidence

- `backend/server.js` mounts `subscription.routes.js` at `/api/v1/platform/subscribe`.
- `subscription.routes.js` mounts authenticated tenant checkout endpoints `/order`, `/verify`, `/my-subscription`, `/my-invoices`, and invoice pay/verify routes.
- Razorpay webhook is public at the route layer, as required for provider callbacks, and delegates to signature verification before processing.
- PhonePe/JioPay checkout and callbacks return disabled/not-configured responses in the inspected controller paths; no active alternate gateway settlement was identified in those paths.

### Positive controls observed

- `resolveCentralTenantId(req)` uses `req.user.centralTenantId` for ordinary users; platform tenant selection is restricted to the Central `is_platform_admin` identity and resolved tenant context.
- `createSubscriptionOrder` rejects unsupported gateway/automatic renewal, calculates price server-side, stores the selected plan/add-on/term/price snapshot in a tenant-scoped payment order, and checks paid-storage readiness before order creation.
- `verifySubscription` checks Razorpay signature for browser verification, looks up the stored order under the authenticated tenant, fetches the order and payment from Razorpay, checks captured state, amount, currency, order ID, tenant note and purpose, and validates the stored snapshot against the registered order.
- Entitlement activation, captured-order claim, paid invoice creation and payment-order invoice linking occur in one Central transaction with explicit tenant context.
- Razorpay webhook verifies the signature against `req.rawBody`, requires provider event ID, hashes payload bytes, persists a durable event inbox row, handles duplicate event IDs/payload mismatches, and delegates settlement to the same verification handlers.
- Standard server middleware captures raw request bytes for the Razorpay webhook path before settlement.

These are static source observations, not proof of production configuration or successful live payment processing.

## 4. Dormant helper boundary

The payment controller also exports `validateBankDetails`, `getBankTransferFile`, and automated payout handlers. The inspected standard `subscription.routes.js` does not mount the bank-detail, bank-transfer-file or payout-initiation helpers; payout handlers return disabled responses. Treat the unmounted bank helpers as dormant code requiring a fresh route-wiring check before future activation, not as confirmed active HTTP vulnerabilities.

## 5. Revalidated open issue

**GAP-0100 (P1) remains open:** `subscription.routes.js` uses `restrictTo('super_admin', 'Admin')` for platform subscription administration. The controller trusts URL `:tenantId` when setting `withTenantRLS` context and does not bind it to the caller's authenticated Central tenant or platform-admin identity. A tenant Admin can target another tenant's pricing/invoice/PDF paths at the source authorization layer. Fix with the centralized Central-indexed platform-admin guard, or strictly derive and bind tenant self-service identity before RLS context selection.

## 6. Reviewed source blob SHAs

| File | Blob SHA |
|---|---|
| `backend/modules/platform/payment.controller.js` | `f54f35bfb8b973e8d3cadaa2d5470210613b2704` |
| `backend/modules/platform/subscription.routes.js` | `0e51eb72c46d23588198b603694edea298cf84f2` |
| `backend/modules/platform/subscription.controller.js` | `f246107764c80234fc96be93a7f61e2b363527d0` |
| `backend/modules/platform/billingRenewal.js` | `e02ada67ad63b1dea9fc40f363be139302dc3bef` |
| `backend/modules/platform/billing.service.js` | `27fcbcc38009a5f09a4d234094f8a8c47dc74bbb` |
| `backend/modules/platform/billing.cron.js` | `2797dae4022827410941898f72e351f8f8e0893d` |
| `backend/shared/utils/tenantResolver.js` | `85a8758a2400316f2d563962beb4db0065ce9e59` |
| `backend/shared/utils/rlsContext.js` | `ef1e1ac216d2dfce0ac204e1d3d8dc1f069cd937` |
| `backend/server.js` | `681496f2a86b4ca6ed7d17eb5c91ecae6a63b06c` |

## 7. Test and safety status

- No tests executed; no live HTTP/gateway request, exploit attempt, payment, database query or mutation was performed.
- No application code, test files, database, SQL/DDL, migrations, deployment, credentials or customer data changed.
- `main` remains untouched.
- Exact-head CI is Not Verified unless a current workflow result is separately observed.
- HRMS-D-004 and the full source audit remain In Progress. Implementation remains blocked pending full audit and task-level plan verification.

## 8. Next audit work

1. Continue review of platform routes and all request-controlled tenant identifiers passed to Central RLS helpers.
2. Finish platform admin raw SQL/service review, including tenant notification configuration and deletion/lifecycle routes.
3. Continue the remaining operational 82-model query-path ledger and import/export/worker paths.
4. Once source coverage is complete, reconcile findings against owner decisions and independently verify implementation tasks before any code changes.
