# Employees Module Source Audit

**Audit checkpoint:** 2026-12-31  
**Repository:** `Krinki-dev/HRMS`  
**Review branch:** `audit/platform-admin-and-deployment-readiness-2026-12-31`  
**Scope:** Employees module only — frontend, API routes/controllers, services, permissions, onboarding drafts, employee lifecycle/exit, nested profile records, import/export, schema and relevant tests.  
**Mode:** Analysis-only. No application, test, schema, migration, workflow, tenant data or infrastructure changes.

## 1. Audit boundary and approach

- Reviewed the Employee list, profile, add/edit, import and self-service screens; `employeeApi`; employee routes/controllers/services; nested address/education/family/previous-employment services; onboarding draft service; exit/FnF service; employee data-scope helper; role templates; Prisma model and relevant tests.
- Cross-checked existing GAPs, especially GAP-0002, GAP-0010, GAP-0068, GAP-0118, GAP-0141, GAP-0166, GAP-0167 and GAP-0168. The findings below are residual or distinct source-level gaps, not a restatement of completed work.
- Existing positive controls confirmed include company-bound parent ownership locks for nested employee records, encrypted employee PAN/UAN/ESI and bank account storage, fail-closed sensitive document download audit, private object storage and malware scanning, second-person XLSX commit approval, transactional XLSX writes, and separation-of-duties checks in FnF settlement.
- No tests were run in this analysis pass. Test coverage statements below are based on inspected test source, not a claim of runtime test success.

## 2. Findings

### AUD-EMP-001 — Employee self-profile and XLSX export routes are intercepted by the generic employee ownership middleware
**Severity: P2 — two registered Employee endpoints are unreachable through their intended API paths; source-confirmed.**

- `employees.routes.js` registers `router.use('/:id', ...requireCompanyEmployee...)` before the static `GET /me` and `GET /export.xlsx` routes.
- The middleware bypass set includes `deleted`, `export.csv`, `meta`, `drafts`, `update-requests` and `bulk-import`, but omits `me` and `export.xlsx`.
- Requests to `/employees/me` and `/employees/export.xlsx` therefore enter `requireCompanyEmployee` with the literal route segment as `req.params.id`; the middleware looks up an employee whose ID is `me` or `export.xlsx` and returns 404 before the intended controller runs.
- The frontend exposes `employeeApi.getMyProfile()` and `employeeApi.exportWorkbook()` for these paths. The ESS profile flow also requests `/employees/me`.
- Existing `employee-parent-ownership-routes.test.js` verifies middleware placement and nested ownership, but does not assert that all static routes are excluded from the generic `:id` guard.

**Evidence:** `backend/modules/employees/employees.routes.js`, `backend/modules/employees/employeeOwnership.middleware.js`, `frontend/src/services/employeeApi.js`, `frontend/src/pages/ess/ESSPages.jsx`, `backend/test/employee-parent-ownership-routes.test.js`.

### AUD-EMP-002 — Employee API reads and CSV export do not enforce the approved role/hierarchy data scope
**Severity: P1 — users with ordinary Employee view permission can read employee records outside their authorized hierarchy; source-confirmed policy mismatch.**

- The owner-approved GAP-0166 policy restricts full employee profiles and sensitive personal data to HR Admin/authorized HR; Supervisors should receive only minimum operational fields in their hierarchy and Managers only department-specific fields.
- The default Manager role is granted `employees.view`. The `list` and `getOne` controllers pass only company ID to the service and do not call `resolveEmployeeDataScope`; the service filters by company but not by the actor's employee IDs, branch or department.
- Nested address, family, education and previous-employment read routes likewise require only `employees.view` plus company-parent ownership. They do not apply the actor's hierarchy scope. Family results include family/dependent/nominee data, disability status and masked Aadhaar.
- CSV export requires export and sensitive-view permissions, but calls `exportList` without an employee scope. By contrast, the XLSX export explicitly calls `resolveEmployeeDataScope` and passes scoped employee IDs. This creates inconsistent authorization between list/detail/nested/CSV and XLSX paths.
- The scope helper is therefore present but is applied only to the XLSX export path, not the ordinary Employee data surfaces.

**Existing GAP linkage:** GAP-0166 needs an Employee-module scope extension; this is not a replacement for the existing GAP.

**Evidence:** `backend/modules/employees/employees.controller.js::list/getOne/downloadExportCsv/downloadExportWorkbook`, `backend/modules/employees/employees.service.js::list/getOne/exportList`, `backend/modules/employees/employees.routes.js`, `backend/shared/utils/employeeDataScope.js`, `backend/modules/roles/roles.service.js::getTemplates`.

### AUD-EMP-003 — Department and designation filters shown by Employee List are ignored by the backend and CSV export
**Severity: P2 — the displayed filters do not constrain the returned or exported employee population; source-confirmed.**

- `EmployeeListPage.jsx` includes department and designation state in the query and sends the selected values as `departmentId` and `designationId`.
- `employeeApi.list` forwards the params, but `employees.service.js::list` only reads search, status, employment type, cursor and limit. It never adds department or designation predicates to the Prisma query.
- The CSV export handler sends only search, status and employment type, so department/designation selections are also omitted from export requests.
- A user can select a department/designation and receive the same company-wide result set while the UI presents the filters as active.

