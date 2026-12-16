# 07 — FROZEN DECISIONS
> Part of HRMS Blueprint | [← Back to Index](./00_INDEX.md)
> ⚠️ PASTE THIS AT THE START OF EVERY NEW AI CHAT ⚠️
> Last Updated: 2026-11-25 | Version: 5.0 — latest override section is authoritative

---


## AUTHORITATIVE DECISION OVERRIDES — 2026-11-25

The decisions below supersede contradictory older lines later in this document and older June 2026 blueprint files.

### Database and tenant storage
- Database engine: PostgreSQL ONLY. MySQL, MSSQL/SQL Server and SQLite are not supported target engines.
- Storage modes: managed cloud, external_cloud and local PostgreSQL only. Hybrid sync/failover is rejected and is not promised.
- Managed-cloud Free/Trial: shared `public` schema with mandatory company-level isolation. Managed-cloud paid plans: UUID-derived dedicated schema after a verified data migration. Customer-managed local/external PostgreSQL: dedicated customer-owned database regardless of subscription tier. Platform-managed dedicated database: Enterprise-only.
- Free and Trial customers share the tenant operational public schema.
- Every Paid customer receives an individually isolated schema derived from immutable Central tenants.id; optional Enterprise dedicated PostgreSQL database/instance requires separate approval.
- Client-hosted/offline PostgreSQL remains a product requirement.
- Public signup for customer-managed `local` / `external_cloud` PostgreSQL is disabled by default until the server deployment has a verified outbound network policy blocking loopback, link-local, cloud metadata and unauthorized private infrastructure destinations. Enable only with `CUSTOMER_DATABASE_CONNECTIONS_ENABLED=true` after infrastructure verification; URL syntax checks or one-time DNS resolution are not sufficient SSRF protection.
- Central tenants.id and operational companies.id are different UUIDs. Application context and JWTs must carry tenantId and companyId separately.
- The existing tenant Prisma migration directory declares MSSQL and must NOT be run against PostgreSQL. Build a new reviewed PostgreSQL baseline first.

### Payments and activation
- Razorpay only at launch; manual renewal. PhonePe, JioPay, automated payouts and any unverified callback path remain disabled.
- Paid entitlements must not activate until captured payment is verified AND dedicated PostgreSQL schema provisioning/migration/data validation has completed.
- No client-side mock payment success.

### Shared schema security
- Central RLS transaction helper remains required for Central tables.
- Shared operational public schema must receive a complete tenant/company isolation design and verification before Free/Trial tenants are placed in it.
- Explicit company_id filters remain mandatory; app DB role must not bypass RLS.

### Product and data policy conflicts that require owner decision
- Employee count: older plan text says 25 included plus overage; another older rule says unlimited employees. Do not treat either as final until owner resolves 34_OWNER_DECISIONS_AND_RECOMMENDATIONS.md.
- Trial: older 90-day auto-trial language conflicts with Free signup/explicit activation. Use the owner decision record.
- Normal deletion remains soft-delete. Permanent account erasure is a separate governed workflow, not a blanket ban; record-class retention and legal hold must be verified.
- Do not claim one blanket seven-year retention period is legally applicable to every HR, identity, recruitment and operational record without record-specific legal verification.

### Verification and safety
- Central schema upgrade and Central KYC tenant-isolation migration have NOT been applied by this development work. Prior schema inspection found `storage_tier` absent; re-check the live Central schema and apply reviewed migrations only after backup/approval. Tenant operational migrations remain unapplied.
- No tenant schema cleanup, production migration, live payment or deployment is authorized by this document.
- Never use commit messages alone to assert a feature exists; verify code, callers, tests and runtime behavior.

## THIS IS AN HRMS SAAS PRODUCT

```
Product Name:   Configurable via PRODUCT_NAME env var (never hardcoded)
                Default display: "HRMS" until set by owner
                Used everywhere: login, emails, invoices, billing, "Powered by ___"
Product Domain: Configurable via PRODUCT_DOMAIN env var
Target Market:  India only
Currency:       INR only — INTEGER paise always (149900 = ₹1,499.00)
Timezone:       IST only (Asia/Kolkata)
Language:       English only
Type:           Web-first multi-tenant SaaS + independent self-hosted/offline deployment; desktop wrapper is Phase 2 and not implemented
Resellable:     Yes — full white label support
Developer:      Solo developer
Phase 1:        Web browser (production-live)
Phase 2:        Tauri desktop (Windows) + React Native mobile
```

