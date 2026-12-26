import { useEffect, useState } from 'react';

const API_BASE = (import.meta.env.VITE_API_URL || '/api/v1').replace(/\/+$/, '');
const UIDAI_PORTAL_URL = 'https://myaadhaar.uidai.gov.in/en_IN';

async function requestCandidateSession(path, token, body) {
  const response = await fetch(API_BASE + '/recruitment/candidate-verification/' + path, {
    method: body ? 'POST' : 'GET',
    credentials: 'omit',
    headers: {
      'X-Candidate-Session': token,
      'X-Requested-With': 'XMLHttpRequest',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.success === false) {
    throw new Error(payload.message || 'This verification link is unavailable.');
  }
  return payload.data;
}

export default function CandidateVerificationPage() {
  const [token] = useState(() => window.location.hash.slice(1));
  const [session, setSession] = useState(null);
  const [selectedMethod, setSelectedMethod] = useState('');
  const [aadhaarConsentAccepted, setAadhaarConsentAccepted] = useState(false);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    // Read the secret token from the fragment, then remove it from browser history.
    // It is never placed in an HTTP URL and remains in memory only.
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    if (!token) {
      setError('This link is incomplete. Please ask HR for a fresh candidate verification link.');
      setLoading(false);
      return;
    }
    requestCandidateSession('session', token)
      .then(setSession)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [token]);

  const withdrawConsent = async () => {
    setWithdrawing(true);
    setError('');
    try {
      await requestCandidateSession('withdraw', token, {});
      setSession((current) => current ? { ...current, status: 'consent_withdrawn', consentWithdrawnAt: new Date().toISOString() } : current);
      setResult(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setWithdrawing(false);
    }
  };

  const submitChoice = async () => {
    if (!selectedMethod) return;
    if (selectedMethod !== 'alternative_id' && !aadhaarConsentAccepted) {
      setError('Please provide your explicit consent or choose the alternative identity route.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const saved = await requestCandidateSession('choice', token, {
        selectedMethod,
        aadhaarConsentAccepted: selectedMethod === 'alternative_id' ? false : true,
      });
      setResult(saved);
      setSession((current) => current ? {
        ...current,
        status: saved.status,
        selectedMethod: saved.selectedMethod,
        consentAccepted: saved.consentAccepted,
      } : current);
    } catch (e) {
      setError(e.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <main className="min-h-screen bg-slate-50 flex items-center justify-center p-6"><p className="text-slate-600">Loading secure candidate link…</p></main>;
  }

  if (error && !session) {
    return <main className="min-h-screen bg-slate-50 flex items-center justify-center p-6"><section className="w-full max-w-xl rounded-2xl border bg-white p-7 shadow-sm"><h1 className="text-xl font-bold text-slate-900">Candidate verification link</h1><p className="mt-3 text-sm text-red-700">{error}</p></section></main>;
  }

  if (!session) return null;

  const alreadySubmitted = session.status !== 'issued';

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8">
      <section className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">{session.subjectType === 'employee' ? 'Secure employee self-service' : 'Secure candidate self-service'}</p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">Identity verification preference</h1>
        <p className="mt-2 text-sm text-slate-600">Hello {session.candidateName}. This request is from <strong>{session.employerName}</strong>{session.jobTitle ? ' for ' + session.jobTitle : ''}.</p>

        <div className="mt-5 rounded-xl bg-slate-50 p-4 text-sm text-slate-700">
          <p className="font-semibold text-slate-900">Purpose and your choice</p>
          <p className="mt-2">The employer is asking for identity verification for {session.subjectType === 'employee' ? 'employee onboarding / employment records' : 'recruitment and pre-employment onboarding'}. Aadhaar-based offline verification is voluntary. You may choose an alternative identity document instead, and declining Aadhaar {session.subjectType === 'employee' ? 'will not by itself stop your employment / onboarding process' : 'will not by itself stop the recruitment process'}.</p>
          <p className="mt-2">If you later share an Offline e-KYC file, it may contain your name, address, date or year of birth, gender, photograph, a reference ID and masked contact hashes. The intended recipients are the employer’s authorised recruitment/HR personnel. HRMS will not accept or process a file until the employer’s OVSE status, the service-provider arrangement and signature-validation controls are cleared.</p>
          <p className="mt-2">No file is collected in this step. Before any future upload, the employer must show you the exact retention period, grievance contact and final recipient details, then ask for consent again. Refusing Aadhaar does not by itself stop {session.subjectType === 'employee' ? 'your employment / onboarding process' : 'the recruitment process'}; an alternative identity route is available.</p>
          {session.employerContact && <p className="mt-2">Employer contact: <a className="text-blue-700 underline" href={'mailto:' + session.employerContact}>{session.employerContact}</a></p>}
        </div>

        {alreadySubmitted ? (
          <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
            <p className="font-semibold text-emerald-900">Your preference has already been recorded.</p>
            <p className="mt-1 text-sm text-emerald-800">{session.status === 'consent_withdrawn' ? 'You withdrew your Aadhaar consent. No Aadhaar file was uploaded or verified through this link.' : session.selectedMethod === 'alternative_id' ? 'You requested an alternative identity verification method. The employer will follow up.' : 'Your consent preference is recorded, but this does not mean your identity has been verified.'}</p>
            {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
            {session.status === 'consented' && <button type="button" onClick={withdrawConsent} disabled={withdrawing} className="mt-3 rounded-lg border border-emerald-300 px-3 py-2 text-sm font-semibold text-emerald-900 disabled:opacity-50">{withdrawing ? 'Withdrawing…' : 'Withdraw Aadhaar consent'}</button>}
          </div>
        ) : (
          <>
            <fieldset className="mt-6 space-y-3">
              <legend className="font-semibold text-slate-900">Choose one method</legend>
              <label className="flex cursor-pointer gap-3 rounded-xl border p-4 hover:bg-slate-50">
                <input type="radio" name="identity-method" value="uidai_portal_download" checked={selectedMethod === 'uidai_portal_download'} onChange={() => setSelectedMethod('uidai_portal_download')} className="mt-1" />
                <span><strong className="block text-slate-900">Open the official UIDAI portal</strong><span className="mt-1 block text-sm text-slate-600">You personally open UIDAI, complete any OTP/CAPTCHA there, and download your Offline e-KYC file. HRMS does not control that browser session.</span></span>
              </label>
              <label className="flex cursor-pointer gap-3 rounded-xl border p-4 hover:bg-slate-50">
                <input type="radio" name="identity-method" value="existing_zip" checked={selectedMethod === 'existing_zip'} onChange={() => setSelectedMethod('existing_zip')} className="mt-1" />
                <span><strong className="block text-slate-900">I already have my UIDAI ZIP file</strong><span className="mt-1 block text-sm text-slate-600">You can record this preference now. Secure ZIP upload is not enabled until the employer's OVSE status, HRMS service-provider role and signature-validation release checks are complete. Do not email the ZIP or share phrase to HR.</span></span>
              </label>
              <label className="flex cursor-pointer gap-3 rounded-xl border p-4 hover:bg-slate-50">
                <input type="radio" name="identity-method" value="alternative_id" checked={selectedMethod === 'alternative_id'} onChange={() => { setSelectedMethod('alternative_id'); setAadhaarConsentAccepted(false); }} className="mt-1" />
                <span><strong className="block text-slate-900">Use an alternative identity document</strong><span className="mt-1 block text-sm text-slate-600">No Aadhaar consent is required for this choice. The employer will contact you with the available alternative process.</span></span>
              </label>
            </fieldset>

            {selectedMethod && selectedMethod !== 'alternative_id' && (
              <label className="mt-5 flex items-start gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-slate-800">
                <input type="checkbox" checked={aadhaarConsentAccepted} onChange={(e) => setAadhaarConsentAccepted(e.target.checked)} className="mt-1" />
                <span>I agree to continue with the Aadhaar route for the stated {session.subjectType === 'employee' ? 'employee identity-verification' : 'pre-employment identity-verification'} purpose. I understand this records my initial consent preference only: no Aadhaar file is collected or verified now. Before any upload, I will receive the final retention, recipient and grievance details and be asked for consent again. I can withdraw this preference or choose the alternative route.</span>
              </label>
            )}

            {error && <p className="mt-4 text-sm text-red-700">{error}</p>}
            <button type="button" onClick={submitChoice} disabled={!selectedMethod || submitting || (selectedMethod !== 'alternative_id' && !aadhaarConsentAccepted)} className="mt-6 w-full rounded-xl bg-blue-700 px-4 py-3 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">
              {submitting ? 'Saving your choice…' : 'Submit my choice'}
            </button>
          </>
        )}

        {result?.nextStep === 'open_uidai_portal' && (
          <div className="mt-6 rounded-xl border border-blue-200 bg-blue-50 p-4">
            <p className="font-semibold text-blue-900">Consent recorded — continue on UIDAI</p>
            <p className="mt-1 text-sm text-blue-800">Open the official UIDAI portal yourself. Enter OTP/CAPTCHA only on UIDAI. HRMS has not verified your identity and this release does not yet accept the ZIP upload.</p>
            <a href={UIDAI_PORTAL_URL} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white">Open official UIDAI portal</a>
          </div>
        )}
        {result?.nextStep === 'zip_upload_pending_release' && (
          <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your preference is saved. ZIP upload is not yet released for this employer. Please do not send the ZIP or share phrase by email or chat; choose the alternative route or contact HR.</div>
        )}
        {result?.nextStep === 'alternative_identity_review' && (
          <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">Your alternative identity preference is saved. The employer will contact you with the next step. No Aadhaar verification has been started.</div>
        )}

        <p className="mt-7 border-t pt-4 text-xs text-slate-500">This link expires {new Date(session.expiresAt).toLocaleString('en-IN')}. Never share OTPs, CAPTCHA answers, Aadhaar numbers or share phrases with HRMS support staff.</p>
      </section>
    </main>
  );
}
