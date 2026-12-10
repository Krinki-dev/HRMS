# Candidate-Led Aadhaar Verification — Product and Engineering Contract

**Status:** Candidate-led design selected for the recruitment and employee onboarding module. The existing HR-operated Playwright flow remains disabled.

## Candidate experience

HRMS issues a short-lived, single-purpose candidate verification link. The link opens a candidate-only page on the employer tenant domain. The bearer token is stored only as a hash server-side and is carried in the URL fragment (not in the HTTP request URL) so ordinary web access logs do not receive it.

After the candidate reviews the employer-specific notice and gives affirmative consent, the candidate chooses one of these routes:

1. **Download from UIDAI now:** HRMS opens the official myAadhaar Offline e-KYC page in a new tab. The candidate personally enters Aadhaar/VID, CAPTCHA and OTP on UIDAI's own page, chooses the information to share, creates the share phrase and downloads the file. HRMS does not control the UIDAI browser, read the page, capture challenges, receive OTP, or intercept the download. The candidate returns to the HRMS link and uploads the downloaded file if the employer's OVSE configuration permits this flow.
2. **I already have the file:** The candidate selects an existing UIDAI-issued offline e-KYC ZIP and enters its share phrase directly into the candidate page. The share phrase is request-scoped only; it must never be logged or persisted.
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
- The UIDAI link points only to the official `https://myaadhaar.uidai.gov.in/offline-ekyc` endpoint.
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