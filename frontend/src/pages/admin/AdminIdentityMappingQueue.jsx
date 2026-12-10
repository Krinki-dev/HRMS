import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { adminApi } from '../../services/adminApi';
import '../admin/AdminLayout.css';

function formatDate(value) {
  return value ? new Date(value).toLocaleString('en-IN') : '—';
}

function stateLabel(item) {
  if (item.mapping_state === 'ready') return 'Ready for verification';
  if (item.mapping_state === 'storage_unclassified') return 'Storage unclassified';
  if (item.mapping_state === 'lease_active') return 'Provisioning lease active';
  return 'Storage not ready';
}

export default function AdminIdentityMappingQueue() {
  const [status, setStatus] = useState('all');
  const [cursor, setCursor] = useState(null);
  const [history, setHistory] = useState([null]);

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ['platform-identity-mapping-queue', { status, cursor }],
    queryFn: () => adminApi.listOperationalCompanyMappingQueue({ status, cursor, limit: 50 }),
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
          <div className="card-title">Operational Company Identity Queue</div>
          <div className="card-sub">Tenants that still need a verified, immutable link to their operational companies.id.</div>
        </div>
      </div>

      <div className="admin-toolbar">
        <select className="form-input" aria-label="Filter identity mapping queue" value={status} onChange={(event) => changeStatus(event.target.value)}>
          <option value="all">All unmapped tenants</option>
          <option value="ready">Storage ready for review</option>
          <option value="blocked">Blocked until storage is ready</option>
        </select>
        <span style={{ fontSize: 11, color: 'var(--admin-text-soft)' }}>Read-only queue · no automatic mapping</span>
      </div>

      <div className="card" style={{ padding: 14, marginBottom: 16 }}>
        <strong>Identity mapping is permanent.</strong>
        <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--admin-text-secondary)', lineHeight: 1.6 }}>
          Open a tenant to inspect active company records. The mapping can only be saved after exact tax identity verification where Central tax IDs exist, a written operator note, and typed confirmation. Unclassified or provisioning storage must be resolved first.
        </p>
      </div>

      <div className="card">
        {isLoading ? (
          <div className="admin-empty-state">Loading identity review cases…</div>
        ) : error ? (
          <div className="admin-empty-state" style={{ color: 'var(--admin-danger)' }}>
            {error.response?.data?.message || 'Unable to load the identity mapping queue.'}
            <button type="button" className="btn-sm" style={{ marginLeft: 10 }} onClick={() => refetch()}>Retry</button>
          </div>
        ) : (
          <div className="admin-table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Tenant</th>
                  <th>Subdomain</th>
                  <th>Central GSTIN / PAN</th>
                  <th>Storage</th>
                  <th>Review state</th>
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
                    <td>{item.subdomain || '—'}</td>
                    <td>
                      <div>{item.gstin || 'GSTIN —'}</div>
                      <div style={{ fontSize: 10, color: 'var(--admin-text-muted)' }}>{item.pan || 'PAN —'}</div>
                    </td>
                    <td>
                      <div>{item.storage_tier || 'Unclassified'}</div>
                      <div style={{ fontSize: 10, color: 'var(--admin-text-muted)' }}>{item.storage_status || 'Unknown'} · {item.db_mode || 'No DB mode'}</div>
                    </td>
                    <td>
                      <span style={{
                        padding: '3px 7px',
                        borderRadius: 5,
                        background: item.mapping_state === 'ready' ? 'var(--admin-success-soft)' : 'var(--admin-warning-soft)',
                        color: item.mapping_state === 'ready' ? 'var(--admin-success)' : 'var(--admin-warning)',
                        fontSize: 10,
                      }}>{stateLabel(item)}</span>
                    </td>
                    <td>{formatDate(item.updated_at)}</td>
                    <td>
                      <Link to={'/admin/clients/' + item.id} state={{ initialTab: 'identity' }} className="btn-sm" style={{ textDecoration: 'none' }}>
                        Review identity
                      </Link>
                    </td>
                  </tr>
                ))}
                {items.length === 0 && (
                  <tr><td colSpan={7} className="admin-empty-state">No unmapped tenant identities found in this filter.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}
        <div className="admin-table-footer">
          <span>{items.length} tenants on this page{isFetching ? ' · Refreshing…' : ''}</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn-sm" onClick={goBack} disabled={history.length <= 1 || isFetching}>← Prev</button>
            <button type="button" className="btn-sm" onClick={goNext} disabled={!hasMore || isFetching}>Next →</button>
          </div>
        </div>
      </div>
    </div>
  );
}
