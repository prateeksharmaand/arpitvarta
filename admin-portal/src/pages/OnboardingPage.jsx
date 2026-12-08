import React, { useEffect, useState } from 'react';
import { Edit2, ToggleLeft, ToggleRight, Trash2, Plus, ArrowUp, ArrowDown } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../services/api';
import PageHeader from '../components/PageHeader';
import { TableShimmer } from '../components/Shimmer';

// The slides each app shows before sign-in. Changes reach the apps the next
// time they open (the apps keep the last set so they also work offline).
const APPS = [
  { key: 'user', label: 'User app', hint: 'CounselA — for clients' },
  { key: 'professional', label: 'Professional app', hint: 'CounselA Pro — for professionals' },
];

const EMPTY = { icon: '💼', image_url: '', title: '', subtitle: '', pills: [], symbols: [], sort_order: 0, is_active: true };

function Preview({ form }) {
  const pills = form.pills.split(',').map(s => s.trim()).filter(Boolean).slice(0, 4);
  return (
    <div className="rounded-3xl border border-border bg-background p-5 text-center w-full">
      <div className="mx-auto w-20 h-20 rounded-full bg-brand/10 border border-brand/30 flex items-center justify-center overflow-hidden mb-4">
        {form.image_url
          ? <img src={form.image_url} alt="" className="w-full h-full object-cover" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
          : <span className="text-4xl">{form.icon || '💼'}</span>}
      </div>
      <p className="text-text-primary font-extrabold text-lg leading-tight whitespace-pre-line">{form.title || 'Slide title'}</p>
      <p className="text-text-secondary text-xs mt-2 leading-relaxed line-clamp-4">{form.subtitle || 'A short description shown under the title.'}</p>
      <div className="flex flex-wrap gap-1.5 justify-center mt-3">
        {pills.map(p => <span key={p} className="text-[11px] px-2.5 py-1 rounded-full bg-brand/10 text-brand border border-brand/30">{p}</span>)}
      </div>
    </div>
  );
}

