# HRMS Interlinked Pending Work — Dependency & Synchronization Map

**Working scope:** PR #34, branch `audit/generated-prisma-duplicate-disposition-2026-12-24`  
**Purpose:** One consolidated handover map for the remaining cross-module work. This document distinguishes source implementation from release readiness, verification, tenant rollout, and production operations. It is not an authorization to run migrations, change production infrastructure, merge, or deploy.

## 1. Executive view

The remaining work is not a flat list. Several items are blocked by shared foundations:

1. **Tenant identity and isolation** — Central membership, Operational company binding, the 91-model ownership inventory, and every API/worker/import/export path must agree.
2. **Migration and release control** — schema changes must flow through the checksum-tracked Central/Operational migration framework, with independently reviewed baselines and safe adoption for every existing tenant.
3. **Backup, restore and tenant migration** — backup completeness depends on the ownership inventory, tenant topology, encryption/key custody, provider accounts, and the same release/migration controls.
4. **HR workflows** — Leave versions, Shift Swap, attendance, holiday policy and employee data scope must use consistent company/branch/department authority and effective dates.
5. **KYC trust** — upload scanning, UIDAI XML signature verification, trust-anchor provisioning, reviewed-payload binding and consent/retention must be completed as one chain; the current fail-closed boundary is not a verifier.
6. **Operational acceptance** — code-only changes are not equivalent to exact-head CI, browser/API acceptance, provider integration, baseline adoption, or production readiness.

**Do not mark this PR or any GAP release-ready merely because its source code exists.** The owner may merge the PR after reviewing the code-only changes, but the release blockers below remain separate and must be handled in the next controlled analysis.

## 2. Dependency graph

```text
Central identity (GAP-0002)
   ├── Operational company binding + 91-model ownership/path proof (GAP-0102)
   │      ├── tenant data copy / promotion / rollback (GAP-0004)
   │      ├── shared + dedicated backup/restore completeness (GAP-0006)
   │      └── cross-company API, worker, import/export and audit boundaries
   └── provisioning and administrator recovery (GAP-0005)

Migration/release foundation (GAP-0003)
   ├── reviewed Central + Operational baselines and adoption
   ├── RLS/security bootstrap and checksum history
   ├── per-tenant migration orchestration
   ├── Shift Swap + Leave policy version migrations (GAP-0073)
   └── any later Security Gate schema rollout

Backup/recovery (GAP-0006)
   ├── model ownership/reference manifest (GAP-0102)
   ├── encryption/keyring + external key custody (GAP-0035 and recovery controls)
   ├── provider accounts and pagination (GAP-0140 / GAP-0074)
   ├── scheduling and multi-replica coordination (GAP-0076 / GAP-0077)
   └── Central + Operational + MinIO restore acceptance

HR policy and operations
   ├── Shift/Leave workflow and immutable policy versions (GAP-0073)
   ├── holiday legal rules and maker-checker (GAP-0170)
   ├── employee hierarchy and field-level access (GAP-0166)
   └── attendance, leave balance, payroll and audit consistency

UIDAI/KYC (GAP-0151)
   ├── safe upload + ClamAV (GAP-0011)
   ├── official XMLDSig profile + trusted certificate provisioning
   ├── one-time attestation bound to the reviewed signed payload
   └── consent, retention, revocation and audit controls (GAP-0014 / GAP-0147)
```

## 3. Workstream ledger

