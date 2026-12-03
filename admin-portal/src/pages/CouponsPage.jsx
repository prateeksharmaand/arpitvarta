import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, ToggleLeft, ToggleRight, TicketPercent, Users, Copy, X } from 'lucide-react';
import api from '../services/api';
import PageHeader from '../components/PageHeader';
import toast from 'react-hot-toast';

const CATEGORIES = [
  { key: 'general', label: 'General offer' },
  { key: 'festival', label: 'Festival offer' },
  { key: 'scheduled_session', label: 'Upcoming scheduled session offer' },
  { key: 'new_user', label: 'New user offer' },
  { key: 'special', label: 'Special / limited offer' },
];
const APPLIES = [
  { key: 'recharge', label: 'Wallet recharge' },
  { key: 'consultation', label: 'Chat / call (live)' },
  { key: 'scheduled_session', label: 'Advance session booking' },
];
const STATE_STYLE = {
  live: 'bg-green-500/15 text-green-400',
  upcoming: 'bg-blue-500/15 text-blue-300',
  expired: 'bg-red-500/15 text-red-400',
  exhausted: 'bg-yellow-500/15 text-yellow-300',
  inactive: 'bg-text-muted/15 text-text-muted',
};
const label = (list, key) => list.find(x => x.key === key)?.label || key;

