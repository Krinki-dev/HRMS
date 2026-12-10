# Cycle 01 — Source Audit Phase 136: Aadhaar XML authenticity and KYC route ownership

- **Date:** 2026-12-03 (Asia/Kolkata)
- **Branch:** `architecture/postgres-tenant-isolation`
- **Mode:** Static source/mount-order review only
- **Protected branch:** `main` untouched
- **Application source/tests/schema/SQL:** unchanged

## Scope

Continue Phase 135's inbound trust-boundary review. Inspect the Aadhaar Offline Paperless e-KYC XML upload/parser/review/save pipeline, KYC router mount order, browser download handling, employee import interfaces and customer-database URL validation boundaries.

## Evidence inspected

| Artifact | Blob SHA | Review |
|---|---|---|
| `backend/server.js` | `681496f2a86b4ca6ed7d17eb5c91ecae6a63b06c` | Mount order: automation index |
| `backend/modules/automation/index.js` | `3cbdc27fe387779101889f6b3aba75e271d08344` | Root router mounted before KYC subrouter |
| `backend/modules/automation/automation.routes.js` | `8a1d3599a6149e26edbaa358cab4d5363d87689d` | Legacy/root KYC endpoints and save handler |
| `backend/modules/automation/kyc/kyc.routes.js` | `9597a8b15c50ad807fbb6534b036690f4d7f3202` | Nested KYC upload and save handler |
| `backend/modules/automation/kyc/kyc.worker.js` | `26ae5280edba2de48cf520ff6c5832a842b8427b` | Regex XML parser, UIDAI browser workflow, ZIP extraction |
| `backend/modules/employees/employees.controller.js` | `9177cfaf8439dca730fb299a575f8863cfefc7de` | JSON employee bulk import |
| `backend/shared/utils/tenantStorageConfig.js` | `442c8f7bb349429cbf38e94e35d982ef132a85db` | PostgreSQL URL protocol validation and customer-DB feature flag |

## Findings

### GAP-0151 — P1 — Aadhaar Offline e-KYC XML signature is not verified before KYC data is accepted

**Evidence**
- `kyc.worker.js` exports `parseKycXml`, which extracts demographic attributes and photo using regular expressions. It does not validate XML Digital Signature (`Signature`, `SignedInfo`, `SignatureValue`, certificate chain or signed payload).
- Both KYC upload implementations call this parser and return the extracted fields for review.
- Both `save-after-review` handlers accept client-supplied `kycData` and `aadhaarHash` and persist those values. They do not bind the save to a server-held verified XML digest or re-parse/re-verify the original document.
- The frontend review flow allows the HR user to skip mobile/email hash matching; those checks are optional contact matching and do not establish XML authenticity.

**Impact / confidence**
A syntactically valid but forged or modified XML can be presented as Aadhaar offline e-KYC data and saved after review. This is a source-confirmed absence of signature verification in the inspected path; no forged document was submitted and no exploitation was executed.

**External verification requirement**
UIDAI's official technical guidance describes Offline Paperless e-KYC XML as digitally signed and explains signature validation using UIDAI's public certificate. The UIDAI site says verifiers should validate the signature before trusting the demographic data. This finding is therefore an authenticity/integrity control gap, not merely a parser-hardening suggestion.

**Required fix**
1. Verify XMLDSig over the correct canonicalized signed payload using the current/valid UIDAI public certificate set before exposing fields for review.
2. Use a hardened XMLDSig/XML parser configuration; reject malformed signatures, wrapping ambiguity, unsupported algorithms, invalid certificate chains and unsigned XML.
3. Create a server-side review record bound to the verified file digest, tenant/company, actor and verification result. Save only that server-held result; do not trust client-submitted demographic fields or hash.
4. Keep contact hash matching as a separate optional verification signal and label it accurately.