**Evidence:** `frontend/src/pages/employees/EmployeeListPage.jsx`, `frontend/src/services/employeeApi.js`, `backend/modules/employees/employees.controller.js::list/downloadExportCsv`, `backend/modules/employees/employees.service.js::list/exportList`.

### AUD-EMP-004 — Employee cursor pagination repeats the last row and accepts an unbounded page size
**Severity: P2 — page boundaries duplicate employees and an authenticated caller can request an excessively large result set; source-confirmed.**

- The list service returns the last visible employee ID as `nextCursor`, then uses that ID as the next Prisma cursor without `skip: 1`. The cursor row is therefore included again as the first row of the next page.
- `limit` is parsed directly with `parseInt(limit, 10)` and has no lower/upper bound or finite-number validation. A caller can request a very large `take`, or send invalid/negative values that reach Prisma without a controlled validation response.
- The existing Employee tests reviewed do not assert stable non-overlapping page boundaries or a server-enforced maximum page size.

**Evidence:** `backend/modules/employees/employees.service.js::list`, `backend/modules/employees/employees.controller.js::list`, `frontend/src/pages/employees/EmployeeListPage.jsx`.

### AUD-EMP-005 — Employee sensitive-unmask client uses POST while the backend exposes GET
**Severity: P2 — the Employee profile's unmask action fails at the API contract boundary; source-confirmed.**

- `employeeApi.unmask` sends `POST /employees/:id/unmask`.
- `employees.routes.js` registers the endpoint only as `GET /:id/unmask`.
- `EmployeeProfilePage.jsx` invokes `employeeApi.unmask` through its unmask mutation, so the normal UI request does not match the mounted route.
- The sensitive-permission tests verify the GET route but do not compare the frontend helper's HTTP method with the backend route.

**Evidence:** `frontend/src/services/employeeApi.js::unmask`, `frontend/src/pages/employees/EmployeeProfilePage.jsx`, `backend/modules/employees/employees.routes.js`, `backend/test/employee-sensitive-permissions.test.js`.

### AUD-EMP-006 — CSV template download bypasses the authenticated API client
**Severity: P2 — the Employee Import template link does not attach the Bearer token used by the API; source-confirmed.**

- `EmployeeImportPage.jsx::downloadTemplate` creates a raw anchor to `/api/v1/employees/bulk-import/template`.
- The shared Axios client attaches the access token from local storage in the Authorization header. The raw anchor does not use that client or attach the header.
- The backend template route is behind authentication and `employees.view` permission; the inspected auth middleware reads the Bearer authorization header.
- The XLSX template helper correctly uses the authenticated API client, but the legacy CSV template link does not.

**Evidence:** `frontend/src/pages/employees/EmployeeImportPage.jsx::downloadTemplate`, `frontend/src/services/api.js`, `backend/shared/middleware/auth.js`, `backend/modules/employees/employees.routes.js`.

### AUD-EMP-007 — Nested Family writes can modify Aadhaar and disability fields without sensitive-write permission
**Severity: P1 — ordinary Employee edit permission can reach sensitive family-member fields; source-confirmed authorization gap.**

- Family create, update and bulk-replace routes require `employees.edit`, but do not apply `checkSensitivePayloadPermission('employees','edit_sensitive', ...)` or an equivalent strict sensitive-write gate.
- `familyPayload` accepts `aadhaarNumber` and encrypts it into `employee_family.aadhaar_number`; it also accepts `disabilityStatus`. The route does not run the Aadhaar-input rejection middleware used on the employee root create/update paths.
- A custom role with `employees.edit` but without `employees.edit_sensitive` can therefore submit these fields through the nested Family endpoints. The ordinary root employee create/update and bank routes do enforce the sensitive-write permission.
- The reviewed `employee-sensitive-permissions.test.js` covers employee identifiers and bank accounts but does not assert sensitive permission on Family create/update/bulk routes.

**Evidence:** `backend/modules/employees/employees.routes.js` Family routes, `backend/modules/employees/employees.extended.service.js::familyPayload/familyService`, `backend/test/employee-sensitive-permissions.test.js`.

### AUD-EMP-008 — Family nominee percentages are not validated by the server on create/update/bulk replacement
**Severity: P2 — invalid or inconsistent nominee allocations can be persisted through the Employee API; source-confirmed.**

- `familyService.create`, `update` and `bulkReplace` map `nomineePercentage` using `parseFloat` but do not enforce per-person bounds or an aggregate allocation rule.
- `validateNomineeTotal` is a separate read-only helper; the write methods do not invoke it. The Edit Employee UI performs client-side aggregate validation, but API callers can bypass it, and the client check does not establish a server-side invariant.
- Workbook validation has nominee percentage checks, so the nested API and XLSX import paths have different enforcement.

