# Cycle 01 — Phase 75 source audit: onboarding drafts, TDS self-service and actor references

**Date:** 2026-11-30  
**Repository:** Krinki-dev/HRMS  
**Branch:** architecture/postgres-tenant-isolation  
**Starting HEAD:** 106bf3924bd3e72f60e359982c21af1a3e3c1d4c  
**Scope:** Employee onboarding draft writer/reader paths, Employee update requests, TDS self-service, auth employee/company identity binding and event-notification actor/recipient references. Static source review only.

## 1. Executive result

- Verified the working branch was identical to the Phase 74 final handoff HEAD before this phase.
- **New GAP-0118 P2:** the mounted Employee onboarding draft step endpoint accepts an optional `employeeId` from the request body. The controller passes it to `draftService.saveStep`; the service writes it to `employee_onboarding_draft.employee_id` after scoping only the draft by `company_id`. It does not verify that the supplied employee belongs to the same company. The Prisma model has a single-column FK from employee_id to employees.id but no composite company equality constraint. This can create a cross-company draft-to-employee link and can break tenant migration/copy assumptions. No runtime request was executed.
- **GAP-0046 P1 / GAP-0102 P2 revalidated:** the onboarding draft employee link is an active scalar logical reference requiring same-company enforcement. The JWT-derived employee ID used by TDS self-service depends on the users.employee_id ↔ users.company_id invariant; TDS service itself does not re-check employee.company_id.
- Employee update-request submit and approval paths positively validate the target employee with id + company_id and scope audit-log records by company. Actor IDs are taken from authenticated req.user.id.
- Active event-notifier recipients are generally derived from company-filtered users/employees; WebSocket push also checks Central tenant and operational company identity. The legacy in-app feed controller is not mounted in the standard server route tree.
- No active survey CRUD or compliance-file CRUD route was established in the inspected module tree; retain those references as dormant/schema-only until a mounted caller is found.
- No existing finding closed.

## 2. GAP-0118 — onboarding draft employee link lacks same-company validation

- **Priority:** P2
- **Status:** Open — source-confirmed writer gap; runtime not executed
- **Module:** Employees / onboarding drafts / tenant migration inventory
- **Evidence:**
  - `backend/modules/employees/employees.routes.js:83-94`: mounted `POST /drafts/:draftId/step/:step` route requires Employees create permission and setup-complete middleware.
  - `backend/modules/employees/employees.extended.controller.js:56-83`: passes `req.body.employeeId || null` into `draftService.saveStep`.
  - `backend/modules/employees/employees.extended.service.js:117-141`: scopes the draft by `id + company_id`, then assigns request-supplied `employeeId` directly to `updateData.employee_id` without a same-company employee lookup.
  - `backend/prisma/schema.prisma`, `model employee_onboarding_draft`: `company_id` is scalar; `employee_id` is optional and has a single-column relation to `employees.id`, not a composite relation with company_id.
- **Finding:** An authenticated caller with Employees create permission can submit a valid employee UUID from another company in the same operational schema when saving a draft step. The draft remains owned by the caller's company but now references a foreign employee. The FK only proves that the employee exists.
- **Impact:** Cross-company logical association and invalid ownership graph. It can misdirect onboarding state, complicate employee/KYC reconciliation and cause a migration copy to carry a draft whose employee is not part of the source company. No direct foreign employee record read or mutation is established by this writer alone; do not overstate the impact as a confirmed data disclosure.
- **Required fix:** If employeeId is present, resolve `employees.findFirst({ where: { id: employeeId, company_id: companyId, deleted_at: null } })` before updating the draft. Reject foreign/missing employees. Prefer the ownership check and draft update in one transaction; never trust body companyId.
- **Acceptance tests:** two-company same-schema fixture; save draft step with same-company employee succeeds; foreign employee UUID is rejected and existing draft employee_id remains unchanged; invalid UUID rejected cleanly; migration inventory for company A never includes a draft referencing company B; test all onboarding steps and draft completion.

## 3. Employee update-request actor and target references

- `submit` validates the target employee with `id + company_id` before writing an audit_logs row. The log's `company_id` is the authenticated company; `user_id` is authenticated `req.user.id`; `record_id` is the validated employee ID.
- `listPending` filters audit_logs by company_id, module and action.
- `approve` and `reject` load the request by `id + company_id + action`; approval updates the employee with `id + company_id`. This is a positive object-ownership pattern.
- Audit-log status updates use `where: { id: requestId }` after the request was fetched with company scope. Include concurrency and transaction tests so the request state and employee mutation cannot be partially applied; no new gap assigned in this phase.
- `new_values` stores the requested change JSON, and the employee update path uses an allowlisted set of fields rather than writing arbitrary keys. Confirm sensitive-field restrictions remain enforced by the route/permission layer.

