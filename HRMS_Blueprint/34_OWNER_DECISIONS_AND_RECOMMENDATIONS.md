# HRMS — Owner Decisions & Recommendations

> Prepared: 2026-11-25
> Branch: architecture/postgres-tenant-isolation
> Purpose: Ask only the business/product questions that cannot safely be decided from code. Technical defaults already approved by the user are recorded as settled in the master audit and are not repeated here.

## Recommended path

The best route is to keep the existing modular monolith, fix tenant/company identity and storage lifecycle first, enforce shared-schema isolation, then complete billing/recovery and module-level audit. Do not add new architecture patterns, databases or microservices while the current tenancy contract is still split across different files.

## A. Decisions that need your product/business preference

### 1. Employee count and subscription pricing — important conflict

Older pricing text says a plan includes up to 25 employees and charges an excess amount per employee. Other frozen text says employee count is unlimited on every plan. Current checkout also counts active employees and uses that count in server-side price calculation.

**Recommendation:** Decide one policy and make all plan screens, server pricing, invoices and limits use it. My default recommendation is to keep a simple predictable price per plan/module and remove employee-count caps unless employee-based billing is a deliberate business model. If you prefer per-employee billing, define the exact included count, overage price, active/inactive/deleted rules and whether it is calculated per operational company or per SaaS tenant.

### 2. Free plan versus 90-day Trial

Older documents say all cloud registrations receive a 90-day trial. Signup code currently creates a Free tenant, while separate trial activation exists. We need one customer-facing state transition.

**Recommendation:** Offer an explicit choice:
- Start Free: stays on Free and shared public storage.
- Start Trial: 90-day trial on the agreed trial entitlements, still in public storage.
- After Trial ends: move to Free and keep operational data in public unless/until the customer pays.

This avoids auto-starting a trial for someone who only wants Free. Confirm whether the product should work this way.

### 3. Meaning of a customer tenant versus companies inside it

Source code creates a Central tenant UUID and a separate operational companies.id UUID. The operational schema supports multiple companies, and multi-company support is listed as a paid add-on.

**Recommendation:** Keep the model as:
- Tenant = one SaaS customer/workspace and storage boundary.
- Company = one legal/business entity inside that tenant.
- One Free/Trial tenant's companies are in shared public but remain isolated by company and tenant context.
- One Paid tenant gets one dedicated schema containing that tenant's permitted companies.
This matches the current data model best. Please confirm that a Paid customer with multiple legal companies should still have one dedicated schema for the customer, not one schema per legal company.

### 4. Client-hosted/offline installation model

The requirement for client-hosted/offline PostgreSQL is known, but "offline" can mean either a fully independent local installation or a local node that later synchronizes with SaaS cloud. The current hybrid code is only fallback routing, not synchronization.

**Recommendation:** Phase 1 should be a fully independent self-hosted installation using PostgreSQL and the same application release, with local backup/restore. Do not promise cloud synchronization or automatic fallback. Add synchronization only as a separately designed feature with outbox, retry, conflict resolution, identity mapping and audit. Please confirm this scope.

### 5. Optional Enterprise dedicated database/instance

**Recommendation:** Keep dedicated schema as the Paid default. Offer an entirely dedicated PostgreSQL database/instance only as a separately priced Enterprise option with clear backup/monitoring/restore responsibilities. No need to build it before standard schema-per-tenant works.

### 6. Backup destination policy

Current code supports Google Drive and OneDrive paths, but restore must be verified and shared-schema per-tenant recovery is not yet implemented.

**Recommendation:** Keep both integrations optional, allow one or both per customer, and support a server-managed encrypted backup destination for customers who do not provide their own cloud storage. No delete should be enabled until a restore drill passes. Confirm whether OneDrive and Google Drive should both remain supported at launch, or whether one is sufficient.

### 7. Permanent deletion and retention policy