| Workstream | Current source position | What blocks completion or release | Required synchronization |
|---|---|---|---|
| GAP-0002 — identity/isolation | Central principal checks and Operational company binding have been added. | Full 91-model × API/service/worker/raw SQL/import/export proof; adversarial two-company evidence; approved multi-company membership schema. Legacy NULL mappings remain fail-closed. | Central principal → tenant → immutable Operational company → user/role/employee → every child query and write. Never infer company from request body or host. |
| GAP-0102 — migration inventory | Explicit model/reference manifests and read-only inventory code exist. | 74/91 Operational models remain NEEDS_RECHECK and 17/91 NOT_ASSESSED; Central manifest covers 23 models; Central model parity and scalar/multi-hop/paired/opaque references remain incomplete. Inventory is copy-disabled. | Prisma models ↔ SQL FKs/indexes/RLS ↔ service readers/writers ↔ import/export ↔ backup/restore ↔ tenant migration copy manifest. |
| GAP-0003 — release migrations | Versioned Central/Operational manifests, checksum runner, fingerprints, baseline adoption gate and ready-tenant orchestration are present. | Independently reviewed baseline artifacts, adoption for every existing tenant, complete Operational RLS/security bootstrap, and actual release configuration/rollback rehearsal. | Central migration must complete before Operational migrations; each tenant target is individually recorded with checksum and baseline; app startup remains migration-free. |
| GAP-0004 — paid tenant promotion | Provisioning/activation gates exist. | No proven complete shared-to-dedicated copy, reconciliation, atomic cutover and rollback. | Depends on GAP-0002 identity, GAP-0102 copy inventory, GAP-0003 migration baseline, and GAP-0006 verified backup/restore point. |
| GAP-0005 — admin recovery | Bounded retry/reclaim and exact-one identity checks exist. | Missing/incomplete bootstrap reconstruction needs an approved identity-proof and credential-safe recovery policy; no automatic creation of company/user/role/password. | Provisioning queue state ↔ Central identity ↔ Operational company ↔ user/role ↔ token revocation. Do not bypass ambiguous identity or create a replacement admin silently. |
| GAP-0006 — backup/restore | Dedicated-storage encryption/keyring and staged recovery/evidence code exists. | Shared/legacy row-level export/import remains fail-closed; model ownership is incomplete; external key custody, separate production provider accounts, immutable off-host evidence and isolated full restore acceptance remain. | GAP-0102 inventory + GAP-0003 migrations + GAP-0042 connectivity + GAP-0035 encryption + GAP-0074/0140 provider APIs + GAP-0076/0077 scheduler. Restore Central, Operational and MinIO as one rehearsed recovery set. |
| GAP-0042 — customer PostgreSQL | TLS, allowlist and private-network safeguards are implemented in source. | DNS rebinding and deployment egress-firewall enforcement need infrastructure evidence; customer-network connectivity acceptance remains. | Tenant resolver → DNS/IP validation → TLS identity → egress firewall → connection health → migration/backup/restore paths. |
| GAP-0073 — Shift/Leave | Shift Swap peer acceptance + manager approval, one-day overrides, ESS UI and effective-dated Leave policy snapshots are implemented in source; additive Operational migrations are registered. | No tenant migration has been executed; no Prisma generation/build/CI/API acceptance in this batch; policy effective-date UI and role matrix need exact acceptance. | Shift override → attendance check-in/out → leave working-day/week-off calculation → approval/audit; Leave application → immutable policy_version_id → balance/accrual/payroll reporting. |
| GAP-0170 — holiday calendar | Legal date safety and maker-checker protections are recorded in source history. | Location-specific legal calendars and jurisdiction-specific exception evidence still require exact business/legal acceptance where applicable. | Company → branch/location → applicable law/calendar → holiday policy version → attendance/leave/payroll calculations. |
| GAP-0166 — employee data scope | Shared hierarchy/branch/department scope has been applied across multiple HR reads and approval paths. | Exact-head route/role acceptance remains; every new module must reuse the same scope policy rather than implement an independent, broader scope. | Employee hierarchy resolver is the shared authority for Attendance, Leave, Expenses, Assets, Reports and any future Gate-to-employee lookup. |
| GAP-0151 — Aadhaar Offline XML | Persistence is fail-closed behind server-created attestation; client-supplied parsed data is not trusted. | Actual XMLDSig verification, official trust-anchor provisioning, reviewed-payload digest binding, one-time attestation lifecycle, consent/revocation/retention and signature test vectors are missing. | ClamAV upload → exact XML profile parse → signature/trust-chain verification → immutable payload digest → user review/consent → one-time server attestation → KYC persistence. Keep automation gates disabled. |
| GAP-0011 — upload scanning | Fail-closed ClamAV route wiring exists. | Live clamd/provider and deployment verification remain. | Every file ingress (KYC, employee docs/photos, candidate archives, receipts, workbook) must scan before parsing or persistence; do not create a bypass in a new module. |
| GAP-0014 / GAP-0037 — retention and photos | Private MinIO photo storage and some metadata handling exist in source. | Consent withdrawal, historical local-file migration, retention/deletion, object cleanup and live MinIO/ClamAV acceptance remain. | Consent record ↔ photo object metadata ↔ employee profile ↔ legal retention schedule ↔ deletion/backup retention. Deletion must respect legal hold and backup lifecycle. |
| GAP-0093 / GAP-0085 — communication | The current source contains in-app feed route/controller/UI wiring from the latest feature batch; older register entries still describe the feature as dormant/unmounted. | The canonical register has contradictory historical rows; external email/SMS/WhatsApp delivery and survey/feedback scope are not included. Exact route/role/browser acceptance is not claimed. | Canonical announcement record → company/audience scope → read receipt → audit → in-app notification. Any outbound provider delivery requires a separate delivery ledger, consent, retry and provider configuration. |
| GAP-0049 — indexes | Prior inventory identified missing supporting indexes. | Requires current catalog, representative query plans and workload evidence. No blind DDL. | Resolve after GAP-0102 ownership/reference map; add indexes only against demonstrated FK/query paths and review write-cost. |
| GAP-0012 / GAP-0019 / GAP-0031 — acceptance | Browser/Backend/PostgreSQL workflows exist and have prior historical runs. | Exact current PR head has not been re-run for this final batch; browser breadth and zero-skip exact-head evidence must be checked after the owner authorizes verification. | Source commit SHA → Backend Tests → Frontend Build/browser → disposable PostgreSQL integration → baseline generation. A prior green SHA does not certify later commits. |

