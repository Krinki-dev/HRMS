import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import F from '../../services/api';
import { toast } from 'react-hot-toast';

const formatPaise = (paise) => new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
}).format((Number(paise) || 0) / 100);

const unwrap = (response) => response?.data?.data ?? response?.data ?? response;

const BillingConfigTab = ({ tenantId }) => {
  const queryClient = useQueryClient();
  const [localConfig, setLocalConfig] = useState(null);
  const [preview, setPreview] = useState(null);
  const [modules, setModules] = useState([]);

  const billingQuery = useQuery({
    queryKey: ['admin-subscription', tenantId],
    queryFn: async () => unwrap(await F.get(`/platform/subscribe/admin/subscription/${tenantId}`)),
    enabled: !!tenantId,
  });

  const invoiceQuery = useQuery({
    queryKey: ['admin-invoices', tenantId],
    queryFn: async () => unwrap(await F.get(`/platform/subscribe/admin/subscription/${tenantId}/invoices`)),
    enabled: !!tenantId,
  });

  const moduleQuery = useQuery({
    queryKey: ['admin-tenant-modules', tenantId],
    queryFn: async () => unwrap(await F.get(`/platform/admin/tenants/${tenantId}/modules`)),
    enabled: !!tenantId,
  });

  const billingData = billingQuery.data;
  const invoiceHistory = Array.isArray(invoiceQuery.data) ? invoiceQuery.data : [];
  const moduleRows = moduleQuery.data?.modules || [];

  useEffect(() => {
    if (!billingData?.config) return;
    setLocalConfig({
      ...billingData.config,
      base_price_paise: Number(billingData.config.base_price_paise || 0),
      employee_cap: billingData.config.employee_cap == null ? null : Number(billingData.config.employee_cap),
      discount_base_pct: Number(billingData.config.discount_base_pct || 0),
      discount_bundle_pct: Number(billingData.config.discount_bundle_pct || 0),
      bundle_trigger_count: Number(billingData.config.bundle_trigger_count || 3),
      is_stackable: billingData.config.is_stackable === true,
    });
    setPreview(billingData.currentBillingPreview || null);
  }, [billingData]);

  useEffect(() => {
    if (moduleQuery.data?.modules) setModules(moduleQuery.data.modules);
  }, [moduleQuery.data]);

  const activeModulesForPreview = useMemo(() => modules
    .filter((module) => module.isActive)
    .map((module) => ({
      module_name: module.name,
      custom_price_paise: module.customPricePaise ?? null,
    })), [modules]);

  const previewMutation = useMutation({
    mutationFn: async ({ config, activeModules }) => unwrap(await F.post('/platform/subscribe/preview', {
      config,
      activeModules,
      employeeCount: billingData?.employeeCount || 0,
    })),
    onSuccess: (result) => setPreview(result),
    onError: (error) => toast.error(error?.response?.data?.message || 'Unable to calculate billing preview'),
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!localConfig) throw new Error('Pricing configuration is not loaded.');
      const payload = {
        base_price_paise: Number(localConfig.base_price_paise),
        employee_cap: localConfig.employee_cap == null || localConfig.employee_cap === ''
          ? null
          : Number(localConfig.employee_cap),
        discount_base_pct: Number(localConfig.discount_base_pct),
        discount_bundle_pct: Number(localConfig.discount_bundle_pct),
        bundle_trigger_count: Number(localConfig.bundle_trigger_count),
        is_stackable: localConfig.is_stackable === true,
        modules: modules.map((module) => ({
          name: module.name,
          isActive: module.isActive === true,
          customPricePaise: module.customPricePaise == null || module.customPricePaise === ''
            ? null
            : Number(module.customPricePaise),
        })),
      };
      return F.patch(`/platform/subscribe/admin/subscription/${tenantId}`, payload);
    },
    onSuccess: async () => {
      toast.success('Billing configuration updated');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-subscription', tenantId] }),
        queryClient.invalidateQueries({ queryKey: ['admin-tenant-modules', tenantId] }),
      ]);
      await Promise.all([billingQuery.refetch(), moduleQuery.refetch()]);
    },
    onError: (error) => toast.error(error?.response?.data?.message || 'Unable to save billing configuration'),
  });

  function handleChange(field, value) {
    const updated = { ...localConfig, [field]: value };
    setLocalConfig(updated);
    previewMutation.mutate({ config: updated, activeModules: activeModulesForPreview });
  }

  function handleModuleChange(index, field, value) {
    const updated = modules.map((module, moduleIndex) =>
      moduleIndex === index ? { ...module, [field]: value } : module
    );
    setModules(updated);
    const activeModules = updated
      .filter((module) => module.isActive)
      .map((module) => ({
        module_name: module.name,
        custom_price_paise: module.customPricePaise ?? null,
      }));
    if (localConfig) previewMutation.mutate({ config: localConfig, activeModules });
  }

  async function downloadInvoice(invoice) {
    try {
      const response = await F.get(
        `/platform/subscribe/admin/subscription/${tenantId}/invoices/${invoice.id}/pdf`,
        { responseType: 'blob' }
      );
      const blobUrl = window.URL.createObjectURL(new Blob([response.data], { type: 'application/pdf' }));
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = `Invoice_${invoice.invoice_no}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(blobUrl);
    } catch (error) {
      toast.error(error?.response?.data?.message || 'Unable to download invoice PDF');
    }
  }

  if (billingQuery.isLoading || moduleQuery.isLoading || !localConfig) {
    return <div className="p-10 text-center text-gray-400">Loading billing configuration…</div>;
  }

  if (billingQuery.error || moduleQuery.error) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
        {billingQuery.error?.response?.data?.message || moduleQuery.error?.response?.data?.message || 'Unable to load billing configuration.'}
        <button type="button" className="ml-3 font-bold underline" onClick={() => { billingQuery.refetch(); moduleQuery.refetch(); }}>
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <div className="space-y-6 lg:col-span-2">
        <section className="rounded-xl border border-gray-200 bg-white p-5">
          <h3 className="mb-3 font-bold text-gray-800">Tenant Billing & Pricing</h3>
          <p className="text-xs text-gray-500">
            This panel configures the tenant’s billing rules. Payment and checkout must be completed by the tenant owner in the tenant portal; Platform Admin does not pay invoices on the tenant’s behalf.
          </p>
          <p className="mt-2 text-xs text-gray-500">
            Current plan: <strong>{billingData?.tenant?.plan || '—'}</strong>
            {' · '}Plan expiry: <strong>{billingData?.tenant?.planExpiresAt ? new Date(billingData.tenant.planExpiresAt).toLocaleDateString('en-IN') : 'No expiry'}</strong>
          </p>
        </section>

        <section className="rounded-xl border border-gray-200 bg-white p-5">
          <h3 className="mb-4 font-bold text-gray-800">Module Management & Custom Pricing</h3>
          <div className="space-y-3">
            {modules.map((module, index) => (
              <div key={module.name} className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-gray-50 p-3">
                <label className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={module.isActive}
                    onChange={(event) => handleModuleChange(index, 'isActive', event.target.checked)}
                    className="h-4 w-4"
                  />
                  <span className="text-sm font-bold capitalize text-gray-700">{module.name}</span>
                </label>
                <div className="flex items-center gap-2">
                  <label className="text-[10px] font-bold uppercase text-gray-400">Custom price (paise)</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    placeholder="Default"
                    value={module.customPricePaise ?? ''}
                    onChange={(event) => handleModuleChange(index, 'customPricePaise', event.target.value === '' ? null : Number(event.target.value))}
                    className="w-28 rounded border border-gray-300 px-2 py-1 text-xs font-mono"
                  />
                </div>
              </div>
            ))}
            {modules.length === 0 && <p className="text-sm text-gray-500">No tenant modules are configured.</p>}
          </div>
        </section>

        <section className="rounded-xl border border-gray-200 bg-white p-5">
          <h3 className="mb-4 font-bold text-gray-800">Base Plan & Capacity</h3>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-gray-500">Base price (paise)</label>
              <input
                type="number"
                min="0"
                step="1"
                value={localConfig.base_price_paise}
                onChange={(event) => handleChange('base_price_paise', Number(event.target.value))}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-gray-500">Employee seat cap</label>
              <input
                type="number"
                min="1"
                step="1"
                value={localConfig.employee_cap ?? ''}
                placeholder="Unlimited"
                onChange={(event) => handleChange('employee_cap', event.target.value === '' ? null : Number(event.target.value))}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-gray-200 bg-white p-5">
          <h3 className="mb-4 font-bold text-gray-800">Discounts & Offers</h3>
          <div className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-gray-500">Base plan discount ({localConfig.discount_base_pct}%)</label>
              <input
                type="range"
                min="0"
                max="100"
                step="0.5"
                value={localConfig.discount_base_pct}
                onChange={(event) => handleChange('discount_base_pct', Number(event.target.value))}
                className="w-full"
              />
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold uppercase text-gray-500">Bundle discount (%)</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  value={localConfig.discount_bundle_pct}
                  onChange={(event) => handleChange('discount_bundle_pct', Number(event.target.value))}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold uppercase text-gray-500">Bundle trigger (modules)</label>
                <input
                  type="number"
                  min="1"
                  max="20"
                  step="1"
                  value={localConfig.bundle_trigger_count}
                  onChange={(event) => handleChange('bundle_trigger_count', Number(event.target.value))}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 rounded-lg border border-gray-100 bg-gray-50 p-3">
              <input
                type="checkbox"
                checked={localConfig.is_stackable}
                onChange={(event) => handleChange('is_stackable', event.target.checked)}
                className="h-4 w-4"
              />
              <span className="text-sm font-medium text-gray-700">Allow stacking of bundle and tenure discounts</span>
            </label>
          </div>
        </section>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => saveMutation.mutate()}
            disabled={saveMutation.isPending}
            className="rounded-xl bg-blue-600 px-6 py-2 font-bold text-white transition-colors hover:bg-blue-700 disabled:opacity-60"
          >
            {saveMutation.isPending ? 'Saving…' : 'Apply Billing Changes'}
          </button>
        </div>
      </div>

      <div className="space-y-4">
        <div className="sticky top-20 rounded-2xl bg-gray-900 p-6 text-white shadow-xl">
          <h3 className="mb-6 text-xs font-bold uppercase tracking-widest text-gray-400">Estimated Monthly Invoice</h3>
          <div className="mb-8 space-y-3">
            <div className="flex justify-between text-sm">
              <span className="text-gray-400">Base plan</span>
              <span>{formatPaise(preview?.breakDown?.base?.original)}</span>
            </div>
            {preview?.breakDown?.base?.discount > 0 && (
              <div className="flex justify-between text-xs text-green-400">
                <span>Base discount ({preview.breakDown.base.discount}%)</span>
                <span>-{formatPaise(preview.breakDown.base.original - preview.breakDown.base.final)}</span>
              </div>
            )}
            <div className="flex justify-between text-sm">
              <span className="text-gray-400">Active modules ({preview?.breakDown?.modules?.list?.length || 0})</span>
              <span>{formatPaise(preview?.breakDown?.modules?.total)}</span>
            </div>
            {preview?.breakDown?.discounts?.amount > 0 && (
              <div className="flex justify-between text-xs text-green-400">
                <span>Global savings ({preview.breakDown.discounts.percentage}%)</span>
                <span>-{formatPaise(preview.breakDown.discounts.amount)}</span>
              </div>
            )}
          </div>
          <div className="flex items-end justify-between border-t border-white/10 pt-4">
            <div>
              <p className="text-[10px] font-bold uppercase text-gray-500">Total payable</p>
              <p className="text-3xl font-black text-blue-400">{formatPaise(preview?.finalPrice)}</p>
            </div>
            <div className="text-right text-[10px] text-gray-500">
              <p>Employee seat basis: {billingData?.employeeCount ?? 0}</p>
              <p>Currency: INR</p>
            </div>
          </div>
        </div>
        <p className="px-2 text-[11px] italic text-gray-500">
          Preview uses the Central employee seat limit, not a live employee headcount. Final invoices use the tenant’s verified billing data.
        </p>
      </div>

      <div className="lg:col-span-3">
        <section className="rounded-xl border border-gray-200 bg-white p-5">
          <h3 className="mb-4 font-bold text-gray-800">Invoice History</h3>
          {invoiceQuery.isError ? (
            <div className="text-sm text-red-600">
              Unable to load invoice history.
              <button type="button" className="ml-3 font-bold underline" onClick={() => invoiceQuery.refetch()}>Retry</button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-gray-100 text-[10px] font-bold uppercase text-gray-400">
                    <th className="px-4 py-3">Invoice #</th>
                    <th className="px-4 py-3">Period</th>
                    <th className="px-4 py-3">Amount</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {invoiceHistory.map((invoice) => (
                    <tr key={invoice.id} className="border-b border-gray-50 hover:bg-gray-50">
                      <td className="px-4 py-3 font-mono font-bold">{invoice.invoice_no}</td>
                      <td className="px-4 py-3 text-gray-500">
                        {new Date(invoice.period_start).toLocaleDateString('en-IN')} – {new Date(invoice.period_end).toLocaleDateString('en-IN')}
                      </td>
                      <td className="px-4 py-3 font-bold">{formatPaise(invoice.total_paise)}</td>
                      <td className="px-4 py-3">
                        <span className={`rounded-full px-2 py-1 text-[10px] font-bold uppercase ${invoice.status === 'paid' ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>
                          {invoice.status}
                        </span>
                      </td>
                      <td className="space-x-2 px-4 py-3 text-right">
                        {invoice.status !== 'paid' && <span className="text-xs text-gray-400">Awaiting tenant payment</span>}
                        <button type="button" className="font-bold text-blue-600 hover:underline" onClick={() => downloadInvoice(invoice)}>
                          View PDF
                        </button>
                      </td>
                    </tr>
                  ))}
                  {invoiceHistory.length === 0 && (
                    <tr><td colSpan="5" className="py-10 text-center italic text-gray-400">No invoices generated yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

export default BillingConfigTab;