**Evidence:** `backend/modules/employees/employees.extended.service.js::familyPayload/familyService`, `backend/modules/employees/employees.routes.js`, `frontend/src/pages/employees/EditEmployeePage.jsx`, `backend/shared/import-export/workbookSchema.js`.

### AUD-EMP-009 — Onboarding draft ownership and expiry are not enforced on read/update/complete
**Severity: P1 — any same-company user with Employee create permission and a known draft ID can access or alter another user's draft; source-confirmed.**

- Draft creation persists `created_by`. `listDrafts` filters by the authenticated creator, showing that draft ownership is tracked.
- `getDraft`, `saveStep` and `completeDraft` query/update by draft ID and company ID only; none checks `created_by`. The routes require only `employees.create`, so another same-company user with that permission can read, modify or complete a draft if its UUID is known.
- `listDrafts` filters `expires_at > now`, but `getDraft`, `saveStep` and `completeDraft` do not check expiry. Expired drafts are hidden from the list but remain directly readable and mutable. `saveStep` also does not require `is_complete=false`.
- The existing GAP-0118 tests prove company ownership of linked employee records, not same-company draft-creator authorization or expiry enforcement.

**Evidence:** `backend/modules/employees/employees.extended.controller.js::getDraft/saveDraftStep/completeDraft/listDrafts`, `backend/modules/employees/employees.extended.service.js::draftService`, `backend/modules/employees/employees.routes.js`, `backend/test/employee-onboarding-draft-company-ownership.integration.test.js`.

### AUD-EMP-010 — Onboarding drafts persist PAN/UAN/ESI, bank account and document numbers as plaintext JSON
**Severity: P1 — sensitive identifiers and bank details are stored outside the encrypted employee/bank columns; source-confirmed data-at-rest gap.**

- The onboarding wizard's step 1 payload includes PAN, UAN and ESI IP number; step 2 repeats the personal payload; step 7 includes the bank account number; step 8 includes document numbers.
- `draftService.saveStep` serializes each step directly into `stepN_data` using `JSON.stringify(data)`. `stripSensitiveAadhaarFields` removes Aadhaar-related keys only; it does not redact or encrypt PAN, UAN, ESI, bank account number, IFSC or document number.
- Prisma defines `step1_data` through `step8_data` as ordinary nullable String columns, not encrypted fields. `getDraft` returns the parsed step payloads to the caller.
- The final Employee and bank-account persistence paths encrypt several of these identifiers, but the onboarding draft copy remains plaintext. Existing Aadhaar draft tests assert Aadhaar stripping only and do not test these other sensitive values.

**Evidence:** `frontend/src/pages/employees/AddEmployeePage.jsx::p1/getStepPayload`, `backend/modules/employees/employees.extended.service.js::draftService.saveStep/getDraft`, `backend/prisma/schema.prisma::employee_onboarding_draft`, `backend/test/employee-onboarding-no-hr-aadhaar.test.js`.

### AUD-EMP-011 — Resuming an onboarding draft loses the linked employee ID and can create a duplicate employee
**Severity: P1 — a draft resumed after the employee row has been created can no longer continue against that employee; source-confirmed UI/API contract mismatch.**

- The backend `getDraft` response returns the linked field as `employeeId`.
- `AddEmployeePage.jsx::loadDraft` reads `d.empl` instead of `d.employeeId`, leaving local `empId` null even when the draft is already linked to an employee.
- The wizard creates the Employee row at step 3 when `empId` is null. Resuming a draft at or after step 3 therefore risks creating a second Employee row; without a restored `empId`, the final Login step also reports that the employee record is missing.
- The existing draft ownership integration test verifies backend company linking but does not exercise the frontend resume contract.

**Evidence:** `backend/modules/employees/employees.extended.service.js::draftService.getDraft`, `backend/modules/employees/employees.extended.controller.js::getDraft`, `frontend/src/pages/employees/AddEmployeePage.jsx::loadDraft/goNext/createLogin`.

### AUD-EMP-012 — The nine-step onboarding wizard attempts to save a ninth draft step that the API/schema do not support
**Severity: P3 — Login-step draft state cannot be saved or restored; source-confirmed contract mismatch.**

- The wizard defines nine steps and `getStepPayload(9)` returns Login data; `loadDraft` also checks for `d.step9`.
- The controller rejects any draft step above 8, and the Prisma draft model has only `step1_data` through `step8_data`. The draft response likewise exposes only steps 1–8.
- Auto-save while on step 9 therefore receives a validation error, and any custom Login email state is not restored from a draft.

**Evidence:** `frontend/src/pages/employees/AddEmployeePage.jsx::STEPS/getStepPayload/loadDraft`, `backend/modules/employees/employees.extended.controller.js::saveDraftStep`, `backend/prisma/schema.prisma::employee_onboarding_draft`.

### AUD-EMP-013 — Create-only XLSX preview skips database employee-code collision checks
**Severity: P2 — the preview can declare an import ready even though commit will fail on an existing Employee Code; source-confirmed.**

