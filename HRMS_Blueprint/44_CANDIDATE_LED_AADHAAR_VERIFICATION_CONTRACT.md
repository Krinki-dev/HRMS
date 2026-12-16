# Candidate-Led Aadhaar Verification — Product and Engineering Contract

**Status:** Candidate-led design selected. A first implementation tranche now provides a revocable 48-hour candidate link, token-hash storage, tenant-scoped consent/preference events and a candidate page. ZIP upload, XML signature validation and final Aadhaar verification remain disabled pending OVSE/TSP review and production verifier release. The existing HR-operated Playwright flow remains disabled.

## Candidate experience

HRMS issues a short-lived, single-purpose candidate verification link. The link opens a candidate-only page on the employer tenant domain. The bearer token is stored only as a hash server-side, is carried in the URL fragment (not in the HTTP request URL), and is removed from browser history after the page reads it. Only the candidate page sends it in the X-Candidate-Session header.

After the candidate reviews the employer-specific notice and gives affirmative consent, the candidate chooses one of these routes:

1. **Download from UIDAI now:** HRMS opens the official myAadhaar Offline e-KYC page in a new tab. The candidate personally enters Aadhaar/VID, CAPTCHA and OTP on UIDAI's own page, chooses the information to share, creates the share phrase and downloads the file. HRMS does not control the UIDAI browser, read the page, capture challenges, receive OTP, or intercept the download. The candidate returns to the HRMS link. The current implementation records the candidate's choice and opens UIDAI, but does not yet accept a file upload.
2. **I already have the file:** The candidate can record that they already have a UIDAI-issued offline e-KYC ZIP. The upload and share-phrase entry controls remain unavailable until the employer's OVSE registration, HRMS TSP role and trusted signature-validation release checks are complete. The share phrase must never be logged or persisted.
3. **Use another identity method:** The candidate may choose an employer-approved alternative identity document/review process. Aadhaar is not a condition for applying, recruitment progression or employment creation.

Both Aadhaar choices converge on the same validation pipeline. The file must be ZIP-bomb bounded, decrypted in memory, well-formed, checked for the expected UIDAI document structure, and cryptographically verified against the currently trusted UIDAI certificate chain before any demographic field is treated as verified or prefilled. The uploaded ZIP, extracted XML, share phrase, full Aadhaar number and biometrics must not be retained in application logs or workbooks. The product must minimise retained fields and provide the required deletion/withdrawal acknowledgement.

## Critical current UIDAI regulatory boundary

The UIDAI consolidated Aadhaar (Authentication and Offline Verification) Regulations updated through 15 December 2025 added regulation 13A: an entity desirous of undertaking Aadhaar Paperless Offline e-KYC verification or Aadhaar Verifiable Credential verification through the Aadhaar Application must apply to UIDAI for OVSE registration. Regulation 16A(2) says no entity shall perform Offline Verification on behalf of another entity or person. Regulation 16A(3)-(4) permits a registered OVSE to store offline Aadhaar data with the holder's consent and requires verifiable deletion and acknowledgement if consent is revoked.

UIDAI's current OVSE page also lists recruitment as a prominent use case, describes OVSE registration, lists TSP technical requirements, and expressly says offline verification cannot be performed on behalf of another entity.

Therefore:
- The employer/legal entity undertaking the verification must have the applicable OVSE status/registration before HRMS treats Aadhaar Paperless Offline e-KYC as an identity verification service.
- HRMS's role as software vendor/technical service provider must be documented and checked against UIDAI's current TSP/OVSE terms. A candidate-controlled browser and consent do not by themselves remove this requirement.
- Do not let a tenant self-assert OVSE registration in an ordinary HR settings form and thereby unlock verification. Store a platform-reviewed OVSE registration status/reference, with evidence and reviewer audit, before enabling the Aadhaar ZIP processing capability for that tenant.
- This compliance condition applies only to Aadhaar offline verification. It must not block recruitment, candidate conversion, direct employee creation, bulk imports, or an alternative identity-review path.

## Automation interpretation

The selectable 'web-assisted download' choice is a **candidate-controlled redirect/instruction flow**, not server-side Playwright automation. The candidate interacts directly with UIDAI. Do not automate the portal, enter OTP/CAPTCHA on behalf of the candidate, extract session state, replay requests, or work around portal controls. A future browser integration may be considered only if UIDAI's current technical/TSP programme expressly supports it and the exact design is reviewed.

## Consent and session controls

