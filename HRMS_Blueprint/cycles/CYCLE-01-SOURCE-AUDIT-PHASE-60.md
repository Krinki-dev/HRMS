# Cycle 01 — Phase 60 source audit: disposition of remaining schema-only candidates

**Date:** 2026-11-30  
**Repository:** `Krinki-dev/HRMS`  
**Branch:** `architecture/postgres-tenant-isolation`  
**Starting head:** `f401fd6e91f740ca590ff77699e9e817ef2bf85b`  
**Scope:** Reconcile selected Phase 57 scalar-reference candidates against operational Prisma schema and mounted backend route/service tree: comp-off, surveys, sync-conflict logs, training certificates, announcement reads and backup configuration.

## 1. Executive result

No new gap ID was assigned. This phase separates schema presence from an active API implementation. Several records exist in Prisma but no active mounted writer/reader was established in the inspected backend module tree. They remain implementation/architecture candidates, not proof of a current endpoint defect.

## 2. Candidate dispositions

| Candidate | Schema evidence | Active mounted writer/reader found in inspected route tree? | Disposition |
|---|---|---|---|
| `compoff_records` | Employee UUID, worked/expiry dates, earned days, status, granted_by; no Prisma relation to employee | No comp-off route/service method found in inspected Leave/Attendance/Employee modules | Schema-only candidate; no active lifecycle certified |
| `surveys`, `survey_questions`, `survey_responses` | Survey is company-owned; response has optional employee UUID; question/response relation points to survey | No survey module/routes/controller/service found in inspected backend module tree | Schema-only/unwired in inspected standard server tree |
| `sync_conflict_logs` | table_name, record_id, primary/secondary values; no company/tenant/employee relation | No sync module or active writer/reader found in inspected backend source tree | Legacy/deferred candidate; no tenant ownership contract established |
| `training_certificates` | training UUID + employee UUID; relation to training only | Training service has no certificate create/list/issue route or method in inspected mounted module | Schema-only child; must add ownership validation if feature is activated |
| `announcement_reads` | announcement UUID + user UUID; unique pair; relation to announcement only | Service/controller helper exists, but the HTTP controller is not mounted in the inspected server route tree | Dormant helper; already recorded as GAP-0085 P3 hazard, not active endpoint defect |
| Operational `backup_config` | company UUID and provider/schedule fields | Backup helper uses Central `backup_config`; no operational route was established in this review | Legacy duplicate schema model; reconcile or retire explicitly, do not infer operational API use |

## 3. Backup configuration / scheduler observation

- Operational Prisma schema defines a `backup_config` model, while Central Prisma also defines `backup_config` keyed by Central tenant/company UUID.
- Inspected `backupService.js` queries Central `backup_config` under platform-admin RLS and compares `config.backup_time` with the current clock, while the Central schema declares `schedule_time`.
- The same helper has previously been found unmounted/not started by standard server bootstrap. This is already tracked under **GAP-0050**, **GAP-0052**, **GAP-0006** and the relevant backup risks. Phase 60 does not add a duplicate.
- No scheduler, backup, retention deletion, cloud provider or restore operation was executed.

## 4. Tenant ownership and migration implications

- Schema fields without a mounted lifecycle must not be treated as safe to copy merely because a Prisma model exists.
- Before enabling comp-off, survey responses, training certificates or sync-conflict records, define whether the record belongs to a Central tenant, an operational company, an employee membership, or a global sync process.
- Add explicit company/tenant ownership and same-company validation where product semantics require it; do not retrofit a guessed FK to an opaque record ID.
- For `announcement_reads`, if reactivated, resolve announcement by authenticated company and verify audience membership before creating the read row. Existing GAP-0085 already captures the dormant helper hazard.
- Keep **GAP-0102** open: migration inventory still needs the reviewed expected-reference manifest, including explicit exemptions for opaque/global/dormant IDs.

## 5. Tests and verification

- Inspected operational and Central Prisma model definitions.
- Inspected standard server route mounts, Leave/Training/Notification route files and relevant service/controller code.
- Inspected backup scheduler helper and schema field names.
- No tests executed. No runtime, database, SQL/DDL, migration, backup/restore, deployment, payment, credential or customer-data operation occurred. No application code changed.

## 6. Next batch

1. Continue route-by-route platform-admin authorization inventory and compare every role-check path with Central-sourced platform-admin identity.
2. Finish backend audit-writer certification, including Central billing/security telemetry and migration/job actor attribution.
3. Finish frontend-to-backend route and payload matrix, then consolidate the complete expected-reference ledger.
4. Reconcile all open gaps and frozen owner decisions into a prioritized implementation plan; independently verify before any application implementation.

**Safety:** Documentation-only audit. No application code changed. No tests executed. No database or production operation performed. `main` untouched.
