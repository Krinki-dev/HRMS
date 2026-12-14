# Cycle 01 Remediation Phase 118 — Bank-account sensitive-write authorization

**Date:** 2026-12-14  
**Branch:** `feature/employee-joining-onboarding`  
**PR:** #7 (Draft)  
**Scope:** GAP-0143 — require explicit sensitive-write permission for employee bank-account mutations.  
**Safety:** No real bank transfer, payment, production DB operation or deployment performed.

## Source changes

- Employee bank-account POST, PUT and DELETE routes now require `checkSensitivePermission('employees', 'edit_sensitive')` instead of ordinary `checkPermission('employees', 'edit')`.
- Ordinary `employees.edit`, `employees.view_sensitive` alone, and built-in HR/Admin role labels do not implicitly grant sensitive bank-write access.
- The existing sensitive middleware separately permits explicit `employees.edit_sensitive` and trusted `is_platform_admin` context.
- Existing service-level company-owned employee and child-row checks remain in place.

## Regression coverage

Updated `backend/test/employee-document-security.test.js`:
- All three bank mutation routes require `employees.edit_sensitive`.
- Ordinary edit/view-sensitive permissions do not authorize bank writes for HR Admin, HR Manager, Super Admin, Manager or Employee roles.
- Explicit sensitive editor permission is allowed.
- Trusted platform-admin context is separately allowed.

## Remaining acceptance

GAP-0143 remains partially remediated until exact-head CI passes and the following are verified:
- Authenticated route/API tests with real permission tokens.
- Audit actor/time and before/after metadata for bank changes, with no plaintext account number in audit payloads or logs.
- Bank-account response masking/non-plaintext behavior.
- Foreign employee/bank identifiers fail closed.
- Payroll bank-transfer output selects only the authorized active primary account.

No actual bank transfer or payment operation was performed. No production/customer DB was changed.