- `previewWorkbookImport` hardcodes create-only `dbPreview` to `existingCount: 0`, `missingCount: employeeCount`, `errors: []`; it does not call the database matching service in create-only mode.
- The commit path later calls `bulkCreateWorkbookEmployees`, where each employee is checked against existing company Employee Codes and can throw `DUPLICATE_CODE`. The import transaction rolls back, but the separate-approver preview has already reported the workbook as ready.
- This is a pre-import preview/duplicate-detection gap under the controlled import requirements; it is distinct from the transactional no-partial-write safeguard.

**Evidence:** `backend/modules/employees/employees.controller.js::previewWorkbookImport/commitWorkbookImport`, `backend/modules/employees/employees.service.js::createEmployeeInTransaction/bulkCreateWorkbookEmployees`, `backend/test/employee-workbook-schema.test.js`.

### AUD-EMP-014 — Absconding is presented as an Employee status but is not treated as terminal for login controls
**Severity: P1 — an Employee marked absconding can retain or regain portal login access; source-confirmed lifecycle/security inconsistency.**

- The Employee List status options include `absconding`.
- `employees.service.js` defines terminal statuses as only `terminated`, `resigned` and `retired`. Generic update, login creation and login toggle use this set. Direct create/update also do not enforce a server-side status allowlist, unlike the controlled workbook schema.
- Updating an active Employee to `absconding` therefore does not trigger login deactivation; `createLogin` and `toggleLogin` also do not reject that status.
- The exit workflow accepts `absconding` as a separation type and maps it to `terminated` on settlement completion, demonstrating that it is intended to be a terminal separation outcome. The generic status path does not follow that same rule.
- Existing GAP-0167 protects the three listed terminal statuses but does not include the UI-supported `absconding` status.

**Evidence:** `frontend/src/pages/employees/EmployeeListPage.jsx::STATUS_OPTIONS`, `backend/modules/employees/employees.service.js::TERMINAL_EMPLOYMENT_STATUSES/update/createLogin/toggleLogin`, `backend/modules/employees/employees.exit.service.js::initiateExit/recordSettlementPayment`.

### AUD-EMP-015 — Employee soft-delete can strand an in-progress exit and make restoration impossible
**Severity: P1 — deleting an Employee during an open exit removes the employee from all active exit operations; restore then refuses the record; source-confirmed lifecycle gap.**

- `employeeService.softDelete` marks the Employee deleted/terminated, closes the current shift and disables login, but does not check for an open `employee_exits` record.
- The active exit/FnF service resolves employees with `deleted_at: null`. After soft-delete, exit checklist, settlement and payment operations can no longer resolve the employee and return not found.
- `employeeService.restore` rejects restoration whenever any exit record exists, without distinguishing open from completed exits. Thus the same Employee cannot be restored through the normal route after this sequence.
- This is distinct from GAP-0167's terminal-login/restore safeguards: it is the unguarded soft-delete transition while an exit workflow is active.

**Evidence:** `backend/modules/employees/employees.service.js::softDelete/restore`, `backend/modules/employees/employees.exit.service.js::findCompanyEmployee/findCompanyExit`, `backend/modules/employees/employees.routes.js`.

### AUD-EMP-016 — New Employee onboarding creates an empty Previous Employment record when the optional step is skipped
**Severity: P2 — Employees with no prior employment can receive a blank, non-fresher work-history row; source-confirmed.**

- The onboarding wizard initializes `prev` as a one-element array containing `emptyPrev()`, whose `isFresher` value is false and whose organization/date fields are blank.
- On step 6, `AddEmployeePage.goNext` unconditionally calls `bulkPrevEmp(id, prev)` whenever an Employee ID exists.
- `prevEmploymentService.bulkReplace` creates every supplied row without filtering blank rows, unlike the Education and Family bulk paths that filter incomplete entries.
- The optional Experience step can therefore persist an empty Previous Employment record for an Employee who entered no work history and did not mark Fresher.

**Evidence:** `frontend/src/pages/employees/AddEmployeePage.jsx::emptyPrev/goNext`, `backend/modules/employees/employees.extended.service.js::prevEmploymentService.bulkReplace/previousEmploymentPayload`.

### AUD-EMP-017 — Employee child-record and sensitive bank/document mutations lack durable audit events
**Severity: P2 — address, education, family and previous-employment changes are not represented in the Employee audit timeline; source-confirmed audit coverage gap.**

- The nested service methods for address upsert/copy, education create/update/delete/bulk-replace, family create/update/delete/bulk-replace and previous-employment create/update/delete/bulk-replace perform database mutations but do not write to `audit_logs`.
- The same gap exists for Employee bank-account add/update/delete and document add/delete. Their corresponding sensitive read paths write access-audit events, and document verification writes a mutation event, but the write/delete operations themselves do not create an audit record.
- The parent Employee create/update/delete service does write audit events, so a direct profile edit can show an Employee-level update while its nested record changes have no corresponding field/record history; bank-account destination changes and document changes likewise lack durable mutation history.
- The self-service profile update-request approval path is separately transactional, but the direct HR nested endpoints used by the profile UI do not create equivalent audit entries.
- Existing nested ownership and sensitive-read tests prove company/parent locking, access auditing and atomic replacement; they do not assert audit-event creation for these child-record mutations.

