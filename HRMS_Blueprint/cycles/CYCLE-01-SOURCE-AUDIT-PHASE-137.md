# Cycle 01 — Source Audit Phase 137: Tenant SMTP outbound destination boundary

- **Date:** 2026-12-03 (Asia/Kolkata)
- **Branch:** `architecture/postgres-tenant-isolation`
- **Mode:** Static route, configuration and transport review
- **Protected branch:** `main` untouched
- **Application source/tests/schema/SQL:** unchanged

## Scope

Continue outbound URL/network trust-boundary review for tenant-configured SMTP. Trace the settings permission gate, configuration persistence, test-email network call and normal notification transport selection.

## Evidence inspected

| Artifact | Blob SHA | Review |
|---|---|---|
| `backend/modules/notifications/notification.routes.js` | `67c42ce109d88ac8286a73808ce7d1a186dddd37` | Auth + `settings.edit` routes for save/test |
| `backend/modules/notifications/notification.config.service.js` | `7a963f1b197d1a4668b7ebdae3ea753c42f41dd6` | Persists tenant host/port and creates Nodemailer transport |
| `backend/shared/utils/emailService.js` | `e62ebc76d0c5a0669ede23f1afe93e22faccc2eb` | Sends routine email through verified tenant SMTP config |
| `backend/shared/middleware/permission.js` | `abd655f6c82bcf9728639cefe0b993712e654130` | Permission enforcement helper |
| `backend/server.js` | `681496f2a86b4ca6ed7d17eb5c91ecae6a63b06c` | Global middleware and route mounts |

## Finding

### GAP-0153 — P1 — Tenant SMTP configuration can initiate outbound connections to unvalidated destinations

**Source evidence**
- `PUT /api/v1/config/notifications/notifications` requires authentication and `settings.edit`, then passes request body to `saveConfig`.
- `saveConfig` persists `emailHost` and numeric `emailPort` without validating hostname syntax, resolving DNS, rejecting loopback/private/link-local/metadata addresses, or checking an approved destination policy.
- `POST /api/v1/config/notifications/notifications/test` and `/test-email` require the same permission and call `sendTestEmail`.
- `sendTestEmail` constructs a Nodemailer transport directly from the persisted host/port and calls `transporter.verify()` and `sendMail()`. No explicit outbound destination policy is applied in this path.
- Routine `emailService.getSmtpConfig` selects tenant SMTP configuration when `email_verified` is true, then `send()` creates a transport and sends outbound messages to that host.
- The application therefore initiates network connections to a tenant-controlled host/port from the shared application runtime. The permission gate limits who can configure/test it but does not constrain the destination.

**Impact / confidence**
A user with tenant `settings.edit` can configure an SMTP host pointing at an internal/private/link-local service and trigger an outbound connection through the application. This creates an SSRF/network-probing boundary and may expose internal service banners or protocol behavior. No private address was contacted and no internal service was probed. Exploitability depends on deployment network reachability and egress policy, which were not inspected.

**Required fix**
1. Define an explicit SMTP destination policy for managed cloud deployments. Reject loopback, private, link-local, multicast, reserved and cloud metadata destinations after DNS resolution; re-check resolved IPs at connection time to mitigate DNS rebinding.
2. Restrict allowed ports/protocols and impose connection, greeting, TLS and overall timeouts.
3. Preserve customer-hosted/offline deployment support through an explicit operator-controlled policy, not a tenant-controlled bypass in shared SaaS.
4. Enforce the same policy for test-email and normal email delivery. Do not rely only on the UI or `settings.edit`.
5. Keep certificate verification enabled; the existing TLS verification issue remains GAP-0128 and is not merged into this finding.

**Acceptance**
- Tests reject localhost, RFC1918, IPv4/IPv6 link-local, loopback, metadata, reserved and DNS names resolving to blocked ranges.
- DNS rebinding / multiple A and AAAA responses are handled safely.
- A permitted public SMTP host can pass a controlled test.
- Tenant cannot bypass policy by saving settings directly or calling the test route.
- Customer-hosted mode only permits private SMTP when explicitly enabled by deployment policy.
- No SMTP network request is made for a blocked target.

## Negative checks / boundaries

- The platform-admin SMTP test route accepts a host from the request body but is behind the platform-admin router guard; this phase does not treat a platform administrator as an untrusted tenant actor.
- The public GST and postal-code lookup paths use fixed external HTTPS hostnames; user values are path parameters validated as GSTIN/pincode, not arbitrary URL destinations.
- No arbitrary HTTP fetch, SMTP connection, DNS lookup, private-network probe, email/SMS send or customer data access was performed.
- Existing GAP-0128 covers disabled SMTP certificate verification; GAP-0129 covers transporter-cache key invalidation. This new finding is specifically destination/egress policy.
- No tests were executed. No application source, test, Prisma schema, SQL, database, deployment, payment or credential was changed.

## Next bounded action

Add SMTP destination policy to the security architecture and implementation plan; do not weaken customer-hosted/offline support. Verify the policy in a disposable network/test harness before enabling tenant SMTP in managed cloud.
