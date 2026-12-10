# Aadhaar-First Recruitment, Employee Onboarding and Relational Workbook Contract

Repository: Krinki-dev/HRMS  
Development branch: gpt-edited/hrms-consolidated  
Protected branch: main — do not modify directly  
Status: Product requirement baseline; implementation and acceptance remain open.

## 1. Product outcome

Deliver one tenant-scoped identity and employee data lifecycle with:
1. HR-assisted employee onboarding.
2. Candidate self-service onboarding from a secure invitation link, for both recruitment/interview and direct hiring.
3. Bulk employee creation/import with an explicit Aadhaar-verification control.
4. Relational multi-sheet Excel import/export and a matching downloadable sample workbook.

The channels must not create separate employee masters or duplicate identity records. Candidate-to-employee conversion must preserve candidate, interview, offer and onboarding history.

## 2. Mandatory Aadhaar-first sequence

The candidate does **not** upload an Aadhaar ZIP. The HRMS browser automation obtains the UIDAI-generated offline e-KYC ZIP through the approved user-assisted UIDAI portal flow. The candidate's only interactive verification actions are entering the OTP and solving/entering the CAPTCHA when the portal requests them.

1. Candidate opens a secure, scoped, expiring onboarding link.
2. Display purpose-specific notice, data use, retention and alternative-ID route; record explicit consent and notice version before starting identity verification.
3. HRMS starts the existing Playwright/browser automation for the approved UIDAI portal workflow.
4. Candidate personally solves/enters each CAPTCHA and OTP in the live portal session. The system must not bypass, outsource, guess, replay or automatically solve these challenges. OTPs must not be logged or persisted.
5. After successful UIDAI portal verification, the automation downloads the UIDAI-generated ZIP into a restricted temporary location. No ZIP upload is required from the candidate.
6. Validate ZIP structure, entry count, expanded size and compression ratio before extraction.
7. Decrypt the expected XML using the share code obtained through the permitted portal flow; keep the share code in memory only and never ask the candidate to upload a ZIP.
8. Verify XML Digital Signature and signed payload using a current trusted UIDAI certificate before trusting any field.
9. Parse only from the server-verified document. Preserve the source care-of value and relationship prefix; do not silently infer father versus husband.
10. Auto-fill permitted fields: name, care-of/father-or-spouse text, DOB or year-only precision, gender, address components, PIN code, photo where permitted, and UIDAI-provided mobile/email hashes.
11. Store only required encrypted identity attributes and keyed, tenant-scoped deduplication references. Do not use plain SHA-256 of a 12-digit Aadhaar number as a durable identifier; do not store Aadhaar number, OTP, biometric data, ZIP/XML or share code beyond the minimum restricted processing window.
12. After identity verification, collect and separately verify mobile/email contact details. UIDAI mobile/email hashes are matching signals, not proof that a current contact channel is reachable.
13. Continue remaining candidate or employee forms.

If Aadhaar is unavailable, declined, the portal is unavailable, or verification fails, use the documented alternative-ID/manual-review route. Do not label an alternative check as Aadhaar verified. If UIDAI portal rules, technical controls or terms do not permit the automated step, stop that automation and use the approved fallback; never work around access controls.


## 3. Shared identity and audit rules

- One canonical KYC verification service serves HR-assisted, candidate self-service and bulk-import workflows.
- A verified result is server-held and bound to tenant, company, actor, consent, source file digest, verification method, certificate result, timestamp and expiry/reverification policy.
- Review/save APIs must not accept client-authored demographic data or Aadhaar hashes as authoritative. They must load the server-held verified result.
- Verified identity fields are locked against ordinary edits. Corrections use a request, reason, evidence, authorized approval and append-only before/after audit event.
- Never copy raw Aadhaar, OTP, share code, full XML, photo base64 or unnecessary sensitive values into application logs or audit metadata.
- Aadhaar identity references and candidate/employee matching are tenant-scoped. Never disclose whether another tenant has the same identity.
- Mobile/email hash comparison is separate from Aadhaar XML signature verification.
- KYC record linking validates that the target candidate/employee belongs to the same authenticated company and tenant.

## 4. HR-assisted employee creation

1. HR chooses Add Employee → HR-assisted.
2. Aadhaar consent and verification are the first data step.
3. Verified identity fields auto-fill and lock.
4. HR completes contact verification, employment, organization, compensation, statutory, family, education and document information.
5. System validates duplicate identity, employee code, organization references and required fields.
6. HR reviews the complete profile and submits.
7. Authorized approval activates the employee; identity and employment approval remain separate decisions.
8. Every edit, correction, approval, rejection and activation is audited.

