import React, { useCallback, useEffect, useState } from 'react';
import api from '../../services/api';
import { useAuthStore } from '../../store/authStore';

export default function NotificationsPage() {
  const { user } = useAuthStore();
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const canPublish = ['super_admin', 'admin', 'hr_admin'].includes(String(user?.systemRole || user?.system_role || user?.role || '').toLowerCase());

  const load = useCallback(async () => {
    setError('');
    try {
      const [feed, count] = await Promise.all([
        api.get('/notifications/feed'),
        api.get('/notifications/feed/unread-count'),
      ]);
      setItems(feed.data?.data?.data || feed.data?.data || []);
      setUnread(Number(count.data?.data?.count || 0));
    } catch (e) {
      setError(e.response?.data?.message || 'Unable to load announcements.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function markRead(id) {
    try {
      await api.post(`/notifications/feed/${encodeURIComponent(id)}/read`);
      await load();
    } catch (e) {
      setError(e.response?.data?.message || 'Unable to update announcement status.');
    }
  }

  async function markAllRead() {
    try {
      await api.post('/notifications/feed/read-all');
      await load();
    } catch (e) {
      setError(e.response?.data?.message || 'Unable to mark announcements as read.');
    }
  }

  async function publish(event) {
    event.preventDefault();
    if (!title.trim() || !body.trim()) return;
    setSending(true);
    setError('');
    try {
      await api.post('/notifications/feed', { title: title.trim(), body: body.trim(), type: 'manual', priority: 'normal' });
      setTitle('');
      setBody('');
      await load();
    } catch (e) {
      setError(e.response?.data?.message || 'Unable to publish announcement.');
    } finally {
      setSending(false);
    }
  }

  return (
    <section style={{ maxWidth: 980, margin: '0 auto', width: '100%' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap', marginBottom: 20 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 24, color: 'var(--text-primary, #0f172a)' }}>Announcements</h1>
          <p style={{ margin: '6px 0 0', color: 'var(--text-secondary, #64748b)' }}>{unread} unread announcements</p>
        </div>
        <button type="button" onClick={markAllRead} disabled={!unread} style={{ padding: '9px 14px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', cursor: unread ? 'pointer' : 'not-allowed' }}>Mark all as read</button>
      </div>
      {error && <div role="alert" style={{ padding: 12, marginBottom: 14, borderRadius: 8, background: '#fef2f2', color: '#991b1b' }}>{error}</div>}
      {canPublish && <form onSubmit={publish} style={{ padding: 16, marginBottom: 20, border: '1px solid #e2e8f0', borderRadius: 12, background: '#fff' }}>
        <h2 style={{ margin: '0 0 12px', fontSize: 16 }}>Publish company announcement</h2>
        <input value={title} onChange={e => setTitle(e.target.value)} maxLength={160} placeholder="Announcement title" required style={{ display: 'block', width: '100%', boxSizing: 'border-box', padding: 10, marginBottom: 10, border: '1px solid #cbd5e1', borderRadius: 8 }} />
        <textarea value={body} onChange={e => setBody(e.target.value)} maxLength={10000} rows={3} placeholder="Write the announcement" required style={{ display: 'block', width: '100%', boxSizing: 'border-box', padding: 10, marginBottom: 10, border: '1px solid #cbd5e1', borderRadius: 8 }} />
        <button type="submit" disabled={sending} style={{ padding: '9px 16px', border: 0, borderRadius: 8, background: '#1d4ed8', color: '#fff', cursor: sending ? 'wait' : 'pointer' }}>{sending ? 'Publishing…' : 'Publish'}</button>
      </form>}
      {loading ? <p>Loading announcements…</p> : items.length === 0 ? <div style={{ padding: 24, border: '1px dashed #cbd5e1', borderRadius: 12, color: '#64748b', textAlign: 'center' }}>No announcements yet.</div> : <div style={{ display: 'grid', gap: 12 }}>
        {items.map(item => <article key={item.id} style={{ padding: 16, border: '1px solid #e2e8f0', borderRadius: 12, background: item.is_read ? '#fff' : '#eff6ff' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start' }}>
            <div><h2 style={{ margin: 0, fontSize: 17 }}>{item.title}</h2><p style={{ margin: '8px 0', whiteSpace: 'pre-wrap', color: '#334155' }}>{item.body}</p><small style={{ color: '#64748b' }}>{item.created_at ? new Date(item.created_at).toLocaleString() : ''}</small></div>
            {!item.is_read && <button type="button" onClick={() => markRead(item.id)} style={{ whiteSpace: 'nowrap', padding: '7px 10px', borderRadius: 7, border: '1px solid #93c5fd', background: '#fff', cursor: 'pointer' }}>Mark read</button>}
          </div>
        </article>)}
      </div>}
    </section>
  );
}
