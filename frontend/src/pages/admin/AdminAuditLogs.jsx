import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { adminApi } from '../../services/adminApi';
import '../admin/AdminLayout.css';

const ACTION_OPTIONS = [
  { value: '', label: 'All actions' },
  { value: 'tenant.updated', label: 'Tenant updated' },
  { value: 'tenant.suspended', label: 'Tenant suspended' },
  { value: 'tenant.activated', label: 'Tenant activated' },
  { value: 'tenant.soft_deleted', label: 'Tenant soft-deleted' },
  { value: 'tenant.modules.updated', label: 'Tenant modules updated' },
  { value: 'tenant.pricing.updated', label: 'Tenant pricing updated' },
  { value: 'platform.settings.updated', label: 'Platform settings updated' },
  { value: 'plan.created', label: 'Plan created' },
  { value: 'plan.updated', label: 'Plan updated' },
  { value: 'plan.deactivated', label: 'Plan deactivated' },
  { value: 'plan.pricing.updated', label: 'Module pricing updated' },
  { value: 'plan.discounts.updated', label: 'Plan discounts updated' },
  { value: 'plan.promo.saved', label: 'Promo code saved' },
  { value: 'plan.promo.deleted', label: 'Promo code deleted' },
  { value: 'company_document.reviewed', label: 'Company document reviewed' },
  { value: 'provisioning.retry', label: 'Provisioning retry' },
  { value: 'tenant.operational_company.mapped', label: 'Tenant operational company mapped' },
  { value: 'tenant.notifications.updated', label: 'Tenant notification settings updated' },
  { value: 'tenant.notifications.smtp_test_sent', label: 'Tenant SMTP test sent' },
  { value: 'platform.smtp_test_sent', label: 'Platform SMTP test sent' },
];

export default function AdminAuditLogs() {
  const [action, setAction] = useState('');
  const [targetType, setTargetType] = useState('');
  const [cursor, setCursor] = useState(null);
  const [history, setHistory] = useState([null]);

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ['platform-audit-logs', { action, targetType, cursor }],
    queryFn: () => adminApi.listPlatformAuditLogs({ action, targetType, cursor, limit: 50 }),
    staleTime: 15_000,
  });

  const payload = data?.data ?? data;
  const items = payload?.items || [];
  const hasMore = !!payload?.hasMore;
  const nextCursor = payload?.cursor || null;

  function resetFilters(update) {
    update();
    setCursor(null);
    setHistory([null]);
  }

  function goNext() {
    if (!hasMore || !nextCursor) return;
    setHistory((items) => [...items, cursor]);
    setCursor(nextCursor);
  }

  function goBack() {
    if (history.length <= 1) return;
    const previous = history[history.length - 2] ?? null;
    setHistory((items) => items.slice(0, -1));
    setCursor(previous);
  }

  return (
    <div>
      <div className="admin-toolbar">
        <select className="form-input" value={action} onChange={(e) => resetFilters(() => setAction(e.target.value))}>
          {ACTION_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        <select className="form-input" value={targetType} onChange={(e) => resetFilters(() => setTargetType(e.target.value))}>
          <option value="">All targets</option>
          <option value="tenant">Tenant</option>
          <option value="platform_settings">Platform settings</option>
          <option value="plan">Plan</option>
          <option value="module_pricing">Module pricing</option>
          <option value="discount_config">Discount configuration</option>
          <option value="promo_code">Promo code</option>
          <option value="company_document">Company document</option>
        </select>
        <span style={{ fontSize: 11, color: 'var(--admin-text-soft)' }}>Central audit events · newest first</span>
      </div>

      <div className="card">
        {isLoading ? (
          <div className="admin-empty-state">Loading audit events…</div>
        ) : error ? (
          <div className="admin-empty-state" style={{ color: 'var(--admin-danger)' }}>
            {error.response?.data?.message || 'Unable to load platform audit events.'}
            <button type="button" className="btn-sm" style={{ marginLeft: 10 }} onClick={() => refetch()}>Retry</button>
          </div>
        ) : (
          <div className="admin-table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Timestamp</th>
                  <th>Administrator</th>
                  <th>Action</th>
                  <th>Target</th>
                  <th>Reason</th>
                  <th>Changed fields</th>
                  <th>IP address</th>
                </tr>
              </thead>
              <tbody>
                {items.map((entry) => (
                  <tr key={entry.id} style={{ opacity: isFetching ? 0.65 : 1 }}>
                    <td style={{ whiteSpace: 'nowrap', fontSize: 11 }}>
                      {entry.created_at ? new Date(entry.created_at).toLocaleString('en-IN') : '—'}
                    </td>
                    <td>
                      <div style={{ fontWeight: 600, fontSize: 11 }}>{entry.actor_email}</div>
                      <div style={{ fontSize: 10, color: 'var(--admin-text-muted)', fontFamily: 'monospace' }}>{entry.actor_user_id}</div>
                    </td>
                    <td><span className="admin-pill admin-pill--accent">{entry.action}</span></td>
                    <td>
                      <div style={{ fontSize: 11 }}>{entry.target_type}</div>
                      <div style={{ fontSize: 10, color: 'var(--admin-text-muted)', fontFamily: 'monospace' }}>{entry.target_id || entry.metadata?.code || entry.metadata?.section || entry.metadata?.tenantId || '—'}</div>
                    </td>
                    <td style={{ maxWidth: 220, fontSize: 11, whiteSpace: 'normal' }}>{entry.reason || '—'}</td>
                    <td style={{ fontSize: 10, color: 'var(--admin-text-secondary)' }}>
                      {[...(entry.metadata?.changedFields || []), ...(entry.metadata?.changedModules || []).map((item) => `${item.name}: ${item.isActive ? 'on' : 'off'}`), ...(entry.metadata?.fromStatus ? [`${entry.metadata.fromStatus} → ${entry.metadata.toStatus}`] : []), ...(entry.metadata?.operationalCompanyId ? [`operational company: ${entry.metadata.operationalCompanyId}`] : []), ...(entry.metadata?.taxIdentityVerified ? ['tax identity verified'] : []), ...(entry.metadata?.emailSecretUpdated ? ['email secret updated'] : []), ...(entry.metadata?.smsSecretUpdated ? ['SMS secret updated'] : []), ...(entry.metadata?.whatsappSecretUpdated ? ['WhatsApp secret updated'] : []), ...(entry.metadata?.deliveryVerified ? ['SMTP delivery verified'] : [])].join(', ') || '—'}
                    </td>
                    <td style={{ fontSize: 10, fontFamily: 'monospace' }}>{entry.ip_address || '—'}</td>
                  </tr>
                ))}
                {items.length === 0 && (
                  <tr><td colSpan={7} className="admin-empty-state">No platform audit events found.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}
        <div className="admin-table-footer">
          <span>{items.length} events on this page{isFetching ? ' · Refreshing…' : ''}</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn-sm" onClick={goBack} disabled={history.length <= 1 || isFetching}>← Prev</button>
            <button type="button" className="btn-sm" onClick={goNext} disabled={!hasMore || isFetching}>Next →</button>
          </div>
        </div>
      </div>
    </div>
  );
}
