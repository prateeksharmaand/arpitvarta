import React, { useEffect, useState, useCallback } from 'react';
import { ChevronLeft, ChevronRight, Check, X, Ban, ShieldCheck, Eye, Search, FileText, UserCog, IndianRupee } from 'lucide-react';
import { Tooltip } from '../components/Tooltip';
import { format } from 'date-fns';
import api from '../services/api';
import PageHeader from '../components/PageHeader';
import { TableShimmer } from '../components/Shimmer';
import toast from 'react-hot-toast';

const fmt = (n) => `₹${new Intl.NumberFormat('en-IN').format(parseFloat(n) || 0)}`;

function RatesModal({ professional, onClose, onSaved }) {
  const [chat, setChat]   = useState(professional.per_minute_rate_chat);
  const [call, setCall]   = useState(professional.per_minute_rate_call);
  const [video, setVideo] = useState(professional.per_minute_rate_video);
  const [freeChat, setFreeChat] = useState(professional.free_chat === true);
  const [freeCalls, setFreeCalls] = useState(professional.free_calls === true);
  const [loading, setLoading] = useState(false);

  const save = async () => {
    setLoading(true);
    try {
      await api.put(`/professionals/${professional.id}/rates`, {
        per_minute_rate_chat: parseFloat(chat),
        per_minute_rate_call: parseFloat(call),
        per_minute_rate_video: parseFloat(video),
      });
      // Free settings go through the profile edit (recorded in the audit log)
      if (freeChat !== (professional.free_chat === true) || freeCalls !== (professional.free_calls === true)) {
        await api.put(`/professionals/${professional.id}`, { free_chat: freeChat, free_calls: freeCalls });
      }
      toast.success('Rates updated');
      onSaved();
      onClose();
    } catch {
      toast.error('Failed to update rates');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="card w-full max-w-sm">
        <h3 className="font-semibold text-text-primary mb-4">Rates & free sessions — {professional.display_name}</h3>
        <div className="space-y-2 mb-4">
          {[['Chat is free', freeChat, setFreeChat], ['Calls are free (voice & video)', freeCalls, setFreeCalls]].map(([label, val, set]) => (
            <label key={label} className="flex items-center justify-between gap-3 bg-surface-light border border-border rounded-xl px-3 py-2 cursor-pointer">
              <span className="text-sm text-text-secondary">{label}</span>
              <input type="checkbox" checked={val} onChange={(e) => set(e.target.checked)} className="accent-brand w-4 h-4" />
            </label>
          ))}
          <p className="text-xs text-text-muted">Free sessions are never billed, not even the ₹1 minimum.</p>
        </div>
        {[['Chat (₹/min)', chat, setChat, freeChat], ['Call (₹/min)', call, setCall, freeCalls], ['Video (₹/min)', video, setVideo, freeCalls]].map(([label, val, set, free]) => (
          <div key={label} className="mb-3">
            <label className="text-xs text-text-secondary mb-1 block">{label}{free && <span className="ml-1 text-success font-semibold">· Free</span>}</label>
            <input type="number" className="input disabled:opacity-50" value={val} onChange={(e) => set(e.target.value)} min="1" disabled={free} />
          </div>
        ))}
        <div className="flex gap-2 mt-4">
          <button onClick={onClose} className="btn-ghost flex-1">Cancel</button>
          <button onClick={save} disabled={loading} className="btn-primary flex-1">{loading ? 'Saving…' : 'Save'}</button>
        </div>
      </div>
    </div>
  );
}

function DetailModal({ professional: a, categories, onClose, onSaved }) {
  const [categoryId, setCategoryId] = useState(a.category_id || '');
  const docs = Array.isArray(a.documents) ? a.documents : [];
  const saveCategory = async () => {
    try {
      await api.put(`/professionals/${a.id}/category`, { category_id: categoryId ? parseInt(categoryId) : null });
      toast.success('Category updated');
      onSaved();
    } catch { toast.error('Failed to update category'); }
  };
  const Field = ({ label, value }) => (
    <div><p className="text-xs text-text-muted">{label}</p><p className="text-sm text-text-primary mt-0.5">{value || '—'}</p></div>
  );
  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4 overflow-y-auto">
      <div className="card w-full max-w-2xl my-4">
        <div className="flex items-start justify-between mb-4">
          <div>
            <h3 className="font-semibold text-text-primary text-lg">{a.display_name}</h3>
            <p className="text-text-secondary text-sm">{a.profession_title || 'Professional'} · {a.email}</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-surface-light"><X size={16} className="text-text-muted" /></button>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mb-5">
          <Field label="Experience" value={a.experience_years ? `${a.experience_years} years` : null} />
          <Field label="License / Registration No." value={a.license_number} />
          <Field label="Organisation" value={a.organization} />
          <Field label="City" value={a.city} />
          <Field label="Phone" value={a.phone} />
          <Field label="Languages" value={(a.languages || []).join(', ')} />
        </div>
        <div className="mb-4">
          <p className="text-xs text-text-muted mb-1.5">Qualifications</p>
          <div className="flex flex-wrap gap-1.5">
            {(a.qualifications || []).length ? a.qualifications.map(q => <span key={q} className="px-2.5 py-0.5 bg-surface-light rounded-full text-xs text-text-secondary">{q}</span>) : <span className="text-sm text-text-muted">—</span>}
          </div>
        </div>
        <div className="mb-4">
          <p className="text-xs text-text-muted mb-1.5">Specialisations</p>
          <div className="flex flex-wrap gap-1.5">
            {(a.specializations || []).length ? a.specializations.map(q => <span key={q} className="px-2.5 py-0.5 bg-brand/10 text-brand rounded-full text-xs">{q}</span>) : <span className="text-sm text-text-muted">—</span>}
          </div>
        </div>
        {a.bio && <div className="mb-4"><p className="text-xs text-text-muted mb-1.5">Bio</p><p className="text-sm text-text-secondary leading-relaxed">{a.bio}</p></div>}
        <div className="mb-5">
          <p className="text-xs text-text-muted mb-1.5">Verification documents</p>
          {docs.length ? (
            <div className="flex flex-wrap gap-2">
              {docs.map((d, i) => (
                <a key={d} href={d} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-light text-xs text-text-secondary hover:text-text-primary">
                  <FileText size={13} /> Document {i + 1}
                </a>
              ))}
            </div>
          ) : <p className="text-sm text-text-muted">No documents uploaded — verify the license number manually before approving.</p>}
        </div>
        <div className="flex items-end gap-2 pt-4 border-t border-border">
          <div className="flex-1">
            <label className="text-xs text-text-secondary mb-1 block">Category</label>
            <select className="input" value={categoryId} onChange={e => setCategoryId(e.target.value)}>
              <option value="">Uncategorised</option>
              {categories.map(c => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}
            </select>
          </div>
          <button onClick={saveCategory} className="btn-primary">Save category</button>
        </div>
      </div>
    </div>
  );
}

const listToText = (v) => (Array.isArray(v) ? v.join(', ') : (v || ''));
const textToList = (t) => t.split(',').map(s => s.trim()).filter(Boolean);

function EditProfileModal({ professional, onClose, onSaved }) {
  const [f, setF] = useState({
    display_name: professional.display_name || '',
    email: professional.email || '',
    phone: professional.phone || '',
    bio: professional.bio || '',
    avatar_url: professional.avatar_url || '',
    experience_years: professional.experience_years ?? 0,
    languages: listToText(professional.languages),
    specializations: listToText(professional.specializations),
    expertise_areas: listToText(professional.expertise_areas),
    per_minute_rate_chat: professional.per_minute_rate_chat ?? '',
    per_minute_rate_call: professional.per_minute_rate_call ?? '',
    per_minute_rate_video: professional.per_minute_rate_video ?? '',
    is_verified: !!professional.is_verified,
    is_chat_available: professional.is_chat_available !== false,
    is_call_available: professional.is_call_available !== false,
    is_video_available: professional.is_video_available !== false,
    free_chat: professional.free_chat === true,
    free_calls: professional.free_calls === true,
    always_online: professional.always_online === true,
  });
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setF(prev => ({ ...prev, [k]: v }));

  const save = async () => {
    if (!f.display_name.trim()) return toast.error('Display name is required');
    setSaving(true);
    try {
      const res = await api.put(`/professionals/${professional.id}`, {
        ...f,
        experience_years: parseInt(f.experience_years) || 0,
        languages: textToList(f.languages),
        specializations: textToList(f.specializations),
        expertise_areas: textToList(f.expertise_areas),
        per_minute_rate_chat: parseFloat(f.per_minute_rate_chat),
        per_minute_rate_call: parseFloat(f.per_minute_rate_call),
        per_minute_rate_video: parseFloat(f.per_minute_rate_video),
        avatar_url: f.avatar_url.trim() || null,
        phone: f.phone.trim() || null,
      });
      toast.success(res.data.message === 'No changes' ? 'No changes to save' : 'Profile updated');
      onSaved();
      onClose();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update profile');
    } finally {
      setSaving(false);
    }
  };

  const field = (label, key, props = {}) => (
    <div>
      <label className="text-xs text-text-secondary mb-1 block">{label}</label>
      <input className="input" value={f[key]} onChange={e => set(key, e.target.value)} {...props} />
    </div>
  );
  const toggle = (label, key) => (
    <label className="flex items-center justify-between gap-3 bg-surface-light border border-border rounded-xl px-3 py-2 cursor-pointer">
      <span className="text-sm text-text-secondary">{label}</span>
      <input type="checkbox" checked={f[key]} onChange={e => set(key, e.target.checked)} className="accent-brand w-4 h-4" />
    </label>
  );

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="card w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-semibold text-text-primary">Edit profile — {professional.display_name}</h3>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-surface-light text-text-muted"><X size={16} /></button>
        </div>
        <div className="overflow-y-auto space-y-4 pr-1">
          <div className="grid grid-cols-2 gap-3">
            {field('Display name', 'display_name')}
            {field('Experience (years)', 'experience_years', { type: 'number', min: 0 })}
            {field('Login email', 'email', { type: 'email' })}
            {field('Phone', 'phone')}
          </div>
          {field('Avatar image URL', 'avatar_url', { placeholder: 'https://…' })}
          <div>
            <label className="text-xs text-text-secondary mb-1 block">Bio</label>
            <textarea rows={4} className="input resize-none" value={f.bio} onChange={e => set('bio', e.target.value)} />
          </div>
          {field('Languages (comma separated)', 'languages', { placeholder: 'Hindi, English' })}
          {field('Specializations (comma separated)', 'specializations', { placeholder: 'Family law, Property' })}
          {field('Expertise areas (comma separated)', 'expertise_areas', { placeholder: 'Divorce, Tenancy' })}
          <div className="grid grid-cols-3 gap-3">
            {field('Chat ₹/min', 'per_minute_rate_chat', { type: 'number', min: 0 })}
            {field('Call ₹/min', 'per_minute_rate_call', { type: 'number', min: 0 })}
            {field('Video ₹/min', 'per_minute_rate_video', { type: 'number', min: 0 })}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {toggle('Verified badge', 'is_verified')}
            {toggle('Chat available', 'is_chat_available')}
            {toggle('Voice call available', 'is_call_available')}
            {toggle('Video call available', 'is_video_available')}
          </div>
          <div>
            <p className="text-xs text-text-secondary mb-1">Free sessions — never billed, not even the ₹1 minimum</p>
            <div className="grid grid-cols-2 gap-2">
              {toggle('Chat is free', 'free_chat')}
              {toggle('Calls are free (voice & video)', 'free_calls')}
            </div>
          </div>
          <div>
            {toggle('Always show as online', 'always_online')}
            <p className="text-xs text-text-muted mt-1">Stays online across app disconnects and server restarts. Switching it off takes effect when they next go offline.</p>
          </div>
          <p className="text-xs text-text-muted">Every change is recorded in the audit log with its before and after values.</p>
        </div>
        <div className="flex gap-2 mt-4">
          <button onClick={onClose} className="btn-ghost flex-1">Cancel</button>
          <button onClick={save} disabled={saving} className="btn-primary flex-1">{saving ? 'Saving…' : 'Save changes'}</button>
        </div>
      </div>
    </div>
  );
}

