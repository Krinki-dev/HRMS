﻿import { useState, useEffect } from 'react';
import { useParams, Link, useLocation } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { adminApi } from '../../services/adminApi';
import BillingConfigTab from '../platform/BillingConfigTab';
import '../admin/AdminLayout.css';

const PLAN_COLOR = { free: 'var(--admin-text-soft)', starter: 'var(--admin-accent)', pro: '#8b5cf6', enterprise: 'var(--admin-warning)' };

const MODULE_LABELS = {
  employees:     'Employee management',
  attendance:    'Attendance & time',
  leave:         'Leave management',
  payroll:       'Payroll processing',
  compliance:    'Statutory compliance',
  recruitment:   'Recruitment',
  performance:   'Performance management',
  training:      'Training & development',
  assets:        'Assets management',
  expenses:      'Expense management',
  reports:       'Reports & analytics',
  automation:    'Browser automation (KYC/GST)',
  notifications: 'Notifications',
  settings:      'Settings',
  documents:     'Document management',
};

const MODULE_ALWAYS_ON = ['employees', 'settings', 'notifications'];

function Row({ label, value }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '0.5px solid rgba(0,0,0,0.05)', fontSize: 12 }}>
      <span style={{ color: 'var(--admin-text-soft)' }}>{label}</span>
      <span style={{ fontWeight: 500, textAlign: 'right', maxWidth: '60%', wordBreak: 'break-all' }}>{value || '—'}</span>
    </div>
  );
}