## 5. Candidate and recruitment pipeline

- HR creates a requisition, obtains approval and publishes a job posting.
- Candidate enters from a public application path or receives a secure, scoped, expiring, revocable invitation.
- Aadhaar-first verification runs before candidate demographic/contact form entry.
- Candidate completes profile, education, experience, resume and declarations.
- Recruitment stages include applied, screening, interview, offer, joined and rejected, with stage history.
- Interview scheduling, interviewer assignment, feedback, offer issue, acceptance/decline and reminders are tenant-scoped and permission-checked.
- Direct-hire invitation uses the same identity/onboarding service but may skip interview stages under an explicit HR-authorized direct-hire reason.
- On selection/offer acceptance, convert candidate to employee without re-entering verified data.
- Conversion is one atomic, idempotent state transition: one employee per candidate, candidate stage/history and requisition filled count update exactly once.
- Employee code generation is concurrency-safe; no count-plus-one allocation.
- Candidate and employee history remain linked and auditable.

## 6. Bulk employee creation and Aadhaar control

The import wizard exposes a batch-level checkbox: Verify Aadhaar for every imported employee. Each employee row also carries an explicit verification requirement/status so a batch can be resumed safely.

- When enabled, every imported employee must complete successful Aadhaar verification before activation. Import can create a pending onboarding case, but must not mark identity verified or activate prematurely.
- Each row is matched to its own verification session using a stable import key/employee code, never row order or name.
- No Aadhaar number, OTP, share code or raw XML is placed in the workbook.
- If disabled, the import records that Aadhaar verification was not required by this batch policy; it must not imply verification occurred.
- Preview shows per-row verification readiness, duplicate conflicts and blocked activation rows.
- Import retries are idempotent and must not create duplicate employees or repeat side effects.

## 7. Relational Excel workbook contract

Provide a downloadable XLSX template and use the same schema for import and export. Each worksheet represents one related entity; stable business keys and immutable child IDs establish relationships. Never use row number, name or worksheet position as a foreign key.

Required workbook sheets (sensitive sheets are permission-gated):

1. Instructions — template/schema version, import mode, field definitions, date formats and workflow.
2. Employees — employee code, names, DOB, gender, employment dates/type/status and organization references.
3. IdentityVerification — Aadhaar-required flag, verification status/method/date and opaque server reference only; no Aadhaar number or raw hashes.
4. ContactDetails — personal/work email, phone, emergency contacts and contact verification status.
5. Addresses — local/permanent and other address records, care-of, house/street/locality, city, district, state, country and PIN code.
6. Family — dependants, nominees, relationships and guardian data.
7. Education — qualifications, institution, board/university, year and marks.
8. PreviousEmployment — employer, role, dates, compensation and reference details.
9. EmploymentLifecycle — probation, confirmation, transfer, promotion, status and exit events with effective dates.
10. DocumentsIndex — document type, metadata, status, expiry and private storage reference; never embed private document binaries by default.
11. BankDetails — excluded by default; included only for explicitly authorized sensitive export/import.
12. ReferenceData — tenant-valid departments, designations, branches, managers, employment types and allowed enumerations.

Use Employee Code as the workbook parent key and immutable UUIDs for existing child records in authorized update/upsert modes. Organization and manager references resolve against tenant-owned codes/IDs, not display names alone. The sample workbook includes every supported field column, descriptions, required/optional markers, formats, allowed values and realistic blank example rows.

## 8. Import/export execution contract

### Import
1. Upload bounded XLSX; reject macros, external links, formulas as imported values, malformed ZIPs, oversized sheets and unknown schema versions.
2. Parse on the server using a maintained, security-reviewed XLSX library.
3. Validate every sheet, column, type, date, enum, duplicate, parent/child reference, tenant-owned organization reference and permission.
4. Return preview with sheet/row/column errors and warnings; no writes during preview.
5. Create a short-lived server-side preview token bound to user, tenant, file digest, mode and validation result.
6. On explicit confirmation, revalidate token, digest, permissions and current database references.
7. Commit transactionally or in bounded per-employee transactions with explicit all-or-nothing semantics; never silently replace/delete omitted child rows.
8. Return created/updated IDs and an error workbook retaining original sheet/row references.
9. Record an import batch audit summary and idempotency key.