Older frozen decisions say "soft delete only" and "seven years minimum". Product requirements also include permanent account deletion after backup. A blanket retention period is not appropriate for every class of HR data without a record-specific legal review.

**Recommendation:** Keep ordinary user-record removal as soft delete. Separate account erasure from normal delete. Before hard erasure, apply a record-class retention schedule, legal hold, customer export, verified restorable backup and an approval log. Ask qualified Indian legal/compliance counsel to confirm retention periods for payroll, tax, PF/ESI, identity/KYC, recruitment and ordinary profile data.

### 8. Launch payment provider policy

This is already recorded as settled in the current handoff: Razorpay only, manual renewal; PhonePe/JioPay and automated payouts remain disabled until verified. No decision is needed unless you want to change that business choice.

**Recommendation:** Keep Razorpay-only for first launch and finish webhook replay/reconciliation and sandbox verification before turning on other providers.

## B. Technical recommendations I will treat as the default unless you object

1. PostgreSQL only; remove MySQL, MSSQL and SQLite runtime support after verifying no customer deployment depends on it.
2. Free/Trial use operational public; Paid gets a schema derived from immutable Central tenant UUID.
3. tenantId and companyId are separate first-class fields in tokens and request context.
4. Shared public tables use transaction-scoped RLS plus explicit company_id filters. App DB role must not bypass RLS.
5. Storage routing comes from one fail-closed resolver; no development database fallback in production.
6. Provisioning and paid promotion use an idempotent state machine, not a one-shot schema clone.
7. Versioned PostgreSQL migrations replace cloneSchema / SQL Server migration history.
8. Payment capture and storage provisioning are separate durable steps; paid entitlements activate only when verified storage is ready.
9. Backups are storage-aware; shared-schema recovery must restore only the intended tenant's rows. Destructive deletion stays disabled until a restore drill passes.
10. CSV and relational XLSX remain required in every HRMS module, with preview/validate/confirm and field-level permission checks.
11. No production SQL, real payment, database deletion or deployment during source audit.
12. Keep the modular monolith; don't introduce microservices or extra databases without a proven requirement.

## C. Confirmed requirements — do not reopen as questions

- PostgreSQL only.
- Free and Trial customers share public schema.
- Every Paid customer receives a UUID-derived dedicated schema.
- Client-hosted/offline PostgreSQL remains supported.
- Hybrid synchronization is not implemented and must not be described as working.
- Main branch is protected; work remains on architecture/postgres-tenant-isolation.
- Every HRMS module needs CSV and relational XLSX import/export.
- User has permitted eventual cleanup of dummy tenant operational data, but only after inventory, tenant classification, backup and restore safeguards.
- Do not ask for another SQL run before completing source-code work.

## D. How to reply

Please respond only to the items where you want a different choice. For example: "1. Per employee pricing; 2. Trial automatic; 3. one schema per SaaS tenant; 4. fully local only; 6. both clouds; 7. legal retention schedule." Any item you accept as recommended needs no further discussion.


---

## Pending owner decisions — Central tenant/company user membership (2026-11-28)

**Status: Proposed defaults only. Not approved and not frozen.** These decisions are required before the Central membership mapping DDL under HRMS-D-005.

| Decision needed | Recommended default | Reason / consequence |
|---|---|---|
| Can one operational user ID belong to multiple companies? | No. One operational user row belongs to exactly one company; the same email may have separate user rows per company. | Matches current `users.company_id` and `@@unique([company_id, email])` model; makes userId → companyId immutable. |
| Can one operational company belong to multiple Central tenants? | No, one company maps to one Central tenant. | Prevents the same operational data from becoming reachable through multiple SaaS storage boundaries. Any branch/legal-entity sharing must use an explicit audited linkage, not shared ownership. |
| How are memberships activated? | Registration/verified admin invite creates pending mapping; explicit verified activation is required before authentication. | Prevents unverified Central index rows from granting access. |
| How are legacy Central index rows with null user_id handled? | Manual/reliable source reconciliation; unresolved rows remain pending and fail closed. | Shared public operational users cannot safely be searched by email alone to infer tenant/company ownership. |
| Can company membership be transferred? | No implicit transfer. Require audited revoke + new membership and preserve historical audit trail. | Avoids silently changing the company bound to existing sessions/tokens. |

