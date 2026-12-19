# Cycle 01 — Remediation Phase 150: GAP-0071 Attendance controller/service contract

**Date:** 2026-12-19  
**Repository:** `Krinki-dev/HRMS`  
**Branch:** `fix/gap-0071-attendance-contract-2026-12-19`  
**Pull request:** [#29](https://github.com/Krinki-dev/HRMS/pull/29)  
**Exact code/test head before documentation reconciliation:** `6670031aad3fb7c00965cf4602c7381a7c1cb835`

## Finding and impact

The Attendance controller invoked `svc.loadNationalHolidays`, but the Attendance service did not export that method. The controller caught the resulting runtime error as a generic server failure, so the mounted `POST /holidays/load-national` endpoint could not complete. The Attendance service already forwarded `updateShift` and `deleteShift` to the canonical Settings service, so those two methods were no longer missing on the current main branch.

## Correction

- Added `attendanceService.loadNationalHolidays(db, companyId, year)` as a direct delegate to `settingsService.loadNationalHolidays`.
- Added a contract regression test that reads the Attendance controller's `svc.*` calls and asserts every referenced method exists on the exported Attendance service.
- Added a delegation test proving the database, company ID and year are forwarded unchanged to the canonical Settings service.
- Preserved Attendance compatibility routes. This PR does not remove duplicated route surfaces or change authorization middleware.

## Verification

- Backend Tests run **50480457316** (#4225): **883 passed, 0 failed, 0 skipped**.
- Tenant Migration PostgreSQL Integration run **50480457317** (#3566): **passed**.
- Both new Attendance controller/service contract tests executed and passed.

## Disposition and limits

- GAP-0071 is **FIXED** for the missing service-contract defect.
- GAP-0073 remains OPEN; it tracks separate Attendance vs Settings setup/admin-role/permission policy differences and is not closed by this PR.
- No production/customer database, live migration, deployment or destructive action was used.
- GAP-0002 / Issue #18 remains OPEN P0 at 70 NEEDS_RECHECK / 17 NOT_ASSESSED / 0 VERIFIED.
- GAP-0004 remains on hold.