Supported modes are explicit: create-only, update-only and upsert. No ambiguous implicit update behavior.

### Export
- Export is tenant/company scoped and requires export permission, not merely view permission.
- Sensitive bank/identity fields are excluded unless separately authorized.
- Produce multi-sheet relational XLSX and retain standard CSV for flat exchange.
- Neutralize spreadsheet formula injection in CSV/XLSX text values.
- Exported workbook must round-trip through preview/validation without relationship loss.

## 9. Existing implementation discovered — reuse, do not duplicate

Current source already contains:
- Aadhaar UIDAI Playwright automation with user-entered CAPTCHA/OTP and ZIP download.
- ZIP/XML extraction and demographic parsing in backend/modules/automation/kyc/kyc.worker.js.
- KYC upload/review/save APIs and Aadhaar KYC UI components.
- Nine-step HR employee onboarding wizard with Aadhaar identity step and duplicate states.
- Recruitment requisitions, candidate pipeline, interviews, offers and candidate conversion UI/API.
- Employee relational workbook schema and in-memory validator for six sheets.
- JSON bulk employee import and CSV export.

These are implementation starting points, not proof of a complete/safe workflow.

## 10. Blocking source gaps to resolve before feature acceptance

1. Aadhaar XML parser currently extracts fields with regular expressions but does not verify XML Digital Signature/certificate trust before treating them as verified.
2. KYC save endpoints trust client-supplied kycData and aadhaarHash; they are not bound to a server-held verified file digest/result.
3. Root and nested automation routers contain duplicate KYC handlers; mount order shadows one implementation.
4. ZIP extraction needs entry-count, expanded-size and compression-ratio limits; upload authorization/temporary-file cleanup and durable worker recovery need verification.
5. Aadhaar deduplication currently uses unsalted SHA-256 of the 12-digit value; replace with a keyed, versioned HMAC strategy and a reviewed migration plan.
6. Candidate conversion writes candidate_id although the Employee Prisma model does not declare it; it also performs employee/candidate/history/requisition writes separately and generates employee code using count-plus-one.
7. Recruitment invitation/self-service flow and complete candidate-to-employee path require route, token, permission, company-ownership and browser acceptance.
8. Employee workbook schema/validator is not wired to actual XLSX parsing, template generation, preview, confirm, commit, error workbook or export routes.
9. Current employee import is JSON/partial-success, not the required relational workbook pipeline; direct employee creation still needs same-company organization-reference validation.
10. CSV export permission and formula-injection controls require correction.

## 11. Acceptance gates

- Valid UIDAI-signed offline XML passes; modified, unsigned, invalid-certificate, expired-certificate, malformed and signature-wrapping documents fail.
- Client cannot change verified KYC data between upload, review and save.
- No raw Aadhaar, OTP, share code, raw XML or biometric data leaks into logs, workbook exports or ordinary audit rows.
- Cross-tenant and cross-company KYC/candidate/employee references are rejected.
- Both HR-assisted and candidate flows begin with Aadhaar consent/verification and use the same server-side identity service.
- Candidate invitation expiry/revocation/replay and contact verification are tested.
- Candidate conversion passes schema validation, is atomic/idempotent under retries/concurrency and increments requisition fill count once.
- Bulk Aadhaar-required flag is enforced per employee before activation.
- XLSX sample, import preview, confirmation, error workbook and export round-trip pass PostgreSQL integration tests.
- Every child record maintains correct employee/company ownership; no cross-tenant foreign keys.
- main remains untouched; all implementation and tests stay on gpt-edited/hrms-consolidated until acceptance gates pass.


## UIDAI offline e-KYC compliance gate (reviewed 10 Dec 2026)

The current UIDAI public guidance describes Aadhaar Paperless Offline e-KYC as voluntary and Aadhaar-holder-driven. It states that the XML is digitally signed, that the holder chooses what data to share, and that the holder shares the XML/PDF or QR material and share phrase with the verifying agency. The HRMS Playwright flow requested by the product owner must therefore remain disabled for production until the exact automated portal interaction is confirmed as permitted by current UIDAI portal terms and, where needed, UIDAI guidance. Do not bypass portal controls or simulate/solve CAPTCHA or OTP. The candidate must personally complete all OTP/CAPTCHA challenges.