No database schema or migration is authorized until the owner confirms or changes these defaults. The design proposal is in `cycles/CYCLE-01-CENTRAL-TENANT-COMPANY-MEMBERSHIP-DESIGN-PHASE-32.md`.


---

## Owner response and product policy proposal — 2026-11-30

The owner has now provided product direction for trial/pricing, legal-entity/branch structure, hosting and enterprise sizing, and asked for recommendations on the remaining policy items. This section supersedes the older unanswered wording only where explicitly stated below. It does **not** silently approve unresolved technical membership constraints or a production migration.

### A1–A2. Trial, Free conversion and paid storage promotion

**Owner direction received**
- Offer a 90-day trial.
- Trial users should have all product features enabled, with no feature restrictions.
- Trial tenants use the shared operational public schema.
- If the customer purchases, promote/migrate the tenant to its dedicated schema.
- If the customer does not purchase, downgrade to the Free plan and keep the tenant on shared storage.

**Recommended product decision**
Adopt this lifecycle, with the following precise implementation rules:

1. Trial starts only after the account owner completes email verification and the workspace is created/activated. Store an immutable `trial_started_at` and calculate the 90-day expiry server-side; do not trust the browser clock.
2. During Trial, enable all standard HRMS modules and features. Do not impose a product-feature lock or employee-count cap solely because it is a trial.
3. “Unlimited features” does not mean unlimited infrastructure consumption. Apply transparent fair-use safeguards for file storage, upload size, API rate, background jobs and abuse/security controls. These are service-protection limits, not disabled HRMS modules; publish them in the plan terms.
4. Trial stays in the shared public schema, with strict Central tenant + operational company isolation, transaction-scoped Central RLS and tenant/company filters.
5. On verified purchase, do not mark the subscription fully active merely because payment succeeded. First provision the UUID-derived dedicated schema, apply the verified canonical migration baseline, copy and reconcile the tenant's rows/files, verify counts and integrity, then atomically switch storage routing and paid entitlements. Keep a rollback/recovery window and maintenance notice. No cross-tenant row may be copied.
6. If no purchase is made by expiry, move the tenant to Free entitlements while retaining its data in shared storage. Do not automatically delete or silently truncate employee/payroll data. Explain which modules/features become read-only or unavailable under Free and provide a clear upgrade path.
7. If purchase occurs after Free conversion, use the same controlled shared-to-dedicated promotion process.

**Still open under A1:** the actual paid-plan price metric. Recommended starting model: simple employee-count bands (using a clearly defined active-employee rule) plus optional paid modules; quote unusually large/high-throughput customers separately under A5. Do not implement employee caps or overage billing until the owner approves the exact bands, counting rules and rates.

**Status:** 90-day full-feature Trial/shared-to-dedicated-on-paid/Free-on-expiry is the owner's stated direction and recommended baseline. Pricing rates and fair-use thresholds remain to be specified. Storage promotion remains blocked by HRMS-D-005 migration baseline and verification work.

### A3. Legal entities, branches, locations and statutory registrations

**Owner direction received**
- Multiple branches/locations should be manageable together when they belong to the same legal entity and share the relevant legal identity documents/identifiers (PAN, GST, TAN, EPF, ESIC).
- Where the legal identity changes, the customer may need separate company accounts.

**Recommended data model**
Do not treat every branch or every registration number as a separate SaaS customer account. Model these layers separately:

