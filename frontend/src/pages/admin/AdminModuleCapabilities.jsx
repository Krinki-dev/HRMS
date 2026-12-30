import { useQuery } from '@tanstack/react-query';
import { adminApi } from '../../services/adminApi';
import '../admin/AdminLayout.css';

const STATUS_LABELS = {
  limited: 'Limited',
  unavailable: 'Unavailable',
  available: 'Available',
  not_assessed: 'Not assessed',
};

export default function AdminModuleCapabilities() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-module-capabilities'],
    queryFn: adminApi.getModuleCapabilities,
    staleTime: 60_000,
  });
  const payload = data?.data ?? data;
  const modules = payload?.modules || [];

  if (isLoading) return <div className="admin-empty-state">Loading module capability inventory…</div>;
  if (error) return <div className="card admin-panel-body" style={{ color: 'var(--admin-danger)' }}>Unable to load module capability inventory.</div>;

  return (
    <div>
      <div className="card admin-panel-body" style={{ marginBottom: 14 }}>
        <div className="card-title">Product module capability inventory</div>
        <div className="card-sub">Source inventory only — this is not a runtime, integration, browser or operational sign-off.</div>
        <div style={{ marginTop: 8, fontSize: 12, color: 'var(--admin-warning)' }}>
          Overall completion: {payload?.overallCompletion || 'not_verified'}
        </div>
      </div>
      <div className="card">
        <div className="admin-table-scroll">
          <table className="data-table">
            <thead>
              <tr><th>Module</th><th>Availability</th><th>Completion</th><th>Current limitations</th><th>Related GAPs</th></tr>
            </thead>
            <tbody>
              {modules.map((module) => (
                <tr key={module.key}>
                  <td style={{ fontWeight: 600 }}>{module.label}</td>
                  <td>{STATUS_LABELS[module.availability] || module.availability}</td>
                  <td>{module.completion}</td>
                  <td style={{ minWidth: 260, whiteSpace: 'normal' }}>{(module.limitations || []).join(' ')}</td>
                  <td style={{ fontFamily: 'monospace', fontSize: 11 }}>{(module.relatedGapIds || []).join(', ') || '—'}</td>
                </tr>
              ))}
              {!modules.length && <tr><td colSpan={5} className="admin-empty-state">No capability records available.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