Before any Aadhaar-based identity acceptance:
- Obtain explicit, purpose-specific consent and retain an auditable consent record.
- Verify the complete UIDAI XML digital signature using the currently published offline e-KYC certificate and the documented XMLDSig algorithms; parsing or a successful ZIP password is not signature verification.
- Reject altered XML, unknown/expired/untrusted certificates, unsupported signature algorithms, malformed ZIPs, and ambiguous/multiple XML payloads.
- Offer a viable alternative identity route and do not deny recruitment/employment solely because Aadhaar verification is refused or unavailable.
- Do not infer a father/husband relationship from the careof field; preserve the original value and ask the person to confirm a relationship separately.
- Treat mobile/email values in the XML as hashes, not contact verification. Verify reachable phone/email through separate OTP/email flows.
- Never place Aadhaar number, OTP, share phrase, raw XML, or biometric data in logs or Excel workbooks. Retention and any derived identifier require legal/privacy review; a plain SHA-256 hash of a 12-digit Aadhaar number is not an acceptable long-term identifier.

Official references reviewed:
- https://uidai.gov.in/en/aadhaar-paperless-offline-e-kyc
- https://uidai.gov.in/en/data-and-download
- https://uidai.gov.in/images/DosandDon_ts_for_Offline_Verification_Seeking_entities.pdf

This is a release gate, not a claim that automated portal access has been approved by UIDAI.


## Implementation checkpoint — 10 Dec 2026

The development branch now contains these incremental implementation changes:
- Candidate-to-employee conversion no longer writes a non-existent Employee `candidate_id` field. Employee creation, candidate stage transition, stage history and requisition fill-count update are grouped in a tenant-scoped Serializable transaction; already-joined candidates are rejected.
- The UIDAI worker is fail-closed: portal automation requires an explicit environment gate, and data persistence requires a server-injected trusted XML signature verifier result. The queue currently does not inject that verifier, so the worker cannot complete Aadhaar acceptance in this state. This is intentional until a real UIDAI XMLDSig verifier/certificate trust chain is integrated; do not turn the environment flag on as a workaround.
- The canonical automation router does not expose candidate ZIP upload or client-supplied parsed-data save endpoints. The legacy duplicate KYC router is not mounted.
- The existing HMAC utility uses a versioned, tenant-scoped keyed HMAC and upgrades legacy plain-hash records only when the original Aadhaar is present in a tenant-scoped request. Production rollout still requires securely provisioning `AADHAAR_HMAC_KEY` and a reviewed migration/rotation procedure.
- Relational XLSX template/parser/preview/export are present. The schema includes employee identity fields and an opaque KYC-reference worksheet; unknown columns are rejected; sample workbook round-trip and schema tests are added. No Aadhaar number, OTP, share phrase or raw XML is allowed in workbook fields.
- XLSX import is not yet complete: there is no atomic confirm/commit operation that writes Employees plus child sheets, binds preview to a server-held token, enforces create/update/upsert semantics, or returns a downloadable error workbook.
- Candidate self-service onboarding and complete HR UI integration remain open. Existing candidate conversion UI does not yet require the verified identity workflow.

Do not mark the module complete, enable portal automation, or merge to `main` until the verifier, UIDAI-permission gate, atomic workbook import, candidate/employee UI flow, and acceptance tests are completed.

### CI verification update

Latest workflow run for the development code head `0c77d3ba75bbb37698d7a27fa0caa1c18b3f5296`:
- Backend Tests: **passed — 428 tests, 0 failures** (includes HMAC and ephemeral OTP/CAPTCHA handoff tests).
- Tenant Migration PostgreSQL Integration: **passed**.
- Frontend Build workflow: browser-test stage **failed — 8/9 tests passed**. The failing test is the pre-existing Platform Admin browser test waiting for placeholder `you@yourcompany.com` at `frontend/test/platformAdmin.browser.test.js:103`; it does not exercise the recruitment/employee/KYC module. The production frontend build step did not run because the browser test stage failed.

This CI result verifies the current backend suite and tenant migration integration only. It does not verify live UIDAI access, a production XMLDSig trust chain, live Supabase, or the not-yet-implemented atomic workbook import commit path.

### OTP/CAPTCHA handling hardening

Candidate-entered OTP and CAPTCHA now travel through a one-time, process-local memory handoff between the authenticated route and the in-process KYC worker. The routes no longer write either secret into `automation_tasks.input_data`; the worker consumes each value once and clears any remaining task inputs when the job ends. Submission requires an HR role and a task belonging to the authenticated company. This design depends on the existing in-process queue; moving workers to a separate process or host requires a separately reviewed ephemeral secret channel and must not fall back to database persistence.
