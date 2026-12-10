import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminApi } from '../../services/adminApi';
import '../admin/AdminLayout.css';

function formatDate(value) {
  return value ? new Date(value).toLocaleString('en-IN') : '—';
}

export default function AdminProvisioningQueue() {
  const [status, setStatus] = useState('all');
  const [cursor, setCursor] = useState(null);
  const [history, setHistory] = useState([null]);
  const [selectedId, setSelectedId] = useState(null);
  const [reason, setReason] = useState('');
  const queryClient = useQueryClient();

  const retryMutation = useMutation({
    mutationFn: ({ id, recoveryReason }) => adminApi.retryProvisioning(id, recoveryReason),
    onSuccess: async () => {
      setSelectedId(null);
      setReason('');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['platform-provisioning-queue'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-stats'] }),
      ]);
    },
  });

  function submitRecovery(event, tenantId) {
    event.preventDefault();
    if (reason.trim().length < 10 || reason.trim().length > 500) return;
    retryMutation.mutate({ id: tenantId, recoveryReason: reason.trim() });
  }

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ['platform-provisioning-queue', { status, cursor }],
    queryFn: () => adminApi.listProvisioningQueue({ status, cursor, limit: 50 }),
    staleTime: 15_000,
  });

  const payload = data?.data ?? data;
  const items = payload?.items || [];
  const hasMore = !!payload?.hasMore;
  const nextCursor = payload?.cursor || null;

  function changeStatus(nextStatus) {
    setStatus(nextStatus);
    setCursor(null);
    setHistory([null]);
  }

  function goNext() {
    if (!hasMore || !nextCursor) return;
    setHistory((pages) => [...pages, cursor]);
    setCursor(nextCursor);
  }

  function goBack() {
    if (history.length <= 1) return;
    setCursor(history[history.length - 2] ?? null);
    setHistory((pages) => pages.slice(0, -1));
  }

  return (
    <div>
      <div className="card-header" style={{ marginBottom: 12 }}>
        <div>
          <div className="card-title">Provisioning Recovery Queue</div>
          <div className="card-sub">Failed and expired tenant setup attempts that need controlled recovery review.</div>
        </div>
      </div>

      <div className="admin-toolbar">
        <select className="form-input" value={status} onChange={(event) => changeStatus(event.target.value)}>
          <option value="all">All recovery cases</option>
          <option value="failed">Failed provisioning</option>
          <option value="expired">Expired provisioning lease</option>
        </select>
        <span style={{ fontSize: 11, color: 'var(--admin-text-soft)' }}>Manual recovery · newest updates first</span>
      </div>

      <div className="card" style={{ padding: 14, marginBottom: 16 }}>
        <strong>Guarded manual recovery is available.</strong>
        <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--admin-text-secondary)' }}>
          Recovery only reactivates a tenant when its existing company, administrator, role and Central identity records match. It never creates users or resets passwords. Incomplete bootstrap records remain inactive for secure support recovery.
        </p>
      </div>

      <div className="card">
        {isLoading ? (
          <div className="admin-empty-state">Loading provisioning cases…</div>
        ) : error ? (
          <div className="admin-empty-state" style={{ color: 'var(--admin-danger)' }}>
            {error.response?.data?.message || 'Unable to load provisioning recovery cases.'}
            <button type="button" className="btn-sm" style={{ marginLeft: 10 }} onClick={() => refetch()}>Retry</button>
          </div>
        ) : (
          <div className="admin-table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Company</th>
                  <th>Subdomain</th>
                  <th>Admin email</th>
                  <th>Recovery state</th>
                  <th>Attempts</th>
                  <th>Error code</th>
                  <th>Lease expiry</th>
                  <th>Last updated</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id} style={{ opacity: isFetching ? 0.65 : 1 }}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{item.name}</div>
                      <div style={{ fontSize: 10, color: 'var(--admin-text-muted)', fontFamily: 'monospace' }}>{item.id}</div>
                    </td>
                    <td>{item.subdomain}</td>
                    <td>{item.admin_email || '—'}</td>
                    <td><span className="admin-pill admin-pill--accent">{item.recovery_state === 'failed' ? 'Failed' : 'Lease expired'}</span></td>
                    <td>{item.provisioning_attempts}</td>
                    <td>{item.storage_error_code || '—'}</td>
                    <td>{formatDate(item.storage_lease_expires_at)}</td>
                    <td>{formatDate(item.updated_at)}</td>
                    <td>
                      <button
                        type="button"
                        className="btn-sm"
                        disabled={item.provisioning_attempts >= 5 || retryMutation.isPending || item.is_retryable === false}
                        onClick={() => {
                          setSelectedId(selectedId === item.id ? null : item.id);
                          setReason('');
                          retryMutation.reset();
                        }}
                      >
                        {selectedId === item.id ? 'Close' : 'Review'}
                      </button>
                    </td>
                  </tr>
                ))}
                {items.length === 0 && (
                  <tr><td colSpan={9} className="admin-empty-state">No failed or expired provisioning cases found.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}
        <div className="admin-table-footer">
          <span>{items.length} cases on this page{isFetching ? ' · Refreshing…' : ''}</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn-sm" onClick={goBack} disabled={history.length <= 1 || isFetching}>← Prev</button>
            <button type="button" className="btn-sm" onClick={goNext} disabled={!hasMore || isFetching}>Next →</button>
          </div>
        </div>
      </div>

      {selectedId && (
        <form
          className="card admin-panel-body"
          onSubmit={(event) => submitRecovery(event, selectedId)}
          style={{ marginTop: 12 }}
        >
          <div className="card-title">Confirm tenant recovery</div>
          <p className="card-sub" style={{ marginBottom: 10 }}>
            The server will verify the existing company, active administrator, role and Central identity before activating this tenant. No account or password will be created.
          </p>
          <label className="form-label" htmlFor="provisioning-recovery-reason">Recovery reason (10–500 characters)</label>
          <textarea
            id="provisioning-recovery-reason"
            className="form-input"
            rows={3}
            minLength={10}
            maxLength={500}
            required
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Explain why this tenant is being reviewed for recovery…"
          />
          {retryMutation.isError && (
            <div className="admin-alert admin-alert--danger">
              {retryMutation.error?.response?.data?.message || 'Recovery was not completed. The tenant remains inactive.'}
              {retryMutation.error?.response?.data?.code && (
                <span> Code: {retryMutation.error.response.data.code}</span>
              )}
            </div>
          )}
          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <button type="submit" className="btn-sm" disabled={reason.trim().length < 10 || retryMutation.isPending}>
              {retryMutation.isPending ? 'Checking…' : 'Run safe recovery'}
            </button>
            <button type="button" className="btn-sm" onClick={() => { setSelectedId(null); setReason(''); }}>
              Cancel
            </button>
          </div>
        </form>
      )}

    </div>
  );
}