**Evidence:** `backend/modules/employees/employees.extended.service.js`, `backend/modules/employees/employees.extended.controller.js`, `frontend/src/pages/employees/EditEmployeePage.jsx`, `backend/test/employee-nested-ownership.test.js`.

### AUD-EMP-018 — Employee login enable/disable mutation has no durable audit event
**Severity: P2 — account access changes cannot be reconstructed from the Employee audit history; source-confirmed.**

- `employeeService.toggleLogin` updates `users.is_active` but does not create an audit-log record.
- `employees.controller.js::toggleLogin` sends a notification after the update but does not write an audit event. Notifications are not a durable security audit record.
- Employee creation/login creation and soft-delete paths do write audit events, making the missing toggle event an inconsistent audit trail for a security-sensitive access change.

**Evidence:** `backend/modules/employees/employees.service.js::toggleLogin/createLogin`, `backend/modules/employees/employees.controller.js::toggleLogin`, `backend/modules/employees/employees.routes.js`.

### AUD-EMP-019 — Edit Employee Save is a sequence of independent commits and can report failure after earlier sections have persisted
**Severity: P2 — one Save action can leave a partially updated employee profile without identifying which sections committed; source-confirmed UI/API workflow gap.**

- `EditEmployeePage.saveDirectly` sends the main Employee update, local/permanent address upserts, education replacement, family replacement and previous-employment replacement as separate API calls.
- Each backend operation has its own transaction. If a later request fails, earlier requests remain committed; the UI catches the error and reports the overall save as failed without rolling back or reporting the committed sections.
- The UI also skips the education/family/previous-employment bulk call when the corresponding array is empty, even though the backend bulk-replace services support an empty array to clear the existing records. Removing all rows in the edit form can therefore leave the old database rows in place.

**Evidence:** `frontend/src/pages/employees/EditEmployeePage.jsx::saveDirectly`, `frontend/src/services/employeeApi.js`, `backend/modules/employees/employees.extended.service.js`, `backend/modules/employees/employees.service.js::update`.

### AUD-EMP-020 — Employee profile login message still tells HR to use PAN as the temporary password
**Severity: P3 — the UI displays incorrect credential instructions; source-confirmed UI/backend mismatch.**

- `EmployeeProfilePage.jsx` tells the user the temporary password is the employee's PAN in lowercase, if available.
- `employeeService.createLogin` generates a random temporary password of at least 20 characters and does not derive it from PAN; the service test explicitly verifies that behavior.
- This is an outdated UI instruction and can cause HR/employee confusion even though the actual generated password is returned separately.

**Evidence:** `frontend/src/pages/employees/EmployeeProfilePage.jsx`, `backend/modules/employees/employees.service.js::createLogin`, `backend/test/employee-service-ownership.test.js`.

### AUD-EMP-021 — Employee create/update can assign inactive departments, designations or branches
**Severity: P3 — API writes can create active employee assignments to organizational references hidden from the active metadata selectors; source-confirmed validation gap.**

- The metadata endpoints return only active departments/designations/branches.
- `assertCompanyReferences`, used by Employee create/update, verifies company ownership and `deleted_at: null` but does not require `is_active: true`.
- A direct API or import payload can therefore assign an Employee to an inactive but non-deleted organizational reference that the UI does not offer.

**Evidence:** `backend/modules/employees/employees.service.js::assertCompanyReferences/createEmployeeInTransaction/update`, `backend/modules/employees/employees.controller.js::getDepartments/getDesignations/getBranches`.

### AUD-EMP-022 — Employee code generation scans only the first 10,000 rows without ordering
**Severity: P2 — companies exceeding 10,000 employees can encounter repeat Employee Code collisions and failed creation; source-confirmed scale boundary.**

- `generateEmployeeCode` takes only 10,000 Employee Code rows for the company, without an `orderBy`, then derives the next numeric suffix from that incomplete result.
- There is no enforced 10,000-employee ceiling in the inspected Employee service; the platform's fixed-plan employee-cap test explicitly verifies that employee count does not impose a fixed-plan cap.
- Above 10,000 records, the query is not guaranteed to include the highest suffix. A generated code can collide with an existing code; the unique constraint prevents duplicate insertion but the Employee creation fails instead of allocating the next free code.

**Evidence:** `backend/modules/employees/employees.service.js::generateEmployeeCode`, `backend/test/fixed-plan-employee-cap.test.js`.

## 3. Existing GAP cross-references and residuals

- **GAP-0166:** Employee list/detail/nested/CSV paths need the same role + hierarchy + field-level access contract already present in the XLSX export helper.
- **GAP-0167:** terminal-state policy needs to include the UI-supported `absconding` state and reconcile the generic status, login and exit paths.
- **GAP-0168:** profile data loading is present, but the current generic ownership middleware blocks the `/me` route; the unmask HTTP method also differs between frontend and backend.
- **GAP-0118:** company ownership locks are present, but same-company draft creator ownership and expiry are not enforced.
- **GAP-0010:** controlled XLSX import remains transactional and two-person approved; create-only preview does not perform the database collision check that commit later performs.
- **GAP-0068:** `createLogin` performs an email-used lookup without `company_id` scoping. This is retained as evidence under the existing Global Person Identity/identifier-scope GAP, not duplicated as a new finding here.