---

## ✅ TECH STACK — FROZEN

```
Frontend:       React 18 + Vite + Tailwind CSS
Build tool:     Vite (dev on localhost:5173)
Desktop:        Tauri — Phase 2 only (not yet implemented)
Backend:        Node.js + Express (port 5001)
ORM:            Prisma v6 (two schema files / logical clients)
DB Engine:     PostgreSQL ONLY across all supported deployment topologies
DB Options:     No MySQL, MSSQL/SQL Server or SQLite runtime support
File Store:     MinIO (self-hosted, S3-compatible)
Automation:     Playwright + playwright-extra stealth
Job Queue:      BullMQ + Redis (ioredis)
Validation:     Zod
Auth:           Custom JWT (Bearer access token + httpOnly refresh cookie)
CSRF:           X-CSRF-Token / XMLHttpRequest header
Error Logging:  Winston (file + console) → GlitchTip planned
Hosting:        Oracle Cloud Free Tier (Mumbai, production)
Payments:       Razorpay only for launch; manual renewal
SMS:            Fast2SMS + MSG91 (configurable)
WhatsApp:       WhatsApp Business API (configurable)
Email:          Nodemailer + SMTP (per-tenant config)
PDF:            pdfkit
CSV:            json2csv
Excel:          SheetJS
Charts:         Recharts
OCR:            tesseract.js + jimp
Logging:        Winston (winston@3.13.0)
Mobile:         React Native — Phase 2 only
```

---

## ✅ ARCHITECTURE — FROZEN

```
Pattern:          Modular Monolith
Multi-tenant:     Free/Trial customers share the tenant operational public schema; every Paid customer gets a dedicated PostgreSQL schema. A dedicated PostgreSQL database/instance is an optional separately approved Enterprise tier.
DB Modes:         cloud | external_cloud | local (PostgreSQL only)
Hybrid sync/failover: Rejected — no local/cloud data synchronization mode
Schema isolation: tenant.schema_name → appends ?schema=<name> to DB URL
Cloud/local sync: Not implemented; no conflict-resolution or primary-wins behavior is promised
Pagination:       Cursor-based ONLY — never offset, never
Soft delete:      ONLY — never hard DELETE queries, never
Money:            INTEGER in paise only — never float, never decimal
Dates:            Always UTC stored in DB, convert to IST on frontend
API:              REST only, versioned /api/v1/
Response:         Always { success, data, message } — no exceptions
Error codes:      Always ERR_* prefixed code strings
```

---

## ✅ PRICING & PLANS — FROZEN (from modulePricing.js)

### Core Rules
```
✅ NO hardcoded plan tiers — all configurable via tenant_pricing_configs
✅ Base price: ₹1,499/month (149,900 paise) for up to 25 employees
✅ Per-employee overage: ₹50/month/employee above cap (5,000 paise)
✅ Market capture: give payroll + compliance in base plan
✅ Upsell: recruitment, performance, training, expenses, assets
```

### Module Pricing (from modulePricing.js — in paise)
```
Per Employee Per Month:
  payroll:     ₹30/emp   (3,000 paise)
  compliance:  ₹18/emp   (1,800 paise)
  fieldforce:  ₹25/emp   (2,500 paise)

Flat Fee Per Month:
  recruitment: ₹1,200    (120,000 paise)
  performance: ₹900      (90,000 paise)
  training:    ₹700      (70,000 paise)
  expenses:    ₹600      (60,000 paise)
  ai:          ₹750      (75,000 paise)
```

### Discount Tiers
```
6 months:       5% discount
1 year:         ~17% (~2 months free)
2 years:        ~20% (~5 months free)
Bundle (3+ mods): 15% additional off total
Custom:         final_override_paise on tenant_pricing_configs
Promo codes:    offer_flat_paise + offer_expiry_date
```

