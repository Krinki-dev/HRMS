# Compliance & Statutory Module Source Audit
> Date: 2026-12-31  
> Repository: `Krinki-dev/HRMS`  
> Branch: `audit/platform-admin-and-deployment-readiness-2026-12-31`  
> Audited source HEAD: `0894c9ecf74510ec0166d0c3f35da266ec58db8f`

## 1. Scope and verification boundary

Source analysis covered PF/EPF and ECR, UAN management, ESI and challan output, Professional Tax, TDS declarations and Form 16 output, LWF, filing/calendar/dashboard behavior, mounted frontend/API/service paths, relevant Prisma models, operational migration manifests and tests.

Trace included:
- Frontend: `PFPage.jsx`, `ESIPage.jsx`, `TDSPage.jsx`, `PTLWFCalendarPages.jsx`, `ComplianceDashboard.jsx`, `complianceApi.js`, and application route wiring.
- API: `compliance.routes.js`, `compliance.controller.js`.
- Services: `compliance.service.js` and Payroll statutory calculation/lifecycle paths.
- Data: `schema.prisma` models `employee_salaries`, `payslips`, `tds_declarations`, `compliance_filings`, `compliance_files`, `pt_slabs`, and `lwf_rules`.
- Tests: `compliance-integration.test.js`, `compliance-identifier-encryption.test.js`, `compliance-tds-declaration-ownership.test.js`, and migration manifest/runner tests.
- Cross-module reconciliation: Payroll source audit `49_PAYROLL_MODULE_SOURCE_AUDIT.md`, including existing `AUD-PAY-008` and the Form 16 candidate.

This is source analysis only. No source code, test code, Prisma schema, SQL migration, production infrastructure, tenant data, or payroll data was changed. No tests were executed manually by this audit.

## 2. Confirmed Compliance findings

### AUD-COMP-001 — Statutory outputs accept processed payroll before it is locked
**Severity: P1**

- Payroll processing sets a run to `processed`; the separate `lockRun` transition changes it from `processed` to `locked`.
- `generateECR`, `generateESIChallan`, `generatePTChallan`, and `generateLWFReturn` reject only a `draft` run. They do not reject `processed`.
- The Compliance Blueprint explicitly requires the payroll run to be `locked` before ECR/challan/return generation.
- Therefore a run that has been processed but has not passed the separate lock step can still be used to generate these statutory outputs.
- The current Compliance integration tests use locked payroll fixtures and do not assert rejection of a processed-but-unlocked run.

**Evidence:** `backend/modules/compliance/compliance.service.js::generateECR/generateESIChallan/generatePTChallan/generateLWFReturn`; `backend/modules/payroll/payroll.service.js::processRun/lockRun`; `HRMS_Blueprint/16_COMPLIANCE_FLOWS.md` PF and ESI challan steps.

### AUD-COMP-002 — December ESI challan due-date year is not advanced
**Severity: P2**

- `generateESIChallan` rolls month 12 to month 1 but always formats the due-date year using the original payroll year.
- For a December payroll period, the returned date is therefore January 21 of the same year rather than January 21 of the following year.
- The calendar helper uses a Date constructor that advances the year for the same ESI filing type, so the challan response and filing-calendar date can disagree at the year boundary.
- No inspected Compliance integration test covers December ESI due-date rollover.

**Evidence:** `backend/modules/compliance/compliance.service.js::generateESIChallan/getDueDate`; `backend/test/compliance-integration.test.js`.

### AUD-COMP-003 — June LWF filing due date normalizes to July 1
**Severity: P2**

- LWF uses a configured due day of 31 for both June and December filing periods.
- `getDueDate('lwf', 6, year)` constructs a date in June with day 31. JavaScript normalizes that invalid date to July 1.
- The generated June LWF filing therefore receives a July 1 date rather than the intended month-end date represented by the configured day value.
- No inspected Compliance test asserts the June LWF due-date result.

**Evidence:** `backend/modules/compliance/compliance.service.js::DUE_DAYS/getDueDate/ensureFilings`.

### AUD-COMP-004 — Landlord PAN format is not validated when saving TDS declarations
**Severity: P2**

- The TDS UI accepts landlord PAN as an ordinary text input with a placeholder only; no pattern or format validation is applied.
- `saveDeclaration` copies `data.landlordPan` directly into `tds_declarations.landlord_pan`.
- The controller passes the request body directly to the service and does not validate the PAN format.
- The Compliance Blueprint explicitly calls for landlord PAN format validation. Malformed values can therefore be persisted and later reused in declaration/Form 16 workflows.
- Existing TDS ownership tests validate employee/company binding, not landlord PAN format.

**Evidence:** `frontend/src/pages/compliance/TDSPage.jsx`; `backend/modules/compliance/compliance.controller.js::saveDeclaration`; `backend/modules/compliance/compliance.service.js::saveDeclaration`; `HRMS_Blueprint/16_COMPLIANCE_FLOWS.md` TDS declaration section.

## 3. Existing findings and candidates — not added to the confirmed count