1. **Central Tenant / Workspace:** the customer/group's Syntern account and storage boundary.
2. **Legal Entity / Operational Company:** one incorporated/registered legal employer or business entity, normally identified by its PAN and legal documents.
3. **Branch / Location:** office, factory, shop, warehouse or other work location belonging to a legal entity.
4. **Statutory Registration:** one or more GSTIN, TAN, EPFO establishment/sub-code, ESIC employer/branch code, Professional Tax or other jurisdictional registrations attached to the legal entity and, where applicable, a specific branch/location. Store registration type, number, jurisdiction, effective dates and status separately.

Practical examples:
- Same PAN, several state-wise GSTINs: normally one legal entity with multiple GST registrations/branches, not separate Syntern tenants merely because GSTIN differs.
- Same PAN, several offices/factories: one legal entity with multiple branches; attendance, shifts and payroll allocation can be location-specific.
- Different PAN/legal constitution or genuinely separate employer/legal entity: create a separate Operational Company record. If the businesses are under the same customer/group, they can still sit inside one Central Tenant/Workspace using the paid multi-company capability, with strict company-level access and data isolation. Separate Central tenants are more appropriate for unrelated customers or separate customer ownership/security boundaries.
- TAN, EPF and ESIC identifiers are not interchangeable with PAN and may be issued/managed at deductor or establishment level. A difference in one of these numbers alone should not automatically create a new legal entity; model it as a separate statutory registration unless legal/compliance review establishes a separate employer/entity.

**Important compliance qualification:** PAN is a useful primary legal-entity discriminator in the product, but it is not a complete legal opinion for every trust, government body, foreign entity, joint venture or special establishment. Allow an authorized admin to record the legal constitution and have the entity/registration mapping reviewed by the customer's CA/CS or labour-law adviser.

**Recommended access model:** one authorized user may need access to several legal entities within the same customer workspace. Provide an explicit company switcher and company-specific roles/permissions; never merge payroll or employee records across entities. This has a direct effect on GAP-0068 and the Phase 32 membership mapping.

**Owner confirmation still required:** when PAN differs but the businesses have the same parent/group owner, should they normally remain inside one Syntern workspace as separate Operational Companies (recommended), rather than requiring separate Syntern logins/tenants? Also confirm whether the same human user should be able to access multiple such companies through one login with an explicit company switcher (recommended).

### A4. Hosting and deployment model

**Owner direction received**
- Syntern should be accessible through the vendor-hosted cloud.
- Customer-hosted/self-hosted deployment should also be considered.
- The owner does not currently require a fully offline product, but asks whether single-PC and building/LAN deployments are technically possible.

**Plain-language explanation and recommendation**
- **Syntern Cloud (vendor-hosted):** Syntern hosts the web app, API and database. Customers access it through a secure browser URL. Trial/Free use shared storage; paid tenants use their dedicated schema as designed.
- **Customer-managed cloud server:** the customer rents a VM/server from a cloud provider and Syntern HRMS is installed there. This is self-hosted even though the machine is in a cloud data centre. The customer controls the server/account and usually pays its hosting bill.
- **Customer on-premises server with internet access:** HRMS app and PostgreSQL run on a server at the customer's office/data centre. Authorized users access it through a secure HTTPS URL, VPN or private network. For remote access, secure networking, firewall rules, TLS, monitoring and backups are the customer's responsibility unless separately contracted.
- **Intranet/LAN-only deployment:** app and PostgreSQL run inside the office network; staff access them only over Wi-Fi/LAN. This is technically feasible and does not require public internet for normal local use, but cloud email/SMS, payment, online KYC, remote support, cloud backup and updates will not work unless outbound connectivity or a controlled gateway is available.
- **Single-PC installation:** PostgreSQL and the HRMS app can run on one Windows/Linux PC for a very small single-user/pilot installation. It is not recommended as a production multi-user deployment: shutdown, disk failure, Windows updates, theft or power loss can make the whole HRMS unavailable. For multiple staff, use a dedicated server/VM with automated backups and UPS.
- **Database-only on a local PC while the app is hosted in Syntern Cloud:** not recommended as a standard setup. It requires a permanently reachable and securely networked customer database, VPN/tunnel, firewall allow-listing, TLS, stable connectivity and latency. It also creates a cloud-app-to-customer-network dependency. Do not promise this architecture as a normal feature until it is separately designed and tested.