### Module Lock Logic — FINAL
```
ALL PLANS INCLUDE (Base — cannot be disabled):
├── Employee Management         (always-on, foundation)
├── Attendance & Leave
├── Payroll                     ← ALL plans (market capture decision)
├── Compliance (PF/ESI/PT/TDS)  ← ALL plans (market capture decision)
├── Browser Automation          ← ALL plans (unique differentiator)
├── Basic Reports & Export
├── Document Management
└── Email Notifications

PAID MODULE ADD-ONS:
├── Recruitment (₹1,200/month flat)
├── Performance Management (₹900/month flat)
├── Training & Development (₹700/month flat)
├── Expenses (₹600/month flat)
├── Assets Management
├── Field Force GPS (₹25/emp/month)
├── AI Features (₹750/month flat)
├── Advanced Analytics & Custom Reports
├── White Label (hide "Powered by")
├── Multi-company support
├── Accounting Exports (Tally/Zoho/QB)
├── Priority Support
└── API Access & Webhooks
```

### Trial & SLA
```
Free Trial:     90 days (all cloud registrations)
SLA:            99.9% uptime (cloud deployments)
Grace Period:   15 days read-only after subscription expires
After grace:    Login blocked — data preserved
```

---

## ✅ SUPPORT CHANNELS — FROZEN (Configurable ON/OFF)

```
Email support / WhatsApp support / In-app ticket system
Phone support / Knowledge base
```

---

## ✅ ACCOUNTING APPROACH — FROZEN

```
Approach:     EXPORT ONLY — no full accounting module ever
Export formats (planned):
  Tally XML/TDL | Zoho Books CSV | QuickBooks CSV | SAP CSV | Generic CSV
Data exported: Payroll journal | Invoices | Expense reimbursements | FnF
```

---

## ✅ INTEGRATIONS — FROZEN (Configurable per client)

```
Accounting:     Tally, Zoho Books, QuickBooks, SAP          [High priority]
Biometric:      ZKTeco, Essl, Realtime, Suprema              [High priority]
Job Portals:    Naukri, LinkedIn, Indeed                     [Medium]
E-Sign:         DigiLocker, Leegality, SignDesk              [Medium]
Calendar:       Google Calendar, Outlook                     [Medium]
Cloud Storage:  Google Drive (active), OneDrive (active)    [Active]
Communication:  Slack, Teams                                [Low]
Background:     AuthBridge, SpringVerify                     [Low]
```

---

## ✅ SECURITY — FROZEN

```
Access Token:     JWT (15 min expiry) — Bearer header
Refresh Token:    JWT (7 days) — httpOnly cookie ONLY, never localStorage
CSRF:             X-CSRF-Token + _csrf cookie validation on all mutations
Permissions:      RBAC — per module per action (view/create/edit/delete)
Platform admin:   is_platform_admin sourced from central_user_index (not JWT payload)
Aadhaar:          Stored as SHA-256 hash in central DB; address fields AES-256 encrypted
PAN:              AES-256 encrypted at rest, displayed as XXXXX1234X
Display masked:   Aadhaar XXXX-XXXX-1234 | PAN XXXXX1234X
Full unmask:      HR Admin role only + mandatory audit log written
Portal passwords: AES-256 encrypted in tenant DB, never logged, never in API response
File access:      Signed MinIO URLs (1-hour expiry) — no direct paths served
Audit log:        All create/update/delete/login/unmask logged → 7 years minimum
Data retention:   7 years minimum (India financial legal requirement)
Super admin delete: Protected by SUPER_ADMIN_DELETE_PASSWORD env var
```

---

## ✅ ROW-LEVEL SECURITY (RLS) — REQUIRED PATTERN — FROZEN