- **Existing AUD-PAY-008 (P1):** Payroll statutory calculation gap already covers LWF contributions always being written as zero and PT/TDS being copied from fixed salary values instead of being calculated from state slabs/declarations/rules. Compliance summaries merely consume payslip values. Do not create duplicate Compliance findings for those calculation roots.
- **Form 16 output candidate:** The active UI downloads `Form16_<FY>.csv`; the service returns annual payroll aggregates and does not construct Part A/Part B PDF output or consume TDS declarations in the Form 16 calculation. The Compliance Blueprint describes a generated Form 16 Part A + Part B PDF. This source mismatch is confirmed, but it remains linked to the prior Payroll candidate `AUD-PAY-CAND-001` pending product/regulatory scope confirmation and is not included in the confirmed count here.
- **Missing-UAN applicability candidate:** The current `missingUAN` query selects every active, non-deleted employee with a null UAN. The Blueprint limits the list to PF-applicable employees. The current `employee_salaries` Prisma model has no `pf_applicable` field, so the intended applicability source is not represented in the current model. Retain as a candidate pending authoritative applicability rules; do not count it as confirmed.
- **PF/ECR wage mapping candidate:** Compliance maps `pfWages` and ECR `epfWages` to full basic pay, while Payroll's default PF contribution calculation caps the contributory base at 1,500,000 paise. Whether the ECR wage field must mirror that cap or a different statutory wage basis needs specification-level confirmation. Not counted.
- **Compliance file persistence / portal automation:** The Prisma schema contains `compliance_files`, but the mounted Compliance routes/service have no active CRUD or writer for it. ECR/challan/Form 16 paths return in-memory payloads/download data. Prior source audits also classified `compliance_files` as dormant/unwired. Do not treat the dormant model alone as an active runtime defect; the Blueprint's MinIO persistence and EPFO/ESIC automation scope remains an implementation/scope reconciliation item.
- **Existing GAP-0144 revalidation:** The current Form 16 route now includes `checkSensitivePermission('employees', 'export_sensitive')`, which is a positive route-level control compared with the historical GAP-0144 evidence. However, `generateForm16` still returns `employee.pan_number` unchanged, while Employee creation encrypts PAN. The exported PAN field can therefore contain stored ciphertext rather than a printable PAN. Treat GAP-0144 as partially mitigated, not fully closed; no duplicate finding is added.

## 4. Positive controls observed

- Compliance summary queries resolve payroll runs using authenticated `company_id` and filter payslip employees by the same company and non-deleted state.
- Filing list and mark-filed operations are company-scoped.
- TDS self-service declaration read/write verifies the authenticated employee belongs to the authenticated company and is active.
- UAN batch update validates the complete target set before writes, uses a serializable transaction, encrypts UAN values, and has rollback/ownership test coverage.
- PF, ESI, PT, TDS and LWF employee-level routes carry sensitive-data permission checks; Form 16 has a sensitive-export route check.
- Existing tests include two-company payslip/filing isolation and encrypted UAN/ESI identifier handling.

These are selected positive controls, not a certification of all authorization, statutory calculations, or runtime behavior.

## 5. Migration and clean-install parity

- The current Operational versioned migration manifest contains 15 additive migrations and does not contain a Compliance-specific schema migration.
- The legacy Prisma migration directory is marked `provider = "mssql"` and its initial SQL uses SQL Server T-SQL. It is not a valid PostgreSQL migration history.
- The repository migration README explicitly states that a fully verified empty Central + Operational PostgreSQL clean-install/bootstrap sequence is not yet established and requires an approved baseline-adoption record.
- Compliance Prisma models exist in the current schema, but this audit cannot certify that all Compliance tables/columns/indexes are reproducibly created from a clean PostgreSQL installation using the current versioned release path. This is a shared Operational migration-baseline/release blocker, not a newly counted Compliance-only finding.

## 6. CI status observed at the audited HEAD

GitHub Actions runs were checked for exact HEAD `0894c9ecf74510ec0166d0c3f35da266ec58db8f`:

- Frontend Build: **passed**.
- Tenant Migration PostgreSQL Integration: **passed**.
- Backend Tests: **failed** — 1,143 passed, 2 failed, 1 skipped.
  - `central-rls-policy-upgrade.integration.test.js`: expected RLS enabled for `tenant_migration_job_state`; actual state was false.
  - `migration-manifests.test.js`: expected 20 Central migrations; manifest contained 22.
- Both observed Backend Test failures are outside the Compliance module. No Compliance-specific CI failure was identified from these two failures. This is an observed existing CI result, not a manually executed test run by this audit.

## 7. Completion checkpoint

- **Compliance & Statutory source analysis:** complete for the bounded scope listed in Section 1.
- **New confirmed findings:** 4 — P1: 1, P2: 3.
- **Candidates retained, not counted:** Form 16 output scope, Missing-UAN PF applicability, PF/ECR wage mapping, and dormant Compliance file persistence/portal automation.
- **Cross-module duplicates avoided:** Payroll statutory-calculation finding `AUD-PAY-008` remains the owner for PT/TDS/LWF calculation roots.
- **Implementation/remediation:** not started and not authorized in this phase.
- **Production/tenant data/infra:** not accessed or changed.