**Recommended release scope**
1. Phase 1: Syntern Cloud and customer-managed server/VM deployments with the app and PostgreSQL together on the same trusted host/network.
2. Treat intranet-only deployment as a separately tested self-hosted profile if customers need it; it is technically possible but requires offline-safe licensing, local email/SMS alternatives, manual update packages and local backup/restore.
3. Do not promise cloud/offline synchronization, automatic failover between customer DB and Syntern Cloud, or WAN-connected local-database hosting. Those require a separate synchronization/availability architecture.
4. Never expose PostgreSQL's port directly to the public internet. Expose only HTTPS app endpoints; use VPN/private networking for administration and remote access.

**Owner confirmation still required:** Is intranet/LAN-only use a launch requirement, or should Phase 1 support only Syntern Cloud plus customer-managed servers that are reachable over secure internet/VPN? Single-PC deployment should be labelled pilot/small-office only, not enterprise production.

### A5. Enterprise / special infrastructure pricing

**Owner direction received:** special/custom pricing should be available when a customer requires larger size, higher speed or special capacity.

**Recommended decision:** Accept. Keep standard published plans simple, and create a custom Enterprise quote for measurable service requirements:
- employee and legal-entity count;
- database size and file/object storage;
- concurrent users, API throughput and background-job volume;
- dedicated schema versus dedicated database/instance;
- CPU/RAM/IOPS and geographic hosting requirements;
- backup frequency, retention, RPO/RTO and disaster recovery;
- uptime/SLA, support response time, onboarding/migration and managed operations.

Do not sell “speed” as an undefined promise. Convert it into documented capacity and service targets. Dedicated database/instance is an optional paid tier, not a prerequisite for every paid customer. No bespoke infrastructure should be provisioned until capacity, support responsibility and price are agreed in writing.

### A6. Backup destinations — owner answer still needed

**Recommended default**
- Syntern-managed encrypted backup should be available as the baseline service, with documented retention, access control, key management and restore testing.
- Google Drive and OneDrive can remain optional customer-controlled destinations; allow one, both or neither depending on the plan and deployment.
- Self-hosted customers need local/off-site backup options and a documented restore procedure.
- Backups must be tenant-aware. Shared-schema backups/restores must not expose or overwrite another tenant's records.
- Never enable permanent deletion based solely on “backup completed”; require a verified restorable backup/restore drill and legal-retention check.

**Question:** Should launch retain all three options—Syntern-managed encrypted backup, Google Drive and OneDrive—or do you want to support only selected destinations initially?

### A7. Legal, privacy and retention policy

**Owner direction received:** use the assistant's conservative recommendation, aligned with applicable Indian laws and policies.

**Recommended product baseline (subject to qualified Indian legal review)**
1. Design for the Digital Personal Data Protection Act, 2023 and DPDP Rules, 2025, including clear notices, purpose limitation, lawful processing/consent where applicable, data minimisation, security safeguards, processor contracts, breach response, grievance handling and data-principal request workflows.
2. Treat the employer/customer as the Data Fiduciary for employee HR data in the normal HRMS arrangement and Syntern as its Data Processor under contract; Syntern may separately be a Data Fiduciary for its own account, billing, security and service-administration data. Validate the role allocation in contracts and actual processing.
3. Use a record-class retention schedule rather than a blanket “seven years for everything.” Payroll/wage, GST, PF, ESI, tax, identity/KYC, recruitment and ordinary profile data have different legal purposes and retention triggers. The app should support configurable retention, legal holds, export, archival, deletion approval and an audit trail.
4. Do not automatically hard-delete HR/payroll/tax records when a subscription ends or a tenant requests account closure. First identify statutory retention, disputes/investigations, legal holds, backup copies and the customer's export/transition needs.
5. Collect the minimum Aadhaar/KYC data needed; prefer masked/reference-based handling and avoid storing raw Aadhaar unless a specific lawful workflow and security review justifies it. Encrypt sensitive identifiers and restrict access.
6. Provide role-based access, company/branch boundaries, MFA for privileged roles, encryption in transit/at rest, audit logging, secure backups, incident response and documented sub-processor/vendor controls.
7. Keep customer-controlled retention configuration, but enforce statutory minimums and legal holds where applicable. Deletion should be a governed workflow, not a single “delete tenant” button.