export default function ProfessionalsPage() {
  const [professionals, setProfessionals] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  // /professionals?status=pending opens straight on new sign-ups waiting for review
  const [statusFilter, setStatusFilter] = useState(() => new URLSearchParams(window.location.search).get('status') || '');
  const [loading, setLoading] = useState(false);
  const [ratesModal, setRatesModal] = useState(null);
  const [detail, setDetail] = useState(null);
  const [categories, setCategories] = useState([]);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [search, setSearch] = useState('');
  const [editModal, setEditModal] = useState(null);
  const limit = 20;

  useEffect(() => { api.get('/categories').then(r => setCategories(r.data.data)).catch(() => {}); }, []);

  const fetchProfessionals = useCallback(() => {
    setLoading(true);
    api.get('/professionals', { params: { page, limit, status: statusFilter || undefined, category_id: categoryFilter || undefined, search: search.trim() || undefined } })
      .then((r) => { setProfessionals(r.data.data); setTotal(r.data.total); })
      .finally(() => setLoading(false));
  }, [page, statusFilter, categoryFilter, search]);

  useEffect(() => {
    const t = setTimeout(fetchProfessionals, 250);
    return () => clearTimeout(t);
  }, [fetchProfessionals]);

  const approve = async (id) => {
    try { await api.post(`/professionals/${id}/approve`); toast.success('Approved'); fetchProfessionals(); }
    catch { toast.error('Failed'); }
  };

  const reject = async (id) => {
    const reason = prompt('Rejection reason (optional):');
    if (reason === null) return; // Cancel must not reject
    try { await api.post(`/professionals/${id}/reject`, { reason }); toast.success('Rejected'); fetchProfessionals(); }
    catch { toast.error('Failed'); }
  };

  const toggleOnline = async (id) => {
    try { await api.post(`/professionals/${id}/toggle-online`); fetchProfessionals(); }
    catch { toast.error('Failed'); }
  };

  const ban = async (a) => {
    const reason = prompt(`Reason for banning ${a.display_name}? (optional)`);
    if (reason === null) return; // cancelled
    try {
      await api.post(`/professionals/${a.id}/ban`, { reason });
      toast.success(`${a.display_name} has been banned`);
      fetchProfessionals();
    } catch (err) { toast.error(err.response?.data?.message || 'Failed'); }
  };

  const unban = async (a) => {
    if (!window.confirm(`Unban ${a.display_name}? They will become visible to users again.`)) return;
    try {
      await api.post(`/professionals/${a.id}/unban`);
      toast.success(`${a.display_name} has been unbanned`);
      fetchProfessionals();
    } catch (err) { toast.error(err.response?.data?.message || 'Failed'); }
  };

  const totalPages = Math.ceil(total / limit);

  const statusBadge = (s) => {
    if (s === 'approved') return 'badge-success';
    if (s === 'rejected') return 'badge-error';
    return 'badge-warning';
  };

  return (
    <div className="p-8">
      {ratesModal && <RatesModal professional={ratesModal} onClose={() => setRatesModal(null)} onSaved={fetchProfessionals} />}
      {detail && <DetailModal professional={detail} categories={categories} onClose={() => setDetail(null)} onSaved={() => { setDetail(null); fetchProfessionals(); }} />}
      {editModal && <EditProfileModal professional={editModal} onClose={() => setEditModal(null)} onSaved={fetchProfessionals} />}

      <PageHeader title="Professionals" subtitle={`${total} total`} />

      <div className="flex gap-3 mb-4 flex-wrap">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
          <input className="input pl-9" placeholder="Search name, email or profession" value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} />
        </div>
        <select className="input w-auto" value={categoryFilter} onChange={e => { setCategoryFilter(e.target.value); setPage(1); }}>
          <option value="">All categories</option>
          {categories.map(c => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}
        </select>
      </div>

      <div className="flex gap-3 mb-6 flex-wrap">
        {['', 'pending', 'approved', 'rejected', 'banned'].map((s) => (
          <button
            key={s}
            onClick={() => { setStatusFilter(s); setPage(1); }}
            className={`px-4 py-2 rounded-xl text-sm font-medium transition-colors ${
              statusFilter === s
                ? s === 'banned' ? 'bg-red-600 text-white' : 'bg-brand text-white'
                : 'bg-surface-light text-text-secondary hover:text-text-primary'
            }`}
          >
            {s === '' ? 'All' : s === 'banned' ? '🚫 Banned' : s.charAt(0).toUpperCase() + s.slice(1)}
          </button>
        ))}
      </div>

      <div className="card p-0 overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-text-muted text-xs uppercase">
              <th className="px-4 py-3 text-left">Professional</th>
              <th className="px-4 py-3 text-left">Profession</th>
              <th className="px-4 py-3 text-right">Earnings</th>
              <th className="px-4 py-3 text-right">Consultations</th>
              <th className="px-4 py-3 text-left">Status</th>
              <th className="px-4 py-3 text-left">Online</th>
              <th className="px-4 py-3 text-left">Joined</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <TableShimmer rows={8} cols={8} />
            ) : professionals.length === 0 ? (
              <tr><td colSpan={8} className="text-center py-12 text-text-muted">No professionals found</td></tr>
            ) : professionals.map((a) => (
              <tr key={a.id} className={`border-b border-divider hover:bg-surface-light/50 ${a.is_banned ? 'opacity-60' : ''}`}>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    {a.is_banned && <span className="text-red-400 text-xs font-bold">🚫</span>}
                    <div>
                      <p className="font-medium text-text-primary">{a.display_name}
                        {(a.free_chat || a.free_calls) && <span className="ml-2 badge badge-success text-[10px]">{a.free_chat && a.free_calls ? 'Free' : a.free_chat ? 'Free chat' : 'Free calls'}</span>}
                      </p>
                      <p className="text-text-muted text-xs">{a.email}</p>
                      {a.is_banned && a.ban_reason && (
                        <p className="text-red-400 text-xs mt-0.5">Reason: {a.ban_reason}</p>
                      )}
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3 text-xs">
                  <p className="text-text-secondary">{a.profession_title || '—'}</p>
                  <p className="text-text-muted">{a.category_icon} {a.category_name || 'Uncategorised'}</p>
                </td>
                <td className="px-4 py-3 text-right text-text-secondary">{fmt(a.total_earnings)}</td>
                <td className="px-4 py-3 text-right text-text-secondary">{a.total_consultations}</td>
                <td className="px-4 py-3">
                  {a.is_banned
                    ? <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-red-500/15 text-red-400">Banned</span>
                    : <span className={statusBadge(a.status)}>{a.status ? a.status.charAt(0).toUpperCase() + a.status.slice(1) : '—'}</span>
                  }
                </td>
                <td className="px-4 py-3">
                  <button disabled={a.is_banned} onClick={() => toggleOnline(a.id)} className={`w-10 h-5 rounded-full transition-colors ${a.is_online ? 'bg-success' : 'bg-border'} relative disabled:opacity-40`}>
                    <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${a.is_online ? 'left-5' : 'left-0.5'}`} />
                  </button>
                </td>
                <td className="px-4 py-3 text-text-muted text-xs">{format(new Date(a.created_at), 'MMM d, yyyy')}</td>
                <td className="px-4 py-3">
                  <div className="flex items-center justify-end gap-1.5">
                    <Tooltip content="View profile, credentials & category" side="left">
                      <button onClick={() => setDetail(a)} className="p-1.5 rounded-lg bg-surface-light hover:bg-border transition-colors">
                        <Eye size={14} className="text-text-secondary" />
                      </button>
                    </Tooltip>
                    <Tooltip content="Edit professional profile" side="left">
                      <button onClick={() => setEditModal(a)} className="p-1.5 rounded-lg bg-brand/15 hover:bg-brand/25 transition-colors">
                        <UserCog size={14} className="text-brand" />
                      </button>
                    </Tooltip>
                    <Tooltip content="Rates & free sessions" side="left">
                      <button onClick={() => setRatesModal(a)} className="p-1.5 rounded-lg bg-surface-light hover:bg-border transition-colors">
                        <IndianRupee size={14} className="text-text-secondary" />
                      </button>
                    </Tooltip>
                    {!a.is_banned && a.status === 'pending' && (
                      <>
                        <Tooltip content="Approve professional" side="left">
                          <button onClick={() => approve(a.id)} className="p-1.5 rounded-lg bg-success/15 hover:bg-success/25 transition-colors">
                            <Check size={14} className="text-success" />
                          </button>
                        </Tooltip>
                        <Tooltip content="Reject application" side="left">
                          <button onClick={() => reject(a.id)} className="p-1.5 rounded-lg bg-error/15 hover:bg-error/25 transition-colors">
                            <X size={14} className="text-error" />
                          </button>
                        </Tooltip>
                      </>
                    )}
                    {!a.is_banned && a.status === 'rejected' && (
                      <Tooltip content="Re-approve professional" side="left">
                        <button onClick={() => approve(a.id)} className="p-1.5 rounded-lg bg-success/15 hover:bg-success/25 transition-colors">
                          <Check size={14} className="text-success" />
                        </button>
                      </Tooltip>
                    )}
                    {/* Ban / Unban */}
                    {a.is_banned ? (
                      <Tooltip content="Remove ban — professional will be visible to users again" side="left">
                        <button onClick={() => unban(a)} className="p-1.5 rounded-lg bg-green-500/15 hover:bg-green-500/25 transition-colors">
                          <ShieldCheck size={14} className="text-green-400" />
                        </button>
                      </Tooltip>
                    ) : (
                      <Tooltip content="Ban professional — immediately hidden from all users" side="left">
                        <button onClick={() => ban(a)} className="p-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 transition-colors">
                          <Ban size={14} className="text-red-400" />
                        </button>
                      </Tooltip>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-border">
            <p className="text-xs text-text-muted">Page {page} of {totalPages}</p>
            <div className="flex gap-2">
              <button disabled={page === 1} onClick={() => setPage(p => p - 1)} className="btn-ghost px-2 py-1.5 disabled:opacity-30"><ChevronLeft size={16} /></button>
              <button disabled={page === totalPages} onClick={() => setPage(p => p + 1)} className="btn-ghost px-2 py-1.5 disabled:opacity-30"><ChevronRight size={16} /></button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
