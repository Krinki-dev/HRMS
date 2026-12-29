import { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api from '../../services/api';
import { useAuthStore } from '../../store/authStore';

const today = () => new Date().toISOString().slice(0, 10);
const rows = (res) => Array.isArray(res?.data?.data) ? res.data.data : Array.isArray(res?.data) ? res.data : [];
const statusLabel = (value) => String(value || '').replaceAll('_', ' ');

export default function ESSShiftSwaps() {
  const { user } = useAuthStore();
  const [shiftDate, setShiftDate] = useState(today());
  const [targetEmployeeId, setTargetEmployeeId] = useState('');
  const [reason, setReason] = useState('');
  const queryClient = useQueryClient();

  const { data: eligibleResponse, isLoading: eligibleLoading } = useQuery({
    queryKey: ['ess-shift-swap-eligible', shiftDate],
    queryFn: () => api.get('/attendance/shift-swaps/eligible', { params: { shiftDate } }),
    enabled: !!shiftDate,
  });
  const eligible = useMemo(() => rows(eligibleResponse), [eligibleResponse]);
  const { data: listResponse, isLoading } = useQuery({
    queryKey: ['ess-shift-swaps'],
    queryFn: () => api.get('/attendance/shift-swaps'),
    staleTime: 30000,
  });
  const requests = rows(listResponse);

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['ess-shift-swaps'] });
    await queryClient.invalidateQueries({ queryKey: ['ess-shift-swap-eligible'] });
  };
  const mutation = useMutation({
    mutationFn: ({ path, body }) => api.post(path, body || {}),
    onSuccess: async (response) => { toast.success(response.data?.message || 'Shift swap updated.'); await refresh(); },
    onError: (error) => toast.error(error.response?.data?.message || 'Unable to update shift swap.'),
  });

  const create = (event) => {
    event.preventDefault();
    if (!targetEmployeeId) return toast.error('Select a colleague.');
    mutation.mutate({ path: '/attendance/shift-swaps', body: { targetEmployeeId, shiftDate, reason } });
    setTargetEmployeeId('');
    setReason('');
  };

  return (
    <section style={{ maxWidth: 920, margin: '0 auto', width: '100%' }}>
      <h1 style={{ margin: '0 0 6px', fontSize: 24, color: '#0f172a' }}>Shift Swap</h1>
      <p style={{ margin: '0 0 20px', color: '#64748b', fontSize: 13 }}>Request a one-day shift exchange with a colleague in your same branch and department. The exchange applies only after your colleague accepts and an authorized manager approves it.</p>

      <form onSubmit={create} style={{ padding: 18, border: '1px solid #e2e8f0', borderRadius: 12, background: '#fff', marginBottom: 22 }}>
        <h2 style={{ margin: '0 0 14px', fontSize: 16 }}>New shift swap request</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(190px,1fr))', gap: 12 }}>
          <label style={{ display: 'grid', gap: 6, fontSize: 12, color: '#475569' }}>Shift date
            <input type="date" min={today()} value={shiftDate} onChange={e => { setShiftDate(e.target.value); setTargetEmployeeId(''); }} required style={{ padding: 10, border: '1px solid #cbd5e1', borderRadius: 8 }} />
          </label>
          <label style={{ display: 'grid', gap: 6, fontSize: 12, color: '#475569' }}>Colleague
            <select value={targetEmployeeId} onChange={e => setTargetEmployeeId(e.target.value)} required style={{ padding: 10, border: '1px solid #cbd5e1', borderRadius: 8, background: '#fff' }}>
              <option value="">{eligibleLoading ? 'Loading colleagues…' : 'Select colleague'}</option>
              {eligible.map(person => <option key={person.id} value={person.id}>{person.first_name} {person.last_name} ({person.employee_code}) — {person.shift?.name} {person.shift?.start_time}-{person.shift?.end_time}</option>)}
            </select>
          </label>
        </div>
        <label style={{ display: 'grid', gap: 6, marginTop: 12, fontSize: 12, color: '#475569' }}>Reason (optional)
          <input value={reason} onChange={e => setReason(e.target.value)} maxLength={500} placeholder="Add a short reason" style={{ padding: 10, border: '1px solid #cbd5e1', borderRadius: 8 }} />
        </label>
        <button disabled={mutation.isPending || !eligible.length} type="submit" style={{ marginTop: 14, padding: '9px 16px', border: 0, borderRadius: 8, background: '#1d4ed8', color: '#fff', cursor: 'pointer' }}>Send request</button>
        {!eligibleLoading && eligible.length === 0 && <p style={{ margin: '10px 0 0', color: '#64748b', fontSize: 12 }}>No eligible colleague with an assigned shift was found for this date in your branch and department.</p>}
      </form>

      <h2 style={{ fontSize: 17, margin: '0 0 12px', color: '#0f172a' }}>My requests & approval inbox</h2>
      {isLoading ? <p>Loading shift swap requests…</p> : requests.length === 0 ? <div style={{ padding: 22, textAlign: 'center', border: '1px dashed #cbd5e1', borderRadius: 10, color: '#64748b' }}>No shift swap requests.</div> : <div style={{ display: 'grid', gap: 10 }}>
        {requests.map(item => {
          const isTarget = item.target_employee_id === user?.employeeId;
          const canApprove = ['manager','supervisor','plant_manager'].includes(String(user?.role || '').toLowerCase()) && item.requester_employee_id !== user?.employeeId && item.target_employee_id !== user?.employeeId;
          const status = item.status;
          return <article key={item.id} style={{ padding: 15, border: '1px solid #e2e8f0', borderRadius: 10, background: '#fff' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
              <div>
                <strong style={{ color: '#0f172a' }}>{item.requester_employee?.first_name} {item.requester_employee?.last_name} ↔ {item.target_employee?.first_name} {item.target_employee?.last_name}</strong>
                <div style={{ marginTop: 5, fontSize: 12, color: '#64748b' }}>{new Date(item.shift_date).toLocaleDateString('en-IN')} · {item.requester_shift?.name} ↔ {item.target_shift?.name}</div>
              </div>
              <span style={{ fontSize: 11, padding: '4px 9px', borderRadius: 20, background: status === 'approved' ? '#dcfce7' : status === 'rejected' ? '#fee2e2' : '#fef3c7', color: status === 'approved' ? '#166534' : status === 'rejected' ? '#991b1b' : '#92400e', height: 22 }}>{statusLabel(status)}</span>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
              {status === 'pending_peer' && isTarget && <button type="button" onClick={() => mutation.mutate({ path: `/attendance/shift-swaps/${item.id}/accept` })} style={{ padding: '7px 12px', border: 0, borderRadius: 7, background: '#15803d', color: '#fff' }}>Accept</button>}
              {status === 'pending_peer' && isTarget && <button type="button" onClick={() => mutation.mutate({ path: `/attendance/shift-swaps/${item.id}/decline` })} style={{ padding: '7px 12px', border: '1px solid #fecaca', borderRadius: 7, background: '#fff', color: '#991b1b' }}>Decline</button>}
              {status === 'pending_approval' && canApprove && <button type="button" onClick={() => mutation.mutate({ path: `/attendance/shift-swaps/${item.id}/approve` })} style={{ padding: '7px 12px', border: 0, borderRadius: 7, background: '#1d4ed8', color: '#fff' }}>Manager approve</button>}
              {status === 'pending_approval' && <button type="button" onClick={() => mutation.mutate({ path: `/attendance/shift-swaps/${item.id}/reject`, body: { reason: 'Rejected by authorized manager.' } })} style={{ padding: '7px 12px', border: '1px solid #fecaca', borderRadius: 7, background: '#fff', color: '#991b1b' }}>Manager reject</button>}
            </div>
          </article>;
        })}
      </div>}
    </section>
  );
}
