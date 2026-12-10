# Cycle 01 — Source Audit Phase 121: Trace of models absent from the legacy migration

Date: 2026-12-01
Branch: architecture/postgres-tenant-isolation
Mode: Static schema and source-reference trace
Protected main: untouched
Application source/tests/schema/SQL: unchanged

## Scope
Trace the six operational Prisma models absent from the only checked-in legacy initial migration to current service/controller/route usage. Classify active vs uncertain/dormant references without assuming that a model should be copied into a new baseline.

## Evidence inspected
| Artifact | SHA |
|---|---|
| backend/prisma/schema.prisma | 39fb35175b4daa6767d1575bc6f8eef8e3449066 |
| backend/modules/employees/employees.extended.service.js | e2cb9bb6ab93753294fdaf22b6265aa7748b2300 |
| backend/modules/employees/employees.extended.controller.js | 0169bcbc94a13fa34c543027c286a0e9b13303bb |
| backend/modules/employees/employees.routes.js | e778d21fa4b368fa3dd387b27e19b56c13c166c6 |
| backend/modules/platform/brand.routes.js | f40c1b6b4e71e38c4d680f4c01c0d5fc4a249345 |
| backend/shared/utils/backupService.js | 3f53798810aa5b38056027316009ceb0139beab2 |
| backend/test directory inventory | current branch directory listing |

## Model-by-model classification
| Model missing from legacy initial SQL | Current source usage found | Audit disposition |
|---|---|---|
| employee_addresses | Active address read/upsert/copy methods in employees.extended.service.js; controller and /employees/:id/addresses routes | Active operational capability; include in canonical schema and migration reconciliation |
| employee_education | Active list/create/update/delete/bulk-replace methods; controller and /employees/:id/education routes | Active operational capability; include in canonical schema and migration reconciliation |
| employee_family | Active family/nominee read/write/validation methods; controller and /employees/:id/family routes | Active operational capability; includes sensitive nominee/dependent data |
| employee_prev_employment | Active service read/write methods in employees.extended.service.js | Active operational capability; include in canonical schema and migration reconciliation |
| employee_onboarding_draft | Active draft create/read/update/list methods in employee extended service; platform onboarding routes also reference the model | Active operational capability; company and employee reference semantics need migration verification |
| backup_config | Model exists in operational Prisma schema, but inspected backup executor reads backup_config through centralPrisma; no operational write/read path was identified in the inspected active backup path | Uncertain/dormant duplicate candidate. Do not assume this operational model is required or create it in a baseline until complete reference search and architecture disposition |

## Existing findings retained — no duplicate IDs
- GAP-0003 P0 remains open. The legacy migration is not a valid PostgreSQL baseline and omits six current Prisma model tables by name; five of the six are actively used by current source. No live database table presence/absence was established.
- GAP-0082 P1 remains open for employee nested-resource authorization/ownership across address, education, family and previous-employment routes. This phase did not re-audit the complete authorization logic or close it.
- GAP-0118 P2 remains open for onboarding draft employee_id reference validation. The model is actively used; schema has only a single-column employee relation and prior source audit found caller-supplied employeeId is not checked against the same company.
- GAP-0006 remains open for backup coverage/restore. The operational backup_config model's active usage is uncertain; the backup executor uses Central backup_config. Do not conflate the two same-named models.
- No new gap ID assigned.

## Test inventory
- No dedicated employee address/education/family/previous-employment/onboarding-draft ownership test file was found in backend/test directory listing.
- Existing employee-workbook-schema.test.js is not evidence for these nested-resource route/service behaviors.
- Existing tenant-backup-target.test.js covers backup target eligibility only; it does not validate operational backup_config model usage.
- No tests executed.

## Execution and disposition
- Static source/schema/test-inventory review only.
- No tests, HTTP/browser, database/catalog, SQL/migration, Prisma validation/generation, deployment, backup/restore, or customer-data operation.
- No application source/test/schema/SQL changes; copyAllowed=false; protected main untouched.
- The six-model delta must be resolved in the PostgreSQL baseline plan by active/dormant classification, not by blindly copying every Prisma model. The five active employee models are migration requirements; operational backup_config remains a classification question.

## Next recommended audit
Continue the 82-model inventory by tracing all company-owned scalar references and parent-child relations against active writers/readers. Prioritize models that affect tenant isolation, employee confidentiality, payroll/compliance and migration copy safety.