function SlideModal({ slide, app, onClose, onSaved }) {
  const isNew = !slide.id;
  const [form, setForm] = useState({
    icon: slide.icon || '💼',
    image_url: slide.image_url || '',
    title: slide.title || '',
    subtitle: slide.subtitle || '',
    pills: (slide.pills || []).join(', '),
    symbols: (slide.symbols || []).join(' '),
    sort_order: slide.sort_order ?? 0,
  });
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setForm(p => ({ ...p, [k]: v }));

  const save = async () => {
    if (form.title.trim().length < 2) return toast.error('Title is required');
    setSaving(true);
    try {
      const payload = {
        icon: form.icon,
        image_url: form.image_url.trim(),
        title: form.title.trim(),
        subtitle: form.subtitle.trim(),
        pills: form.pills.split(',').map(s => s.trim()).filter(Boolean),
        symbols: form.symbols.split(/\s+/).map(s => s.trim()).filter(Boolean),
        sort_order: parseInt(form.sort_order, 10) || 0,
      };
      if (isNew) await api.post('/onboarding-slides', { ...payload, app });
      else await api.put(`/onboarding-slides/${slide.id}`, payload);
      toast.success(isNew ? 'Slide added' : 'Slide saved');
      onSaved();
      onClose();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not save');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4 overflow-y-auto">
      <div className="card w-full max-w-3xl my-4">
        <h3 className="font-semibold text-text-primary mb-4">{isNew ? 'Add slide' : 'Edit slide'} — {APPS.find(a => a.key === app)?.label}</h3>
        <div className="grid md:grid-cols-5 gap-5">
          <div className="md:col-span-3 space-y-3">
            <div className="grid grid-cols-5 gap-3">
              <div className="col-span-1">
                <label className="text-xs text-text-secondary mb-1 block">Icon</label>
                <input className="input text-center text-xl" value={form.icon} onChange={e => set('icon', e.target.value)} maxLength={8} />
              </div>
              <div className="col-span-4">
                <label className="text-xs text-text-secondary mb-1 block">Image link <span className="text-text-muted">(optional — replaces the icon)</span></label>
                <input className="input" placeholder="https://…/slide.png" value={form.image_url} onChange={e => set('image_url', e.target.value)} />
              </div>
            </div>
            <div>
              <label className="text-xs text-text-secondary mb-1 block">Title * <span className="text-text-muted">(Enter starts a new line; keep to 2 lines)</span></label>
              <textarea className="input h-16 resize-none" maxLength={120} placeholder={'Every Expert,\nOne Tap Away'} value={form.title} onChange={e => set('title', e.target.value)} />
            </div>
            <div>
              <label className="text-xs text-text-secondary mb-1 block">Description</label>
              <textarea className="input h-20 resize-none" maxLength={400} value={form.subtitle} onChange={e => set('subtitle', e.target.value)} />
            </div>
            <div>
              <label className="text-xs text-text-secondary mb-1 block">Highlights <span className="text-text-muted">(comma-separated, up to 4)</span></label>
              <input className="input" placeholder="Chat, Voice calls, Pay per minute" value={form.pills} onChange={e => set('pills', e.target.value)} />
            </div>
            <div className="grid grid-cols-4 gap-3">
              <div className="col-span-3">
                <label className="text-xs text-text-secondary mb-1 block">Background emojis <span className="text-text-muted">(space-separated)</span></label>
                <input className="input" placeholder="💬 📞 ⭐ ✅" value={form.symbols} onChange={e => set('symbols', e.target.value)} />
              </div>
              <div>
                <label className="text-xs text-text-secondary mb-1 block">Order</label>
                <input className="input" type="number" value={form.sort_order} onChange={e => set('sort_order', e.target.value)} />
              </div>
            </div>
          </div>
          <div className="md:col-span-2">
            <p className="text-xs text-text-secondary mb-2">Preview</p>
            <Preview form={form} />
          </div>
        </div>
        <div className="flex gap-2 mt-5">
          <button onClick={onClose} className="btn-ghost flex-1">Cancel</button>
          <button onClick={save} disabled={saving} className="btn-primary flex-1">{saving ? 'Saving…' : isNew ? 'Add slide' : 'Save changes'}</button>
        </div>
      </div>
    </div>
  );
}

export default function OnboardingPage() {
  const [app, setApp] = useState('user');
  const [slides, setSlides] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null);

  const load = () => {
    setLoading(true);
    api.get('/onboarding-slides', { params: { app } })
      .then(r => setSlides(r.data.data))
      .catch(() => toast.error('Could not load slides'))
      .finally(() => setLoading(false));
  };
  useEffect(load, [app]);

  const update = async (s, changes) => {
    try {
      await api.put(`/onboarding-slides/${s.id}`, changes);
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not save');
    }
  };

  // Swap positions with the neighbour (renumbers so equal orders cannot stick)
  const move = async (index, dir) => {
    const other = index + dir;
    if (other < 0 || other >= slides.length) return;
    const ordered = slides.map((s, i) => ({ id: s.id, sort_order: (i + 1) * 10 }));
    [ordered[index].sort_order, ordered[other].sort_order] = [ordered[other].sort_order, ordered[index].sort_order];
    try {
      await Promise.all(ordered.map(o => api.put(`/onboarding-slides/${o.id}`, { sort_order: o.sort_order })));
      load();
    } catch {
      toast.error('Could not reorder');
    }
  };

  const remove = async (s) => {
    if (!window.confirm(`Delete the slide "${s.title.replace(/\n/g, ' ')}"?`)) return;
    try {
      await api.delete(`/onboarding-slides/${s.id}`);
      toast.success('Slide deleted');
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not delete');
    }
  };

  const activeCount = slides.filter(s => s.is_active).length;

  return (
    <div className="p-8">
      {modal && <SlideModal slide={modal} app={app} onClose={() => setModal(null)} onSaved={load} />}

      <PageHeader
        title="App Onboarding"
        subtitle="The welcome slides shown before sign-in. Apps pick up changes the next time they open."
        action={<button onClick={() => setModal({ ...EMPTY, sort_order: (slides.length + 1) * 10 })} className="btn-primary flex items-center gap-2"><Plus size={14} /> Add slide</button>}
      />

      <div className="flex gap-2 mb-4">
        {APPS.map(a => (
          <button key={a.key} onClick={() => setApp(a.key)}
            className={`px-4 py-2 rounded-xl text-sm font-medium border transition-colors ${app === a.key ? 'bg-brand text-white border-brand' : 'border-border text-text-secondary hover:bg-surface-light'}`}>
            {a.label}<span className={`ml-2 text-xs ${app === a.key ? 'text-white/80' : 'text-text-muted'}`}>{a.hint}</span>
          </button>
        ))}
      </div>

      {!loading && activeCount === 0 && (
        <div className="mb-4 rounded-xl border border-yellow-500/30 bg-yellow-500/10 text-yellow-400 text-sm px-4 py-3">
          No slide is shown — the app will fall back to its built-in welcome slides. Add or show at least one.
        </div>
      )}

      <div className="card p-0 overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-text-muted text-xs uppercase">
              <th className="px-4 py-3 text-left w-24">Order</th>
              <th className="px-4 py-3 text-left">Slide</th>
              <th className="px-4 py-3 text-left">Highlights</th>
              <th className="px-4 py-3 text-left">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? <TableShimmer rows={3} cols={5} /> : slides.length === 0 ? (
              <tr><td colSpan={5} className="text-center py-12 text-text-muted">No slides yet</td></tr>
            ) : slides.map((s, i) => (
              <tr key={s.id} className="border-b border-divider hover:bg-surface-light/50">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-1">
                    <button disabled={i === 0} onClick={() => move(i, -1)} className="p-1 rounded hover:bg-border disabled:opacity-30" title="Move up"><ArrowUp size={14} /></button>
                    <button disabled={i === slides.length - 1} onClick={() => move(i, 1)} className="p-1 rounded hover:bg-border disabled:opacity-30" title="Move down"><ArrowDown size={14} /></button>
                  </div>
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-full bg-brand/10 flex items-center justify-center overflow-hidden shrink-0">
                      {s.image_url ? <img src={s.image_url} alt="" className="w-full h-full object-cover" /> : <span className="text-xl">{s.icon}</span>}
                    </div>
                    <div className="min-w-0">
                      <p className="font-medium text-text-primary">{s.title.replace(/\n/g, ' ')}</p>
                      <p className="text-text-muted text-xs line-clamp-2 max-w-md">{s.subtitle}</p>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3 text-text-secondary text-xs">{(s.pills || []).join(' · ') || '—'}</td>
                <td className="px-4 py-3"><span className={s.is_active ? 'badge-success' : 'badge-error'}>{s.is_active ? 'Shown' : 'Hidden'}</span></td>
                <td className="px-4 py-3">
                  <div className="flex items-center justify-end gap-2">
                    <button onClick={() => setModal(s)} className="p-1.5 rounded-lg bg-surface-light hover:bg-border transition-colors" title="Edit"><Edit2 size={14} className="text-text-secondary" /></button>
                    <button onClick={() => update(s, { is_active: !s.is_active })} className="p-1.5 rounded-lg bg-surface-light hover:bg-border transition-colors" title="Show / hide">
                      {s.is_active ? <ToggleRight size={16} className="text-success" /> : <ToggleLeft size={16} className="text-text-muted" />}
                    </button>
                    <button onClick={() => remove(s)} className="p-1.5 rounded-lg bg-error/10 hover:bg-error/20 transition-colors" title="Delete"><Trash2 size={14} className="text-error" /></button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
