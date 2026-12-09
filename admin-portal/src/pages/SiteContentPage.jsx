import React, { useEffect, useMemo, useState } from 'react';
import {
  MessageCircle, Phone, Video, Search, BadgeCheck, Eye as EyeIcon, Lock, Wallet, ShieldCheck, UserRound, Layers, Radio,
  Briefcase, Clock, Sparkles, Star, Heart, Users, Award, Globe, Mail, MapPin, HelpCircle, Zap, BookOpen,
  Calendar, CheckCircle, Headphones, Smile, TrendingUp,
} from 'lucide-react';
import {
  ArrowUp, ArrowDown, Eye, EyeOff, Pencil, Trash2, Plus, Save, RotateCcw, ExternalLink, X, ChevronDown, ChevronUp, Copy,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../services/api';
import PageHeader from '../components/PageHeader';
import { TableShimmer } from '../components/Shimmer';
// The website's built-in content: what a page shows until it is saved here, and
// what "Reset to default" goes back to. Single source shared with the website.
import DEFAULTS from '../../../web/src/data/siteContent.defaults.json';

const PAGES = [
  { key: 'home', label: 'Home', path: '/' },
  { key: 'about', label: 'About Us', path: '/about' },
  { key: 'contact', label: 'Contact Us', path: '/contact' },
  { key: 'footer', label: 'Footer', path: '/' },
];

// Keep in step with SITE_ICONS in web/src/lib/siteIcons.js
const ICON_NAMES = [
  'MessageCircle', 'Phone', 'Video', 'Search', 'BadgeCheck', 'Eye', 'Lock', 'Wallet', 'ShieldCheck', 'UserRound', 'Layers', 'Radio',
  'Briefcase', 'Clock', 'Sparkles', 'Star', 'Heart', 'Users', 'Award', 'Globe', 'Mail', 'MapPin', 'HelpCircle', 'Zap', 'BookOpen',
  'Calendar', 'CheckCircle', 'Headphones', 'Smile', 'TrendingUp',
];
const SOCIAL_ICONS = ['Facebook', 'Instagram', 'Twitter', 'Youtube', 'Linkedin'];
const ICON_COMPONENTS = {
  MessageCircle, Phone, Video, Search, BadgeCheck, Eye: EyeIcon, Lock, Wallet, ShieldCheck, UserRound, Layers, Radio,
  Briefcase, Clock, Sparkles, Star, Heart, Users, Award, Globe, Mail, MapPin, HelpCircle, Zap, BookOpen,
  Calendar, CheckCircle, Headphones, Smile, TrendingUp,
};

// ─── Field helpers ──────────────────────────────────────────────────────────
const f = (key, label, type = 'text', extra = {}) => ({ key, label, type, ...extra });
const heading = [f('eyebrow', 'Small label above the title'), f('title', 'Title'), f('subtitle', 'Subtitle', 'textarea')];
const twoButtons = [
  f('primaryLabel', 'Main button text'), f('primaryLink', 'Main button link', 'link'),
  f('secondaryLabel', 'Second button text'), f('secondaryLink', 'Second button link', 'link'),
];

// Every kind of section the website can show. pages: where it can be added.
const TYPES = {
  hero: {
    label: 'Hero (top banner)', pages: ['home'], unique: true,
    help: 'The big banner at the top with the search box. Categories on the right come from Categories.',
    fields: [
      f('badge', 'Badge text'), f('titleBefore', 'Title — start'), f('titleHighlight', 'Title — highlighted words'),
      f('titleAfter', 'Title — end'), f('subtitle', 'Subtitle', 'textarea'),
      f('searchPlaceholder', 'Search box placeholder'), f('searchButton', 'Search button text'),
      f('examplePrompts', 'Example searches (one per line)', 'strings'),
      f('trustChips', 'Trust points', 'items', { fields: [f('icon', 'Icon', 'icon'), f('text', 'Text')] }),
      f('showCategoryMosaic', 'Show category tiles on the right', 'toggle'),
    ],
    template: { badge: '', titleBefore: 'Talk to', titleHighlight: 'verified professionals', titleAfter: 'in minutes', subtitle: '', searchPlaceholder: 'Describe your problem', searchButton: 'Search', examplePrompts: [], trustChips: [], showCategoryMosaic: true },
  },
  quickActions: {
    label: 'Quick action tiles', pages: ['home', 'about', 'contact'],
    help: 'Tiles with an icon, a label and a short hint. A tile with the Video icon hides when video calls are off.',
    fields: [f('items', 'Tiles', 'items', { fields: [f('icon', 'Icon', 'icon'), f('label', 'Label'), f('hint', 'Hint'), f('link', 'Link', 'link')] })],
    template: { items: [{ icon: 'MessageCircle', label: 'Chat', hint: 'type at your pace', link: '/professionals' }] },
  },
  categories: {
    label: 'Categories grid', pages: ['home', 'about', 'contact'],
    help: 'Lists every category automatically (manage them under Categories).',
    fields: [...heading, f('actionLabel', 'Link text (to all professionals)')],
    template: { eyebrow: 'Browse', title: 'Consult by profession', subtitle: '', actionLabel: 'All professionals' },
  },
  forYou: {
    label: 'Online for you', pages: ['home'], unique: true,
    help: 'For signed-in users: professionals online now in the services they picked. Hidden for everyone else. No settings.',
    fields: [], template: {},
  },
  topProfessionals: {
    label: 'Top professionals', pages: ['home', 'about', 'contact'],
    help: 'The highest-rated professionals, loaded automatically.',
    fields: [...heading, f('actionLabel', 'Link text (to all professionals)')],
    template: { eyebrow: 'Top rated', title: 'Professionals clients love', subtitle: '', actionLabel: 'View all' },
  },
  steps: {
    label: 'Numbered steps', pages: ['home', 'about', 'contact'],
    help: 'A numbered row such as "How it works". The icon is optional.',
    fields: [...heading, f('items', 'Steps', 'items', { fields: [f('icon', 'Icon (optional)', 'icon', { optional: true }), f('title', 'Title'), f('text', 'Text', 'textarea')] })],
    template: { eyebrow: '', title: 'How it works', subtitle: '', items: [{ icon: '', title: 'Step one', text: '' }] },
  },
  cards: {
    label: 'Feature cards', pages: ['home', 'about', 'contact'],
    help: 'Cards with an icon, a title and text. A card with the Video icon hides when video calls are off.',
    fields: [...heading, f('items', 'Cards', 'items', { fields: [f('icon', 'Icon', 'icon'), f('title', 'Title'), f('text', 'Text', 'textarea')] })],
    template: { eyebrow: '', title: 'Why choose us', subtitle: '', items: [{ icon: 'BadgeCheck', title: 'Card title', text: '' }] },
  },
  testimonials: {
    label: 'Testimonials', pages: ['home', 'about', 'contact'],
    fields: [f('eyebrow', 'Small label above the title'), f('title', 'Title'),
      f('items', 'Testimonials', 'items', { fields: [f('name', 'Name'), f('city', 'City'), f('rating', 'Rating (1–5)', 'number'), f('text', 'Text', 'textarea')] })],
    template: { eyebrow: 'Reviews', title: 'What our users say', items: [] },
  },
  banner: {
    label: 'Banner with button', pages: ['home', 'about', 'contact'],
    fields: [f('eyebrow', 'Small label'), f('title', 'Title'), f('text', 'Text', 'textarea'), f('buttonLabel', 'Button text'), f('buttonLink', 'Button link', 'link')],
    template: { eyebrow: '', title: 'Banner title', text: '', buttonLabel: '', buttonLink: '/' },
  },
  cta: {
    label: 'Call to action (gradient)', pages: ['home', 'about', 'contact'],
    fields: [f('title', 'Title'), f('text', 'Text', 'textarea'), ...twoButtons],
    template: { title: 'Get expert advice today', text: '', primaryLabel: 'Talk to a Professional', primaryLink: '/professionals', secondaryLabel: '', secondaryLink: '' },
  },
  blog: {
    label: 'Blog articles', pages: ['home', 'about', 'contact'],
    help: 'The latest blog articles, loaded automatically.',
    fields: [f('eyebrow', 'Small label'), f('title', 'Title'), f('actionLabel', 'Link text (to the blog)'), f('count', 'How many articles', 'number')],
    template: { eyebrow: 'Learn', title: 'Expert Insights', actionLabel: 'View all', count: 4 },
  },
  heading: {
    label: 'Page heading', pages: ['home', 'about', 'contact'],
    help: 'A title block. The first section of a page becomes its main heading.',
    fields: heading, template: { eyebrow: '', title: 'Heading', subtitle: '' },
  },
  text: {
    label: 'Text block', pages: ['home', 'about', 'contact'],
    fields: [f('title', 'Title (optional)'), f('text', 'Text', 'textarea', { rows: 6 })],
    template: { title: '', text: '' },
  },
  callout: {
    label: 'Note with buttons', pages: ['home', 'about', 'contact'],
    fields: [f('title', 'Title'), f('text', 'Text', 'textarea'), ...twoButtons],
    template: { title: 'Note', text: '', primaryLabel: '', primaryLink: '', secondaryLabel: '', secondaryLink: '' },
  },
  list: {
    label: 'Bulleted list', pages: ['home', 'about', 'contact'],
    fields: [f('title', 'Title'), f('items', 'Points (one per line)', 'strings'), f('footnote', 'Small print below', 'textarea')],
    template: { title: 'List', items: [], footnote: '' },
  },
  contactMethods: {
    label: 'Contact methods', pages: ['home', 'about', 'contact'],
    help: 'Cards for live chat, email, phone, WhatsApp, an address or any link. Cards without a value are hidden (live chat needs none).',
    fields: [f('items', 'Methods', 'items', { fields: [
      f('kind', 'Type', 'select', { options: [['livechat', 'Live chat'], ['email', 'Email'], ['phone', 'Phone'], ['whatsapp', 'WhatsApp'], ['address', 'Address'], ['link', 'Link']] }),
      f('title', 'Title'), f('text', 'Text', 'textarea'), f('value', 'Email / number / address / link'), f('buttonLabel', 'Button text (optional)'),
    ] })],
    template: { items: [{ kind: 'email', title: 'Email', text: '', value: '', buttonLabel: '' }] },
  },
  footerBrand: {
    label: 'Logo, about text & social links', pages: ['footer'], unique: true,
    help: 'Social icons show only when they have a link.',
    fields: [f('text', 'Text under the logo', 'textarea'),
      f('socials', 'Social links', 'items', { fields: [f('icon', 'Network', 'select', { options: SOCIAL_ICONS.map((n) => [n, n]) }), f('url', 'Link', 'link')] })],
    template: { text: '', socials: [] },
  },
  linkColumn: {
    label: 'Link column', pages: ['footer'],
    fields: [f('heading', 'Heading'), f('links', 'Links', 'items', { fields: [f('label', 'Text'), f('link', 'Link', 'link')] })],
    template: { heading: 'Links', links: [] },
  },
  footerBottom: {
    label: 'Bottom bar', pages: ['footer'], unique: true,
    help: 'The © line (the year is added automatically) and small links.',
    fields: [f('copyright', 'Copyright text'), f('links', 'Links', 'items', { fields: [f('label', 'Text'), f('link', 'Link', 'link')] })],
    template: { copyright: 'CounselA. All rights reserved.', links: [] },
  },
};

const clone = (v) => JSON.parse(JSON.stringify(v));
const newId = (type) => `${type}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

function sectionSummary(s) {
  return s.title || s.heading || s.titleHighlight || s.text?.slice(0, 60) || s.copyright
    || (Array.isArray(s.items) ? `${s.items.length} item${s.items.length === 1 ? '' : 's'}` : '') || '';
}

// ─── Field editors ──────────────────────────────────────────────────────────
function IconPreview({ name }) {
  const C = ICON_COMPONENTS[name];
  return C ? <C size={16} className="text-brand" /> : <span className="w-4" />;
}

function FieldInput({ field, value, onChange }) {
  switch (field.type) {
    case 'textarea':
      return <textarea className="input" rows={field.rows || 3} value={value ?? ''} onChange={(e) => onChange(e.target.value)} />;
    case 'toggle':
      return (
        <label className="flex items-center gap-2 text-sm text-text-secondary cursor-pointer">
          <input type="checkbox" checked={value !== false} onChange={(e) => onChange(e.target.checked)} /> {value !== false ? 'Shown' : 'Hidden'}
        </label>
      );
    case 'number':
      return <input type="number" className="input" value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))} />;
    case 'icon':
      return (
        <div className="flex items-center gap-2">
          <IconPreview name={value} />
          <select className="input" value={value || ''} onChange={(e) => onChange(e.target.value)}>
            {field.optional && <option value="">No icon (show the number)</option>}
            {ICON_NAMES.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </div>
      );
    case 'select':
      return (
        <select className="input" value={value || ''} onChange={(e) => onChange(e.target.value)}>
          {field.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      );
    case 'strings':
      return (
        <textarea className="input" rows={Math.max(3, (value || []).length + 1)} value={(value || []).join('\n')}
          onChange={(e) => onChange(e.target.value.split('\n'))}
          onBlur={(e) => onChange(e.target.value.split('\n').map((x) => x.trim()).filter(Boolean))} />
      );
    case 'items':
      return <ItemsEditor field={field} value={value || []} onChange={onChange} />;
    case 'link':
      return <input className="input" placeholder="/about  or  https://…" value={value ?? ''} onChange={(e) => onChange(e.target.value)} />;
    default:
      return <input className="input" value={value ?? ''} onChange={(e) => onChange(e.target.value)} />;
  }
}

function ItemsEditor({ field, value, onChange }) {
  const blank = () => Object.fromEntries(field.fields.map((sf) => [sf.key, sf.type === 'icon' && !sf.optional ? ICON_NAMES[0] : sf.type === 'select' ? sf.options[0][0] : sf.type === 'number' ? 5 : '']));
  const set = (i, k, v) => onChange(value.map((it, j) => (j === i ? { ...it, [k]: v } : it)));
  const move = (i, d) => {
    const next = [...value];
    const [x] = next.splice(i, 1);
    next.splice(i + d, 0, x);
    onChange(next);
  };
  return (
    <div className="space-y-2">
      {value.map((item, i) => (
        <div key={i} className="rounded-xl border border-border bg-surface p-3">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-text-secondary">#{i + 1}</span>
            <div className="flex items-center gap-1">
              <button type="button" className="p-1 text-text-muted hover:text-text-primary disabled:opacity-30" disabled={i === 0} onClick={() => move(i, -1)} title="Move up"><ArrowUp size={14} /></button>
              <button type="button" className="p-1 text-text-muted hover:text-text-primary disabled:opacity-30" disabled={i === value.length - 1} onClick={() => move(i, 1)} title="Move down"><ArrowDown size={14} /></button>
              <button type="button" className="p-1 text-error hover:opacity-80" onClick={() => onChange(value.filter((_, j) => j !== i))} title="Remove"><Trash2 size={14} /></button>
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-2">
            {field.fields.map((sf) => (
              <div key={sf.key} className={sf.type === 'textarea' ? 'sm:col-span-2' : ''}>
                <label className="text-[11px] text-text-muted mb-0.5 block">{sf.label}</label>
                <FieldInput field={sf} value={item[sf.key]} onChange={(v) => set(i, sf.key, v)} />
              </div>
            ))}
          </div>
        </div>
      ))}
      <button type="button" className="btn-ghost !py-1.5 text-xs flex items-center gap-1" onClick={() => onChange([...value, blank()])}>
        <Plus size={13} /> Add
      </button>
    </div>
  );
}

function SectionEditor({ section, onChange }) {
  const def = TYPES[section.type];
  if (!def) return <p className="text-sm text-text-muted">This section type can't be edited here.</p>;
  return (
    <div className="space-y-3">
      {def.help && <p className="text-xs text-text-muted">{def.help}</p>}
      <div>
        <label className="text-xs text-text-secondary mb-1 block">Section ID <span className="text-text-muted">(used for links like /#{section.id})</span></label>
        <input className="input" value={section.id} onChange={(e) => onChange({ ...section, id: e.target.value.replace(/[^a-z0-9-]/gi, '-').toLowerCase() })} />
      </div>
      {def.fields.map((field) => (
        <div key={field.key}>
          <label className="text-xs text-text-secondary mb-1 block">{field.label}</label>
          <FieldInput field={field} value={section[field.key]} onChange={(v) => onChange({ ...section, [field.key]: v })} />
        </div>
      ))}
    </div>
  );
}

// ─── Page ───────────────────────────────────────────────────────────────────
export default function SiteContentPage() {
  const [page, setPage] = useState('home');
  const [saved, setSaved] = useState(null); // { [page]: { content, updated_at } }
  const [drafts, setDrafts] = useState({});
  const [editing, setEditing] = useState(null); // section id
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get('/site-content')
      .then((r) => setSaved(r.data.data || {}))
      .catch(() => { setSaved({}); toast.error('Could not load website content'); });
  }, []);

  const original = useMemo(() => clone(saved?.[page]?.content || DEFAULTS[page]), [saved, page]);
  const draft = drafts[page] || original;
  const dirty = JSON.stringify(draft) !== JSON.stringify(original);
  const isCustom = !!saved?.[page];
  const pageInfo = PAGES.find((p) => p.key === page);

  const update = (next) => setDrafts((d) => ({ ...d, [page]: next }));
  const setSections = (sections) => update({ ...draft, sections });
  const sections = draft.sections || [];

  const switchPage = (key) => {
    setPage(key);
    setEditing(null);
    setAdding(false);
  };

  const move = (i, d) => {
    const next = [...sections];
    const [x] = next.splice(i, 1);
    next.splice(i + d, 0, x);
    setSections(next);
  };
  const remove = (s) => {
    if (!window.confirm(`Delete the "${TYPES[s.type]?.label || s.type}" section${sectionSummary(s) ? ` (“${sectionSummary(s)}”)` : ''}? It is removed from the website when you save.`)) return;
    setSections(sections.filter((x) => x !== s));
    if (editing === s.id) setEditing(null);
  };
  const duplicate = (i) => {
    const copy = { ...clone(sections[i]), id: newId(sections[i].type) };
    const next = [...sections];
    next.splice(i + 1, 0, copy);
    setSections(next);
  };
  const add = (type) => {
    // Built-in sections come back with their original content
    const builtIn = (DEFAULTS[page]?.sections || []).find((s) => s.type === type && !sections.some((x) => x.id === s.id));
    const section = builtIn ? clone(builtIn) : { id: newId(type), type, enabled: true, ...clone(TYPES[type].template) };
    setSections([...sections, section]);
    setAdding(false);
    setEditing(section.id);
  };

  const validate = () => {
    const ids = new Set();
    for (const s of sections) {
      if (!s.id) return 'Every section needs an ID';
      if (ids.has(s.id)) return `Two sections share the ID "${s.id}"`;
      ids.add(s.id);
    }
    return null;
  };

  const save = async () => {
    const error = validate();
    if (error) return toast.error(error);
    setBusy(true);
    try {
      const r = await api.put(`/site-content/${page}`, { content: draft });
      setSaved((s) => ({ ...s, [page]: { content: r.data.data.content, updated_at: r.data.data.updated_at } }));
      setDrafts((d) => { const n = { ...d }; delete n[page]; return n; });
      toast.success(`${pageInfo.label} saved — it's live on the website`);
    } catch (e) {
      toast.error(e.response?.data?.message || 'Could not save');
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    if (!window.confirm(`Reset ${pageInfo.label} to the original content? Your edits to this page will be lost.`)) return;
    setBusy(true);
    try {
      await api.delete(`/site-content/${page}`);
      setSaved((s) => { const n = { ...s }; delete n[page]; return n; });
      setDrafts((d) => { const n = { ...d }; delete n[page]; return n; });
      setEditing(null);
      toast.success(`${pageInfo.label} reset to default`);
    } catch (e) {
      toast.error(e.response?.data?.message || 'Could not reset');
    } finally {
      setBusy(false);
    }
  };

  const discard = () => {
    setDrafts((d) => { const n = { ...d }; delete n[page]; return n; });
    setEditing(null);
  };

  const addable = Object.entries(TYPES).filter(([type, def]) =>
    def.pages.includes(page) && !(def.unique && sections.some((s) => s.type === type)));

  if (!saved) return <div><PageHeader title="Website Content" /><TableShimmer rows={6} /></div>;

  return (
    <div>
      <PageHeader
        title="Website Content"
        subtitle="Edit, hide, reorder, add or delete every section of the website's pages, top to footer."
        action={(
          <a href={`${window.location.origin}${pageInfo.path}`} target="_blank" rel="noopener noreferrer" className="btn-ghost flex items-center gap-1.5">
            <ExternalLink size={15} /> View live page
          </a>
        )}
      />

      {/* Page tabs */}
      <div className="flex flex-wrap gap-2 mb-4">
        {PAGES.map((p) => (
          <button key={p.key} onClick={() => switchPage(p.key)}
            className={`px-4 py-2 rounded-xl text-sm font-medium border transition-colors ${page === p.key ? 'bg-brand text-white border-brand' : 'bg-card border-border text-text-secondary hover:text-text-primary'}`}>
            {p.label}{drafts[p.key] ? ' •' : ''}
          </button>
        ))}
      </div>

      {/* Save bar */}
      <div className="card !p-4 mb-4 flex flex-wrap items-center gap-3">
        <div className="text-sm text-text-secondary mr-auto">
          {dirty
            ? <span className="text-yellow-500 font-medium">Unsaved changes</span>
            : isCustom
              ? <>Edited · last saved {new Date(saved[page].updated_at).toLocaleString()}</>
              : 'Showing the original content'}
        </div>
        {dirty && <button onClick={discard} className="btn-ghost flex items-center gap-1.5"><X size={15} /> Discard</button>}
        {isCustom && <button onClick={reset} disabled={busy} className="btn-ghost flex items-center gap-1.5"><RotateCcw size={15} /> Reset to default</button>}
        <button onClick={save} disabled={busy || !dirty} className="btn-primary flex items-center gap-1.5"><Save size={15} /> {busy ? 'Saving…' : 'Save & publish'}</button>
      </div>

      {/* SEO */}
      {page !== 'footer' && (
        <details className="card !p-4 mb-4">
          <summary className="cursor-pointer text-sm font-semibold text-text-primary">Search engine title & description</summary>
          <div className="grid gap-3 mt-3">
            <div>
              <label className="text-xs text-text-secondary mb-1 block">Page title (browser tab & Google)</label>
              <input className="input" value={draft.meta?.title || ''} onChange={(e) => update({ ...draft, meta: { ...draft.meta, title: e.target.value } })} />
            </div>
            <div>
              <label className="text-xs text-text-secondary mb-1 block">Description</label>
              <textarea className="input" rows={2} value={draft.meta?.description || ''} onChange={(e) => update({ ...draft, meta: { ...draft.meta, description: e.target.value } })} />
            </div>
          </div>
        </details>
      )}

      {/* Sections, top to bottom */}
      <div className="space-y-2">
        {sections.length === 0 && <div className="card text-center text-sm text-text-muted">No sections — add one below.</div>}
        {sections.map((s, i) => {
          const def = TYPES[s.type];
          const hidden = s.enabled === false;
          const open = editing === s.id;
          return (
            <div key={`${s.id}-${i}`} className={`card !p-0 overflow-hidden ${hidden ? 'opacity-60' : ''}`}>
              <div className="flex items-center gap-3 px-4 py-3">
                <span className="w-7 h-7 rounded-lg bg-surface-light text-xs font-bold text-text-secondary flex items-center justify-center shrink-0">{i + 1}</span>
                <button className="flex-1 min-w-0 text-left" onClick={() => setEditing(open ? null : s.id)}>
                  <p className="text-sm font-semibold text-text-primary flex items-center gap-2">
                    {def?.label || s.type}
                    {hidden && <span className="badge-gray">Hidden</span>}
                  </p>
                  <p className="text-xs text-text-muted truncate">{sectionSummary(s) || '—'}</p>
                </button>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button title="Move up" disabled={i === 0} onClick={() => move(i, -1)} className="p-2 rounded-lg text-text-muted hover:text-text-primary hover:bg-surface-light disabled:opacity-30"><ArrowUp size={15} /></button>
                  <button title="Move down" disabled={i === sections.length - 1} onClick={() => move(i, 1)} className="p-2 rounded-lg text-text-muted hover:text-text-primary hover:bg-surface-light disabled:opacity-30"><ArrowDown size={15} /></button>
                  <button title={hidden ? 'Show on the website' : 'Hide from the website'} onClick={() => setSections(sections.map((x) => (x === s ? { ...x, enabled: hidden } : x)))}
                    className="p-2 rounded-lg text-text-muted hover:text-text-primary hover:bg-surface-light">{hidden ? <EyeOff size={15} /> : <Eye size={15} />}</button>
                  {!def?.unique && <button title="Duplicate" onClick={() => duplicate(i)} className="p-2 rounded-lg text-text-muted hover:text-text-primary hover:bg-surface-light"><Copy size={15} /></button>}
                  <button title="Edit" onClick={() => setEditing(open ? null : s.id)} className={`p-2 rounded-lg hover:bg-surface-light ${open ? 'text-brand' : 'text-text-muted hover:text-text-primary'}`}><Pencil size={15} /></button>
                  <button title="Delete" onClick={() => remove(s)} className="p-2 rounded-lg text-error hover:bg-error/10"><Trash2 size={15} /></button>
                  <button title={open ? 'Close' : 'Open'} onClick={() => setEditing(open ? null : s.id)} className="p-2 text-text-muted">{open ? <ChevronUp size={15} /> : <ChevronDown size={15} />}</button>
                </div>
              </div>
              {open && (
                <div className="border-t border-border px-4 py-4 bg-surface/40">
                  <SectionEditor section={s} onChange={(next) => { setSections(sections.map((x) => (x === s ? next : x))); if (next.id !== s.id) setEditing(next.id); }} />
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Add a section */}
      <div className="mt-3">
        {adding ? (
          <div className="card !p-4">
            <div className="flex items-center justify-between mb-3">
              <p className="text-sm font-semibold text-text-primary">Add a section to {pageInfo.label}</p>
              <button onClick={() => setAdding(false)} className="text-text-muted"><X size={16} /></button>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {addable.map(([type, def]) => (
                <button key={type} onClick={() => add(type)} className="text-left rounded-xl border border-border bg-surface p-3 hover:border-brand/60 transition-colors">
                  <p className="text-sm font-semibold text-text-primary">{def.label}</p>
                  {def.help && <p className="text-xs text-text-muted mt-0.5 line-clamp-2">{def.help}</p>}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <button onClick={() => setAdding(true)} className="btn-ghost w-full flex items-center justify-center gap-1.5 !py-3 border border-dashed border-border">
            <Plus size={16} /> Add section
          </button>
        )}
      </div>
      <p className="text-xs text-text-muted mt-3">New sections are added at the bottom — move them with the arrows. Nothing changes on the website until you press Save & publish.</p>
    </div>
  );
}
