# Full-Stack Parallel Delivery Plan and Owner Action List

**Branch:** `architecture/postgres-tenant-isolation`  
**Operating rule:** Deliver each business module as one vertical slice. Frontend, API/controller/service, middleware/security, database/schema/migrations, and integration tests move together. Do not call a module complete while any required layer is missing.\n\n**Priority correction (2026-12-07): Platform Admin is the active P0 module and must be completed end-to-end before Talent / Employee work resumes.** See [45_PLATFORM_ADMIN_COMPLETE_VERTICAL_SLICE_PLAN.md](./45_PLATFORM_ADMIN_COMPLETE_VERTICAL_SLICE_PLAN.md) for scope and acceptance gates. Employee CSV Import changes remain preserved but are paused.

## Delivery gates for every module

| Layer | Required completion evidence |
|---|---|
| Frontend | Screens, states, validation, loading/empty/error/success UX, permissions-aware actions, responsive behavior |
| API contract | Stable routes, request/response schemas, pagination/filter semantics, validation and error codes |
| Backend | Controller/service/business rules, transaction boundaries, idempotency where required, audit events |
| Middleware/security | Authentication, role/permission checks, tenant routing/context, sensitive-field authorization, rate limits as applicable |
| Database | Prisma model + canonical SQL migration parity, constraints, indexes, foreign keys, tenant/company scoping |
| Integration | Frontend-to-API tests, backend unit tests, PostgreSQL integration tests, end-to-end critical journey |
| Operations | Logs/metrics, queue/storage/email/payment dependencies, health checks and recovery behavior where applicable |

## Module execution order

The exact order may change when a blocker is discovered, but work remains parallel across all layers of the active module.

| Priority | Module / vertical slice | Frontend | API/backend | DB/migrations | Security/middleware | Integration |
|---|---|---|---|---|---|---|
| P0 | Platform Admin control plane (dashboard, tenant lifecycle, plans/pricing, billing, domains, document review, settings, audit) | complete admin UI + route/API mapping | all Central admin services + lifecycle | Central PostgreSQL schema/migrations | Central identity-only platform-admin authorization | full admin acceptance + disposable PostgreSQL |\n| P0 | Tenant identity, routing and storage lifecycle | tenant selection / onboarding | tenant resolver + provisioning | central metadata + tenant schema baseline | isolation, DB role, RLS scope | cross-tenant isolation + provision/recovery |
| P0 | Authentication and company onboarding | register/login/reset/setup wizard | auth, session, tenant resolution | users, roles, onboarding state | authz, token/session handling, tenant context | register → login → setup |
| P1 | Employee master and onboarding | list/add/edit/profile/import | employee APIs + validation | employee + dependent records | company scope, sensitive PII controls, audit | add → edit → import → profile |
| P1 | Attendance and shifts | dashboard, correction, shift UI | attendance rules, device/import endpoints | shifts, punches, corrections, holidays | manager approvals, tenant scope | mark → correct → approve → payroll input |
| P1 | Leave management | apply, balance, approval | accrual, eligibility, approval workflow | balances, applications, policies | approval chain and permissions | apply → approve/reject → balance |
| P1 | Payroll | salary setup, run, payslips | calculation, statutory rules, locking | salary, payroll runs, payslips | payroll role separation, audit | attendance/leave → payroll → payslip |
| P2 | Billing and subscription | plans, checkout, invoices | pricing, renewals, webhook handling | invoices, orders, entitlements | webhook signature/idempotency | subscribe → pay → activate/renew |
| P2 | Compliance and statutory | PF/ESI/PT/TDS/GST UI | calculation, filing/export workflows | statutory config and records | PII restrictions, audit | employee/payroll → statutory output |
| P2 | Recruitment, performance, training, assets, expenses | module screens | module APIs/workflows | module-specific tables | permissions and company scope | complete critical workflow per module |
| P2 | Reports, notifications and automation | reports/preferences/status | report jobs, queues, event handlers | job/outbox/audit metadata | access filtering, secret handling | event → job → notification/report |