export default function AdminClientDetail() {
  const { id }  = useParams();
  const location = useLocation();
  const qc      = useQueryClient();
  const [tab, setTab] = useState(location.state?.initialTab || 'overview');
  const [migrationPreviewRequested, setMigrationPreviewRequested] = useState(false);
  const [identityLookupRequested, setIdentityLookupRequested] = useState(false);
  const [identityCompanyId, setIdentityCompanyId] = useState('');
  const [identityReason, setIdentityReason] = useState('');
  const [identityConfirmation, setIdentityConfirmation] = useState('');
  const [selectedCompanyId, setSelectedCompanyId] = useState('');
  const [retentionReason, setRetentionReason] = useState('');
  const [retentionReleaseReasons, setRetentionReleaseReasons] = useState({});


  const { data: tenantRes, isLoading, error: tenantError, refetch: refetchTenant } = useQuery({
    queryKey: ['admin-tenant', id],
    queryFn:  () => adminApi.getTenant(id),
    enabled:  !!id,
  });
  const t = tenantRes?.data ?? tenantRes;
  const canManuallyActivate = !!t && !t.isActive
    && ['cloud', 'external_cloud', 'local'].includes(t.dbMode)
    && ['shared', 'dedicated_schema', 'dedicated_database'].includes(t.storageTier)
    && t.storageStatus === 'ready' && t.isSetupComplete === true;

  const { data: modsRes } = useQuery({
    queryKey: ['admin-tenant-modules', id],
    queryFn:  () => adminApi.getModules(id),
    enabled:  !!id && tab === 'modules',
  });
  const modules = modsRes?.data?.modules || modsRes?.modules || [];

  const { data: migrationRes, isLoading: migrationLoading, error: migrationError, refetch: refetchMigration } = useQuery({
    queryKey: ['admin-tenant-migration-preview', id],
    queryFn: () => adminApi.getTenantMigrationPreview(id),
    enabled: !!id && tab === 'storage' && migrationPreviewRequested,
    retry: false,
  });
  const migration = migrationRes?.data?.data || migrationRes?.data || migrationRes;
  const { data: migrationHistoryRes, isLoading: migrationHistoryLoading, error: migrationHistoryError } = useQuery({
    queryKey: ['admin-tenant-migration-history', id],
    queryFn: () => adminApi.getTenantMigrationHistory(id),
    enabled: !!id && tab === 'storage',
    retry: false,
  });
  const migrationHistory = migrationHistoryRes?.data?.data || migrationHistoryRes?.data || migrationHistoryRes || [];

  const {
    data: retentionRes,
    isLoading: retentionLoading,
    error: retentionError,
  } = useQuery({
    queryKey: ['admin-backup-retention-holds', id],
    queryFn: () => adminApi.listBackupRetentionHolds(id),
    enabled: !!id && tab === 'retention',
    retry: false,
  });
  const retentionPayload = retentionRes?.data?.data || retentionRes?.data || retentionRes;
  const retentionHolds = Array.isArray(retentionPayload?.holds) ? retentionPayload.holds : [];

  const {
    data: identityCandidatesRes,
    isLoading: identityCandidatesLoading,
    error: identityCandidatesError,
  } = useQuery({
    queryKey: ['admin-tenant-operational-company-candidates', id],
    queryFn: () => adminApi.listOperationalCompanyCandidates(id),
    enabled: !!id && tab === 'identity' && identityLookupRequested && !t?.operationalCompanyId,
    retry: false,
  });
  const identityPayload = identityCandidatesRes?.data?.data || identityCandidatesRes?.data || identityCandidatesRes;
  const identityCandidates = identityPayload?.candidates || [];

  const { data: companiesRes, isLoading: companiesLoading, error: companiesError } = useQuery({
    queryKey: ['admin-tenant-operational-companies', id],
    queryFn: () => adminApi.listOperationalCompanies(id),
    enabled: !!id && tab === 'email',
    retry: false,
  });
  const companiesPayload = companiesRes?.data?.data || companiesRes?.data || companiesRes;
  const operationalCompanies = companiesPayload?.companies || [];

  useEffect(() => {
    if (selectedCompanyId) return;
    if (t?.operationalCompanyId && operationalCompanies.some((company) => company.id === t.operationalCompanyId)) {
      setSelectedCompanyId(t.operationalCompanyId);
    } else if (operationalCompanies.length === 1) {
      setSelectedCompanyId(operationalCompanies[0].id);
    }
  }, [t?.operationalCompanyId, operationalCompanies, selectedCompanyId]);

  const { data: notifRes } = useQuery({
    queryKey: ['admin-tenant-notif', id, selectedCompanyId],
    queryFn: () => adminApi.getNotifications(id, selectedCompanyId),
    enabled: !!id && tab === 'email' && !!selectedCompanyId,
    retry: false,
  });
  const notifCfg = notifRes?.data?.config || notifRes?.config || {};

  const suspendM = useMutation({
    mutationFn: () => adminApi.suspendTenant(id, ''),
    onSuccess:  () => { toast.success('Suspended'); qc.invalidateQueries({ queryKey: ['admin-tenant', id] }); qc.invalidateQueries({ queryKey: ['admin-tenants'] }); },
    onError:    (e) => toast.error(e.response?.data?.message || 'Failed'),
  });
  const activateM = useMutation({
    mutationFn: () => adminApi.activateTenant(id),
    onSuccess:  () => { toast.success('Activated'); qc.invalidateQueries({ queryKey: ['admin-tenant', id] }); qc.invalidateQueries({ queryKey: ['admin-tenants'] }); },
    onError:    (e) => toast.error(e.response?.data?.message || 'Failed'),
  });

  const placeRetentionHoldM = useMutation({
    mutationFn: () => adminApi.placeBackupRetentionHold(id, { reason: retentionReason.trim() }),
    onSuccess: async () => {
      toast.success('Backup retention hold placed');
      setRetentionReason('');
      await qc.invalidateQueries({ queryKey: ['admin-backup-retention-holds', id] });
      await qc.invalidateQueries({ queryKey: ['platform-audit-logs'] });
    },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not place retention hold'),
  });

  const releaseRetentionHoldM = useMutation({
    mutationFn: ({ holdId, reason }) => adminApi.releaseBackupRetentionHold(id, holdId, { reason }),
    onSuccess: async (_result, variables) => {
      toast.success('Backup retention hold released');
      setRetentionReleaseReasons((current) => ({ ...current, [variables.holdId]: '' }));
      await qc.invalidateQueries({ queryKey: ['admin-backup-retention-holds', id] });
      await qc.invalidateQueries({ queryKey: ['platform-audit-logs'] });
    },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not release retention hold'),
  });

  const identityMappingM = useMutation({
    mutationFn: (data) => adminApi.mapOperationalCompany(id, data),
    onSuccess: async () => {
      toast.success('Operational company identity mapped permanently');
      setIdentityCompanyId('');
      setIdentityReason('');
      setIdentityConfirmation('');
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['admin-tenant', id] }),
        qc.invalidateQueries({ queryKey: ['admin-tenant-operational-company-candidates', id] }),
        qc.invalidateQueries({ queryKey: ['platform-audit-logs'] }),
      ]);
    },
    onError: (e) => toast.error(e.response?.data?.message || 'Identity mapping was not completed'),
  });

  const modM = useMutation({
    mutationFn: (mods) => adminApi.updateModules(id, mods),
    onSuccess:  () => { toast.success('Modules saved'); qc.invalidateQueries({ queryKey: ['admin-tenant-modules', id] }); },
    onError:    (e) => toast.error(e.response?.data?.message || 'Failed'),
  });

  function toggleModule(name, currentVal) {
    if (MODULE_ALWAYS_ON.includes(name)) return;
    modM.mutate([{ name, isActive: !currentVal }]);
  }

  const [smtp, setSmtp] = useState({});
  const [smtpChanged, setSmtpChanged] = useState(false);
  useEffect(() => { setSelectedCompanyId(''); setSmtp({}); setSmtpChanged(false); }, [id]);
  const notifM = useMutation({
    mutationFn: (data) => adminApi.saveNotifications(id, data),
    onSuccess:  () => { toast.success('Email config saved'); setSmtpChanged(false); qc.invalidateQueries({ queryKey: ['admin-tenant-notif', id, selectedCompanyId] }); },
    onError:    (e) => toast.error(e.response?.data?.message || 'Failed'),
  });
  const testEmailM = useMutation({
    mutationFn: () => adminApi.testEmail(id, t?.adminEmail, selectedCompanyId),
    onSuccess:  (r) => { toast.success(`Test email sent to ${r?.data?.sentTo || r?.sentTo}`); qc.invalidateQueries({ queryKey: ['admin-tenant-notif', id, selectedCompanyId] }); },
    onError:    (e) => toast.error(e.response?.data?.message || 'SMTP test failed'),
  });

  function smtpField(key, defaultVal = '') {
    return smtp[key] !== undefined ? smtp[key] : (notifCfg[key] ?? defaultVal);
  }
  function setSmtpField(key, val) {
    setSmtp(s => ({ ...s, [key]: val }));
    setSmtpChanged(true);
  }
  function saveSmtp() {
    const merged = { ...notifCfg, ...smtp };
    notifM.mutate({
      companyId: selectedCompanyId,
      emailHost: merged.emailHost, emailPort: merged.emailPort,
      emailUser: merged.emailUser, emailPass: merged.emailPass || undefined,
      emailFrom: merged.emailFrom, emailSsl: merged.emailSsl,
    });
  }

  const TABS = [
    { key: 'overview', label: 'Overview' },
    { key: 'modules',  label: 'Modules'  },
    { key: 'billing',  label: 'Billing & Pricing' },
    { key: 'storage',  label: 'Storage migration' },
    { key: 'retention', label: 'Backup retention' },
    { key: 'identity', label: 'Company identity' },
    { key: 'email',    label: 'Email config' },
  ];

  if (isLoading) return <div style={{ padding: 40, textAlign: 'center', color: 'var(--admin-text-soft)', fontSize: 12 }}>Loading…</div>;
  if (!t) return (
    <div style={{ padding: 40, textAlign: 'center', color: 'var(--admin-danger)', fontSize: 12 }}>
      {tenantError ? (tenantError.response?.data?.message || 'Unable to load this company.') : 'Client not found.'}
      {tenantError && <button type="button" className="btn-sm" style={{ marginLeft: 10 }} onClick={() => refetchTenant()}>Retry</button>}
      {' '}<Link to="/admin/clients">← Back</Link>
    </div>
  );

  return (
    <div>

      {}
      <div style={{ marginBottom: 12 }}>
        <Link to="/admin/clients" style={{ fontSize: 11, color: 'var(--admin-text-soft)', textDecoration: 'none' }}>← All clients</Link>
      </div>

      {}
      <div className="card" style={{ padding: '14px 18px', marginBottom: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ width: 40, height: 40, borderRadius: 10, background: 'var(--admin-accent-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, fontWeight: 600, color: 'var(--admin-accent)' }}>
              {(t.name || '?')[0].toUpperCase()}
            </div>
            <div>
              <div style={{ fontSize: 15, fontWeight: 600 }}>{t.name}</div>
              <div style={{ fontSize: 11, color: 'var(--admin-text-soft)', fontFamily: 'monospace' }}>{t.subdomain}.syntern.in</div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>

            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <span style={{ background: `${PLAN_COLOR[t.plan] || 'var(--admin-text-soft)'}22`, color: PLAN_COLOR[t.plan] || 'var(--admin-text-soft)', fontSize: 11, fontWeight: 600, padding: '3px 9px', borderRadius: 4 }}>
                {(t.plan || 'free').toUpperCase()}
              </span>
              <span style={{ fontSize: 10, color: 'var(--admin-text-muted)' }}>
                Plan changes require the tenant billing workflow
              </span>
            </div>

            <span className={`badge ${t.isActive ? 'badge-active' : 'badge-suspended'}`}>
              {t.isActive ? 'Active' : 'Suspended'}
            </span>

            {t.isActive ? (
              <button className="btn-sm" style={{ color: 'var(--admin-danger)', borderColor: 'rgba(220,38,38,0.24)' }}
                onClick={() => { if (window.confirm('Suspend this account?')) suspendM.mutate(); }}
                disabled={suspendM.isPending}>
                {suspendM.isPending ? '…' : 'Suspend'}
              </button>
            ) : (
              <>
                <button className="btn-sm" style={{ color: 'var(--admin-success)', borderColor: 'rgba(22,163,74,0.24)' }}
                  onClick={() => activateM.mutate()}
                  disabled={activateM.isPending || !canManuallyActivate}
                  title={canManuallyActivate ? 'Reactivate this setup-complete tenant' : 'Manual activation is blocked until storage is classified and ready and setup is complete.'}>
                  {activateM.isPending ? '…' : canManuallyActivate ? 'Activate' : 'Activation blocked'}
                </button>
                {!canManuallyActivate && (
                  <span style={{ fontSize: 10, color: 'var(--admin-warning)' }}>
                    Use guarded provisioning or storage recovery; do not force activation
                  </span>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {}
      <div style={{ display: 'flex', gap: 2, marginBottom: 12, borderBottom: '0.5px solid rgba(0,0,0,0.08)', paddingBottom: 0 }}>
        {TABS.map(tb => (
          <button
            key={tb.key}
            onClick={() => setTab(tb.key)}
            style={{
              fontSize: 12, fontWeight: tab === tb.key ? 600 : 400,
              padding: '7px 14px', border: 'none', background: 'none', cursor: 'pointer',
              color: tab === tb.key ? 'var(--admin-accent)' : 'var(--admin-text-soft)',
              borderBottom: tab === tb.key ? '2px solid var(--admin-accent)' : '2px solid transparent',
              marginBottom: -1,
            }}
          >
            {tb.label}
          </button>
        ))}
      </div>

      {}
      {tab === 'overview' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div className="card" style={{ padding: '14px 16px' }}>
            <div className="card-title" style={{ marginBottom: 10 }}>Company details</div>
            <Row label="Legal name"   value={t.legalName} />
            <Row label="GSTIN"        value={t.gstin} />
            <Row label="PAN"          value={t.pan} />
            <Row label="State"        value={t.state} />
            <Row label="City"         value={t.city} />
            <Row label="Address"      value={t.address} />
            <Row label="Pincode"      value={t.pincode} />
            <Row label="GST status"   value={t.gstStatus} />
            <Row label="Constitution" value={t.constitution} />
            <Row label="DB mode"      value={t.dbMode} />
            <Row label="Setup done"   value={t.isSetupComplete ? 'Yes' : 'No'} />
          </div>
          <div className="card" style={{ padding: '14px 16px' }}>
            <div className="card-title" style={{ marginBottom: 10 }}>Admin contact</div>
            <Row label="Name"         value={t.adminName} />
            <Row label="Email"        value={t.adminEmail} />
            <Row label="Phone"        value={t.adminPhone} />
            <Row label="Subdomain"    value={`${t.subdomain}.syntern.in`} />
            {t.customDomain && <Row label="Custom domain" value={t.customDomain} />}
            <Row label="Plan"         value={t.plan} />
            <Row label="Plan expires" value={t.planExpiresAt ? new Date(t.planExpiresAt).toLocaleDateString('en-IN') : 'No expiry set'} />
            <Row label="Joined"       value={t.createdAt ? new Date(t.createdAt).toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' }) : '—'} />
            {t.suspendedAt && <Row label="Suspended at" value={new Date(t.suspendedAt).toLocaleDateString('en-IN')} />}
            {t.suspensionReason && <Row label="Suspension reason" value={t.suspensionReason} />}
          </div>
        </div>
      )}

      {}


      {tab === 'identity' && (
        <div className="card" style={{ padding: '16px 18px' }}>
          <div className="card-title">Operational company identity</div>
          <div className="card-sub" style={{ marginTop: 5, lineHeight: 1.6 }}>
            This links the Central tenant record to the exact <code>companies.id</code> in its operational PostgreSQL database.
            The mapping is immutable. It does not activate the tenant, alter storage, or change any tenant-side records.
          </div>
          <div style={{ marginTop: 12 }}>
            <Row label="Storage tier" value={t.storageTier} />
            <Row label="Storage status" value={t.storageStatus} />
            <Row label="Central GSTIN" value={t.gstin} />
            <Row label="Central PAN" value={t.pan} />
            <Row label="Operational company ID" value={t.operationalCompanyId || 'Not mapped'} />
          </div>
          {t.operationalCompanyId ? (
            <div style={{ marginTop: 14, padding: 12, borderRadius: 7, background: 'var(--admin-success-soft)', color: 'var(--admin-success)', fontSize: 12 }}>
              <strong>Identity mapping is assigned and immutable.</strong>
              <div style={{ marginTop: 4, fontFamily: 'monospace', wordBreak: 'break-all' }}>{t.operationalCompanyId}</div>
            </div>
          ) : (
            <>
              <div style={{ marginTop: 14, padding: 12, borderRadius: 7, background: 'var(--admin-warning-soft)', color: 'var(--admin-warning)', fontSize: 11, lineHeight: 1.6 }}>
                <strong>Manual verification required.</strong>
                The lookup is available only when storage is classified, ready, and has no active provisioning lease. GSTIN/PAN are used only as exact verification evidence; the system never auto-selects a company by name or tax ID.
              </div>
              {!identityLookupRequested && (
                <button type="button" className="btn-sm" style={{ marginTop: 12 }} onClick={() => setIdentityLookupRequested(true)}>
                  Inspect operational companies
                </button>
              )}
              {identityCandidatesLoading && <div className="admin-empty-state">Connecting to the tenant database and reading active companies…</div>}
              {identityCandidatesError && (
                <div style={{ marginTop: 12, padding: 10, borderRadius: 6, background: "var(--admin-danger-soft)", color: "var(--admin-danger)", fontSize: 11 }}>
                  {identityCandidatesError.response?.data?.message || 'Unable to inspect operational companies. No mapping was made.'}
                  <button type="button" className="btn-sm" style={{ marginLeft: 8 }} onClick={() => qc.invalidateQueries({ queryKey: ['admin-tenant-operational-company-candidates', id] })}>Retry lookup</button>
                </div>
              )}
              {!!identityCandidates.length && (
                <div style={{ marginTop: 14 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 8 }}>Active companies found in the tenant database</div>
                  <div className="admin-table-scroll">
                    <table className="data-table">
                      <thead><tr><th>Company</th><th>GSTIN</th><th>PAN</th><th>Verification</th><th>Action</th></tr></thead>
                      <tbody>
                        {identityCandidates.map((company) => (
                          <tr key={company.id}>
                            <td>
                              <div style={{ fontWeight: 600 }}>{company.legal_name || company.name}</div>
                              <div style={{ fontSize: 10, color: 'var(--admin-text-muted)' }}>{company.city || '—'}{company.state ? ', ' + company.state : ''}</div>
                              <div style={{ fontSize: 9, color: 'var(--admin-text-muted)', fontFamily: 'monospace' }}>{company.id}</div>
                            </td>
                            <td>{company.gstin || '—'}</td>
                            <td>{company.pan || '—'}</td>
                            <td>
                              {company.taxIdentityConflict ? (
                                <span style={{ padding: "3px 7px", borderRadius: 5, background: "var(--admin-danger-soft)", color: "var(--admin-danger)", fontSize: 10 }}>Tax ID conflict</span>
                              ) : company.evidence?.taxIdentityVerified ? (
                                <span style={{ padding: "3px 7px", borderRadius: 5, background: "var(--admin-success-soft)", color: "var(--admin-success)", fontSize: 10 }}>Exact tax ID match</span>
                              ) : (
                                <span style={{ padding: "3px 7px", borderRadius: 5, background: "var(--admin-warning-soft)", color: "var(--admin-warning)", fontSize: 10 }}>Manual evidence required</span>
                              )}
                            </td>
                            <td>
                              <button
                                type="button"
                                className="btn-sm"
                                disabled={company.taxIdentityConflict}
                                onClick={() => { setIdentityCompanyId(company.id); setIdentityReason(''); setIdentityConfirmation(''); identityMappingM.reset(); }}
                              >
                                {identityCompanyId === company.id ? 'Selected' : 'Select'}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {identityPayload?.truncated && <div className="card-sub" style={{ marginTop: 8 }}>Showing the first 100 active companies. If the correct record is not shown, mapping must wait for a paged lookup rather than guessing.</div>}
                </div>
              )}
              {identityCompanyId && (
                <form
                  className="card"
                  style={{ marginTop: 14, padding: 14 }}
                  onSubmit={(event) => {
                    event.preventDefault();
                    identityMappingM.mutate({
                      companyId: identityCompanyId,
                      reason: identityReason.trim(),
                      confirmation: identityConfirmation.trim(),
                    });
                  }}
                >
                  <div className="card-title">Confirm permanent mapping</div>
                  <div className="card-sub" style={{ marginTop: 5 }}>Selected company ID: <code>{identityCompanyId}</code></div>
                  <div className="form-group" style={{ marginTop: 12 }}>
                    <label className="form-label" htmlFor="identity-mapping-reason">Verification notes (20–500 characters)</label>
                    <textarea
                      id="identity-mapping-reason"
                      className="form-input"
                      rows={3}
                      minLength={20}
                      maxLength={500}
                      required
                      value={identityReason}
                      onChange={(event) => setIdentityReason(event.target.value)}
                      placeholder="Record the evidence checked, such as original registration records and company database details…"
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="identity-mapping-confirmation">Type MAP COMPANY to confirm this irreversible action</label>
                    <input
                      id="identity-mapping-confirmation"
                      className="form-input"
                      value={identityConfirmation}
                      onChange={(event) => setIdentityConfirmation(event.target.value)}
                      autoComplete="off"
                    />
                  </div>
                  {identityMappingM.isError && (
                    <div style={{ padding: 10, borderRadius: 6, background: "var(--admin-danger-soft)", color: "var(--admin-danger)", fontSize: 11 }}>
                      {identityMappingM.error?.response?.data?.message || 'Mapping was not completed. The existing mapping remains unchanged.'}
                    </div>
                  )}
                  <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                    <button
                      type="submit"
                      className="btn-sm"
                      disabled={identityReason.trim().length < 20 || identityReason.trim().length > 500 || identityConfirmation.trim() !== 'MAP COMPANY' || identityMappingM.isPending}
                    >
                      {identityMappingM.isPending ? 'Verifying and saving…' : 'Confirm permanent mapping'}
                    </button>
                    <button type="button" className="btn-sm" onClick={() => { setIdentityCompanyId(''); setIdentityReason(''); setIdentityConfirmation(''); }}>
                      Cancel
                    </button>
                  </div>
                </form>
              )}
            </>
          )}
        </div>
      )}

      {tab === 'storage' && (
        <div className="card" style={{ padding: '16px 18px' }}>
          <div className="card-title">Paid tenant storage migration</div>
          <div className="card-sub" style={{ marginTop: 5, lineHeight: 1.6 }}>
            Read-only preflight for moving a managed-cloud tenant from the shared public schema to its UUID-derived dedicated schema.
            This check does not create schemas, copy tenant records, change the plan, or activate paid access. It saves an audit snapshot in Central DB.
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 14 }}>
            <button className="btn-sm" onClick={async () => { setMigrationPreviewRequested(true); await refetchMigration(); await qc.invalidateQueries({ queryKey: ['admin-tenant-migration-history', id] }); }} disabled={migrationLoading}>
              {migrationLoading ? 'Inspecting database…' : 'Run migration inventory'}
            </button>
            <span style={{ fontSize: 11, color: 'var(--admin-text-soft)' }}>Tenant data untouched · audit snapshot saved</span>
          </div>
          {migrationError && (
            <div style={{ marginTop: 12, color: 'var(--admin-danger)', fontSize: 12 }}>
              {migrationError.response?.data?.message || migrationError.message || 'Migration inventory failed.'}
            </div>
          )}
          {migration?.summary && (
            <div style={{ marginTop: 16 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(125px, 1fr))', gap: 8 }}>
                {[
                  ['Tables', migration.summary.totalTables],
                  ['Directly scoped', migration.summary.directlyScoped],
                  ['Dependent', migration.summary.dependentTables],
                  ['Unclassified', migration.summary.unclassifiedTables],
                  ['Ambiguous paths', migration.summary.ambiguousTables || 0],
                  ['Cross-schema FKs', migration.summary.crossSchemaForeignKeyCount || 0],
                  ['Cross-tenant refs', migration.summary.crossTenantReferenceCount || 0],
                  ['FK relationships', migration.foreignKeyCount],
                  ['Destination schema', migration.summary.destinationSchemaExists ? 'Already exists' : 'Not created'],
                ].map(([label, value]) => (
                  <div key={label} style={{ padding: '10px 12px', borderRadius: 7, background: 'var(--admin-surface-muted)' }}>
                    <div style={{ fontSize: 10, color: 'var(--admin-text-soft)' }}>{label}</div>
                    <div style={{ fontSize: 15, fontWeight: 600, marginTop: 3 }}>{value}</div>
                  </div>
                ))}
              </div>
              {!!migration.blockers?.length && (
                <div style={{ marginTop: 12, padding: 12, borderRadius: 7, background: 'var(--admin-warning-soft)', color: 'var(--admin-warning)', fontSize: 11 }}>
                  <strong>Review required before any migration</strong>
                  {migration.blockers.map((item) => <div key={item} style={{ marginTop: 5 }}>• {item}</div>)}
                </div>
              )}
              <div style={{ marginTop: 14, fontSize: 11, fontWeight: 600 }}>Table ownership inventory</div>
              <div style={{ overflowX: 'auto', marginTop: 7 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
                  <thead><tr style={{ textAlign: 'left', color: 'var(--admin-text-soft)' }}>
                    <th style={{ padding: 7 }}>Table</th><th style={{ padding: 7 }}>Scope</th><th style={{ padding: 7 }}>Ownership path</th><th style={{ padding: 7, textAlign: 'right' }}>Tenant rows</th><th style={{ padding: 7, textAlign: 'right' }}>Unowned</th><th style={{ padding: 7, textAlign: 'right' }}>Orphans</th><th style={{ padding: 7, textAlign: 'right' }}>Nullable refs</th>
                  </tr></thead>
                  <tbody>
                    {(migration.tables || []).map((row) => (
                      <tr key={row.name} style={{ borderTop: '1px solid var(--admin-border)' }}>
                        <td style={{ padding: 7, fontFamily: 'monospace' }}>{row.name}</td>
                        <td style={{ padding: 7 }}>{row.scope}</td>
                        <td style={{ padding: 7 }}>{row.ownershipPath?.join(' → ') || '—'}</td>
                        <td style={{ padding: 7, textAlign: 'right' }}>{row.sourceRows ?? 'Pending relation analysis'}</td>
                        <td style={{ padding: 7, textAlign: 'right' }}>{row.unownedRows ?? '—'}</td>
                        <td style={{ padding: 7, textAlign: 'right' }}>{row.orphanRows ?? '—'}</td>
                        <td style={{ padding: 7, textAlign: 'right' }}>{row.nullableReferenceRows ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!!migration.foreignKeys?.length && (
                <div style={{ marginTop: 16 }}>
                  <div style={{ fontSize: 11, fontWeight: 600 }}>Foreign-key column mappings</div>
                  <div style={{ overflowX: 'auto', marginTop: 7 }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 10 }}>
                      <thead><tr style={{ textAlign: 'left', color: 'var(--admin-text-soft)' }}>
                        <th style={{ padding: 7 }}>Constraint</th><th style={{ padding: 7 }}>Child → parent</th><th style={{ padding: 7 }}>Column mapping</th><th style={{ padding: 7 }}>Validation</th>
                      </tr></thead>
                      <tbody>
                        {migration.foreignKeys.map((fk, index) => (
                          <tr key={fk.constraint || index} style={{ borderTop: '1px solid var(--admin-border)' }}>
                            <td style={{ padding: 7, fontFamily: 'monospace' }}>{fk.constraint || '—'}</td>
                            <td style={{ padding: 7 }}>{fk.schema}.{fk.table} → {fk.referencesSchema}.{fk.referencesTable}</td>
                            <td style={{ padding: 7, fontFamily: 'monospace' }}>
                              {(fk.childColumns || []).map((column, columnIndex) => `${column} → ${fk.parentColumns?.[columnIndex] || '?'}`).join(', ')}
                            </td>
                            <td style={{ padding: 7, color: fk.validated ? 'var(--admin-success)' : 'var(--admin-danger)' }}>
                              {fk.validated ? 'Validated' : 'NOT VALID'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
              {!!migration.crossTenantReferences?.length && (
                <div style={{ marginTop: 12, padding: 10, borderRadius: 7, background: 'var(--admin-danger-soft)', color: 'var(--admin-danger)', fontSize: 10 }}>
                  <strong>Cross-tenant references detected</strong>
                  {migration.crossTenantReferences.map((item) => (
                    <div key={item.constraint} style={{ marginTop: 4 }}>
                      {item.table} → {item.referencesTable}: {item.rows} row(s) · {item.constraint}
                    </div>
                  ))}
                </div>
              )}
              <div style={{ marginTop: 12, color: 'var(--admin-text-soft)', fontSize: 10 }}>Audit job: {migration.jobId || 'not recorded'} · Status: {migration.jobStatus || 'unknown'}</div>
              <div style={{ marginTop: 12, color: 'var(--admin-text-soft)', fontSize: 10 }}>
                Inventory generated {migration.generatedAt ? new Date(migration.generatedAt).toLocaleString('en-IN') : '—'}. Copy execution remains disabled until every table has a verified ownership rule, dependency order, destination validation, and recovery plan.
              </div>
            </div>
          )}

          <div style={{ marginTop: 18, borderTop: '1px solid var(--admin-border)', paddingTop: 14 }}>
            <div className="card-title" style={{ fontSize: 12 }}>Migration audit history</div>
            {migrationHistoryLoading && <div className="card-sub" style={{ marginTop: 8 }}>Loading audit records…</div>}
            {migrationHistoryError && <div style={{ marginTop: 8, color: 'var(--admin-danger)', fontSize: 11 }}>Unable to load migration audit history.</div>}
            {!migrationHistoryLoading && !migrationHistoryError && !migrationHistory.length && (
              <div className="card-sub" style={{ marginTop: 8 }}>No migration inventory has been recorded for this tenant.</div>
            )}
            {!!migrationHistory.length && (
              <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
                {migrationHistory.map((job) => (
                  <div key={job.id} style={{ padding: '10px 12px', border: '1px solid var(--admin-border)', borderRadius: 7 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 11 }}>{String(job.status || 'unknown').replaceAll('_', ' ')}</strong>
                      <span style={{ fontSize: 10, color: 'var(--admin-text-soft)' }}>{job.created_at ? new Date(job.created_at).toLocaleString('en-IN') : '—'}</span>
                    </div>
                    <div style={{ marginTop: 5, fontSize: 10, color: 'var(--admin-text-soft)' }}>
                      {job.source_schema} → {job.destination_schema} · {job.source_storage_tier} → {job.target_storage_tier}
                    </div>
                    {!!job.blockers?.length && (
                      <div style={{ marginTop: 6, color: 'var(--admin-warning)', fontSize: 10 }}>
                        {job.blockers.length} safety blocker(s) recorded
                      </div>
                    )}
                    {job.requested_by_email && <div style={{ marginTop: 4, fontSize: 10, color: 'var(--admin-text-soft)' }}>Requested by {job.requested_by_email}</div>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'retention' && (
        <div className="card" style={{ padding: '16px 18px' }}>
          <div className="card-title">Backup retention legal holds</div>
          <div className="card-sub" style={{ marginTop: 5, lineHeight: 1.6 }}>
            A legal hold prevents eligible backup recovery points from being removed under normal retention cleanup.
            Every placement and release requires a reason and is recorded in the Platform Admin audit log.
          </div>

          <form
            onSubmit={(event) => { event.preventDefault(); if (window.confirm('Place a tenant-wide backup retention hold?')) placeRetentionHoldM.mutate(); }}
            style={{ marginTop: 16, padding: 12, border: '1px solid var(--admin-border)', borderRadius: 8 }}
          >
            <label className="form-label" htmlFor="backup-retention-hold-reason">Reason for placing a hold</label>
            <textarea
              id="backup-retention-hold-reason"
              className="form-input"
              rows={3}
              maxLength={1000}
              value={retentionReason}
              onChange={(event) => setRetentionReason(event.target.value)}
              placeholder="Enter the legal, regulatory or authorized preservation reason (10–1000 characters)."
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginTop: 8 }}>
              <span className="card-sub">{retentionReason.trim().length}/1000 characters</span>
              <button
                type="submit"
                className="btn-sm"
                disabled={retentionReason.trim().length < 10 || retentionReason.trim().length > 1000 || placeRetentionHoldM.isPending}
              >
                {placeRetentionHoldM.isPending ? 'Saving…' : 'Place legal hold'}
              </button>
            </div>
          </form>

          <div style={{ marginTop: 18, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <div className="card-title" style={{ fontSize: 12 }}>Hold history</div>
            <button type="button" className="btn-sm" onClick={() => qc.invalidateQueries({ queryKey: ['admin-backup-retention-holds', id] })} disabled={retentionLoading}>
              Refresh
            </button>
          </div>
          {retentionLoading && <div className="card-sub" style={{ marginTop: 8 }}>Loading retention holds…</div>}
          {retentionError && (
            <div style={{ marginTop: 8, color: 'var(--admin-danger)', fontSize: 11 }}>
              {retentionError.response?.data?.message || 'Unable to load backup retention holds.'}
            </div>
          )}
          {!retentionLoading && !retentionError && retentionHolds.length === 0 && (
            <div className="card-sub" style={{ marginTop: 8 }}>No backup retention holds are recorded for this tenant.</div>
          )}
          {!!retentionHolds.length && (
            <div style={{ display: 'grid', gap: 10, marginTop: 10 }}>
              {retentionHolds.map((hold) => {
                const active = !hold.released_at;
                const releaseReason = retentionReleaseReasons[hold.id] || '';
                return (
                  <div key={hold.id} style={{ padding: 12, border: '1px solid var(--admin-border)', borderRadius: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 11 }}>{active ? 'Active legal hold' : 'Released legal hold'}</strong>
                      <span className={active ? 'badge badge-suspended' : 'badge badge-active'}>{active ? 'Active' : 'Released'}</span>
                    </div>
                    <div style={{ marginTop: 8, fontSize: 12, whiteSpace: 'pre-wrap' }}>{hold.reason}</div>
                    <div className="card-sub" style={{ marginTop: 7 }}>
                      Placed by {hold.placed_by || '—'} · {hold.placed_at ? new Date(hold.placed_at).toLocaleString('en-IN') : '—'}
                    </div>
                    {!active && (
                      <div className="card-sub" style={{ marginTop: 4 }}>
                        Released by {hold.released_by || '—'} · {hold.released_at ? new Date(hold.released_at).toLocaleString('en-IN') : '—'}
                        {hold.release_reason ? ` · ${hold.release_reason}` : ''}
                      </div>
                    )}
                    {active && (
                      <form
                        onSubmit={(event) => {
                          event.preventDefault();
                          if (window.confirm('Release this backup retention hold?')) {
                            releaseRetentionHoldM.mutate({ holdId: hold.id, reason: releaseReason.trim() });
                          }
                        }}
                        style={{ marginTop: 10 }}
                      >
                        <label className="form-label" htmlFor={`backup-retention-release-${hold.id}`}>Release reason</label>
                        <textarea
                          id={`backup-retention-release-${hold.id}`}
                          className="form-input"
                          rows={2}
                          maxLength={1000}
                          value={releaseReason}
                          onChange={(event) => setRetentionReleaseReasons((current) => ({ ...current, [hold.id]: event.target.value }))}
                          placeholder="Enter the reason for releasing this hold (10–1000 characters)."
                        />
                        <button
                          type="submit"
                          className="btn-sm"
                          style={{ marginTop: 8 }}
                          disabled={releaseReason.trim().length < 10 || releaseReason.trim().length > 1000 || releaseRetentionHoldM.isPending}
                        >
                          {releaseRetentionHoldM.isPending ? 'Saving…' : 'Release hold'}
                        </button>
                      </form>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'billing' && (
        <BillingConfigTab tenantId={id} />
      )}

      {}
      {tab === 'modules' && (
        <div className="card" style={{ padding: '14px 16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <div>
              <div className="card-title">Module access</div>
              <div className="card-sub">Toggle which modules this company can access</div>
            </div>
            {modM.isPending && <span style={{ fontSize: 11, color: 'var(--admin-text-soft)' }}>Saving…</span>}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            {modules.map(m => {
              const locked  = MODULE_ALWAYS_ON.includes(m.name);
              const checked = m.isActive;
              return (
                <div
                  key={m.name}
                  onClick={() => !locked && toggleModule(m.name, checked)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 10,
                    padding: '9px 12px', borderRadius: 6,
                    border: `0.5px solid ${checked ? 'rgba(22,163,74,0.3)' : 'rgba(0,0,0,0.09)'}`,
                    background: checked ? 'rgba(22,163,74,0.04)' : 'transparent',
                    cursor: locked ? 'default' : 'pointer',
                    transition: 'all 0.12s',
                  }}
                >
                  <div style={{
                    width: 16, height: 16, borderRadius: 4, flexShrink: 0,
                    background: checked ? 'var(--admin-success)' : 'var(--admin-surface-muted)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: 10, color: '#fff', fontWeight: 700,
                  }}>
                    {checked ? '✓' : ''}
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 12, fontWeight: checked ? 500 : 400 }}>{MODULE_LABELS[m.name] || m.name}</div>
                    {locked && <div style={{ fontSize: 10, color: 'var(--admin-text-soft)' }}>Always enabled</div>}
                    {!locked && m.isActive && m.enabledAt && (
                      <div style={{ fontSize: 10, color: 'var(--admin-text-soft)' }}>
                        Enabled {new Date(m.enabledAt).toLocaleDateString('en-IN', { day:'2-digit', month:'short' })}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            {modules.length === 0 && (
              <div style={{ gridColumn: '1/-1', textAlign: 'center', padding: 24, color: 'var(--admin-text-soft)', fontSize: 12 }}>
                Loading modules…
              </div>
            )}
          </div>
        </div>
      )}

      {}
      {tab === 'email' && (
        <div className="card" style={{ padding: '14px 18px', maxWidth: 560 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <div>
              <div className="card-title">Email / SMTP configuration</div>
              <div className="card-sub">Credentials used to send emails from this tenant&apos;s domain</div>
            </div>
            {notifCfg.emailVerified && (
              <span className="badge badge-active" style={{ fontSize: 10 }}>✓ Verified</span>
            )}
          </div>

          <div className="form-group" style={{ marginBottom: 14 }}>
            <label className="form-label">Operational company *</label>
            <select
              className="form-input"
              value={selectedCompanyId}
              disabled={companiesLoading || !!companiesError}
              onChange={(event) => { setSelectedCompanyId(event.target.value); setSmtp({}); setSmtpChanged(false); }}
            >
              <option value="">Select the company whose SMTP settings you are editing</option>
              {operationalCompanies.map((company) => (
                <option key={company.id} value={company.id}>
                  {company.name}{company.legalName && company.legalName !== company.name ? ` — ${company.legalName}` : ''}{company.isActive ? '' : ' (Inactive)'}
                </option>
              ))}
            </select>
            {companiesError && <div className="card-sub" style={{ color: 'var(--admin-danger)', marginTop: 5 }}>Unable to load operational companies.</div>}
            {!companiesLoading && !companiesError && operationalCompanies.length === 0 && (
              <div className="card-sub" style={{ color: 'var(--admin-warning)', marginTop: 5 }}>No operational company is available for SMTP configuration.</div>
            )}
          </div>

          {selectedCompanyId ? (
          <>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div className="form-group" style={{ gridColumn: '1/-1' }}>
              <label className="form-label">SMTP host *</label>
              <input className="form-input" placeholder="smtp.gmail.com" value={smtpField('emailHost')} onChange={e => setSmtpField('emailHost', e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">Port</label>
              <input className="form-input" type="number" placeholder="587" value={smtpField('emailPort', 587)} onChange={e => setSmtpField('emailPort', e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">SSL / TLS</label>
              <select className="form-input" value={smtpField('emailSsl', false) ? 'true' : 'false'} onChange={e => setSmtpField('emailSsl', e.target.value === 'true')}>
                <option value="false">STARTTLS (port 587)</option>
                <option value="true">SSL (port 465)</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">SMTP username *</label>
              <input className="form-input" placeholder="user@company.com" value={smtpField('emailUser')} onChange={e => setSmtpField('emailUser', e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">SMTP password {notifCfg.hasEmailPass ? '(leave blank to keep existing)' : ''}</label>
              <input className="form-input" type="password" placeholder={notifCfg.hasEmailPass ? '••••••••' : 'Enter password'} onChange={e => setSmtpField('emailPass', e.target.value)} />
            </div>
            <div className="form-group" style={{ gridColumn: '1/-1' }}>
              <label className="form-label">From address</label>
              <input className="form-input" placeholder="HR Team <hr@company.com>" value={smtpField('emailFrom')} onChange={e => setSmtpField('emailFrom', e.target.value)} />
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
            <button
              className="btn-sm"
              style={{ padding: '7px 16px', background: smtpChanged ? 'var(--admin-success)' : undefined, color: smtpChanged ? '#fff' : undefined, borderColor: smtpChanged ? 'var(--admin-success)' : undefined }}
              onClick={saveSmtp}
              disabled={notifM.isPending}
            >
              {notifM.isPending ? 'Saving…' : smtpChanged ? 'Save changes' : 'Save'}
            </button>
            <button
              className="btn-sm"
              onClick={() => testEmailM.mutate()}
              disabled={testEmailM.isPending || (!notifCfg.emailHost && !smtp.emailHost)}
            >
              {testEmailM.isPending ? 'Sending test…' : `Send test email → ${t?.adminEmail}`}
            </button>
          </div>

          {notifCfg.emailVerified && (
            <div style={{ marginTop: 12, padding: '8px 12px', background: 'var(--admin-success-soft)', borderRadius: 6, fontSize: 11, color: 'var(--admin-success)' }}>
              ✓ SMTP verified — emails are working
            </div>
          )}
          {notifCfg.emailHost && !notifCfg.emailVerified && (
            <div style={{ marginTop: 12, padding: '8px 12px', background: 'var(--admin-warning-soft)', borderRadius: 6, fontSize: 11, color: 'var(--admin-warning)' }}>
              ⚠ SMTP saved but not yet verified. Click &quot;Send test email&quot; to verify.
            </div>
          )}
          </>
          ) : (
            <div className="card-sub" style={{ padding: '14px 0' }}>
              Select an operational company above before viewing, saving, or testing its SMTP configuration.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