## 4. Verification boundary and continuation

- All findings above are source-confirmed from the inspected code paths; no runtime request was sent to a live tenant.
- No Employee record, onboarding draft, user account, family record, bank detail, document, exit/FnF record or other customer data was accessed or modified.
- No application source, test, schema, migration, workflow, deployment or production infrastructure was changed.
- This is an Employee module source-analysis checkpoint, not a release-readiness approval. Browser/API end-to-end acceptance, disposable PostgreSQL concurrency/ownership tests, and current-head CI results remain separate verification items.
- Next module in the agreed sequence: Attendance + Leave, reviewed together after the Employee module audit is reconciled.

### AUD-EMP-023 — Employee document numbers, including the PAN document number, are stored in plaintext
**Severity: P2 — sensitive document identifiers are not protected at rest like the corresponding employee identity columns; source-confirmed.**

- The onboarding UI auto-populates the PAN document slot with the employee's PAN number. The upload/add-document API accepts `documentNumber` and the Employee service writes it directly to `employee_documents.document_number` without encryption.
- The Prisma model defines `document_number` as an ordinary String column. The corresponding `employees.pan_number`, `uan_number` and `esi_ip_number` fields are encrypted before persistence.
- Document read/download routes require sensitive-view permission and write an access audit event, but that protects access rather than the stored value at rest. A database read of the document metadata can therefore expose a PAN value that is encrypted in the main Employee record.
- Existing document tests cover permission, private storage, malware scanning and file signatures; the reviewed tests do not assert encryption or redaction of `document_number` values.

**Evidence:** `frontend/src/pages/employees/AddEmployeePage.jsx::p1.panNumber/docs`, `backend/modules/employees/employees.controller.js::addDocument/uploadDocument`, `backend/modules/employees/employees.service.js::addDocument/getDocuments`, `backend/prisma/schema.prisma::employee_documents`, `backend/test/employee-sensitive-permissions.test.js`.

### AUD-EMP-024 — Tenant-domain Employee List crashes because the legacy page treats the API response envelope as an array
**Severity: P1 — the primary Employee list route for tenant-domain users cannot render the employee collection; source-confirmed frontend/API contract mismatch.**

- In `App.jsx`, tenant-domain routing mounts `HREmployees` at `/employees`; the newer `EmployeeListPage` is mounted only in the platform-root route branch.
- `HREmployees.jsx` sets `employees = emp.data || []`, but its query function returns `r.data`, which is the full backend response envelope. The backend list controller returns `{ success: true, data: [...], pagination: ... }`; therefore `employees` is an object and the immediate `employees.filter(...)` call fails because `filter` is not a function.
- The same response-envelope mismatch exists for department/designation metadata: the query returns the full envelope, but the add modal calls `.map` on the envelope rather than its nested `.data` array.
- The Employee list page used by tenant customers is therefore broken even though the platform-root EmployeeListPage uses an array-extraction helper and handles the envelope correctly. No reviewed frontend test covers the tenant-domain route's actual API response shape.

**Evidence:** `frontend/src/App.jsx` tenant-domain route, `frontend/src/pages/hr/HREmployees.jsx`, `backend/modules/employees/employees.controller.js::list/getDepartments/getDesignations`, `backend/modules/employees/employees.service.js::list`.

### AUD-EMP-025 — Manager selector returns employees that the Employee create/update validator rejects
**Severity: P3 — the manager dropdown can offer unusable reporting-manager choices; source-confirmed metadata/validation mismatch.**

- `employees.service.js::getManagers` returns every non-deleted employee whose status is not exactly `terminated`. This includes employees in `probation`, `notice`, `resigned`, `retired` and `absconding` states.
- `assertCompanyReferences`, used by Employee create/update, accepts a reporting manager only when the referenced employee has `status: 'active'`. A user can therefore select a manager shown in the dropdown and then have the server reject the Employee save as `INVALID_REFERENCE`.
- The Add/Edit Employee pages consume this metadata list directly. No reviewed test checks that every returned manager is accepted by the same-company manager validator.

**Evidence:** `backend/modules/employees/employees.service.js::getManagers/assertCompanyReferences`, `frontend/src/pages/employees/AddEmployeePage.jsx`, `frontend/src/pages/employees/EditEmployeePage.jsx`, `backend/modules/employees/employees.controller.js::getManagers`.

### AUD-EMP-026 — Self-service update requests persist arbitrary sensitive fields directly in the audit log payload
**Severity: P1 — a self-service request can place raw statutory/bank identifiers into plaintext audit JSON even though the approval handler ignores those fields; source-confirmed data-minimization gap.**