## Paused vertical slice: Employee CSV import (resume after Platform Admin sign-off)

### Changes committed (preserved; no new Talent work until Platform Admin is complete)
- [x] Frontend CSV parser now handles quoted commas, escaped quotes, multiline fields, UTF-8 BOM and CRLF.
- [x] Frontend import field mapping now matches the backend template names for `departmentName`, `designationName`, and `branchName`.
- [x] Removed the unsupported `managerCode` import field from the frontend because the current backend bulk-import service does not resolve it; this prevents a false promise that the field is imported.
- [x] Added a frontend Node test command and parser tests.
- [x] Added backend organisation-reference validation helper and unit tests.

### Verification
- Parser tests run locally against the exact parser implementation: **6/6 PASS**.
- Backend organisation-reference tests run locally against the exact helper implementation: **4/4 PASS**.
- Repository contains `frontend/test/csvParser.test.js` and `frontend/src/utils/csvParser.js`.
- Frontend CI now runs `npm test` before the Vite production build. The CI result is still pending; do not mark the whole Employee module complete yet.

### Remaining Employee module work
1. Backend bulk import should validate organisation references (unknown department/designation/branch must not silently become null).
2. Backend must define deterministic per-row error contracts and duplicate handling.
3. Employee create/import operations need PostgreSQL integration coverage, including company/tenant scoping and transaction/audit behavior.
4. Add a real CSV round-trip test: download backend template → parse in frontend → submit → verify persisted employee fields.
5. Verify import request body limits and memory usage for the 1,000-row cap.
6. Decide and implement manager-code resolution end-to-end before reintroducing that column.

## OWNER ACTION REQUIRED — collect only when owner is available

No office-time action is needed now. These items require owner access, product confirmation, or final acceptance; do not block code work on them unless a specific task depends on them.

- [ ] **Staging access:** Provide/authorize a disposable staging environment and restricted test credentials through the approved secret manager/GitHub Actions secrets (never paste passwords or API keys into chat).
- [ ] **External services:** Confirm which SMTP/SMS provider, object-storage bucket, payment gateway test account/webhook, and domain/DNS provider should be used for final staging verification.
- [ ] **Business acceptance:** When available, review the staging journey using dummy data: company registration, employee add/import, attendance, leave approval, payroll preview, invoice/payment test.
- [ ] **Production DB security sign-off:** Confirm the deployed application role is non-superuser, has no BYPASSRLS, does not own protected tables, and has only required grants.
- [ ] **Backup/restore sign-off:** Confirm the chosen backup destination/retention and approve one restore drill in staging before production go-live.
- [ ] **Go-live approval:** Explicitly approve production cutover only after the staging acceptance and rollback checklist pass.

## Pending automated verification (not an owner task)\n\n- **PASS:** Platform Admin backend suite (334/334), tenant migration PostgreSQL integration, and frontend production build have passed on the corresponding latest source commits. Full Platform Admin acceptance is still open: GAP-0095/GAP-0100 need real HTTP/Central identity and cross-tenant target tests; SMTP certificate rejection needs an integration check.

- **PENDING:** Step 2 PostgreSQL canonical baseline workflow run and artifact review. The owner does not need to run local tests; resume through automated CI when available.
- **PENDING:** Full Employee module PostgreSQL integration and end-to-end round-trip.
- **PARTIAL:** Tenant migration inventory PostgreSQL integration passes. Full provisioning lease expiry, retry/recovery, activation and failure-injection integration remain pending.

## Safety boundaries

- All development commits stay on `architecture/postgres-tenant-isolation`.
- Never modify `main` or production databases/infrastructure without explicit approval.
- Destructive reset/reseed is allowed only on disposable test databases.
- Never mark a module production-ready from unit tests alone.
