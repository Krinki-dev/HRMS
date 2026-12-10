# Cycle 01 — Source Audit Phase 122: Employee child bulk-replacement atomicity

Date: 2026-12-01
Branch: architecture/postgres-tenant-isolation
Mode: Static source/controller/route/test-inventory review
Protected main: untouched
Application source/tests/schema/SQL: unchanged

## Scope
Review bulk replacement of Employee education, family/nominee and previous-employment rows, specifically failure behavior after existing active rows have been soft-deleted. This is distinct from GAP-0082 parent employee ownership, which remains open.

## Evidence inspected
| Artifact | SHA |
|---|---|
| backend/modules/employees/employees.extended.service.js | e2cb9bb6ab93753294fdaf22b6265aa7748b2300 |
| backend/modules/employees/employees.extended.controller.js | 0169bcbc94a13fa34c543027c286a0e9b13303bb |
| backend/modules/employees/employees.routes.js | e778d21fa4b368fa3dd387b27e19b56c13c166c6 |
| backend/test/employee-workbook-schema.test.js | 485bb5bab8baa784b80a356936adf850e4dd2507 |

## New finding
### GAP-0141 — P1 — Employee child bulk replacement is non-atomic and can leave existing records hidden

**Affected service methods:** educationService.bulkReplace, familyService.bulkReplace, prevEmploymentService.bulkReplace.

Each method first soft-deletes all currently active rows for the employee, then creates replacement rows one at a time in a loop. The delete and inserts are separate Prisma calls; no encompassing transaction, staging/validation phase or compensating restore is present in these methods. If any later create fails (for example a database constraint, malformed date/value, connection failure or process interruption), the API returns an error after old rows have already been marked deleted and only a prefix of the new rows may exist. Because list methods filter deleted_at IS NULL, the employee can see a partial or empty history after a failed save.

The route/controller accepts a bulk rows array but does not wrap the operation in a transaction. Existing workbook-schema tests validate workbook shape and references; they do not exercise these API service bulk-replacement failure paths.

**Impact:** partial or hidden education, family/nominee and previous-employment records after a failed bulk update. Family/nominee changes can also leave the active nominee set incomplete until corrected. This is a source-confirmed failure window, not a claim that a production incident occurred.

**Required remediation/acceptance:** validate and normalize the full payload before writes; execute soft-delete and all replacement inserts in one database transaction (or use a versioned staging/swap design); reject invalid row values before changing current state; test injected failure on the first, middle and final insert and assert the old active set remains intact. Include empty-array semantics explicitly: either document it as a no-op or implement intentional clear behavior with a separately confirmed contract.

## Existing findings retained — no duplicate IDs
- GAP-0082 P1 remains open for missing authenticated-company ownership validation of the parent employee on these nested routes. This phase does not close or repeat that finding.
- GAP-0046 P1 / GAP-0102 P2 remain the broader company-reference and migration expected-reference matrix work; no new ID created for FK coverage.
- GAP-0118 P2 remains open for onboarding draft employee_id company equality.

## Test coverage
- employee-workbook-schema.test.js validates workbook relational keys, supported import modes and input shape; it does not cover the nested Employee API bulkReplace service methods or transaction rollback.
- No dedicated Employee extended-service bulk-replacement test file was found in the backend/test inventory inspected in Phase 121.
- No tests executed.

## Execution and disposition
- Static source/controller/route/test-inventory review only.
- No tests, server boot, HTTP/browser, database/catalog, SQL/migration, Prisma generation, deployment or customer-data operation.
- No application source, test, schema or SQL changed; copyAllowed=false; protected main untouched.
- GAP-0141 is source-confirmed and remains Open pending transactional remediation and failure-injection tests. Employee module remains Not Assessed for formal sign-off.

## Next recommended audit
Continue the operational company-reference matrix with employee and workforce relations, then review other bulk replacement/import workflows for the same delete-before-create failure pattern without conflating independent root causes.