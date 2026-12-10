# Aadhaar Consent and Candidate-Controlled Verification Release Policy

**Status: implementation and production release guard — 10 December 2026**

This policy applies to recruitment, direct employee creation and bulk onboarding. It supplements the Aadhaar-first module contract.

## Product decision

Aadhaar Paperless Offline e-KYC may be offered as a voluntary identity-verification option where the employer's purpose, the verification entity's legal status, and the applicable UIDAI requirements permit it.

The current HR-operated Playwright worker is **not approved for production use**. It launches and controls the UIDAI portal session from the server and accepts OTP/CAPTCHA values through an HR-facing route. Even if the candidate supplies those values, that is not yet the same as a candidate-controlled browser session. A consent checkbox cannot cure an unauthorised delegation or override UIDAI portal terms.

Accordingly:
- Portal automation remains disabled by a source-code release gate; setting an environment variable must not enable it.
- Do not use the existing HR-facing OTP/CAPTCHA endpoints for a live Aadhaar transaction.
- Do not use headless browser operation, session interception, CAPTCHA solving, OTP forwarding, or access-control workarounds.
- Do not claim that UIDAI has approved the automated workflow.
- Use only an independently reviewed, lawful alternative verification route until written clarification and the candidate-controlled session are available.

## Required consent experience

Before any Aadhaar information is requested or processed, show a clear notice in the candidate's language. The notice must identify:
1. The employer's legal name and contact/privacy contact.
2. The specific purpose (recruitment, pre-employment verification, or employee onboarding); do not use a generic blanket purpose.
3. The exact categories of information to be processed and which fields will be shown to HR.
4. Whether the candidate's document or derived attributes will be retained, retention duration/criteria, deletion route and any legal retention exception.
5. Who receives the information, including the employer and any named technical processor.
6. That Aadhaar use is voluntary and an alternative identity-verification route is available without automatic adverse treatment solely for refusal.
7. That the candidate can stop before completion and how to withdraw consent for future processing.
8. A contact for privacy questions, grievances and correction requests.

Consent must be affirmative, unticked by default, purpose-specific, versioned and recorded before the workflow starts. Do not treat an HR operator's checkbox or API-supplied consentAccepted=true as proof that the candidate consented.

## Consent evidence record

Persist only the minimum evidence needed to demonstrate the consent event:
- consent record UUID;
- tenant/company and employer legal-entity identifiers;
- candidate/onboarding case reference;
- purpose code and notice version;
- affirmative action and timestamp (UTC);
- collection channel and language;
- actor identity / candidate-authentication method;
- notice content digest or immutable version reference;
- withdrawal timestamp/status and reason category, if supplied.

Do not put Aadhaar number, OTP, CAPTCHA, share phrase, raw XML, full address, or biometric data in the consent record or its audit metadata. Access to consent evidence must be permission-controlled and tenant-scoped. A consent record must not itself mark identity as verified.

For an assisted/in-person route, record that the candidate personally reviewed and affirmatively accepted the notice. Do not let HR attest on the candidate's behalf without a legally reviewed, documented authority process.

## Candidate-controlled portal requirements before automation can be reconsidered

A future implementation must demonstrate all of the following:
- The candidate, not HR or the server operator, controls the actual browser session and personally enters OTP and CAPTCHA directly into the official UIDAI page.
- HRMS does not receive or relay OTP/CAPTCHA values.
- No hidden/headless portal operation, browser-session takeover, interception, challenge-solving or bypass is used.
- The candidate can see the portal origin and current page, cancel immediately, and initiate each consequential action.
- Portal use, download handling and any automation are consistent with the current UIDAI portal terms and any applicable written UIDAI clarification.
- A documented legal/privacy review approves the exact workflow and employer/OVSE responsibility model.
- The XML signature is validated against current trusted UIDAI certificate material before any extracted field is trusted.
- Security testing covers tenant isolation, consent replay, task ownership, file handling, data minimisation, deletion and audit redaction.

Until these gates pass, do not enable the worker, even in production-like deployments.

## Alternative route

If Aadhaar is declined, unavailable or the automation gate is closed, offer a manual/approved identity document review route selected by the employer's legal/privacy policy. Keep its verification method and status distinct from Aadhaar. Do not require a candidate to upload an Aadhaar ZIP to compensate for the disabled automation.

## Implementation acceptance criteria

- An HR user cannot start the current server-operated UIDAI browser worker by setting UIDAI_AUTOMATION_ENABLED or another environment variable.
- Candidate consent cannot be asserted solely by HR or a client-controlled request body.
- Consent is recorded before any identity data collection and is bound to the candidate, employer, purpose and notice version.
- Withdrawal is auditable and stops future processing where applicable.
- No OTP/CAPTCHA values are persisted or routed through HR APIs.
- A non-Aadhaar alternative remains available.
- The feature is not described as UIDAI-approved unless written approval/clarification has actually been received.

**Release decision:** The Aadhaar consent and alternative-verification work may proceed. Server-operated portal automation remains blocked pending candidate-controlled browser architecture and legal/UIDAI confirmation.