/**
 * @file AutomationPage.jsx
 * @description UI for Identity verification and GST automation tasks.
 */
import { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import api from '../../services/api';
import { Spinner } from '../../components/ui/Common';

/**
 * API abstraction for automation tasks
 */
const A = {
  // GST endpoints only. Aadhaar OTP/CAPTCHA/portal automation is not exposed here.
  centralGst:     gstin  => api.get(`/gst/central/${gstin}`).then(r => r.data),
  triggerAuto:    gstin  => api.post(`/gst/automation/trigger/${gstin}`).then(r => r.data),
  autoStatus:     taskId => api.get(`/gst/automation/status/${taskId}`).then(r => r.data),
};

/**
 * Helper: Format date for display
 */
const formatDate = (dateStr) => {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  return isNaN(d) ? dateStr : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

function GstResultCard({ data, ageDays, onRefresh, refreshing }) {
  if (!data) return null;
  const fields = [
    { label: 'GSTIN',               value: data.gstin },
    { label: 'Legal Name',          value: data.legalname   || data.legalName },
    { label: 'Trade Name',          value: data.tradename   || data.tradeName },
    { label: 'PAN',                 value: data.pan },
    { label: 'Status',              value: data.status      || data.gstStatus },
    { label: 'Registration Date',   value: formatDate(data.regdate      || data.gstRegDate) },
    { label: 'Cancel Date',         value: formatDate(data.canceldate   || data.cancelDate) },
    { label: 'Taxpayer Type',       value: data.type        || data.taxpayerType },
    { label: 'Constitution',        value: data.constitutionofbusiness  || data.constitutionOfBusiness },
    { label: 'State',               value: data.state },
    { label: 'State Code',          value: data.statecode   || data.stateCode },
    { label: 'District / City',     value: data.district    || data.city },
    { label: 'Pincode',             value: data.pincode },
    { label: 'Address',             value: [data.flatno||data.flatNo, data.branchno||data.branchNo, data.branchname||data.branchName, data.street].filter(Boolean).join(', ') || data.address || data.placeOfBusiness || '—' },
    { label: 'Centre Jurisdiction', value: data.centerjuri  || data.centreJurisdiction },
    { label: 'Centre Code',         value: data.centercode  || data.centreCode },
    { label: 'State Jurisdiction',  value: data.statejuri   || data.stateJurisdiction },
    { label: 'Nature of Business',  value: Array.isArray(data.businessNature) ? data.businessNature.join(', ') : (data.businessnature || data.businessNature) },
    { label: 'Dealing In',          value: Array.isArray(data.dealingIn) ? data.dealingIn.join(', ') : (data.dealingin || data.dealingIn) },
  ];

  const statusVal = data.status || data.gstStatus || '';
  const isActive  = /active/i.test(statusVal);

  return (
    <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden mt-4 shadow-sm">
      {/* Header */}
      <div className="bg-gradient-to-r from-indigo-50 to-blue-50 px-4 py-3 border-b border-gray-200 flex flex-wrap justify-between items-start gap-2">
        <div>
          <p className="text-sm font-bold text-gray-900">
            {data.legalname || data.legalName || data.tradename || data.tradeName || 'GST Company'}
          </p>
          <p className="text-xs text-gray-500 font-mono mt-0.5">{data.gstin}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {statusVal && (
            <span className={`text-xs px-2 py-1 rounded-full font-medium ${isActive ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-600'}`}>
              {isActive ? '● Active' : `● ${statusVal}`}
            </span>
          )}
          {ageDays !== undefined && ageDays !== null && (
            <span className={`text-xs px-2 py-1 rounded-full ${ageDays < 90 ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>
              {ageDays < 90 ? `✓ Fresh (${ageDays}d)` : `⚠ Stale (${ageDays}d)`}
            </span>
          )}
          {onRefresh && (
            <button
              onClick={onRefresh}
              disabled={refreshing}
              className="text-xs bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-xl disabled:opacity-50 flex items-center gap-1"
            >
              {refreshing
                ? <><span className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin inline-block"/>Refreshing…</>
                : '↺ Refresh'}
            </button>
          )}
        </div>
      </div>
      {/* Fields grid */}
      <div className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {fields
            .filter(f => f.value && f.value !== '—' && f.value !== '')
            .map(f => (
              <div key={f.label}>
                <p className="text-[10px] uppercase tracking-[0.18em] text-gray-400 mb-1">{f.label}</p>
                <p className="text-sm font-medium text-gray-800 break-words">{f.value}</p>
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}

// ── GST Automation Progress Panel ────────────────────────────────────────────
function GstAutoPanel({ taskId, onComplete, onReset }) {
  const [stepMsg, setStepMsg] = useState('Automation running — this takes 15–30 seconds.');
  const [failed,  setFailed]  = useState(false);
  const pollRef = useRef(null);

  useEffect(() => {
    if (!taskId) return;
    const poll = async () => {
      try {
        const res = await A.autoStatus(taskId);
        const { status: s, logs, error } = res;
        if (Array.isArray(logs) && logs.length) {
          setStepMsg(logs[logs.length - 1]?.message || stepMsg);
        }
        if (s === 'completed') {
          clearInterval(pollRef.current);
          onComplete?.();
        } else if (s === 'failed') {
          clearInterval(pollRef.current);
          setFailed(true);
          toast.error(`GST automation failed: ${error || 'Unknown error'}`);
        }
      } catch (err) {
        console.error('[GstAutoPanel] poll error', err);
      }
    };
    poll();
    pollRef.current = setInterval(poll, 2500);
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [taskId]);

  if (!taskId) return null;

  return (
    <div className={`mt-4 rounded-xl p-4 space-y-2 border ${failed ? 'bg-red-50 border-red-200' : 'bg-blue-50 border-blue-200'}`}>
      <div className="flex items-center gap-2">
        {!failed && <span className="w-3 h-3 border-2 border-blue-500 border-t-transparent rounded-full animate-spin inline-block flex-shrink-0"/>}
        {failed   && <span className="text-red-500 text-sm">✗</span>}
        <p className={`text-sm font-semibold ${failed ? 'text-red-800' : 'text-blue-800'}`}>
          {failed ? 'Automation failed' : 'Fetching GST details via automation…'}
        </p>
      </div>
      <p className={`text-xs ${failed ? 'text-red-700' : 'text-blue-700'}`}>{stepMsg}</p>
      <button onClick={onReset} className="text-xs text-gray-500 underline hover:text-gray-700">Cancel</button>
    </div>
  );
}

export default function AutomationPage() {
  const [sp, setSp] = useSearchParams();
  const urlTab = sp.get('tab') || 'ekyc';

  // GST lookup state
  const [gstin,            setGstin]            = useState('');
  const [gstResult,        setGstResult]        = useState(null);
  const [gstLoading,       setGstLoading]       = useState(false);
  const [gstError,         setGstError]         = useState('');
  const [gstInfo,          setGstInfo]          = useState('');
  const [gstRecordAgeDays, setGstRecordAgeDays] = useState(null);
  const [gstAutoTaskId,    setGstAutoTaskId]    = useState(null);
  const [gstRefreshing,    setGstRefreshing]    = useState(false);
  const cleanGstin = gstin.trim().replace(/\\s/g, '').toUpperCase();

  function setTab(tab) {
    const next = new URLSearchParams(sp);
    next.set('tab', tab);
    setSp(next);
    if (tab === 'gst') {
      setGstResult(null);
      setGstError('');
      setGstInfo('');
      setGstRecordAgeDays(null);
      setGstAutoTaskId(null);
      setGstRefreshing(false);
    }
  }

  // ── Enhanced GST Flow ─────────────────────────────────────────────────────

  function resetGstState() {
    setGstResult(null);
    setGstError('');
    setGstInfo('');
    setGstRecordAgeDays(null);
    setGstAutoTaskId(null);
    setGstRefreshing(false);
  }

  async function fetchCentralGst(gstinVal, forceFresh = false) {
    setGstLoading(true);
    setGstError('');
    setGstInfo('Checking central database...');
    setGstResult(null);
    setGstRecordAgeDays(null);
    try {
      const res = await A.centralGst(gstinVal);
      if (res?.success && res.data) {
        const age = res.recordAgeDays ?? null;
        setGstRecordAgeDays(age);

        if (age !== null && age >= 90 && !forceFresh) {
          // Stale — show data but offer refresh
          setGstResult(res.data);
          setGstInfo(`Data in central database is ${age} days old. Click "Refresh" in the card header to fetch latest.`);
          setGstLoading(false);
          return;
        }

        if (age !== null && age >= 90 && forceFresh) {
          setGstInfo('Central record is older than 90 days — triggering automation to fetch latest data…');
          await triggerGstAutomation(gstinVal);
          return; // loading stays true; GstAutoPanel takes over
        }

        // Fresh data
        setGstResult(res.data || res);
        toast.success('✅ GST details loaded from central database');
        setGstLoading(false);
        return;
      }
      // Not found in central — trigger automation
      setGstInfo('No record found in central database. Triggering live portal automation…');
      await triggerGstAutomation(gstinVal);
    } catch (err) {
      // 404 or network error → try automation
      setGstInfo('Central DB lookup failed. Starting automation to fetch live data…');
      await triggerGstAutomation(gstinVal);
    }
  }

  async function triggerGstAutomation(gstinVal) {
    try {
      const res = await A.triggerAuto(gstinVal);
      const taskId = res?.taskId || res?.data?.taskId;
      if (!taskId) throw new Error('No taskId returned');
      setGstAutoTaskId(taskId);
      setGstLoading(false); // GstAutoPanel handles its own loading indicator
    } catch (err) {
      setGstError(err.response?.data?.message || 'Failed to start GST automation. Please try again.');
      toast.error('Automation trigger failed');
      setGstLoading(false);
    }
  }

  async function onGstAutoComplete() {
    // Automation finished → fetch fresh data from central
    setGstAutoTaskId(null);
    await fetchCentralGst(cleanGstin, false);
  }

  function cancelGstAuto() {
    setGstAutoTaskId(null);
    setGstInfo('');
    setGstLoading(false);
  }

  async function handleGstRefresh() {
    if (cleanGstin.length !== 15) return;
    setGstRefreshing(true);
    await fetchCentralGst(cleanGstin, true);
    setGstRefreshing(false);
  }

  function handleGstSubmit(e) {
    e.preventDefault();
    if (cleanGstin.length !== 15) { setGstError('Enter a valid 15-character GSTIN'); return; }
    if (gstAutoTaskId) cancelGstAuto();
    fetchCentralGst(cleanGstin, false);
  }

  // ── render ────────────────────────────────────────────────────────────────

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Automation</h1>
          <p className="text-sm text-gray-500 mt-0.5">Candidate-led identity verification guidance and GST company lookup</p>
        </div>
      </div>

      <div className="inline-flex rounded-full bg-gray-100 p-1 border border-gray-200">
        <button onClick={() => setTab('ekyc')}
          className={`px-3 py-2 text-xs font-semibold rounded-full ${urlTab==='ekyc' ? 'bg-white text-blue-700 shadow-sm' : 'text-gray-600 hover:text-gray-900'}`}>
          Aadhaar eKYC
        </button>
        <button onClick={() => setTab('gst')}
          className={`px-3 py-2 text-xs font-semibold rounded-full ${urlTab==='gst' ? 'bg-white text-blue-700 shadow-sm' : 'text-gray-600 hover:text-gray-900'}`}>
          GST Company Details
        </button>
      </div>

      <div className="flex flex-col md:flex-row gap-6 items-start">
        <div className="w-full md:w-full space-y-4">

          {/* ── GST TAB ── */}
          {urlTab === 'gst' && (
            <div className="space-y-4">
              <div>
                <p className="text-sm font-bold text-gray-800">Company Details by GST</p>
                <p className="text-xs text-gray-500 mt-0.5">
                  Reads from central DB first. If missing or stale (&gt;90 days), triggers live automation automatically.
                </p>
              </div>

              <form onSubmit={handleGstSubmit} className="space-y-4">
                <div>
                  <label className="text-xs font-semibold text-gray-600 uppercase tracking-[0.2em]">GSTIN</label>
                  <input
                    type="text"
                    autoFocus
                    value={gstin}
                    onChange={e => {
                      setGstin(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,15));
                      setGstError('');
                      if (gstResult) resetGstState();
                    }}
                    placeholder="22AAAAA0000A1Z5"
                    maxLength={15}
                    className="w-full border-2 border-gray-300 focus:border-blue-500 rounded-xl px-4 py-3 text-sm uppercase outline-none mt-1"
                  />
                  <p className="text-xs text-gray-400 mt-1">Enter the 15-character GSTIN to fetch company details.</p>
                  {gstError && <p className="text-xs text-red-600 mt-1">{gstError}</p>}
                  {gstInfo && !gstError && <p className="text-xs text-blue-600 mt-1">{gstInfo}</p>}
                </div>
                <button
                  type="submit"
                  disabled={gstLoading || cleanGstin.length !== 15 || gstAutoTaskId !== null}
                  className="w-full bg-indigo-600 hover:bg-indigo-700 text-white py-3 rounded-xl text-sm font-bold disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {gstLoading && (
                    <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin inline-block"/>
                  )}
                  {gstLoading ? 'Looking up…' : 'Lookup GST Company Details'}
                </button>
              </form>

              {/* Automation progress panel */}
              {gstAutoTaskId && (
                <GstAutoPanel
                  taskId={gstAutoTaskId}
                  onComplete={onGstAutoComplete}
                  onReset={cancelGstAuto}
                />
              )}

              {/* Result card */}
              {gstResult && !gstAutoTaskId && (
                <GstResultCard
                  data={gstResult}
                  ageDays={gstRecordAgeDays}
                  onRefresh={handleGstRefresh}
                  refreshing={gstRefreshing}
                />
              )}
            </div>
          )}

          {/* Candidate-led identity guidance; HRMS never collects Aadhaar, OTP or CAPTCHA. */}
          {urlTab !== 'gst' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 space-y-3">
                <p className="text-sm font-bold text-blue-900">Aadhaar verification is candidate-led</p>
                <p className="text-sm text-blue-800">HRMS does not ask HR to enter an Aadhaar number or handle UIDAI OTP/CAPTCHA. The candidate must use their own device and interact directly with UIDAI.</p>
                <a href="https://myaadhaar.uidai.gov.in/en_IN" target="_blank" rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-800">
                  Open official myAadhaar portal ↗
                </a>
              </div>
              <div className="rounded-xl border border-gray-200 bg-white p-4 space-y-2">
                <p className="text-sm font-semibold text-gray-800">Recruitment candidate options</p>
                <ol className="list-decimal pl-5 text-xs text-gray-600 space-y-1">
                  <li>Open the candidate profile in Recruitment and issue a secure candidate verification link.</li>
                  <li>The candidate chooses the UIDAI portal route, indicates they already have an Offline e-KYC ZIP, or requests an alternative identity method.</li>
                  <li>The candidate personally completes CAPTCHA/OTP on UIDAI. HR must never ask the candidate to send those values to HR.</li>
                </ol>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-2">
                <p className="text-sm font-semibold text-amber-900">Release boundary</p>
                <p className="text-xs text-amber-800">This release records the candidate's route preference and consent preference only. ZIP upload, share-phrase entry and Aadhaar verification are not enabled until employer eligibility, service-provider role and trusted UIDAI signature-verification configuration are approved.</p>
                <p className="text-xs text-amber-800">Aadhaar is optional. Recruitment and direct employee creation must continue with alternative identity documents; no Aadhaar status may be marked verified from a candidate preference alone.</p>
              </div>
            </div>
          )}

        </div>


      </div>



    </div>
  );
}

