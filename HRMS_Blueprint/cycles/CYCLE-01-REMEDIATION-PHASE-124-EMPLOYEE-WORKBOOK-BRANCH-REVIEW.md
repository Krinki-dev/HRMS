# Cycle 01 Phase 124 — Employee workbook branch review

**Date:** 2026-12-15
**Repository:** Krinki-dev/HRMS
**Reviewed branch:** gpt-edited/hrms-consolidated
**Related PR:** #6
**Divergence:** 203 commits ahead and 227 behind main; 52 changed files; not a safe whole-branch merge candidate.
**Disposition:** Do not merge wholesale. Workbook functionality needs a dedicated implementation review before porting.

## 1. Useful unique capability

The branch adds a relational Employees XLSX template/export/preview design with child sheets linked by Employee Code, schema-driven validation, date parsing, formula-cell rejection, row/entry/archive size limits, and opaque KYC reference IDs rather than raw Aadhaar data. XLSX export is protected by employees.view_sensitive and omits BankDetails by default. The import route is preview-only and explicitly reports that no records are changed.

## 2. Why it is not ready to integrate

- There is no XLSX import commit endpoint. The current route only previews and validates the workbook; it does not apply the relational rows transactionally. Porting it as a complete import feature would misrepresent functionality.
- The preview accepts KYC reference IDs and checks trusted signature metadata, but there is no final commit transaction binding the reference to the new employee. A commit design must revalidate the reference, tenant, signature evidence and unlinked state at write time, not rely on preview results.
- The extended address, education, family and previous-employment services query/update by employee ID without passing or enforcing the authenticated company. These must be made company-scoped before integration, especially for shared Operational schemas.
- Draft step writes do not consistently reject expired or completed drafts, and completeDraft does not verify that a company-owned draft was actually updated.
- The branch also changes many shared Employee/Recruitment files and cannot be merged wholesale into newer mainline services.

## 3. Security observations

- The XLSX parser uses bounded compressed/expanded size, entry count and worksheet row limits, rejects unsafe worksheet paths and external worksheet relationships, and converts formula cells into validation errors. It does not extract archive paths to disk.
- The schema excludes Aadhaar number, OTP, share phrase, raw XML and biometric data; identity sheet accepts only an opaque KYC reference and a request flag.
- Sensitive XLSX export is guarded by employees.view_sensitive and no-store; BankDetails is omitted unless explicitly requested by code. Any future BankDetails export must have a distinct sensitive permission and field-level audit.
- Child-sheet writes need the same company-scoped ownership checks as the parent Employee record. Stable Employee Code references alone are not an authorization boundary.

## 4. Recommendation

1. Keep PR #6 out of the merge queue.
2. If XLSX support is still required, create a fresh main-based branch and first port template generation and sensitive export with tests.
3. Implement preview plus commit as a two-phase import with a short-lived server-side preview token bound to company, user, file digest and schema version; revalidate all data and KYC references in one transaction at commit.
4. Add company-scoped CRUD and tests for addresses, education, family and previous employment before porting the extended profile services.
5. Do not merge the current preview-only route as a finished import feature.

## 5. Safety

No branch was deleted. No PR was merged. No production/customer database was accessed or changed.