// <input type="datetime-local"> works in local time; the API stores UTC
const toLocalInput = (d) => {
  if (!d) return '';
  const x = new Date(d);
  return new Date(x.getTime() - x.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const fromLocalInput = (s) => (s ? new Date(s).toISOString() : null);
const fmt = (d) => (d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—');

const EMPTY = {
  code: '', title: '', description: '', category: 'general', festival_name: '', applies_to: 'recharge',
  consultation_types: [], discount_type: 'percent', discount_value: '', max_discount: '', min_amount: '',
  unlimited: true, max_uses: '', starts_now: true, starts_at: '', no_expiry: false, expires_at: '',
  is_active: true, show_on_home: true, banner_color: '#F97316',
};

const input = 'w-full bg-card border border-border rounded-xl px-3 py-2 text-text-primary text-sm focus:outline-none focus:border-brand';
const Field = ({ label: l, hint, children }) => (
  <div>
    <label className="text-xs text-text-muted mb-1 block">{l}</label>
    {children}
    {hint && <p className="text-[11px] text-text-muted mt-1">{hint}</p>}
  </div>
);

function preview(f) {
  const v = Number(f.discount_value) || 0;
  const cap = f.max_discount ? ` (up to ₹${f.max_discount})` : '';
  if (f.discount_type === 'free_minutes') return `First ${v} minute(s) of a chat/call free`;
  if (f.applies_to === 'recharge') return f.discount_type === 'percent' ? `${v}% extra wallet credit${cap}` : `₹${v} extra wallet credit`;
  if (f.applies_to === 'consultation') return f.discount_type === 'percent' ? `${v}% off every minute${cap}` : `₹${v} off the call/chat`;
  return f.discount_type === 'percent' ? `${v}% off the price${cap}` : `₹${v} off the price`;
}

function CouponModal({ coupon, onClose, onSaved }) {
  const isEdit = Boolean(coupon?.id);
  const [f, setF] = useState(() => coupon ? {
    ...EMPTY, ...coupon,
    description: coupon.description || '', festival_name: coupon.festival_name || '',
    consultation_types: coupon.consultation_types || [],
    max_discount: coupon.max_discount ?? '', min_amount: coupon.min_amount ?? '',
    unlimited: coupon.max_uses == null, max_uses: coupon.max_uses ?? '',
    starts_now: false, starts_at: toLocalInput(coupon.starts_at),
    no_expiry: !coupon.expires_at, expires_at: toLocalInput(coupon.expires_at),
    banner_color: coupon.banner_color || '#F97316',
  } : { ...EMPTY });
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));

  useEffect(() => {
    // Free minutes only exist for live chat/call
    if (f.discount_type === 'free_minutes' && f.applies_to !== 'consultation') set('discount_type', 'percent');
  }, [f.applies_to]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    if (!f.code.trim() || !f.title.trim()) return toast.error('Code and title are required');
    if (!(Number(f.discount_value) > 0)) return toast.error('Enter the discount value');
    if (f.discount_type === 'percent' && Number(f.discount_value) > 100) return toast.error('Percent cannot be more than 100');
    if (!f.unlimited && !(parseInt(f.max_uses, 10) >= 1)) return toast.error('Enter how many times it can be used, or choose unlimited');
    if (!f.no_expiry && !f.expires_at) return toast.error('Pick an expiry date, or choose "No expiry"');
    const body = {
      code: f.code, title: f.title, description: f.description || null,
      category: f.category, festival_name: f.category === 'festival' ? (f.festival_name || null) : null,
      applies_to: f.applies_to,
      consultation_types: f.applies_to === 'consultation' ? f.consultation_types : null,
      discount_type: f.discount_type, discount_value: Number(f.discount_value),
      max_discount: f.discount_type === 'percent' && f.max_discount !== '' ? Number(f.max_discount) : null,
      min_amount: f.min_amount === '' ? 0 : Number(f.min_amount),
      max_uses: f.unlimited ? null : parseInt(f.max_uses, 10),
      starts_at: f.starts_now ? new Date().toISOString() : fromLocalInput(f.starts_at),
      expires_at: f.no_expiry ? null : fromLocalInput(f.expires_at),
      is_active: f.is_active, show_on_home: f.show_on_home, banner_color: f.banner_color,
    };
    setSaving(true);
    try {
      if (isEdit) await api.put(`/coupons/${coupon.id}`, body);
      else await api.post('/coupons', body);
      toast.success(isEdit ? 'Coupon updated' : 'Coupon created');
      onSaved();
      onClose();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const toggleType = (t) => set('consultation_types', f.consultation_types.includes(t) ? f.consultation_types.filter(x => x !== t) : [...f.consultation_types, t]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-surface border border-border rounded-2xl w-full max-w-2xl max-h-[92vh] overflow-y-auto p-6">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-lg font-bold text-text-primary">{isEdit ? 'Edit coupon' : 'New coupon'}</h2>
          <button onClick={onClose} className="text-text-muted hover:text-text-primary"><X size={18} /></button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Coupon code" hint="Letters, digits, - or _. Users type this (any case).">
            <input className={`${input} uppercase`} value={f.code} onChange={e => set('code', e.target.value.toUpperCase())} placeholder="DIWALI50" />
          </Field>
          <Field label="Title (shown to users)">
            <input className={input} value={f.title} onChange={e => set('title', e.target.value)} placeholder="Diwali special" />
          </Field>
          <div className="md:col-span-2">
            <Field label="Description (optional)">
              <textarea className={input} rows={2} value={f.description} onChange={e => set('description', e.target.value)} placeholder="Terms or a short line about the offer" />
            </Field>
          </div>

          <Field label="Offer type">
            <select className={input} value={f.category} onChange={e => set('category', e.target.value)}>
              {CATEGORIES.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}
            </select>
          </Field>
          {f.category === 'festival' ? (
            <Field label="Festival name">
              <input className={input} value={f.festival_name} onChange={e => set('festival_name', e.target.value)} placeholder="Diwali, Holi, Navratri…" />
            </Field>
          ) : <div />}

          <Field label="Where can it be used?" hint="One coupon per recharge, per call/chat and per booking. Each user can use a coupon once.">
            <select className={input} value={f.applies_to} onChange={e => set('applies_to', e.target.value)}>
              {APPLIES.map(a => <option key={a.key} value={a.key}>{a.label}</option>)}
            </select>
          </Field>
          {f.applies_to === 'consultation' ? (
            <Field label="Consultation types" hint="None ticked = all types">
              <div className="flex gap-4 py-2">
                {[['chat', 'Chat'], ['voice', 'Call'], ['video', 'Video']].map(([k, l]) => (
                  <label key={k} className="flex items-center gap-2 text-sm text-text-secondary">
                    <input type="checkbox" checked={f.consultation_types.includes(k)} onChange={() => toggleType(k)} /> {l}
                  </label>
                ))}
              </div>
            </Field>
          ) : <div />}

          <Field label="Discount type">
            <select className={input} value={f.discount_type} onChange={e => set('discount_type', e.target.value)}>
              <option value="percent">{f.applies_to === 'recharge' ? 'Percent extra credit' : 'Percent off'}</option>
              <option value="flat">{f.applies_to === 'recharge' ? 'Flat ₹ extra credit' : 'Flat ₹ off'}</option>
              {f.applies_to === 'consultation' && <option value="free_minutes">Free minutes</option>}
            </select>
          </Field>
          <Field label={f.discount_type === 'percent' ? 'Percent' : f.discount_type === 'flat' ? 'Amount (₹)' : 'Free minutes'}>
            <input type="number" min="0" className={input} value={f.discount_value} onChange={e => set('discount_value', e.target.value)} />
          </Field>
          {f.discount_type === 'percent' && (
            <Field label="Maximum discount ₹ (optional)" hint="Caps the percent">
              <input type="number" min="0" className={input} value={f.max_discount} onChange={e => set('max_discount', e.target.value)} placeholder="No cap" />
            </Field>
          )}
          {f.applies_to !== 'consultation' && (
            <Field label="Minimum amount ₹ (optional)">
              <input type="number" min="0" className={input} value={f.min_amount} onChange={e => set('min_amount', e.target.value)} placeholder="0" />
            </Field>
          )}

          <Field label="Total uses">
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-2 text-sm text-text-secondary whitespace-nowrap">
                <input type="checkbox" checked={f.unlimited} onChange={e => set('unlimited', e.target.checked)} /> Unlimited
              </label>
              {!f.unlimited && <input type="number" min="1" className={input} value={f.max_uses} onChange={e => set('max_uses', e.target.value)} placeholder="e.g. 100" />}
            </div>
          </Field>
          <div />

          <Field label="Starts" hint="A future start makes it an upcoming offer (shown under 'Upcoming' in the app).">
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-2 text-sm text-text-secondary whitespace-nowrap">
                <input type="checkbox" checked={f.starts_now} onChange={e => set('starts_now', e.target.checked)} /> Now
              </label>
              {!f.starts_now && <input type="datetime-local" className={input} value={f.starts_at} onChange={e => set('starts_at', e.target.value)} />}
            </div>
          </Field>
          <Field label="Expires">
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-2 text-sm text-text-secondary whitespace-nowrap">
                <input type="checkbox" checked={f.no_expiry} onChange={e => set('no_expiry', e.target.checked)} /> No expiry
              </label>
              {!f.no_expiry && <input type="datetime-local" className={input} value={f.expires_at} onChange={e => set('expires_at', e.target.value)} />}
            </div>
          </Field>

          <Field label="Home screen banner">
            <div className="flex items-center gap-4 py-1">
              <label className="flex items-center gap-2 text-sm text-text-secondary">
                <input type="checkbox" checked={f.show_on_home} onChange={e => set('show_on_home', e.target.checked)} /> Show on home banner
              </label>
              <input type="color" value={f.banner_color} onChange={e => set('banner_color', e.target.value)} className="w-9 h-9 bg-transparent" title="Banner colour" />
            </div>
          </Field>
          <Field label="Status">
            <label className="flex items-center gap-2 text-sm text-text-secondary py-2">
              <input type="checkbox" checked={f.is_active} onChange={e => set('is_active', e.target.checked)} /> Active
            </label>
          </Field>
        </div>

        <div className="mt-5 rounded-xl p-4 text-text-primary" style={{ background: f.banner_color || '#F97316' }}>
          <p className="text-xs opacity-80">{f.category === 'festival' && f.festival_name ? `${f.festival_name} offer` : label(CATEGORIES, f.category)}</p>
          <p className="font-bold">{f.title || 'Coupon title'}</p>
          <p className="text-sm">{preview(f)}</p>
          <p className="mt-2 inline-block border border-dashed border-white/70 rounded-lg px-2 py-0.5 font-mono text-sm">{f.code || 'CODE'}</p>
        </div>

        <div className="flex gap-3 mt-6">
          <button onClick={onClose} className="flex-1 py-2.5 rounded-xl border border-border text-text-secondary hover:text-text-primary text-sm">Cancel</button>
          <button onClick={save} disabled={saving} className="flex-1 py-2.5 rounded-xl bg-brand text-white font-medium text-sm hover:bg-brand/90 disabled:opacity-50">
            {saving ? 'Saving…' : (isEdit ? 'Save changes' : 'Create coupon')}
          </button>
        </div>
      </div>
    </div>
  );
}

function RedemptionsModal({ coupon, onClose }) {
  const [rows, setRows] = useState(null);
  useEffect(() => { api.get(`/coupons/${coupon.id}/redemptions`).then(r => setRows(r.data.data)).catch(() => setRows([])); }, [coupon.id]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-surface border border-border rounded-2xl w-full max-w-2xl max-h-[85vh] overflow-y-auto p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold text-text-primary">Used by — {coupon.code}</h2>
          <button onClick={onClose} className="text-text-muted hover:text-text-primary"><X size={18} /></button>
        </div>
        {!rows ? <p className="text-text-muted text-sm">Loading…</p> : rows.length === 0 ? <p className="text-text-muted text-sm">Nobody has used this coupon yet.</p> : (
          <table className="w-full text-sm">
            <thead><tr className="text-text-muted text-left"><th className="py-2">User</th><th>Used for</th><th>Benefit</th><th>When</th></tr></thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.id} className="border-t border-border text-text-secondary">
                  <td className="py-2"><div className="text-text-primary">{r.user_name}</div><div className="text-xs">{r.user_email || r.user_phone}</div></td>
                  <td>{label(APPLIES, r.context)}</td>
                  <td>₹{Number(r.discount_amount).toFixed(2)}</td>
                  <td>{fmt(r.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

export default function CouponsPage() {
  const [coupons, setCoupons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null);
  const [usedBy, setUsedBy] = useState(null);
  const [filters, setFilters] = useState({ state: '', category: '', applies_to: '', q: '' });

  const load = async () => {
    try {
      const params = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));
      const res = await api.get('/coupons', { params });
      setCoupons(res.data.data);
    } catch {
      /* toast shown by api */
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, [filters.state, filters.category, filters.applies_to]); // eslint-disable-line react-hooks/exhaustive-deps

  const counts = useMemo(() => coupons.reduce((a, c) => ({ ...a, [c.state]: (a[c.state] || 0) + 1 }), {}), [coupons]);

  const toggle = async (c) => {
    try {
      await api.put(`/coupons/${c.id}`, { is_active: !c.is_active });
      toast.success(c.is_active ? 'Coupon switched off' : 'Coupon switched on');
      load();
    } catch (err) { toast.error(err.response?.data?.message || 'Update failed'); }
  };
  const remove = async (c) => {
    if (!window.confirm(`Delete coupon ${c.code}?`)) return;
    try {
      const r = await api.delete(`/coupons/${c.id}`);
      toast.success(r.data.message || 'Coupon deleted');
      load();
    } catch (err) { toast.error(err.response?.data?.message || 'Delete failed'); }
  };

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <PageHeader
        title="Coupons & Offers"
        subtitle="Festival, scheduled-session and other offers for recharge, chat/call, and advance bookings"
        action={<button onClick={() => setModal('new')} className="flex items-center gap-2 px-4 py-2 bg-brand text-white rounded-xl text-sm font-medium hover:bg-brand/90"><Plus size={16} /> New coupon</button>}
      />

      <div className="flex flex-wrap gap-2 mb-5">
        {['', 'live', 'upcoming', 'expired', 'exhausted', 'inactive'].map(s => (
          <button key={s || 'all'} onClick={() => setFilters(f => ({ ...f, state: s }))}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${filters.state === s ? 'border-brand text-brand bg-brand/10' : 'border-border text-text-secondary'}`}>
            {s ? s[0].toUpperCase() + s.slice(1) : 'All'}{s && counts[s] ? ` (${counts[s]})` : ''}
          </button>
        ))}
        <select className="bg-card border border-border rounded-lg px-2 py-1.5 text-xs text-text-primary" value={filters.category} onChange={e => setFilters(f => ({ ...f, category: e.target.value }))}>
          <option value="">All offer types</option>
          {CATEGORIES.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}
        </select>
        <select className="bg-card border border-border rounded-lg px-2 py-1.5 text-xs text-text-primary" value={filters.applies_to} onChange={e => setFilters(f => ({ ...f, applies_to: e.target.value }))}>
          <option value="">Used anywhere</option>
          {APPLIES.map(a => <option key={a.key} value={a.key}>{a.label}</option>)}
        </select>
        <input className="bg-card border border-border rounded-lg px-3 py-1.5 text-xs text-text-primary flex-1 min-w-[160px]" placeholder="Search code, title or festival… (Enter)"
          value={filters.q} onChange={e => setFilters(f => ({ ...f, q: e.target.value }))} onKeyDown={e => e.key === 'Enter' && load()} />
      </div>

      {loading ? (
        <div className="flex justify-center py-16"><div className="w-6 h-6 border-2 border-brand border-t-transparent rounded-full animate-spin" /></div>
      ) : coupons.length === 0 ? (
        <div className="flex flex-col items-center py-16 text-text-muted gap-3"><TicketPercent size={40} className="opacity-40" /><p className="text-sm">No coupons yet.</p></div>
      ) : (
        <div className="bg-surface border border-border rounded-2xl overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-text-muted text-left text-xs uppercase tracking-wide">
                <th className="px-4 py-3">Code</th><th>Offer</th><th>Used for</th><th>Uses</th><th>Valid</th><th>State</th><th className="text-right px-4">Actions</th>
              </tr>
            </thead>
            <tbody>
              {coupons.map(c => (
                <tr key={c.id} className="border-t border-border align-top">
                  <td className="px-4 py-3">
                    <button onClick={() => { navigator.clipboard?.writeText(c.code); toast.success('Code copied'); }} className="font-mono text-text-primary flex items-center gap-1.5 hover:text-brand">
                      {c.code} <Copy size={12} />
                    </button>
                    {c.show_on_home && <span className="text-[10px] text-brand">on home banner</span>}
                  </td>
                  <td className="py-3 pr-3">
                    <div className="text-text-primary">{c.title}</div>
                    <div className="text-xs text-text-muted">{c.summary}</div>
                    <div className="text-[11px] text-text-muted mt-0.5">{c.category === 'festival' && c.festival_name ? `🎉 ${c.festival_name}` : label(CATEGORIES, c.category)}</div>
                  </td>
                  <td className="py-3 text-text-secondary">
                    {label(APPLIES, c.applies_to)}
                    {c.consultation_types?.length ? <div className="text-[11px] text-text-muted">{c.consultation_types.map(t => (t === 'voice' ? 'call' : t)).join(', ')}</div> : null}
                  </td>
                  <td className="py-3 text-text-secondary">{c.used_count} / {c.max_uses ?? '∞'}</td>
                  <td className="py-3 text-xs text-text-secondary whitespace-nowrap">
                    <div>From {fmt(c.starts_at)}</div>
                    <div>{c.expires_at ? `To ${fmt(c.expires_at)}` : 'No expiry'}</div>
                  </td>
                  <td className="py-3"><span className={`text-xs px-2 py-0.5 rounded-full ${STATE_STYLE[c.state]}`}>{c.state}</span></td>
                  <td className="py-3 px-4">
                    <div className="flex justify-end gap-1">
                      <button title="Used by" onClick={() => setUsedBy(c)} className="p-2 rounded-lg text-text-muted hover:text-text-primary"><Users size={16} /></button>
                      <button title={c.is_active ? 'Switch off' : 'Switch on'} onClick={() => toggle(c)} className={`p-2 rounded-lg ${c.is_active ? 'text-green-400' : 'text-text-muted'}`}>{c.is_active ? <ToggleRight size={18} /> : <ToggleLeft size={18} />}</button>
                      <button title="Edit" onClick={() => setModal(c)} className="p-2 rounded-lg text-text-muted hover:text-brand"><Pencil size={16} /></button>
                      <button title="Delete" onClick={() => remove(c)} className="p-2 rounded-lg text-text-muted hover:text-red-400"><Trash2 size={16} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modal && <CouponModal coupon={modal === 'new' ? null : modal} onClose={() => setModal(null)} onSaved={load} />}
      {usedBy && <RedemptionsModal coupon={usedBy} onClose={() => setUsedBy(null)} />}
    </div>
  );
}