**Acceptance**
- Official valid UIDAI XML verifies and parses.
- Any changed demographic field, photo, digest, signature value, certificate or unsigned XML is rejected.
- A client cannot alter `kycData` or `aadhaarHash` between upload/review and save.
- Certificate rotation/expiry and malformed XML cases are covered by automated tests.
- No KYC record is persisted unless signature verification succeeded and the saved data matches the verified document.

### GAP-0152 — P2 — Duplicate KYC route implementations shadow the nested KYC router

**Evidence**
- `server.js` mounts `/api/v1/automation` through `automation/index.js`.
- `automation/index.js` mounts `automation.routes.js` at `/` first, then mounts `kyc/kyc.routes.js` at `/kyc`.
- Both routers declare the same effective KYC endpoints, including `POST /kyc/upload-xml` and `POST /kyc/save-after-review`.
- The first root router has matching handlers and sends a response, so overlapping requests are handled there before Express can reach the nested KYC router. The two implementations have drifted in datasource fallback and field handling.

**Impact / confidence**
The active behavior is determined by router order, not the nested KYC module a maintainer may inspect. A security fix made only in the shadowed handler may not affect the live endpoint. Static mount-order evidence is strong; no HTTP route trace was run.

**Required fix**
Keep one canonical KYC router and remove duplicate KYC endpoint declarations from the shared automation router. Keep shared task-list/task-input endpoints separate. Add route-level tests proving each public KYC URL reaches the canonical handler exactly once.

**Acceptance**
- One canonical implementation owns each KYC endpoint.
- Router tests prove upload, save, contact verification and OTP endpoints reach the intended handler.
- GAP-0148 upload authorization/cleanup and GAP-0113 worker datasource propagation are tested against the active route.

## Existing findings reinforced; no duplicate IDs assigned

- **GAP-0148:** upload-before-HR authorization and early-return temp-file leaks apply to both duplicate implementations.
- **GAP-0149:** both upload implementations and the OTP worker read ZIP entries into memory without expanded-size/entry-count/compression-ratio limits.
- **GAP-0113:** both OTP start handlers inspect private Prisma `_datasources` internals and fall back to environment database URLs; the root and nested variants have different fallback chains.
- **GAP-0042:** customer-managed PostgreSQL URLs are a controlled SSRF boundary. Registration checks the feature flag, while the pure resolver validates PostgreSQL protocol/shape but does not itself enforce outbound network policy. Keep customer-managed DB modes disabled until every caller and deployment egress control is verified; do not duplicate the existing finding.
- **GAP-0010 / GAP-0038:** employee bulk import is JSON-only (maximum 1,000 rows); workbook schema validators exist but no actual XLSX parser/import/export route was found in the inspected standard backend route tree.

## Negative checks / scope limits

- The `fetch(url)` at `kyc.worker.js` line 143 runs inside the Playwright page context to fetch a CAPTCHA image whose `src` was read from the fixed UIDAI portal page. It is not a Node server-side arbitrary-URL fetch; no SSRF finding is assigned from that line.
- Browser navigation targets fixed UIDAI HTTPS URLs. No user-controlled navigation target was found in the reviewed KYC worker flow.
- The OTP workflow downloads a file using the browser-provided suggested filename. Use an opaque generated local filename and enforce temp-directory containment as defense in depth; no separate exploit finding is assigned in this phase.
- Employee import receives JSON, not an uploaded workbook. Its route checks array shape and a 1,000-row maximum; global JSON body size is 10 MB. Field-level schema/transaction acceptance remains under existing import/export gaps.
- No tests were executed. No Aadhaar XML/ZIP was uploaded, no KYC/OTP/GST task was triggered, no network fetch to an arbitrary URL was attempted, and no database/customer data was accessed.
- No application source, test, Prisma schema, SQL, database, deployment, payment or credential was changed. Documentation only; `copyAllowed=false`.

## Next bounded action

Plan the KYC authenticity remediation and route consolidation as separate implementation tasks after the project audit/plan-verification gate. Continue remaining inbound parser/URL consumers only after these high-impact KYC trust boundaries are recorded and prioritized.