```
Validated 2026-08-21 against a real Postgres instance (see backend/test/rls-tenant-isolation.test.js).

RULE: Never issue `SET LOCAL app.current_tenant` / `SET LOCAL "jwt.claims.*"` as a bare
      statement (e.g. from middleware, or as its own await before a separate query call).
      Postgres discards a SET LOCAL issued outside an explicit transaction block as soon
      as that statement's own implicit transaction ends — the very next query no longer
      has it set. This fails CLOSED (empty results), it does not leak between requests,
      but it silently breaks the query instead of isolating it.

REQUIRED:  Always set the session variable and run the protected query inside the SAME
           `$transaction`, via backend/shared/utils/rlsContext.js:
             withTenantRLS(centralPrisma, tenantId, (tx) => tx.someTable.findMany(...))
             withPlatformAdminRLS(centralPrisma, (tx) => tx.someTable.findMany(...))
           Use this for every new route handler/service call that touches an RLS-guarded
           CENTRAL DB table: tenant_modules, tenant_pricing_configs, invoices,
           tenant_branch_links, tenants, central_user_index, central_kyc_records,
           central_gst_records, platform_settings.

SCOPE:     RLS in this codebase only applies to CENTRAL DB tables (see
           backend/db-migrations/20260606_rls_and_function_fix.sql). Tenant-DB business
           tables (employees, attendance, payroll, etc.) have NO RLS policies — tenant
           isolation for those is achieved by connecting to a separate database/schema
           per tenant (shared/middleware/tenant.js resolveTenantDB), not by RLS.
           shared/middleware/tenantSession.js is a documented no-op for this reason.

CAVEAT:    Postgres table owners/superusers bypass RLS by default. If the app's DB role
           for CENTRAL_DATABASE_URL is the table owner (common default for a Supabase
           "postgres" connection string), these policies provide NO protection at all
           regardless of session variables, until either a non-owner role is used or
           `ALTER TABLE ... FORCE ROW LEVEL SECURITY` is applied. Verify the connecting
           role in production before relying on these policies as the isolation boundary.
```

---

## ✅ COMPANY_ID SCOPING WITHIN A TENANT DATABASE — FROZEN

```
Found + fixed 2026-08-21 in backend/modules/compliance/compliance.service.js (see
backend/test/compliance-integration.test.js) — confirmed as a REAL bug by reverting the
fix and watching the test fail: querying as Company A returned Company B's actual PAN
number and payroll totals.

RULE: Tenant-DB tables shared by multiple companies (payroll_runs, employees, payslips,
      attendance, etc.) have NO row-level security. The ONLY isolation boundary is an
      explicit `company_id: companyId` filter in every query — there is no fallback safety
      net. This matters even for single-company tenants, because tenants running in shared
      "cloud" db_mode (shared/middleware/tenant.js resolveTenantDB) can have MULTIPLE
      DIFFERENT SAAS TENANTS sharing one physical database, distinguished only by this
      column. A missing filter is a real cross-tenant data leak, not a theoretical one.

REQUIRED: Any new query against a tenant-DB table that has a `company_id` column MUST
          include it in `where`. Do not rely on `orderBy` + `findFirst` to "probably" get
          the right row — this is exactly the pattern that leaked data (see the fixed
          bug: `payroll_runs.findFirst({ where: { month, year } })` with no company_id).
```

---

## ✅ BACKEND INTEGRATION TEST COVERAGE — FROZEN

```
Framework: Node built-in `node:test` (no Jest/Mocha) — run via `npm test` in backend/.
Location:  backend/test/ — each file documents its own Docker/Postgres setup and is
           SKIPPED AUTOMATICALLY when its required env var isn't set, so `npm test`
           always passes in an environment without the throwaway databases.

Covered (all run against a real disposable Postgres, not mocked):
  - rls-tenant-isolation.test.js   → RLS session-variable scoping under Prisma pooling
  - auth-middleware.test.js        → JWT verification + central DB is_platform_admin lookup
  - payroll-integration.test.js    → salary proration, PF/ESI statutory ceilings,
                                      multi-company isolation within one tenant DB,
                                      payroll run lifecycle (lock/publish/delete guards)
  - compliance-integration.test.js → regression test for the company_id data-leak fix above

NOT YET covered (candidates for the next test to add):
  - Payments (Razorpay/PhonePe/JioPay order creation, webhook signature verification)
  - Compliance (PF ECR, ESI challan, PT, TDS Form 16 generation)
  - Frontend end-to-end flows (login, onboarding, employees, payroll, leave, billing)

See backend/test/README.md for exact setup commands for each test.
```