**Current legal timing note for the product roadmap:** the DPDP Act and Rules have a phased commencement. The 13-Nov-2025 Gazette notifications bring selected institutional/procedural provisions into force immediately, some provisions after one year (13-Nov-2026), and the main processing obligations and several Rules after eighteen months (13-May-2027). The roadmap must track these dates and any later notifications/corrigenda; do not label the whole Act as already fully commenced. Labour Codes and Central/State rules also require establishment- and jurisdiction-specific compliance mapping. Legal counsel must validate retention schedules and customer-facing terms before launch.

### A8. Phase 32 identity/membership decisions — still open

The A3 group-company model means one user may need to access multiple legal companies under one workspace. Recommended direction:
- one person has one login identity per customer workspace;
- that identity may have multiple explicit company memberships;
- each membership has its own role/permissions and optional branch scope;
- after login, the user selects or switches company; every request/token is bound to the selected Central tenant + Operational Company;
- revocation of one company membership does not automatically revoke unrelated company memberships;
- legacy rows are mapped only from trusted evidence; ambiguous records remain pending and fail closed.

This is a product recommendation, not yet an approved schema. It may require revising the Phase 32 proposal's one-operational-user-per-company assumption and the exact unique constraints. Do not generate or apply DDL until the owner confirms the desired login experience and HRMS-D-005 migration baseline is verified.

### Remaining owner questions — reply in plain language

1. **Group workspace:** If two legal entities have different PANs but the same parent/group owner, should they normally sit inside one Syntern workspace as separate companies? (Recommended: yes, with the paid multi-company capability.)
2. **One login:** Should one person be able to use one email/login and switch between multiple companies they are authorized for? (Recommended: yes, with separate roles and explicit company selection.)
3. **Hosting:** Is LAN/intranet-only installation required at launch, or are Syntern Cloud + customer-managed servers reachable over secure internet/VPN sufficient initially?
4. **Backups:** Keep Syntern-managed encrypted backups + Google Drive + OneDrive, or select fewer options?
5. **Paid pricing:** Do you prefer fixed monthly plan prices with employee bands, or a base fee plus per-active-employee billing? The 90-day trial remains full-feature either way.
6. **Membership activation:** Should a new company membership become active only after an existing company admin verifies/approves it? (Recommended: yes; platform support should not silently grant access.)
7. **Membership transfer:** If a person leaves one company and joins another, should the old membership be explicitly revoked and the new one approved, with history preserved? (Recommended: yes.)

Until these questions are answered, record them as open. No membership DDL or production migration is authorized.


---

## Owner-approved decisions — 2026-11-30 (final responses)

The owner explicitly approved the following decisions. These supersede the pending questions listed in earlier sections. Treat them as product-owner-approved requirements; implementation still requires the relevant technical plans, tests and safety gates.

### A3. Group workspaces and multi-company identity

- Different PANs belonging to the same parent/group owner are managed in **one Syntern workspace** as separate Legal Entities / Operational Companies.
- A person may use **one login** to switch between multiple companies for which they have been authorized.
- Each company retains separate roles, permissions, employee/payroll records and company-scoped access. A company switch must establish an explicit active company context; it must not merge data or grant implicit access to sibling companies.
- A Central Tenant / Workspace remains the SaaS customer and storage boundary. A Legal Entity / Operational Company is a separate employer/business inside that workspace. Branches and statutory registrations remain distinct subordinate records.

