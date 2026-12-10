import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '../../services/api';
import '../admin/AdminLayout.css';

export default function AdminAnalytics() {
  const growRef = useRef(null);
  const planRef = useRef(null);
  let growChart, planChart;

  const { data: statsRes, isLoading: statsLoading, error: statsError, refetch: refetchStats } = useQuery({
    queryKey: ['admin-stats'],
    queryFn:  () => api.get('/platform/admin/stats').then(res => res.data),
    staleTime: 60_000,
  });
  const stats = statsRes?.data ?? statsRes ?? {};
  const bp = stats.byPlan || {};
  const bpa = stats.byPlanActive || bp;

  // Fetch plans to calculate MRR dynamically
  const { data: plansRes, isLoading: plansLoading, error: plansError, refetch: refetchPlans } = useQuery({
    queryKey: ['plans-catalog'],
    queryFn: () => api.get('/platform/admin/plans').then(res => res.data),
  });
  const catalog = plansRes?.data?.plans || plansRes?.plans || [];

  useEffect(() => {
    if (!growRef.current) return;
    let destroyed = false;
    async function build() {
      const { Chart, registerables } = await import('chart.js');
      Chart.register(...registerables);
      if (destroyed) return;
      growChart?.destroy();

      const token = (name, fallback) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
      const gc = token('--admin-border', 'rgba(0,0,0,0.08)');
      const tc = token('--admin-text-soft', '#687386');

      growChart = new Chart(growRef.current, {
        type: 'bar',
        data: {
          labels: ['Trial', 'Starter', 'Pro', 'Enterprise'],
          datasets: [{
            label: 'Clients',
            data:  [bp.trial || 0, bp.starter || 0, bp.pro || 0, bp.enterprise || 0],
            backgroundColor: [token('--admin-success', '#18794e'), token('--admin-accent', '#2463d3'), '#7054c8', token('--admin-warning', '#946200')],
            borderRadius: 5,
          }],
        },
        options: {
          responsive: true, maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: { grid: { color: gc }, ticks: { color: tc, font: { size: 11 } } },
            y: { grid: { color: gc }, ticks: { color: tc, font: { size: 11 } }, beginAtZero: true },
          },
        },
      });
    }
    build();
    return () => { destroyed = true; growChart?.destroy(); };
  }, [bp.starter, bp.pro, bp.enterprise, bp.trial]);

  useEffect(() => {
    if (!planRef.current) return;
    let destroyed = false;
    async function build() {
      const { Chart, registerables } = await import('chart.js');
      Chart.register(...registerables);
      if (destroyed) return;
      planChart?.destroy();

      const token = (name, fallback) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
      const total = stats.total || 1;
      const paid  = (bp.starter || 0) + (bp.pro || 0) + (bp.enterprise || 0);

      planChart = new Chart(planRef.current, {
        type: 'doughnut',
        data: {
          labels: ['Free', 'Trial', 'Paid'],
          datasets: [{
            data:  [bp.free || 0, bp.trial || 0, paid],
            backgroundColor: [token('--admin-surface-muted', '#eef0f3'), token('--admin-success', '#18794e'), token('--admin-accent', '#2463d3')],
            borderWidth: 0,
            hoverOffset: 4,
          }],
        },
        options: {
          responsive: true, maintainAspectRatio: false,
          cutout: '65%',
          plugins: { legend: { position: 'bottom', labels: { font: { size: 11 }, color: token('--admin-text-soft', '#687386'), padding: 14 } } },
        },
      });
    }
    build();
    return () => { destroyed = true; planChart?.destroy(); };
  }, [stats.total, bp.free, bp.trial, bp.starter, bp.pro, bp.enterprise]);

  const total = stats.total || 0;
  const activeTotal = Number(stats.active || 0);
  const paid = (bpa.starter || 0) + (bpa.pro || 0) + (bpa.enterprise || 0);
  const convPct = activeTotal > 0 ? Math.round((paid / activeTotal) * 100) : 0;

  // Soft-coded MRR calculation based on backend catalog
  const MRR = catalog.reduce((sum, plan) => {
    const key = plan.slug || plan.id;
    const count = Number(bpa[key] || 0);
    const monthlyPriceRupees = plan.base_price_paise != null
      ? Number(plan.base_price_paise) / 100
      : Number(plan.price || 0);
    return sum + (count * monthlyPriceRupees);
  }, 0);

  function fmt(n) {
    if (n >= 10_00_000) return `₹${(n/10_00_000).toFixed(1)}L`;
    if (n >= 1_000)     return `₹${(n/1_000).toFixed(1)}K`;
    return `₹${n.toLocaleString('en-IN')}`;
  }

  if (statsLoading || plansLoading) {
    return <div className="admin-empty-state">Loading platform analytics…</div>;
  }

  if (statsError || plansError) {
    const message = statsError?.response?.data?.message || plansError?.response?.data?.message || 'Unable to load platform analytics.';
    return (
      <div className="card admin-panel-body" style={{ color: 'var(--admin-danger)', fontSize: 12 }}>
        {message}
        <button type="button" className="btn-sm" style={{ marginLeft: 10 }} onClick={() => { refetchStats(); refetchPlans(); }}>Retry</button>
      </div>
    );
  }

  return (
    <div>
      <div className="stats-grid-4">
        <div className="stat-card"><div className="stat-label">Total clients</div><div className="stat-value">{total}</div></div>
        <div className="stat-card"><div className="stat-label">Active paid share</div><div className="stat-value" style={{ color: convPct > 50 ? 'var(--admin-success)' : 'var(--admin-warning)' }}>{convPct}%</div><div className="stat-hint">{paid} of {activeTotal} active accounts</div></div>
        <div className="stat-card"><div className="stat-label">Estimated MRR (active)</div><div className="stat-value" style={{ color: 'var(--admin-success)' }}>{fmt(MRR)}</div><div className="stat-hint">Catalog list-price estimate, not collected revenue</div></div>
        <div className="stat-card"><div className="stat-label">New this week</div><div className="stat-value" style={{ color: 'var(--admin-accent)' }}>{stats.newThisWeek || 0}</div></div>
      </div>

      <div className="admin-page-grid-2">
        <div className="card admin-panel-body">
          <div className="card-title" style={{ marginBottom: 14 }}>Clients by plan</div>
          <div style={{ height: 200, background: 'var(--admin-surface)', borderRadius: 8 }}><canvas ref={growRef} /></div>
        </div>
        <div className="card admin-panel-body">
          <div className="card-title" style={{ marginBottom: 14 }}>Free vs Trial vs Paid</div>
          <div style={{ height: 200, background: 'var(--admin-surface)', borderRadius: 8 }}><canvas ref={planRef} /></div>
        </div>
      </div>

      <div className="card admin-panel-body" style={{ marginTop: 14 }}>
        <div className="card-title" style={{ marginBottom: 14 }}>Account lifecycle snapshot</div>
        {[
          { label: 'Active accounts', count: Number(stats.active || 0), color: 'var(--admin-success)' },
          { label: 'Suspended accounts', count: Number(stats.suspended || 0), color: 'var(--admin-warning)' },
          { label: 'Deleted accounts', count: Number(stats.deleted || 0), color: 'var(--admin-danger)' },
        ].map((item) => {
          const allAccounts = total + Number(stats.deleted || 0);
          const pct = allAccounts > 0 ? Math.round((item.count / allAccounts) * 100) : 0;
          return (
            <div key={item.label} style={{ marginBottom: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                <span style={{ fontWeight: 600, color: 'var(--admin-text)' }}>{item.label}</span>
                <span style={{ color: 'var(--admin-text-muted)' }}>{item.count} ({pct}%)</span>
              </div>
              <div style={{ height: 8, background: 'var(--admin-surface-muted)', borderRadius: 4, overflow: 'hidden' }}>
                <div style={{ height: '100%', width: pct + '%', background: item.color, borderRadius: 4, transition: 'width 0.4s' }} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