## 4. TDS self-service and JWT employee identity

- Mounted TDS declaration routes are authenticated and use `req.user.employeeId`; the client does not choose the employee ID in the route/body.
- `getMyDeclaration` and `saveDeclaration` query by employee_id + financial_year but do not independently validate `employees.company_id`.
- Auth token creation copies `user.employee_id` and `user.company_id` into signed claims. The authentication lookup scopes the user row by company_id, but the inspected login path does not independently prove that the related employee row has the same company_id.
- Therefore TDS self-service safety depends on the users.employee_id ↔ users.company_id same-company invariant. Keep this under GAP-0046/GAP-0009 and include a corrupted-user-link negative test. Do not assign a duplicate gap.
- `generateForm16` is positively scoped through employee.company_id.

## 5. Event-notification actor and recipient references

- `getStakeholderUsers` filters active users by company_id, active state and non-deleted state.
- Employee login-provisioned/login-toggled notifications resolve the employee by id + company_id.
- Role-assigned notifications resolve the target user by id + company_id; the role lookup is by role ID only, but the active role-assignment service validates company/system-role eligibility before invoking this notification helper.
- Update-request, leave, expense and regularization decision notifications resolve the target employee/user through company_id before delivery.
- WebSocket delivery compares both Central tenant ID and operational company ID stored on the socket identity.
- The in-app notification feed controller/service helper is not mounted in the standard server routes; its audience_ids and announcement_reads remain opaque/dormant reference candidates until an active route is wired.
- Actor labels in notification text are emails/system labels, not stable actor foreign keys. Central document/migration audit actor identity remains an owner decision; do not invent an actor UUID field.

## 6. Expected-reference ledger delta

| Reference | Active source evidence | Classification / blocker |
|---|---|---|
| employee_onboarding_draft.company_id | Active create/list/get/save/complete routes; draft is scoped by company_id | Direct company root |
| employee_onboarding_draft.employee_id | Mounted save-step accepts request body employeeId; FK to employees.id only | Active optional same-company relation; missing writer validation — GAP-0118 |
| employee_onboarding_draft.created_by | Draft create uses authenticated req.user.id | Actor ID; JWT user/company identity contract and FK semantics need catalog verification |
| tds_declarations.employee_id | Authenticated self-service controller passes JWT employeeId; service queries by employee_id only | Actor-bound employee reference; depends on users.employee_id/company_id integrity — GAP-0046 |
| audit_logs.company_id + user_id + record_id | Active update-request writer; company-scoped target validation and actor from JWT | Company root + actor UUID + polymorphic employee record ID; positive scoped writer |
| notification recipients | Active event-notifier uses company-filtered user/employee lookups | Active logical user ID collection; positive company-scoped recipient selection |
| announcements.audience_ids / announcement_reads.user_id | Legacy feed service/controller helpers not mounted in standard server routes | Opaque/dormant until route mount and caller evidence |
| compliance_files.company_id / filing_id | No active compliance-file CRUD route established | Dormant/schema-only pending route/caller evidence |
| survey audience/response references | No active survey route/service established in inspected backend module tree | Dormant/schema-only pending route/caller evidence |

This is a Phase 75 delta, not a complete migration-ready manifest. The full expected-reference manifest must retain separate identity domains for Central tenants and operational companies.

## 7. Verification and safety

- Starting HEAD verified identical to `106bf3924bd3e72f60e359982c21af1a3e3c1d4c`.
- Read current Employee onboarding/update-request, Compliance TDS, Notifications event-notifier, auth identity and operational Prisma model source from the selected branch.
- No tests, runtime requests, database queries, Prisma validation, SQL/DDL/migrations, backup/restore, deployment, payments/provider calls, credential changes or destructive operations.
- No application source/test/schema/SQL changes. Documentation only. `main` untouched.
- GAP-0118 added; GAP-0046, GAP-0102 and GAP-0009 remain open. No existing finding closed.
- Next: assemble the draft expected-reference manifest across all phases and perform a gap-by-gap source/evidence consistency review. Keep `copyAllowed: false` and application implementation blocked until the manifest and final roadmap are independently verified.


---

## Erratum — Phase 77 gap cross-reference correction (2026-11-30)

The absence of mounted communication/announcement/survey feature routes is tracked under **GAP-0093 P2**. The dormant announcement-read helper remains a separate hazard under **GAP-0085 P3**. The Phase 75 source review revalidates that these are not active public endpoints; no new gap was created.
