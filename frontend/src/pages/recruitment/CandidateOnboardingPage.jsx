import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { tenantSubdomain } from '../../utils/tenantDomain';

const candidateApi = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api/v1',
  timeout: 60000,
});

export default function CandidateOnboardingPage() {
  const [token] = useState(() => {
    const fragmentToken = new URLSearchParams(window.location.hash.replace(/^#/, '')).get('token');
    if (fragmentToken) return fragmentToken;
    try {
      return window.sessionStorage.getItem('candidate-onboarding-token') || '';
    } catch {
      return '';
    }
  });
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [file, setFile] = useState(null);
  const [uploaded, setUploaded] = useState([]);

  const headers = {
    Authorization: token ? 'Candidate ' + token : '',
    ...(tenantSubdomain ? { 'X-Tenant-Subdomain': tenantSubdomain } : {}),
  };

  async function loadSession() {
    if (!token) {
      setError('This link is missing its invitation token. Please use the complete link sent by HR.');
      setLoading(false);
      return;
    }
    try {
      const response = await candidateApi.get('/recruitment/candidate-onboarding/session', { headers });
      setSession(response.data.data);
      setError('');
    } catch (err) {
      if ([401, 404].includes(err.response?.status)) {
        try { window.sessionStorage.removeItem('candidate-onboarding-token'); } catch {}
      }
      setError(err.response?.data?.message || 'This onboarding link is invalid or expired.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // Keep the short-lived bearer token only in this tab so refresh works; never use localStorage.
    try { if (token) window.sessionStorage.setItem('candidate-onboarding-token', token); } catch {}
    // The fragment is not sent to the server or referrers and is removed from the address bar.
    if (window.location.hash.includes('token=')) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    loadSession();
  }, []);

  async function chooseMethod(method) {
    setBusy(true);
    setError('');
    try {
      const response = await candidateApi.post(
        '/recruitment/candidate-onboarding/method',
        { method },
        { headers },
      );
      setSession(current => ({ ...current, selectedMethod: method }));
      setAccepted(false);
      if (method === 'web_automation') {
        setError('');
        window.alert('Web automation is selected, but no external website will be opened yet. HRMS will request a separate, specific consent after the approved websites and exact data scope are configured. You can switch to ZIP upload at any time.');
      }
      return response.data.data;
    } catch (err) {
      setError(err.response?.data?.message || 'Could not save your selection.');
    } finally {
      setBusy(false);
    }
  }

  async function giveConsent() {
    setBusy(true);
    setError('');
    try {
      await candidateApi.post(
        '/recruitment/candidate-onboarding/consent',
        { accepted: true },
        { headers },
      );
      setSession(current => ({
        ...current,
        consent: { method: 'zip_upload', withdrawn: false },
      }));
    } catch (err) {
      setError(err.response?.data?.message || 'Consent could not be recorded.');
    } finally {
      setBusy(false);
    }
  }

  async function uploadDocuments() {
    if (!file) return setError('Please choose a ZIP file first.');
    if (file.size > 10 * 1024 * 1024) return setError('ZIP file must be 10 MB or smaller.');
    const form = new FormData();
    form.append('file', file);
    setBusy(true);
    setError('');
    try {
      const response = await candidateApi.post(
        '/recruitment/candidate-onboarding/upload-zip',
        form,
        { headers },
      );
      setUploaded(response.data.data.documents || []);
      setFile(null);
    } catch (err) {
      setError(err.response?.data?.message || 'Upload failed. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function withdrawConsent() {
    setBusy(true);
    setError('');
    try {
      await candidateApi.post('/recruitment/candidate-onboarding/consent/withdraw', {}, { headers });
      setSession(current => ({ ...current, consent: { method: 'zip_upload', withdrawn: true } }));
    } catch (err) {
      setError(err.response?.data?.message || 'Consent could not be withdrawn.');
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <div className="min-h-screen flex items-center justify-center text-gray-600">Loading secure onboarding…</div>;

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10">
      <div className="mx-auto max-w-2xl">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <p className="text-sm font-semibold uppercase tracking-wide text-blue-700">Candidate onboarding</p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">Welcome{session?.candidate?.firstName ? ', ' + session.candidate.firstName : ''}</h1>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Choose how you want to provide your joining documents. You control the method and can withdraw upload consent.
            Aadhaar is not required to continue this onboarding step. If you do not want to upload online, contact HR to arrange assisted document submission.
          </p>

          {error && <div role="alert" className="mt-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}

          {!session && !error ? null : (
            <>
              <section className="mt-7">
                <h2 className="text-base font-semibold text-slate-900">1. Choose your preferred method</h2>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => chooseMethod('zip_upload')}
                    className={'rounded-xl border p-4 text-left transition ' + (session?.selectedMethod === 'zip_upload' ? 'border-blue-600 bg-blue-50' : 'border-slate-200 hover:border-blue-300')}
                  >
                    <span className="block font-semibold text-slate-900">Direct ZIP upload</span>
                    <span className="mt-1 block text-sm text-slate-600">You select a ZIP containing PDF, JPG, or PNG documents.</span>
                    <span className="mt-3 inline-block text-xs font-semibold text-blue-700">Available now</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => chooseMethod('web_automation')}
                    className={'rounded-xl border p-4 text-left transition ' + (session?.selectedMethod === 'web_automation' ? 'border-blue-600 bg-blue-50' : 'border-slate-200 hover:border-blue-300')}
                  >
                    <span className="block font-semibold text-slate-900">Consent-based web automation</span>
                    <span className="mt-1 block text-sm text-slate-600">A future guided option for supported websites, with separate permission.</span>
                    <span className="mt-3 inline-block text-xs font-semibold text-amber-700">Awaiting approved site setup</span>
                  </button>
                </div>
              </section>

              {session?.selectedMethod === 'web_automation' && (
                <div className="mt-5 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                  Your selection is saved. No website has been opened and no information has been collected. Before web automation can run, HRMS must show the exact supported website, requested fields, purpose, and retention details and obtain your separate consent.
                  <button type="button" onClick={() => chooseMethod('zip_upload')} className="mt-3 block font-semibold underline">Switch to direct ZIP upload</button>
                </div>
              )}

              {session?.selectedMethod === 'zip_upload' && (
                <section className="mt-7 border-t border-slate-100 pt-6">
                  <h2 className="text-base font-semibold text-slate-900">2. Review and consent</h2>
                  <div className="mt-3 rounded-lg bg-slate-50 p-4 text-sm leading-6 text-slate-700">
                    If you consent, HRMS will receive the ZIP you choose, inspect its contents, accept only PDF/JPEG/PNG documents, scan the archive and each document for malware, and store accepted files in private company storage for HR onboarding review. The employer may retain accepted documents under its applicable records-retention policy; contact HR for the period that applies. The ZIP is limited to 10 MB; extracted documents are limited to 20 MB in total. Password-protected archives and other file types are rejected.
                  </div>
                  {!session?.consent || session.consent.withdrawn ? (
                    <label className="mt-4 flex items-start gap-3 text-sm text-slate-700">
                      <input type="checkbox" checked={accepted} onChange={event => setAccepted(event.target.checked)} className="mt-1" />
                      <span>I have read the above and explicitly consent to this ZIP upload and document scanning/storage for onboarding review.</span>
                    </label>
                  ) : (
                    <div className="mt-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">Your ZIP upload consent is active.</div>
                  )}
                  {(!session?.consent || session.consent.withdrawn) && (
                    <button type="button" disabled={!accepted || busy} onClick={giveConsent} className="mt-3 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                      {busy ? 'Saving…' : 'I consent — enable ZIP upload'}
                    </button>
                  )}
                  {session?.consent && !session.consent.withdrawn && (
                    <button type="button" disabled={busy} onClick={withdrawConsent} className="mt-3 block text-sm font-medium text-red-700 underline disabled:opacity-50">
                      Withdraw ZIP upload consent
                    </button>
                  )}
                </section>
              )}

              {session?.selectedMethod === 'zip_upload' && session?.consent && !session.consent.withdrawn && (
                <section className="mt-7 border-t border-slate-100 pt-6">
                  <h2 className="text-base font-semibold text-slate-900">3. Upload your documents</h2>
                  <p className="mt-1 text-sm text-slate-600">Choose one ZIP file. Only PDF, JPEG, and PNG files inside the archive are accepted.</p>
                  <input
                    type="file"
                    accept=".zip,application/zip"
                    onChange={event => setFile(event.target.files?.[0] || null)}
                    className="mt-4 block w-full rounded-lg border border-slate-200 p-3 text-sm"
                  />
                  {file && <p className="mt-2 text-xs text-slate-500">{file.name} · {(file.size / 1024 / 1024).toFixed(2)} MB</p>}
                  <button type="button" disabled={!file || busy} onClick={uploadDocuments} className="mt-3 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                    {busy ? 'Uploading and scanning…' : 'Upload ZIP securely'}
                  </button>
                  {uploaded.length > 0 && (
                    <div className="mt-5 rounded-lg border border-green-200 bg-green-50 p-4">
                      <p className="font-semibold text-green-800">Upload received</p>
                      <ul className="mt-2 list-disc pl-5 text-sm text-green-800">
                        {uploaded.map(item => <li key={item.id}>{item.fileName}</li>)}
                      </ul>
                    </div>
                  )}
                </section>
              )}
            </>
          )}
          <p className="mt-8 border-t border-slate-100 pt-4 text-xs leading-5 text-slate-500">
            This secure link is personal. Do not forward it. If it has expired or you need assistance, contact your HR representative.
          </p>
        </div>
      </div>
    </main>
  );
}