- `POST /:id/update-request` applies an Aadhaar/KYC-key rejection middleware and binds the request to the authenticated employee's own record, but it does not apply a sensitive-payload allowlist or reject PAN/UAN/ESI/bank-account/document-number fields.
- `employees.update-request.js::submit` serializes the complete `req.body` into `audit_logs.new_values` without field projection, encryption or sensitive-key redaction.
- The approval handler later applies only an explicit allowlist of employee profile fields and nested profile collections. Extra fields such as `panNumber`, `uanNumber`, `esiIpNumber`, `accountNumber` or `documentNumber` are not applied to the employee record, but remain stored in the audit row and are returned in the pending-request `changes` object. The pending-request list route requires only `employees.edit`, not `employees.view_sensitive`, so ordinary Employee editors can receive any such raw values included in a request.
- The normal Employee create/update and bank-account routes use sensitive-payload permission checks and encrypted columns. This self-service request path can bypass those protections for the audit payload itself. Existing update-request tests cover employee binding and decision concurrency, not sensitive-field projection/redaction.

**Evidence:** `backend/modules/employees/employees.routes.js::POST /:id/update-request`, `backend/modules/employees/employees.update-request.js::submit/listPending/approve`, `backend/test/employee-update-request-security.test.js`, `backend/modules/employees/employees.service.js` encrypted identifier persistence.

### AUD-EMP-027 — Multiple pending self-service update requests can apply stale profile snapshots out of order
**Severity: P2 — approving two requests for one Employee can overwrite newer profile/child data with an older submitted snapshot; source-confirmed concurrency/state gap.**

- `employees.update-request.js::submit` creates a new `audit_logs` row for every request and does not check whether that Employee already has an action='update_request' pending.
- The request stores complete submitted profile/nested collection values. Each approval independently claims its own audit row and applies its stored values; there is no employee profile version, submitted-at ordering check, or single-pending-request constraint across requests for the same Employee.
- An employee can submit request A, then request B before A is reviewed. If HR approves B and later approves A, the older snapshot can overwrite fields or nested collections changed by B. The per-request conditional action predicate prevents duplicate decisions on the same request, but does not serialize different requests for the same Employee.
- Existing update-request tests cover same-request approve/reject concurrency and employee binding; no reviewed test covers multiple pending requests for one employee or stale snapshot ordering.

**Evidence:** `backend/modules/employees/employees.update-request.js::submit/listPending/approve`, `frontend/src/pages/employees/EditEmployeePage.jsx::submitRequest`, `backend/test/employee-update-request-security.test.js`.

### AUD-EMP-028 — Core Employee audit-write helper suppresses audit failures instead of requiring an auditable mutation
**Severity: P2 — Employee mutations do not explicitly fail closed when their audit insert fails; source-confirmed audit durability gap.**

- `employees.service.js::writeAuditLog` catches every audit insert error, logs a warning and returns `null` instead of rethrowing.
- Core Employee create/update, soft-delete/restore and login-creation callers invoke this helper inside their transaction but do not check its return value. The application therefore has no explicit invariant that the audit row must be written for the mutation to be accepted; whether a particular database failure also aborts the transaction depends on the failure mode.
- In the same service, `writeSensitiveAccessAudit` and `writeEmployeePhotoAudit` deliberately rethrow audit failures, showing that fail-closed audit behavior is already used for some Employee operations but not the core mutation helper.
- Existing Employee tests verify successful audit behavior and sensitive-read fail-closed behavior, but no reviewed test injects a core audit insert failure and asserts the Employee mutation is rolled back/rejected.

**Evidence:** `backend/modules/employees/employees.service.js::writeAuditLog/writeSensitiveAccessAudit/writeEmployeePhotoAudit` and their create/update/softDelete/restore/createLogin callers; `backend/test/employee-sensitive-read.test.js`.

### AUD-EMP-029 — Employee API accepts unsupported employment-type values that the XLSX schema rejects
**Severity: P2 — direct Employee create/update can persist employment types outside the product's supported set; source-confirmed validation inconsistency.**

- The Add/Edit Employee UI and workbook schema define a finite employment-type set, but `createEmployeeInTransaction` writes `data.employmentType` directly and the Employee update service assigns `data.employmentType` without a server-side allowlist.
- The XLSX schema validates employment type against its declared enum, while direct create/update and the legacy CSV path do not enforce the same enum before persistence.
- An API caller with Employee create/edit permission can therefore persist an arbitrary employment-type string that the controlled workbook path would reject. Downstream reporting and any rules keyed to the supported employment-type values may then misclassify the record.

**Evidence:** `backend/modules/employees/employees.service.js::createEmployeeInTransaction/update`, `backend/modules/employees/employee-workbook.schema.js`, `frontend/src/pages/employees/AddEmployeePage.jsx`, `frontend/src/pages/employees/EditEmployeePage.jsx`.

### AUD-EMP-030 — Employee lifecycle tests exercise an unmounted exit implementation rather than the route-wired exit service
**Severity: P3 — some passing lifecycle tests do not validate the Employee exit/FnF behavior exposed by the API; source-confirmed test-to-route mismatch.**