## 4. What is code-complete versus what is not

### Implemented in source, but not proven release-ready
- Shift Swap and Leave policy versioning under GAP-0073.
- In-app announcement feed source wiring under GAP-0093 (reconcile older contradictory register entries).
- GAP-0040 controller/service signature alignment; location and IP capture remain deliberately off.
- Multiple tenant-isolation, upload, role-scope, backup and migration framework safeguards recorded in the canonical register.

### Explicit release / rollout blockers
- **GAP-0002:** complete identity and tenant ownership proof across the full data path.
- **GAP-0003:** reviewed baseline artifacts, per-tenant adoption and RLS/security bootstrap.
- **GAP-0004:** paid shared-to-dedicated promotion with reconciliation/cutover/rollback proof.
- **GAP-0006:** shared/legacy backup/restore completeness, production key custody and full restore drill.
- **GAP-0151:** real UIDAI XML signature verifier and trust chain; current attestation boundary alone is not sufficient.
- **GAP-0102:** full reviewed reference manifest before copy/migration/backup can be considered complete.
- **GAP-0042:** DNS rebinding and egress firewall controls need infrastructure evidence.

### Operational/customer evidence, not source-only code
- Production provider accounts/credentials (separate from trial accounts), secret custody and provider consent.
- Per-tenant baseline adoption and controlled migration rollout.
- DNS/SSL ownership and deployment egress/network rules.
- Live ClamAV/MinIO/Drive/OneDrive integration and isolated restore acceptance.
- Exact-head CI/browser/API acceptance after the final source commit.
- Legal review for statutory retention, Aadhaar consent/revocation and local holiday exceptions.

## 5. Security Gate Management — approved scope for a later dedicated GAP

The owner approved **both** staffing models, with outsourced agency guards expected to be the common case:

- Company-employed guards: link to the existing employee identity.
- Outsourced/agency guards: retain agency/vendor and contract linkage; do not create a false employee/employment record.
- Hybrid: both models can operate in one tenant.

Each company controls its own agencies, guards, gates, gate shifts, assignments and permissions. Guard access must be least-privilege and limited to assigned gate/shift. Gate activity is a separate event stream and must **not** be treated as an Attendance Punch.

Proposed scope: guard login through a company-scoped HRMS account; agency/guard roster; gate and shift assignment; visitor pre-approval/check-in/check-out; employee gate movement; vehicle in/out; material inward/outward; incident register; shift handover; approval inbox; immutable audit. Sensitive visitor identity data should be minimized and retained only under the company's approved policy.

**Not implemented or assigned a GAP ID in this PR.** This should be a separate post-merge GAP so its user provisioning, contractor lifecycle, approval matrix, retention and integration contracts can be designed and verified without destabilizing the current release branch.

## 6. Safe execution order after PR review

1. Freeze the PR source head and record its SHA.
2. Owner reviews and merges PR #34 when satisfied; do not treat merge as production release approval.
3. Start a separate release-readiness tranche for GAP-0003 + GAP-0002 + GAP-0102; no tenant migration until baselines and RLS/security bootstrap are independently reviewed.
4. Complete GAP-0004 promotion only after copy manifest, backup restore point and rollback are proven.
5. Complete GAP-0006 shared/legacy restore and external key/provider custody before claiming recovery readiness.
6. Complete GAP-0151 verifier and consent lifecycle; keep all UIDAI portal automation gates disabled until exact signature test vectors pass.
7. Run exact-head CI/browser/API acceptance only when explicitly authorized; then stage a disposable tenant migration rehearsal.
8. Create the separate Security Gate GAP and implement the approved internal + agency model against the shared identity, permissions, audit, hierarchy and retention contracts.

## 7. Non-negotiable boundaries

- No production/customer DB migration, baseline adoption, data copy, deletion, DNS/SSL change, provider operation, deployment or merge is implied by this document.
- Trial and production provider accounts/credentials/data/logs remain separate.
- No raw password, OTP, access token, Aadhaar number or unnecessary visitor PII in audit logs.
- Cross-company identity, record lookup and mutations fail closed.
- Source implementation, CI evidence, tenant rollout and production acceptance are four different status claims.