### A4. Hosting and launch scope

- Launch scope is **Syntern Cloud plus secure internet/VPN self-hosting**.
- Customer-managed cloud/on-prem deployments should run the HRMS application and PostgreSQL together on the same trusted host/network.
- **LAN/intranet-only installation is not required for the first commercial release.** It may be evaluated as a later, separately tested deployment profile.
- Do not promise offline/cloud synchronization. A single-PC setup is not a supported production deployment profile.

### A6. Backup destinations

- Launch backup destination support should include all three: **Syntern-managed encrypted backup, Google Drive and Microsoft OneDrive**.
- Customer-managed destinations remain optional where applicable; Syntern-managed backup must provide a default path.
- Backup encryption, tenant-scoped recovery, restore verification and destructive-action safeguards remain mandatory. Listing a destination as supported is not evidence that restore/recovery is production-ready.

### A1/A2/A5. Pricing correction — fixed plans, no employee-count ceiling

The owner confirms fixed plans, and clarifies that **there must be no employee-count limit in any plan**. This supersedes the earlier recommendation for employee-count bands and any legacy plan wording that imposes a maximum employee count or per-employee overage.

Approved pricing direction:
- Use fixed subscription plans with predictable plan prices.
- Do not cap the number of employees in Free, Trial or paid plans solely by employee count; do not trigger automatic plan upgrades or employee overage charges based on employee count.
- Differentiate standard plans by included features/modules, workflow and administration capabilities, integrations, and support level—not employee-count ceilings.
- Keep transparent infrastructure fair-use controls separate from employee limits. These may address storage volume, upload size, API/request throughput, background processing, backup retention, or abuse/security protection. They must be disclosed, measurable, and must not be disguised employee caps.
- Offer a separately quoted Enterprise/service-capacity package where a customer's actual infrastructure, dedicated-instance, performance, SLA, DR, onboarding or support requirements materially exceed standard service assumptions. Quote against measurable resource and service requirements, not a vague "speed" promise.
- Validate plan economics and publish actual prices only after realistic infrastructure, storage, support and gross-margin modelling. Exact price amounts, feature matrix and fair-use thresholds remain to be designed; they are not approved by this decision.

### Membership and identity decisions (GAP-0068 / Phase 32)

The owner approved these membership defaults:
- A user may have one login and multiple authorized company memberships within the same Central Tenant / Workspace.
- A new company membership must be approved by an **authorized company administrator**; email verification alone is not sufficient to grant access.
- When a person moves from one company to another, **revoke the old membership and separately approve the new membership**, preserving historical membership and audit history. Do not silently transfer or rewrite historical ownership.
- Company switching must enforce membership status and company-specific permissions on every request/token context; revoke/refresh behavior must prevent stale sessions from retaining old-company access.

These approvals settle the corresponding product semantics for Phase 32 design. They do not authorize DDL or a production migration by themselves. The design must still specify pending/approved/revoked states, inviter/admin authorization, audit fields, token/session invalidation, same-email multi-company mapping, safe legacy backfill and fail-closed behavior. GAP-0068 remains open until implementation and verification.

### Decision status

- A3 group workspace, single login/company switcher and separate permissions: **Owner-approved**.
- A4 cloud + secure internet/VPN self-hosting first; no LAN-only launch requirement: **Owner-approved**.
- A6 Syntern + Google Drive + OneDrive backup destinations: **Owner-approved direction; restore readiness remains an engineering gate**.
- Pricing: fixed plans, no employee-count ceilings or employee overage: **Owner-approved**. Feature matrix, price amounts and infrastructure fair-use thresholds remain open design work.
- Membership approval and revoke/re-approve transfer semantics: **Owner-approved**. Phase 32 technical design and GAP-0068 implementation remain outstanding.