- `employees.routes.js` wires probation confirmation and transfer routes through `employees.lifecycle.controller.js`, but wires Employee exit/FnF routes through the separate `employees.exit.controller.js` and `employees.exit.service.js`.
- `employees.lifecycle.service.js` contains a second set of `initiateExit`, `recordFnFSettlement`, `getExit` and checklist methods. Those exit methods are not the ones mounted by the Employee routes.
- `backend/test/employee-lifecycle.test.js` imports `lifecycleService` and tests its exit initiation, FNF and checklist behavior. The active route-wired `employees.exit.service.js` has a different checklist definition and settlement implementation. Those lifecycle exit tests therefore cannot be treated as HTTP-path acceptance evidence for the live Employee exit workflow.
- A separate `employee-exit-fnf.test.js` exists for the active service, but the duplicate unmounted implementation leaves two sources of truth and makes test coverage/maintenance easy to misread.

**Evidence:** `backend/modules/employees/employees.routes.js`, `backend/modules/employees/employees.lifecycle.controller.js`, `backend/modules/employees/employees.lifecycle.service.js`, `backend/modules/employees/employees.exit.controller.js`, `backend/modules/employees/employees.exit.service.js`, `backend/test/employee-lifecycle.test.js`, `backend/test/employee-exit-fnf.test.js`.

### AUD-EMP-031 — Photo-consent withdrawal clears the database reference before external object deletion and has no cleanup retry record
**Severity: P2 — a failed object-store delete leaves the withdrawn employee photo retained as an untracked private object; source-confirmed distributed cleanup gap.**

- `withdrawPhotoConsent` first commits consent withdrawal, clears `employees.photo_url` and records `photoRemovalRequested` in the audit event inside the Central/tenant DB transaction. Only after that transaction commits does it call MinIO delete.
- If MinIO deletion fails, the API returns `PHOTO_WITHDRAWAL_CLEANUP_FAILED`, but the consent is already withdrawn and the database reference has already been cleared. No durable cleanup-pending record, object key in the audit event, retry queue or reconciliation job is created, so the private object becomes orphaned and cannot be found through the Employee record.
- `updatePhoto` has a related best-effort cleanup path: failure to delete the replaced photo is only logged, with no durable retry state.
- The object remains private and inaccessible through the normal Employee photo route, which is a positive access safeguard, but privacy/retention deletion is not guaranteed after a provider failure.
- Existing photo-consent tests cover consent gating and normal withdrawal behavior; no reviewed test injects MinIO deletion failure and proves durable cleanup retry/reconciliation.

**Evidence:** `backend/modules/employees/employees.service.js::withdrawPhotoConsent/updatePhoto`, Employee photo-consent routes and tests.

### AUD-EMP-032 — XLSX create-only preview says second-person approval is not required although commit enforces it
**Severity: P3 — the preview response and commit UI misstate the approval step for create-only imports; source-confirmed workflow contract mismatch.**

- `previewWorkbookImport` returns `approvalRequired: mode !== 'create-only'`, so create-only previews report false.
- `commitWorkbookImport` unconditionally rejects a commit when the committing user is the same user who created the preview token, regardless of mode.
- `EmployeeWorkbookPreviewPanel` uses `preview.approvalRequired` to label the action `Commit` versus `Approve & commit`. A create-only preview therefore shows `Commit` even though the same user will receive a 403 and a different user with Employees Edit permission must perform the commit. The panel's general explanatory text mentions the second user, but the mode-specific API flag/button remain inconsistent.

**Evidence:** `backend/modules/employees/employees.controller.js::previewWorkbookImport/commitWorkbookImport`, `frontend/src/pages/employees/EmployeeWorkbookPreviewPanel.jsx`.

## 5. Employee module source-analysis completion checkpoint — 2026-12-31

- **Source-analysis status:** complete for the inspected Employee module surfaces: tenant/platform Employee list and profile pages, onboarding/edit/import UI, ESS profile, API helpers, routes/controllers, employee and nested services, onboarding drafts, profile update requests, photo consent, documents/bank accounts, lifecycle/transfer/exit/FnF, Prisma models and relevant tests.
- **Findings recorded:** 32 distinct source-confirmed findings — P1: 9, P2: 17, P3: 6. Existing GAP cross-references are preserved rather than duplicated where the issue belongs to GAP-0010, GAP-0068, GAP-0118, GAP-0166, GAP-0167 or GAP-0168.
- **Key positive controls retained:** company/parent ownership checks, transactional workbook commit, two-user commit guard, encrypted employee statutory identifiers and bank account numbers, sensitive-read audit gates, private object storage, malware scanning and exit/FnF separation-of-duties checks.
- **Verification boundary:** no tests were executed in this pass; the test observations are source inspection only. No employee/customer data, live database, payment, attendance or leave records were accessed. No application source, tests, schema, migrations, workflows or production infrastructure were changed.
- **Release status:** this is source-analysis completion, not release approval. Browser/API acceptance, disposable PostgreSQL tests for the newly identified concurrency/authorization cases and exact-head CI remain separate verification work.
- **Next scope:** Attendance + Leave module source analysis. No remediation has started; the audit remains analysis-only.
