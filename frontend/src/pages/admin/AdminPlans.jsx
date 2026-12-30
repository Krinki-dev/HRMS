﻿import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { THEME } from '../../utils/uiConstants';
import { adminApi } from '../../services/adminApi';
import '../admin/AdminLayout.css';
import './AdminPlans.css';


const PLAN_COLORS = {
  free:       'var(--admin-text-soft)',
  trial:      'var(--admin-success)',
  starter:    'var(--admin-accent)',
  pro:        '#8b5cf6',
  enterprise: 'var(--admin-warning)',
};

export default function AdminPlans() {
  const qc = useQueryClient();
  const [editPlan, setEditPlan] = useState(null);


  const { data: statsRes, isLoading: statsLoading, error: statsError, refetch: refetchStats } = useQuery({
    queryKey: ['admin-stats'],
    queryFn:  adminApi.getStats,
    staleTime: 60_000,
  });
  const stats = statsRes || {};
  const bp    = stats.byPlanActive || {};


  const { data: plansRes, isLoading: plansLoading, error: plansError, refetch: refetchPlans } = useQuery({
    queryKey: ['plans'],
    queryFn:  () => import('../../services/api').then(m => m.default.get('/platform/admin/plans').then(r => r.data)),
    staleTime: 3600_000,
  });
  const catalogPlans = plansRes?.data?.plans || plansRes?.plans || [];
  const gstRate = plansRes?.data?.gstRate || plansRes?.gstRate || 0;


  const paidClients = Object.entries(bp).reduce(
    (total, [slug, count]) => total + (!['free', 'trial'].includes(slug) ? Number(count || 0) : 0),
    0
  );
  const pricedPaidClients = catalogPlans
    .filter((plan) => !['free', 'trial'].includes(plan.slug || plan.id) && plan.base_price_paise != null)
    .reduce((total, plan) => total + Number(bp[plan.slug || plan.id] || 0), 0);
  const unknownPlanCards = Object.keys(bp)
    .filter((slug) => !catalogPlans.some((plan) => (plan.slug || plan.id) === slug))
    .map((slug) => ({ id: `unmapped-${slug}`, slug, name: `Other (${slug})` }));
  const chartPlans = [
    ...catalogPlans,
    ...unknownPlanCards,
    ...(catalogPlans.some((plan) => (plan.slug || plan.id) === 'trial') ? [] : [{ id: 'trial', slug: 'trial', name: 'Trial' }]),
  ];
  const MRR = Object.fromEntries(catalogPlans.map((plan) => {
    const key = plan.slug || plan.id;
    const count = Number(bp[key] || 0);
    const monthlyPriceRupees = plan.base_price_paise != null ? Number(plan.base_price_paise) / 100 : 0;
    return [key, count * monthlyPriceRupees];
  }));
  const totalMRR = Object.values(MRR).reduce((s, v) => s + v, 0);
  const ARR      = totalMRR * 12;


  function fmt(n) {
    if (n >= 10_00_000) return `₹${(n / 10_00_000).toFixed(1)}L`;
    if (n >= 1_000)     return `₹${(n / 1_000).toFixed(1)}K`;
    return `₹${n.toLocaleString('en-IN')}`;
  }

  if (statsLoading || plansLoading) {
    return <div className="admin-empty-state">Loading plans and pricing analytics…</div>;
  }

  if (statsError || plansError) {
    const message = statsError?.response?.data?.message || plansError?.response?.data?.message || 'Unable to load plan data.';
    return (
      <div className="card admin-panel-body" style={{ color: 'var(--admin-danger)', fontSize: 12 }}>
        {message}
        <button type="button" className="btn-sm" style={{ marginLeft: 10 }} onClick={() => { refetchStats(); refetchPlans(); }}>Retry</button>
      </div>
    );
  }

  return (
    <div>
      {/* ── Revenue KPI cards ── */}
      <div className="stats-grid-4" style={{ marginBottom: 16 }}>

        {/* ARR */}
        <div className="stat-card">
          <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--admin-success)', letterSpacing: '-0.02em' }}>{fmt(ARR)}</div>
          <div style={{ fontSize: 10, color: 'var(--admin-text-soft)', marginTop: 4, fontWeight: 500 }}>Estimated annualised value</div>
        </div>

        {/* MRR */}
        <div className="stat-card">
          <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--admin-accent)', letterSpacing: '-0.02em' }}>{fmt(totalMRR)}</div>
          <div style={{ fontSize: 10, color: 'var(--admin-text-soft)', marginTop: 4, fontWeight: 500 }}>Estimated monthly recurring value</div>
        </div>

        {/* Paid clients */}
        <div className="stat-card">
          <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--admin-accent)', letterSpacing: '-0.02em' }}>
            {paidClients}
          </div>
          <div style={{ fontSize: 10, color: 'var(--admin-text-soft)', marginTop: 4, fontWeight: 500 }}>Paid clients</div>
        </div>

        {/* ARPU */}
        <div className="stat-card">
          <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--admin-accent)', letterSpacing: '-0.02em' }}>
            {(() => {
              return pricedPaidClients > 0 ? fmt(Math.round(totalMRR / pricedPaidClients)) : '—';
            })()}
          </div>
          <div style={{ fontSize: 10, color: 'var(--admin-text-soft)', marginTop: 4, fontWeight: 500 }}>Avg. list-price / priced client</div>
        </div>

      </div>

      {/* ── Market Share bar chart ── */}
      <div className="card" style={{ padding: '16px 20px', marginBottom: 16 }}>
        <div className="form-label" style={{ marginBottom: 16 }}>Market Share</div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', height: 80, marginBottom: 8 }}>
          {chartPlans.map((plan) => {
            const key = plan.slug || plan.id;
            const label = plan.name;
            const color = PLAN_COLORS[key] || 'var(--admin-text-soft)';
            const count = bp[key] || 0;
            const max   = Math.max(...Object.values(bp || {}), 1);
            const pct   = Math.round((count / max) * 100);
            return (
              <div key={key} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                <div style={{ fontSize: 10, fontWeight: 600, color }}>{count}</div>
                <div style={{
                  width: '100%',
                  height: `${Math.max(pct, 4)}%`,
                  background: color,
                  borderRadius: '3px 3px 0 0',
                  opacity: 0.85,
                  transition: 'height 0.3s',
                  minHeight: 4,
                }} />
              </div>
            );
          })}
        </div>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'space-around' }}>
          {chartPlans.map((plan) => (
            <div key={plan.id} style={{ flex: 1, textAlign: 'center', fontSize: 9, color: 'var(--admin-text-soft)' }}>{plan.name}</div>
          ))}
        </div>
      </div>


      {/* ── Plan cards ── */}
      <div className="plans-grid">
        {catalogPlans.filter(p => (p.slug || p.id) !== 'trial').map(plan => {
          const planKey = plan.slug || plan.id;
          const count = bp[planKey] || 0;
          const rev   = MRR[planKey] || 0;
          const color = PLAN_COLORS[planKey] || 'var(--admin-text-soft)';
          const isEdit = editPlan === planKey;

          return (
            <div key={plan.id} className={`plan-card${plan.is_popular || plan.highlight ? ' featured' : ''}`}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 }}>
                <div>
                  <div style={{ fontSize: 11, fontWeight: 700, color, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{plan.name}</div>
                  {plan.badge && <span className="badge badge-info" style={{ fontSize: 9, marginTop: 3, display: 'inline-block' }}>{plan.badge}</span>}
                </div>
                <span style={{ background: `${color}18`, color, fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 4 }}>
                  {count} client{count !== 1 ? 's' : ''}
                </span>
              </div>

              <div style={{ fontSize: 20, fontWeight: 800, marginBottom: 4 }}>
                {plan.base_price_paise == null ? 'Custom quote' : `₹${(Number(plan.base_price_paise) / 100).toLocaleString('en-IN')}`}
                {plan.base_price_paise != null && <span style={{ fontSize: 11, fontWeight: 400, color: 'var(--admin-text-soft)' }}>/month</span>}
              </div>

              {rev > 0 && (
                <div style={{ fontSize: 11, color: 'var(--admin-success)', marginBottom: 10, fontWeight: 600 }}>
                  MRR: {fmt(rev)}
                </div>
              )}

              <div style={{ borderTop: '0.5px solid rgba(0,0,0,0.07)', paddingTop: 10, marginBottom: 10 }}>
                {(plan.highlights || []).map((f, i) => (
                  <div key={i} style={{ display: 'flex', gap: 5, fontSize: 11, color: 'var(--admin-text-secondary)', padding: '2px 0' }}>
                    <span style={{ color: 'var(--admin-success)' }}>✓</span> {f}
                  </div>
                ))}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 10, color: 'var(--admin-text-soft)' }}>
                  {plan.employee_cap ? `Up to ${plan.employee_cap} employees` : 'Unlimited employees'}
                </span>
                <button className="btn-sm"
                  onClick={() => setEditPlan(isEdit ? null : planKey)}>
                  {isEdit ? 'Close details' : 'Plan details'}
                </button>
              </div>

              {/* Edit plan inline panel */}
              {isEdit && (
                <div style={{ marginTop: 12, padding: '12px 14px', background: 'var(--admin-accent-soft)', borderRadius: 8, border: '0.5px solid rgba(37,99,235,0.24)' }}>
                  <div style={{ fontSize: 11, color: 'var(--admin-accent)', fontWeight: 600, marginBottom: 8 }}>Edit plan config</div>
                  <div style={{ fontSize: 11, color: 'var(--admin-text-soft)', lineHeight: 1.7 }}>
                    This screen is for plan performance and client distribution. To change the live pricing configuration, open the <strong>Pricing &amp; Plans</strong> menu.
                    <br /><br />
                    To manage custom discounts or enterprise overrides for a specific client, use the <strong>Billing & Pricing</strong> tab in the Client Details page.
                  </div>
                  <button className="btn-sm" style={{ marginTop: 8 }} onClick={() => setEditPlan(null)}>Close</button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* ── Trial notice ── */}
      {(bp.trial || 0) > 0 && (
        <div className="card" style={{ padding: '12px 16px', marginTop: 14 }}>
          <div style={{ fontSize: 12, color: 'var(--admin-text-soft)' }}>
            <strong>{bp.trial} client{bp.trial !== 1 ? 's' : ''}</strong> currently on 14-day trial.
            These are potential conversions — reach out before their trial expires.
            <a href="/admin/clients?plan=trial" style={{ color: 'var(--admin-accent)', marginLeft: 8 }}>View trial clients →</a>
          </div>
        </div>
      )}
    </div>
  );
}
