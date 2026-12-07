import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminApi } from '../../services/adminApi';
import '../admin/AdminLayout.css';

export default function ProvisioningRecoveryPanel() {
  const [selectedId, setSelectedId] = useState(null);
  const [reason, setReason] = useState('');
  const queryClient = useQueryClient();

  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-provisioning-queue'],
    queryFn: () => adminApi.listProvisioningQueue({ limit: 50 }),
    refetchInterval: 30_000,
  });

  const queue = data?.data ?? data ?? {};
  const items = queue.items || [];

  const retryMutation = useMutation({
    mutationFn: ({ id, recoveryReason }) => adminApi.retryProvisioning(id, recoveryReason),
    onSuccess: async () => {
      setSelectedId(null);
      setReason('');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-provisioning-queue'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-stats'] }),
      ]);
    },
  });

  function submitRecovery(event, tenantId) {
    event.preventDefault();
    if (reason.trim().length < 10 || reason.trim().length > 500) return;
    retryMutation.mutate({ id: tenantId, recoveryReason: reason.trim() });
  }

  return (
    <section className="card" style={{ marginTop: 14 }}>
      <div className="card-header">
        <div>
          <div className="card-title">Tenant provisioning recovery</div>
          <div className="card-sub">Inactive tenants with failed or expired provisioning leases</div>
        </div>
        <span className="admin-pill admin-pill--accent">{items.length} pending</span>
      </div>

      {isLoading && <div className="admin-empty-state">Loading recovery queue…</div>}
      {error && <div className="admin-alert admin-alert--danger">Unable to load provisioning queue: {error.message}</div>}
      {!isLoading && !error && items.length === 0 && (
        <div className="admin-empty-state">No failed or expired tenant provisioning jobs.</div>
      )}

      {items.length > 0 && (
        <div className="admin-panel-body admin-table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Company</th>
                <th>Admin email</th>
                <th>Recovery state</th>
                <th>Attempts</th>
                <th>Last error</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{item.name}</div>
                    <div style={{ fontSize: 10, color: 'var(--admin-text-soft)' }}>{item.subdomain}</div>
                  </td>
                  <td>{item.admin_email}</td>
                  <td><span className="admin-pill admin-pill--accent">{item.recovery_state}</span></td>
                  <td>{item.provisioning_attempts}/5</td>
                  <td>{item.storage_error_code || 'Lease expired'}</td>
                  <td>
                    <button
                      type="button"
                      className="btn-sm"
                      disabled={item.provisioning_attempts >= 5 || retryMutation.isPending}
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
            </tbody>
          </table>
        </div>
      )}

      {selectedId && (
        <form
          className="admin-panel-body"
          onSubmit={(event) => submitRecovery(event, selectedId)}
          style={{ borderTop: '1px solid var(--admin-border)' }}
        >
          <div className="card-title">Confirm recovery attempt</div>
          <p className="card-sub" style={{ marginBottom: 10 }}>
            This action only reactivates a tenant when its existing company, administrator, role and Central identity records match. It does not create users or reset passwords.
          </p>
          <label className="form-label" htmlFor="provisioning-recovery-reason">Reason for recovery (10–500 characters)</label>
          <textarea
            id="provisioning-recovery-reason"
            className="form-input"
            rows={3}
            maxLength={500}
            minLength={10}
            required
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Explain why this tenant is being reviewed for recovery…"
          />
          {retryMutation.isError && (
            <div className="admin-alert admin-alert--danger">
              {retryMutation.error?.response?.data?.message || 'Recovery was not completed. The tenant remains inactive.'}
              {retryMutation.error?.response?.data?.details?.code && (
                <span> Code: {retryMutation.error.response.data.details.code}</span>
              )}
            </div>
          )}
          {retryMutation.isSuccess && (
            <div className="admin-alert" style={{ color: 'var(--admin-success)' }}>
              Recovery completed. The queue is refreshing.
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

      <div className="admin-panel-body" style={{ borderTop: '1px solid var(--admin-border)', fontSize: 11, color: 'var(--admin-text-soft)' }}>
        Recovery is limited to five attempts. Missing or inconsistent bootstrap data requires a separate secure support workflow.
      </div>
    </section>
  );
}