---

## ✅ DATABASE RULES — FROZEN

```
All PKs:          UUID always (gen_random_uuid()) — never integer IDs
All FKs:          table_name_id naming (employee_id, company_id)
Soft delete:      deleted_at timestamp (NULL = active, value = deleted time)
Timestamps:       created_at + updated_at on EVERY table, no exceptions
Money:            INTEGER paise ONLY — 149900 = ₹1,499.00 — never float/decimal
Date only:        DATE type
Date + time:      TIMESTAMP WITH TIME ZONE (TIMESTAMPTZ)
Boolean naming:   is_xxx or has_xxx prefix always
Encryption:       AES-256 for Aadhaar, PAN, bank accounts, portal passwords, DB creds
Table naming:     snake_case, plural (employees, leave_types)
Column naming:    snake_case, singular (first_name, created_at)
Two Prisma files: prisma/schema.prisma (tenant) + prisma/central.prisma (central)
Two clients:      @prisma/client (tenant) + shared/generated/central-client (central)
```

---

## ✅ MODULE BUILD STATUS — ACTUAL (June 2026)

```
Phase 1:   Authentication               ✅ Live
Phase 2:   Platform/SaaS Admin          ✅ Live (backend) / 🔄 Partial (frontend)
Phase 3:   Subscription & Billing       ✅ Live (Razorpay + PhonePe + JioPay)
Phase 4:   Employee Management          ✅ Live (KYC wizard, bulk import, FnF)
Phase 5:   Attendance & Leave           ✅ Live (including email notifications)
Phase 6:   Payroll                      ✅ Backend Live / 🔄 Frontend pages need sync
Phase 7:   Compliance (PF/ESI/PT/TDS)  ✅ Live
Phase 8:   Reports & Export             ✅ Live
Phase 9:   Notifications                ✅ Live (email + WebSocket real-time)
Phase 10:  Roles & Settings             ✅ Live
Phase 11:  GST Automation               ✅ Live (lookup + CAPTCHA handling)
Phase 12:  KYC Automation               ✅ Live (Aadhaar OTP worker)
Phase 13:  Recruitment                  ✅ Backend / 🔄 Kanban frontend
Phase 14:  Performance                  ✅ Backend / 🔄 Frontend
Phase 15:  Training                     ✅ Backend / 🔄 Frontend
Phase 16:  Assets & Expenses            ✅ Backend / 🔄 Frontend
Phase 17:  Audit Logs                   ✅ Backend / 🔄 Frontend
Phase 18:  Desktop App (Tauri)          ❌ Phase 2 — not started
Phase 19:  Mobile App (React Native)    ❌ Phase 2 — not started
```

---

## ❌ NEVER SUGGEST THESE — EVER

```
❌ Hard DELETE queries           → soft deletes only, always
❌ Offset pagination             → cursor-based only, always
❌ Float or Decimal for money    → paise integers only, always
❌ Prisma alternatives           → Prisma is final, decided
❌ Electron                      → replaced by Tauri (Phase 2)
❌ Redux                         → Zustand only, decided
❌ React class components        → functional components only
❌ useEffect for API calls       → React Query only
❌ localStorage for tokens       → httpOnly cookies only
❌ GraphQL                       → REST only, decided
❌ MongoDB or any NoSQL          → relational DBs only
❌ Any paid service              → verify free alternative first
❌ Cross-tenant data mixing       → Free/Trial share public only with strict tenant/company scoping; every Paid customer has a dedicated PostgreSQL schema; never cross-route records.
❌ Full accounting module        → export only approach, decided
❌ Employee count limits         → unlimited on all plans, decided
❌ Hardcoded product name        → always use PRODUCT_NAME env var
❌ New table without DB check    → always check 04_DATABASE.md first
❌ Different API response format → always { success, data, message }
❌ Payroll/Compliance as paid    → these are in ALL plans, decided
❌ Hiding browser automation     → this is in ALL plans, key differentiator
❌ Integer PKs                   → UUIDs only, always
❌ Direct file paths for uploads → signed MinIO URLs only
❌ Storing tokens in localStorage → httpOnly cookie for refresh, Bearer for access
```