- Purpose-specific notice: employer legal name, recruitment/onboarding purpose, exact fields, retention, recipients/processors, grievance contact and local-language notice.
- Clear alternative identity route; no adverse treatment solely for refusing Aadhaar when the candidate provides a viable alternative.
- Explicit unticked consent checkbox before file upload or any offline verification; bind consent to candidate, employer, notice version, purpose, selected method and UTC timestamp.
- Candidate session token: cryptographically random, one-time issuance, hash at rest, tenant-scoped, 48-hour expiry, revocable, rate-limited and excluded from logs/referrers.
- Candidate can withdraw consent. For a registered OVSE, trigger deletion of retained offline Aadhaar data and issue a verifiable acknowledgement, subject to any lawful retention exception reviewed by counsel.
- No Aadhaar number, OTP, CAPTCHA, share phrase, raw XML, full address or biometrics in audit metadata.
- Aadhaar mobile/email hashes are not proof of control of the candidate's contact channels; verify phone/email separately with HRMS OTP.

## Release acceptance

- HR creates a candidate-specific link from the recruitment candidate record; the link is revocable and expires.
- Candidate sees consent and selects UIDAI-assisted download, existing ZIP upload, or alternative identity method.
- The UIDAI link points only to the official myAadhaar portal `https://myaadhaar.uidai.gov.in/en_IN`.
- The HRMS portal never receives UIDAI OTP/CAPTCHA and never operates the UIDAI session.
- Upload is accepted only for tenants whose OVSE registration and HRMS TSP role have been reviewed and enabled by platform compliance administration.
- A ZIP is never trusted based on parsing alone; signature verification and trusted certificate validation are mandatory.
- All verification and consent data are tenant-scoped; token replay, expired token, revoked token, cross-tenant candidate IDs and oversized/malformed ZIP tests fail closed.
- A candidate can complete recruitment/onboarding using an alternative identity method even when Aadhaar verification is unavailable.

## Official references

- UIDAI Paperless Offline e-KYC technical guidance: https://uidai.gov.in/en/aadhaar-paperless-offline-e-kyc
- UIDAI OVSE registration and TSP guidance: https://uidai.gov.in/pa/ovse
- UIDAI consolidated Aadhaar (Authentication and Offline Verification) Regulations (updated 15 December 2025): https://uidai.gov.in/images/The_Aadhaar_Authentication_and_Offline_Verifications_Regulations_2021-_Clean_copy-30122025.pdf
- UIDAI Amendment Regulations dated 9 December 2025: https://uidai.gov.in/images/Gazette_dated_9_dec_2025.pdf

**Product decision:** Implement candidate-led link and file selection as the standard UX. Keep the Aadhaar-specific verification engine tenant-eligibility-gated; do not let that gate block the rest of the HRMS onboarding module.

## Implemented first tranche (10 December 2026)

- HR can issue a candidate-specific link from the candidate detail screen and copy it to share manually. The raw token is returned once and is not persisted.
- Link tokens are 256-bit random values, stored as SHA-256 digests in the Central database, scoped by Central tenant + operational company + candidate, revocable, and expire after 48 hours.
- The public candidate endpoint is separate from HR authentication and accepts the token only in X-Candidate-Session; the token is carried in a URL fragment and removed from browser history.
- The candidate can select the official UIDAI portal route, indicate that they already have a ZIP, or request an alternative identity route. Aadhaar route selection requires an unticked, explicit consent checkbox. Alternative identity does not require Aadhaar consent.
- Consent/preference evidence is recorded in a tenant-scoped Central ledger with immutable event rows. The audit record does not include Aadhaar number, ZIP/XML, OTP, CAPTCHA, share phrase, or biometric data.
- Existing ZIP upload is not yet enabled. UIDAI portal selection is a candidate-controlled redirect only; HRMS does not automate UIDAI or handle OTP/CAPTCHA.
- The recorded candidate choice is not a verification result. Do not set any Aadhaar-verified flag or prefill employee identity fields from this record.
- Direct employee creation no longer asks HR to enter an Aadhaar number or upload an Aadhaar scan. Employee creation remains available through manual details and alternative identity documents; HR employee create/update/bulk endpoints reject raw Aadhaar number fields.
- The old HR-operated Aadhaar KYC modal was removed from the employee profile, and Aadhaar was removed from the employee document-upload choices. Existing masked Aadhaar records remain viewable only through the existing audited sensitive-data permission path.
- The relational workbook's IdentityVerification sheet includes an optional `aadhaarVerificationRequested` flag per employee; it is a request signal only, never a verified status. KYC reference is optional unless an authorized import policy explicitly requires it.
- Employee onboarding drafts are now generic and do not use Aadhaar hashes for duplicate matching. Step-one writes/reads strip legacy `aadhaarRaw`; apply `backend/db-migrations/20261210_remove_legacy_hr_aadhaar_draft_data.sql` to each operational tenant database to clear legacy draft hashes/raw fields.
- Apply backend/db-migrations/20261210_candidate_verification_sessions.sql to the Central database before enabling the link feature. This migration has not been applied to any live database in this development session.
