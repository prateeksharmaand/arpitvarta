import React, { useEffect, useState } from 'react';
import { CalendarClock, X, Plus, Pencil, Trash2, ToggleLeft, ToggleRight } from 'lucide-react';
import api from '../services/api';
import PageHeader from '../components/PageHeader';
import toast from 'react-hot-toast';

const STATUS = {
  open: { label: 'Waiting for professional', cls: 'bg-yellow-500/15 text-yellow-300' },
  assigned: { label: 'Professional confirmed', cls: 'bg-blue-500/15 text-blue-300' },
  in_progress: { label: 'In progress', cls: 'bg-purple-500/15 text-purple-300' },
  completed: { label: 'Completed', cls: 'bg-green-500/15 text-green-400' },
  cancelled: { label: 'Cancelled', cls: 'bg-red-500/15 text-red-400' },
  expired: { label: 'Expired (no professional)', cls: 'bg-text-muted/15 text-text-muted' },
  missed: { label: 'Missed', cls: 'bg-brand/15 text-brand' },
  paused: { label: 'Paused', cls: 'bg-text-muted/15 text-text-muted' },
};
const TYPE = { chat: 'Chat', voice: 'Call', video: 'Video' };
const fmt = (d) => (d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—');
const input = 'w-full bg-card border border-border rounded-xl px-3 py-2 text-text-primary text-sm focus:outline-none focus:border-brand';
const Badge = ({ s }) => <span className={`text-xs px-2 py-0.5 rounded-full whitespace-nowrap ${STATUS[s]?.cls || 'bg-text-muted/15 text-text-muted'}`}>{STATUS[s]?.label || s}</span>;

function DetailModal({ id, onClose, onChanged }) {
  const [s, setS] = useState(null);
  const [pros, setPros] = useState([]);
  const [proId, setProId] = useState('');
  const [busy, setBusy] = useState(false);
  const load = () => api.get(`/scheduled-sessions/${id}`).then(r => setS(r.data.data)).catch(() => {});
  useEffect(() => {
    load();
    api.get('/professionals', { params: { status: 'approved', limit: 500 } }).then(r => setPros(r.data.data || [])).catch(() => setPros([]));
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const act = async (path, body, ok) => {
    setBusy(true);
    try {
      const r = await api.post(`/scheduled-sessions/${id}/${path}`, body);
      setS(r.data.data);
      toast.success(ok);
      onChanged();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Action failed');
    } finally {
      setBusy(false);
    }
  };

  if (!s) return null;
  const live = ['open', 'assigned'].includes(s.status);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-surface border border-border rounded-2xl w-full max-w-2xl max-h-[92vh] overflow-y-auto p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-lg font-bold text-text-primary">{s.booking_no}</h2>
            <p className="text-xs text-text-muted">{TYPE[s.type]} · {s.duration_minutes} min · {fmt(s.scheduled_at)}</p>
          </div>
          <div className="flex items-center gap-3"><Badge s={s.status} /><button onClick={onClose} className="text-text-muted hover:text-text-primary"><X size={18} /></button></div>
        </div>

        <div className="grid grid-cols-2 gap-3 text-sm mb-4">
          <div className="bg-card rounded-xl p-3"><p className="text-xs text-text-muted">User</p><p className="text-text-primary">{s.user_name}</p></div>
          <div className="bg-card rounded-xl p-3"><p className="text-xs text-text-muted">Professional</p><p className="text-text-primary">{s.professional_name || '— not yet —'}</p></div>
          <div className="bg-card rounded-xl p-3"><p className="text-xs text-text-muted">Paid</p><p className="text-text-primary">₹{Number(s.amount_paid).toFixed(2)} <span className="text-xs text-text-muted">(price ₹{Number(s.price)}{Number(s.discount) > 0 ? `, coupon −₹${Number(s.discount)}` : ''})</span></p></div>
          <div className="bg-card rounded-xl p-3"><p className="text-xs text-text-muted">{s.status === 'completed' ? 'Professional earned' : 'Professional will earn'}</p><p className="text-text-primary">₹{(s.status === 'completed' ? Number(s.professional_earning || 0) : Number(s.price) * s.professional_share_percent / 100).toFixed(2)} <span className="text-xs text-text-muted">({s.professional_share_percent}% of price, paid on completion)</span></p></div>
          <div className="bg-card rounded-xl p-3"><p className="text-xs text-text-muted">Topic / language</p><p className="text-text-primary">{s.topic || '—'} · {s.language || 'any'}</p></div>
          <div className="bg-card rounded-xl p-3"><p className="text-xs text-text-muted">Time used</p><p className="text-text-primary">{Math.ceil((s.used_seconds || 0) / 60)} / {s.duration_minutes} min</p></div>
          {Number(s.refunded_amount) > 0 && <div className="bg-card rounded-xl p-3 col-span-2"><p className="text-xs text-text-muted">Refunded</p><p className="text-text-primary">₹{Number(s.refunded_amount)} on {fmt(s.refunded_at)}</p></div>}
          {s.notes && <div className="bg-card rounded-xl p-3 col-span-2"><p className="text-xs text-text-muted">Notes</p><p className="text-text-primary whitespace-pre-wrap">{s.notes}</p></div>}
        </div>

        <h3 className="text-sm font-semibold text-text-primary mb-2">Status timeline</h3>
        <ol className="border-l border-border ml-2 mb-5">
          {(s.events || []).map((e, i) => (
            <li key={i} className="ml-4 mb-3 relative">
              <span className="absolute -left-[21px] top-1 w-2.5 h-2.5 rounded-full bg-brand" />
              <div className="flex items-center gap-2"><Badge s={e.status} /><span className="text-xs text-text-muted">{fmt(e.created_at)} · {e.actor_type}</span></div>
              {e.note && <p className="text-xs text-text-secondary mt-1">{e.note}</p>}
            </li>
          ))}
        </ol>

        {live && (
          <div className="space-y-3 border-t border-border pt-4">
            <div className="flex gap-2">
              <select className={input} value={proId} onChange={e => setProId(e.target.value)}>
                <option value="">{pros.length ? 'Choose a professional…' : 'No access to the professional list'}</option>
                {pros.map(a => <option key={a.id} value={a.id}>{a.display_name} {a.is_online ? '🟢' : ''}</option>)}
              </select>
              <button disabled={!proId || busy} onClick={() => act('assign', { professional_id: proId }, 'Professional assigned')} className="px-4 rounded-xl bg-brand text-white text-sm disabled:opacity-50 whitespace-nowrap">
                {s.professional_id ? 'Reassign' : 'Assign'}
              </button>
            </div>
            <div className="flex gap-2">
              {s.status === 'assigned' && (
                <button disabled={busy} onClick={() => window.confirm('Mark completed and pay the professional?') && act('complete', {}, 'Marked completed')} className="flex-1 py-2 rounded-xl border border-green-500/40 text-green-400 text-sm">Mark completed</button>
              )}
              <button disabled={busy} onClick={() => { const reason = window.prompt('Reason for cancelling (the user is refunded in full):'); if (reason !== null) act('cancel', { reason }, 'Cancelled and refunded'); }} className="flex-1 py-2 rounded-xl border border-red-500/40 text-red-400 text-sm">Cancel & refund</button>
            </div>
          </div>
        )}
        {s.status === 'in_progress' && (
          <button disabled={busy} onClick={() => window.confirm('Mark completed and pay the professional?') && act('complete', {}, 'Marked completed')} className="w-full py-2 rounded-xl border border-green-500/40 text-green-400 text-sm">Mark completed</button>
        )}
      </div>
    </div>
  );
}

function PricesTab() {
  const [rows, setRows] = useState([]);
  const [edit, setEdit] = useState(null);
  const load = () => api.get('/session-prices').then(r => setRows(r.data.data)).catch(() => {});
  useEffect(() => { load(); }, []);
  const save = async () => {
    try {
      const body = { type: edit.type, duration_minutes: Number(edit.duration_minutes), price: Number(edit.price), professional_share_percent: Number(edit.professional_share_percent ?? 80), sort_order: Number(edit.sort_order || 0) };
      if (edit.id) await api.put(`/session-prices/${edit.id}`, body); else await api.post('/session-prices', body);
      toast.success('Saved');
      setEdit(null);
      load();
    } catch (err) { toast.error(err.response?.data?.message || 'Save failed'); }
  };
  const toggle = async (p) => {
    try { await api.put(`/session-prices/${p.id}`, { is_active: !p.is_active }); load(); } catch (err) { toast.error(err.response?.data?.message || 'Update failed'); }
  };
  const remove = async (p) => {
    if (!window.confirm('Delete this price? Existing bookings keep their price.')) return;
    try { await api.delete(`/session-prices/${p.id}`); load(); } catch { toast.error('Delete failed'); }
  };
  return (
    <div>
      <div className="flex justify-between items-center mb-3">
        <p className="text-sm text-text-secondary">Fixed prices users pay upfront when booking an advance session. The professional gets their share when the session is completed.</p>
        <button onClick={() => setEdit({ type: 'chat', duration_minutes: 30, price: '', professional_share_percent: 80 })} className="flex items-center gap-2 px-3 py-2 bg-brand text-white rounded-xl text-sm"><Plus size={14} /> Add price</button>
      </div>
      <div className="bg-surface border border-border rounded-2xl overflow-hidden">
        <table className="w-full text-sm">
          <thead><tr className="text-text-muted text-left text-xs uppercase"><th className="px-4 py-3">Type</th><th>Duration</th><th>Price</th><th>Professional share</th><th className="text-right px-4">Actions</th></tr></thead>
          <tbody>
            {rows.map(p => (
              <tr key={p.id} className={`border-t border-border ${p.is_active ? '' : 'opacity-50'}`}>
                <td className="px-4 py-3 text-text-primary">{TYPE[p.type]}</td>
                <td className="text-text-secondary">{p.duration_minutes} min</td>
                <td className="text-text-primary">₹{Number(p.price)}</td>
                <td className="text-text-secondary">{p.professional_share_percent}% (₹{(Number(p.price) * p.professional_share_percent / 100).toFixed(0)})</td>
                <td className="px-4"><div className="flex justify-end gap-1">
                  <button onClick={() => toggle(p)} className={`p-2 ${p.is_active ? 'text-green-400' : 'text-text-muted'}`}>{p.is_active ? <ToggleRight size={18} /> : <ToggleLeft size={18} />}</button>
                  <button onClick={() => setEdit(p)} className="p-2 text-text-muted hover:text-brand"><Pencil size={15} /></button>
                  <button onClick={() => remove(p)} className="p-2 text-text-muted hover:text-red-400"><Trash2 size={15} /></button>
                </div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {edit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-surface border border-border rounded-2xl w-full max-w-sm p-6 space-y-3">
            <h2 className="text-text-primary font-bold">{edit.id ? 'Edit price' : 'New price'}</h2>
            <select className={input} value={edit.type} onChange={e => setEdit({ ...edit, type: e.target.value })}>{Object.entries(TYPE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            <input className={input} type="number" placeholder="Duration (minutes)" value={edit.duration_minutes} onChange={e => setEdit({ ...edit, duration_minutes: e.target.value })} />
            <input className={input} type="number" placeholder="Price ₹" value={edit.price} onChange={e => setEdit({ ...edit, price: e.target.value })} />
            <input className={input} type="number" placeholder="Professional share %" value={edit.professional_share_percent} onChange={e => setEdit({ ...edit, professional_share_percent: e.target.value })} />
            <div className="flex gap-2 pt-2">
              <button onClick={() => setEdit(null)} className="flex-1 py-2 rounded-xl border border-border text-text-secondary text-sm">Cancel</button>
              <button onClick={save} className="flex-1 py-2 rounded-xl bg-brand text-white text-sm">Save</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ScheduledSessionsPage() {
  const [tab, setTab] = useState('bookings');
  const [rows, setRows] = useState([]);
  const [stats, setStats] = useState({});
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [open, setOpen] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    try {
      const r = await api.get('/scheduled-sessions', { params: { status: status || undefined, q: q || undefined, page } });
      setRows(r.data.data); setStats(r.data.stats || {}); setTotal(r.data.total || 0);
    } catch { /* toast by api */ } finally { setLoading(false); }
  };
  useEffect(() => { if (tab === 'bookings') load(); }, [status, page, tab]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (tab !== 'bookings') return undefined;
    const t = setInterval(load, 30000); // statuses change on their own (apply, start, expiry)
    return () => clearInterval(t);
  }, [tab, status, page, q]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <PageHeader title="Advance Sessions" subtitle="Booked consultations, which professional took them, and their status" />
      <div className="flex gap-2 mb-5">
        {[['bookings', 'Bookings'], ['prices', 'Session prices']].map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`px-4 py-2 rounded-xl text-sm ${tab === k ? 'bg-brand text-white' : 'bg-card text-text-secondary border border-border'}`}>{l}</button>
        ))}
      </div>

      {tab === 'prices' ? <PricesTab /> : (
        <>
          <div className="flex flex-wrap gap-2 mb-4">
            {['', 'open', 'assigned', 'in_progress', 'completed', 'cancelled', 'expired', 'missed'].map(s => (
              <button key={s || 'all'} onClick={() => { setStatus(s); setPage(1); }}
                className={`px-3 py-1.5 rounded-lg text-xs border ${status === s ? 'border-brand text-brand bg-brand/10' : 'border-border text-text-secondary'}`}>
                {s ? STATUS[s].label : 'All'}{s && stats[s] ? ` (${stats[s]})` : ''}
              </button>
            ))}
            <input className="bg-card border border-border rounded-lg px-3 py-1.5 text-xs text-text-primary flex-1 min-w-[180px]" placeholder="Booking no, user, email or professional (Enter)"
              value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => e.key === 'Enter' && (setPage(1), load())} />
          </div>

          {loading ? <div className="flex justify-center py-16"><div className="w-6 h-6 border-2 border-brand border-t-transparent rounded-full animate-spin" /></div>
            : rows.length === 0 ? <div className="flex flex-col items-center py-16 text-text-muted gap-3"><CalendarClock size={40} className="opacity-40" /><p className="text-sm">No bookings.</p></div>
            : (
              <div className="bg-surface border border-border rounded-2xl overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="text-text-muted text-left text-xs uppercase"><th className="px-4 py-3">Booking</th><th>When</th><th>User</th><th>Professional</th><th>Paid</th><th>Status</th></tr></thead>
                  <tbody>
                    {rows.map(s => (
                      <tr key={s.id} onClick={() => setOpen(s.id)} className="border-t border-border hover:bg-surface-light cursor-pointer">
                        <td className="px-4 py-3"><div className="text-text-primary font-mono text-xs">{s.booking_no}</div><div className="text-xs text-text-muted">{TYPE[s.type]} · {s.duration_minutes} min</div></td>
                        <td className="text-text-secondary text-xs whitespace-nowrap">{fmt(s.scheduled_at)}</td>
                        <td><div className="text-text-primary">{s.user_name}</div><div className="text-xs text-text-muted">{s.user_email || s.user_phone}</div></td>
                        <td className="text-text-secondary">{s.professional_name || '—'}</td>
                        <td className="text-text-primary">₹{Number(s.amount_paid).toFixed(0)}{Number(s.discount) > 0 && <span className="text-xs text-green-400"> (−₹{Number(s.discount)})</span>}</td>
                        <td><Badge s={s.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          {total > 50 && (
            <div className="flex justify-center gap-2 mt-4">
              <button disabled={page <= 1} onClick={() => setPage(p => p - 1)} className="px-3 py-1.5 rounded-lg border border-border text-sm text-text-secondary disabled:opacity-40">Previous</button>
              <span className="text-sm text-text-muted py-1.5">Page {page} of {Math.ceil(total / 50)}</span>
              <button disabled={page * 50 >= total} onClick={() => setPage(p => p + 1)} className="px-3 py-1.5 rounded-lg border border-border text-sm text-text-secondary disabled:opacity-40">Next</button>
            </div>
          )}
        </>
      )}
      {open && <DetailModal id={open} onClose={() => setOpen(null)} onChanged={load} />}
    </div>
  );
}