### Security implementation check — required correction
- Access JWTs must be memory-only in the browser. Do not persist them to localStorage, sessionStorage or persisted Zustand state.
- Refresh JWTs remain httpOnly secure cookies; refresh endpoint and CSRF controls must be verified together.
- Current frontend authStore.js and services/api.js still persist accessToken in localStorage; this is a P0 deviation that must be corrected before security sign-off.
- Central user lookup must not resolve a multi-tenant email by arbitrary LIMIT 1 where Central index only guarantees unique (email, company_id). Resolve tenant explicitly or ask the user to select one.

### Encryption and schema readiness hardening
- No static fallback encryption key is permitted in any process. Existing server startup requires ENCRYPTION_KEY; helper-only scripts/workers must validate it too.
- Only one canonical PII encryption codec/key contract should be supported for new writes. Legacy decoding is allowed only as a controlled compatibility layer with test coverage.
- Do NOT run backend/scripts/migrate-pii-encryption.js: it writes the separate ENC: format, while live Employee services currently use the colon-separated shared encryption codec. Replace with a tested compatible migration first.
- A deployment may not be marked schema-ready if any required migration failed. A server that starts after a swallowed migration failure is not a green release.
- Operator database sweep/migration scripts must never run automatically.

---

## 2026-11-28 source revalidation — authentication token and encryption rules

- **Access token persistence correction:** current `frontend/src/store/authStore.js` persists only login/profile/branding fields through Zustand `partialize`; it does not persist `accessToken`. The token is held in memory, while legacy standalone/persisted token values are cleared during logout/rehydration. Keep the frozen memory-only rule. Add regression tests so future edits cannot reintroduce token persistence.
- **Encryption helper remains non-compliant:** `backend/shared/utils/encryption.js` still defines a literal fallback when `ENCRYPTION_KEY` is missing. Main server startup has a production environment check, but direct scripts/workers can import the helper outside that gate. Remove the fallback and fail closed in every process entrypoint before security sign-off.
- **Login/workspace selection correction:** Phase 24 added explicit workspace selection for login and binds refresh tokens to the selected immutable tenant ID. Keep the memory-only access-token and tenant-bound refresh rules.
- **Phase 29 password-reset source correction:** forgot-password no longer uses an unordered Central membership `LIMIT 1`; ambiguous memberships require an eligible explicit workspace, request-host/body tenant mismatch is rejected, and reset-token persistence plus email delivery use the same selected tenant DB. Keep HRMS-D-003 In Progress until exact-head CI and authenticated login/OTP/refresh/password-reset E2E pass. The source correction is not production-readiness evidence.
- Evidence report: `HRMS_Blueprint/cycles/CYCLE-01-SOURCE-AUDIT-PHASE-21.md`.


### Phase 30 identity-isolation implementation note (2026-11-28)

- In shared public operational storage, OTP records must be namespaced by immutable Central tenant UUID as well as normalized email. Raw email + purpose is not a sufficient OTP identity.
- Phase 30 applies this rule inside the existing `otp_store.identifier` field for both OTP creation and verification; missing tenant context fails closed.
- This is a source correction, not a schema migration or a change to the frozen tenant/company identity model. Keep GAP-0067 Fixed — Awaiting Verification until tests and exact-head CI pass.


### Phase 31 operational user identity mapping constraint (2026-11-28)

- Authentication must not search shared public operational `users` by email alone. Resolve the selected Central tenant's `central_user_index.user_id`, then load that exact operational user and bind its operational `company_id`.
- OTP records must be keyed by Central tenant UUID + operational company UUID + normalized email.
- Current `central_user_index` uniqueness `(email, Central tenant UUID)` supports one operational userId for an email/tenant. Multiple operational company accounts with the same email require a future explicit Central tenant-user-company membership mapping and legacy backfill. Do not enumerate shared-public users to simulate that mapping.
- This mapping is a migration-baseline dependency; no DDL is authorized by this note.
