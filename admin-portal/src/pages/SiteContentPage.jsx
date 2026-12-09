import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  MessageCircle, Phone, Video, Search, BadgeCheck, Eye as EyeIcon, Lock, Wallet, ShieldCheck, UserRound, Layers, Radio,
  Briefcase, Clock, Sparkles, Star, Heart, Users, Award, Globe, Mail, MapPin, HelpCircle, Zap, BookOpen,
  Calendar, CheckCircle, Headphones, Smile, TrendingUp,
} from 'lucide-react';
import {
  ArrowUp, ArrowDown, Eye, EyeOff, Pencil, Trash2, Plus, Save, RotateCcw, ExternalLink, X, ChevronDown, ChevronUp, Copy,
  Monitor,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../services/api';
import PageHeader from '../components/PageHeader';
import { TableShimmer } from '../components/Shimmer';
// The website's built-in content: what a page shows until it is saved here, and
// what "Reset to default" goes back to. Single source shared with the website.
import DEFAULTS from '../../../web/src/data/siteContent.defaults.json';

// Where the website runs: the admin panel is served from the website's domain
// (/admin), so previews load from the same origin.
const WEB_ORIGIN = import.meta.env.VITE_WEB_ORIGIN || window.location.origin;

const PAGES = [
  { key: 'home', label: 'Home', path: '/' },
  { key: 'about', label: 'About Us', path: '/about' },
  { key: 'contact', label: 'Contact Us', path: '/contact' },
  { key: 'becomePro', label: 'Become a Professional', path: '/become-a-professional' },
  { key: 'blog', label: 'Blog', path: '/blog' },
  { key: 'privacy', label: 'Privacy Policy', path: '/privacy' },
  { key: 'terms', label: 'Terms of Use', path: '/terms' },
  { key: 'footer', label: 'Footer', path: '/' },
  { key: 'topBar', label: 'Top bar', path: '/' },
];
const CONTENT_PAGES = ['home', 'about', 'contact', 'becomePro'];

// Keep in step with SITE_ICONS in web/src/lib/siteIcons.js
const ICON_COMPONENTS = {
  MessageCircle, Phone, Video, Search, BadgeCheck, Eye: EyeIcon, Lock, Wallet, ShieldCheck, UserRound, Layers, Radio,
  Briefcase, Clock, Sparkles, Star, Heart, Users, Award, Globe, Mail, MapPin, HelpCircle, Zap, BookOpen,
  Calendar, CheckCircle, Headphones, Smile, TrendingUp,
};
const ICON_NAMES = Object.keys(ICON_COMPONENTS);
const SOCIAL_ICONS = ['Facebook', 'Instagram', 'Twitter', 'Youtube', 'Linkedin'];

// ─── Section types ──────────────────────────────────────────────────────────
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
      f('showCategoryMosaic', 'Category tiles on the right', 'toggle'),
    ],
    template: { badge: '', titleBefore: 'Talk to', titleHighlight: 'verified professionals', titleAfter: 'in minutes', subtitle: '', searchPlaceholder: 'Describe your problem', searchButton: 'Search', examplePrompts: [], trustChips: [], showCategoryMosaic: true },
  },
  proHero: {
    label: 'Join banner', pages: ['becomePro'], unique: true,
    help: 'The buttons open the professional portal; the app links come from Settings → store links.',
    fields: [f('badge', 'Badge text'), f('title', 'Title'), f('text', 'Text', 'textarea'), f('joinLabel', 'Join button text'),
      f('signInLabel', 'Sign-in button text'), f('appsText', 'Text before the app links')],
    template: { badge: 'For professionals', title: 'Join CounselA', text: '', joinLabel: 'Join on the web portal', signInLabel: 'Already registered? Sign in', appsText: 'Or download the CounselA Pro app:' },
  },
  quickActions: {
    label: 'Quick action tiles', pages: CONTENT_PAGES,
    help: 'Tiles with an icon, a label and a short hint. A tile with the Video icon hides when video calls are off.',
    fields: [f('items', 'Tiles', 'items', { fields: [f('icon', 'Icon', 'icon'), f('label', 'Label'), f('hint', 'Hint'), f('link', 'Link', 'link')] })],
    template: { items: [{ icon: 'MessageCircle', label: 'Chat', hint: 'type at your pace', link: '/professionals' }] },
  },
  categories: {
    label: 'Categories grid', pages: CONTENT_PAGES,
    help: 'Lists every category automatically (manage them under Categories).',
    fields: [...heading, f('actionLabel', 'Link text (to all professionals)')],
    template: { eyebrow: 'Browse', title: 'Consult by profession', subtitle: '', actionLabel: 'All professionals' },
  },
  categoryChips: {
    label: 'Category chips', pages: CONTENT_PAGES,
    help: 'Every category as a small chip, loaded automatically.',
    fields: heading, template: { eyebrow: 'Fields', title: 'Professions we onboard', subtitle: '' },
  },
  forYou: {
    label: 'Online for you', pages: ['home'], unique: true,
    help: 'For signed-in users: professionals online now in the services they picked. Hidden for everyone else, so the preview is empty. No settings.',
    fields: [], template: {},
  },
  topProfessionals: {
    label: 'Top professionals', pages: CONTENT_PAGES,
    help: 'The highest-rated professionals, loaded automatically.',
    fields: [...heading, f('actionLabel', 'Link text (to all professionals)')],
    template: { eyebrow: 'Top rated', title: 'Professionals clients love', subtitle: '', actionLabel: 'View all' },
  },
  steps: {
    label: 'Numbered steps', pages: CONTENT_PAGES,
    help: 'A numbered row such as "How it works". The icon is optional.',
    fields: [...heading, f('items', 'Steps', 'items', { fields: [f('icon', 'Icon (optional)', 'icon', { optional: true }), f('title', 'Title'), f('text', 'Text', 'textarea')] })],
    template: { eyebrow: '', title: 'How it works', subtitle: '', items: [{ icon: '', title: 'Step one', text: '' }] },
  },
  cards: {
    label: 'Feature cards', pages: CONTENT_PAGES,
    help: 'Cards with an icon, a title and text. A card with the Video icon hides when video calls are off.',
    fields: [...heading, f('items', 'Cards', 'items', { fields: [f('icon', 'Icon', 'icon'), f('title', 'Title'), f('text', 'Text', 'textarea')] })],
    template: { eyebrow: '', title: 'Why choose us', subtitle: '', items: [{ icon: 'BadgeCheck', title: 'Card title', text: '' }] },
  },
  testimonials: {
    label: 'Testimonials', pages: CONTENT_PAGES,
    fields: [f('eyebrow', 'Small label above the title'), f('title', 'Title'),
      f('items', 'Testimonials', 'items', { fields: [f('name', 'Name'), f('city', 'City'), f('rating', 'Rating (1–5)', 'number'), f('text', 'Text', 'textarea')] })],
    template: { eyebrow: 'Reviews', title: 'What our users say', items: [] },
  },
  banner: {
    label: 'Banner with button', pages: CONTENT_PAGES,
    fields: [f('eyebrow', 'Small label'), f('title', 'Title'), f('text', 'Text', 'textarea'), f('buttonLabel', 'Button text'), f('buttonLink', 'Button link', 'link')],
    template: { eyebrow: '', title: 'Banner title', text: '', buttonLabel: '', buttonLink: '/' },
  },
  cta: {
    label: 'Call to action (gradient)', pages: CONTENT_PAGES,
    fields: [f('title', 'Title'), f('text', 'Text', 'textarea'), ...twoButtons],
    template: { title: 'Get expert advice today', text: '', primaryLabel: 'Talk to a Professional', primaryLink: '/professionals', secondaryLabel: '', secondaryLink: '' },
  },
  blog: {
    label: 'Blog articles', pages: CONTENT_PAGES,
    help: 'The latest articles from the Blog tab, loaded automatically.',
    fields: [f('eyebrow', 'Small label'), f('title', 'Title'), f('actionLabel', 'Link text (to the blog)'), f('count', 'How many articles', 'number')],
    template: { eyebrow: 'Learn', title: 'Expert Insights', actionLabel: 'View all', count: 4 },
  },
  heading: {
    label: 'Page heading', pages: [...CONTENT_PAGES, 'blog'],
    help: 'A title block. The first section of a page becomes its main heading.',
    fields: heading, template: { eyebrow: '', title: 'Heading', subtitle: '' },
  },
  text: {
    label: 'Text block', pages: CONTENT_PAGES,
    fields: [f('title', 'Title (optional)'), f('text', 'Text', 'textarea', { rows: 6 })],
    template: { title: '', text: '' },
  },
  callout: {
    label: 'Note with buttons', pages: CONTENT_PAGES,
    fields: [f('title', 'Title'), f('text', 'Text', 'textarea'), ...twoButtons],
    template: { title: 'Note', text: '', primaryLabel: '', primaryLink: '', secondaryLabel: '', secondaryLink: '' },
  },
  list: {
    label: 'Bulleted list', pages: CONTENT_PAGES,
    fields: [f('title', 'Title'), f('items', 'Points (one per line)', 'strings'), f('footnote', 'Small print below', 'textarea')],
    template: { title: 'List', items: [], footnote: '' },
  },
  contactMethods: {
    label: 'Contact methods', pages: CONTENT_PAGES,
    help: 'Cards for email, phone, WhatsApp, an address or any link. Cards without a value are hidden.',
    fields: [f('items', 'Methods', 'items', { fields: [
      f('kind', 'Type', 'select', { options: [['email', 'Email'], ['phone', 'Phone'], ['whatsapp', 'WhatsApp'], ['address', 'Address'], ['link', 'Link']] }),
      f('title', 'Title'), f('text', 'Text', 'textarea'), f('value', 'Email / number / address / link'), f('buttonLabel', 'Button text (optional)'),
    ] })],
    template: { items: [{ kind: 'email', title: 'Email', text: '', value: '', buttonLabel: '' }] },
  },
  legal: {
    label: 'Policy section', pages: ['privacy', 'terms'],
    help: 'A numbered section. Paragraphs are separated by an empty line; bullet points are one per line.',
    fields: [f('heading', 'Heading'), f('body', 'Paragraphs', 'paragraphs'), f('list', 'Bullet points (one per line)', 'strings'), f('after', 'Paragraph after the bullets', 'textarea')],
    template: { heading: 'New section', body: [], list: [], after: '' },
  },
  announcementBar: {
    label: 'Scrolling announcement bar', pages: ['topBar'], unique: true,
    help: 'The blue bar above the header on every page. Hide this section to remove the bar. The "without video" text is shown instead while video calls are switched off.',
    fields: [
      f('speed', 'Speed — seconds for one full pass (lower is faster)', 'number'),
      f('items', 'Messages', 'items', { fields: [f('text', 'Message'), f('link', 'Link (optional)', 'link'), f('textNoVideo', 'Message without video (optional)')] }),
    ],
    template: { speed: 40, items: [{ text: 'Your message', link: '', textNoVideo: '' }] },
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

// Page-wide settings shown above the sections
const PAGE_SETTINGS = {
  privacy: [f('title', 'Page title'), f('effectiveDate', 'Effective date'), f('seeAlsoLabel', 'See-also link text'), f('seeAlsoLink', 'See-also link', 'link')],
  terms: [f('title', 'Page title'), f('effectiveDate', 'Effective date'), f('seeAlsoLabel', 'See-also link text'), f('seeAlsoLink', 'See-also link', 'link')],
};

const clone = (v) => JSON.parse(JSON.stringify(v));
const newId = (type) => `${type}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
const slugify = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);

function sectionSummary(s) {
  return s.title || s.heading || s.titleHighlight || s.text?.slice(0, 60) || s.copyright
    || (Array.isArray(s.items) ? `${s.items.length} item${s.items.length === 1 ? '' : 's'}` : '') || '';
}

// ─── Live preview ───────────────────────────────────────────────────────────
// The website renders the section itself (/cms-preview), at desktop width,
// scaled down to fit — so what you see is exactly what the site shows.
const PREVIEW_WIDTH = 1280;
let previewSeq = 0;

function SectionPreview({ payload, dim }) {
  const key = useMemo(() => `p${++previewSeq}`, []);
  const frame = useRef(null);
  const box = useRef(null);
  const ready = useRef(false);
  const [height, setHeight] = useState(0);
  const [width, setWidth] = useState(0);
  const json = JSON.stringify(payload);

  const send = () => {
    if (ready.current) frame.current?.contentWindow?.postMessage({ type: 'cms-preview', ...JSON.parse(json) }, WEB_ORIGIN);
  };

  useEffect(() => {
    const onMessage = (e) => {
      if (e.origin !== WEB_ORIGIN || e.data?.key !== key) return;
      if (e.data.type === 'cms-preview-ready') { ready.current = true; send(); }
      if (e.data.type === 'cms-preview-height') setHeight(e.data.height);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, json]);

  // Debounced so typing doesn't re-render the frame on every key
  useEffect(() => {
    const t = setTimeout(send, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [json]);

  useEffect(() => {
    if (!box.current) return undefined;
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);

  const scale = width ? width / PREVIEW_WIDTH : 0.5;
  return (
    <div ref={box} className={`relative overflow-hidden rounded-xl border border-border bg-white ${dim ? 'opacity-50' : ''}`}
      style={{ height: height ? Math.ceil(height * scale) : 120 }}>
      {!height && <div className="absolute inset-0 flex items-center justify-center text-xs text-text-muted">Loading preview…</div>}
      <iframe
        ref={frame}
        title="Section preview"
        src={`${WEB_ORIGIN}/cms-preview?key=${key}`}
        loading="lazy"
        tabIndex={-1}
        style={{ width: PREVIEW_WIDTH, height: height || 600, transform: `scale(${scale})`, transformOrigin: 'top left', border: 0, pointerEvents: 'none' }}
      />
    </div>
  );
}

// ─── Field editors ──────────────────────────────────────────────────────────
function IconPreview({ name }) {
  const C = ICON_COMPONENTS[name];
  return C ? <C size={16} className="text-brand shrink-0" /> : <span className="w-4 shrink-0" />;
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
    case 'date':
      return <input type="date" className="input" value={value ?? ''} onChange={(e) => onChange(e.target.value)} />;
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
        <textarea className="input" rows={Math.max(3, Math.min(12, (value || []).length + 1))} value={(value || []).join('\n')}
          onChange={(e) => onChange(e.target.value.split('\n'))}
          onBlur={(e) => onChange(e.target.value.split('\n').map((x) => x.trim()).filter(Boolean))} />
      );
    case 'paragraphs':
      return (
        <textarea className="input" rows={Math.max(4, Math.min(16, (value || []).length * 3))} value={(value || []).join('\n\n')}
          onChange={(e) => onChange(e.target.value.split(/\n\s*\n/))}
          onBlur={(e) => onChange(e.target.value.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean))} />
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

function Fields({ fields, value, onChange }) {
  return (
    <div className="space-y-3">
      {fields.map((field) => (
        <div key={field.key}>
          <label className="text-xs text-text-secondary mb-1 block">{field.label}</label>
          <FieldInput field={field} value={value[field.key]} onChange={(v) => onChange({ ...value, [field.key]: v })} />
        </div>
      ))}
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
        <label className="text-xs text-text-secondary mb-1 block">Section ID <span className="text-text-muted">(used for links like #{section.id})</span></label>
        <input className="input" value={section.id} onChange={(e) => onChange({ ...section, id: e.target.value.replace(/[^a-z0-9-]/gi, '-').toLowerCase() })} />
      </div>
      <Fields fields={def.fields} value={section} onChange={onChange} />
    </div>
  );
}

// Row actions shared by sections and articles
function RowActions({ index, count, hidden, onMove, onToggle, onDuplicate, open, onEdit, onDelete }) {
  const btn = 'p-2 rounded-lg text-text-muted hover:text-text-primary hover:bg-surface-light disabled:opacity-30';
  return (
    <div className="flex items-center gap-0.5 shrink-0">
      <button title="Move up" disabled={index === 0} onClick={() => onMove(-1)} className={btn}><ArrowUp size={15} /></button>
      <button title="Move down" disabled={index === count - 1} onClick={() => onMove(1)} className={btn}><ArrowDown size={15} /></button>
      <button title={hidden ? 'Hidden — click to show on the website' : 'Shown — click to hide from the website'} onClick={onToggle} className={btn}>{hidden ? <EyeOff size={15} /> : <Eye size={15} />}</button>
      {onDuplicate && <button title="Duplicate" onClick={onDuplicate} className={btn}><Copy size={15} /></button>}
      <button title="Edit" onClick={onEdit} className={`p-2 rounded-lg hover:bg-surface-light ${open ? 'text-brand' : 'text-text-muted hover:text-text-primary'}`}><Pencil size={15} /></button>
      <button title="Delete" onClick={onDelete} className="p-2 rounded-lg text-error hover:bg-error/10"><Trash2 size={15} /></button>
      <button title={open ? 'Close' : 'Open'} onClick={onEdit} className="p-2 text-text-muted">{open ? <ChevronUp size={15} /> : <ChevronDown size={15} />}</button>
    </div>
  );
}

const ARTICLE_FIELDS = (categories) => [
  f('title', 'Title'),
  f('slug', 'Web address (/blog/…)'),
  f('category', 'Category', 'select', { options: [['', '—'], ...categories.map((c) => [c, c])] }),
  f('publishedDate', 'Published on', 'date'),
  f('image', 'Image link', 'link'),
  f('excerpt', 'Short summary', 'textarea'),
  f('body', 'Article text (empty line between paragraphs)', 'paragraphs'),
];

// ─── Page ───────────────────────────────────────────────────────────────────
export default function SiteContentPage() {
  const [page, setPage] = useState('home');
  const [saved, setSaved] = useState(null); // { [page]: { content, updated_at } }
  const [drafts, setDrafts] = useState({});
  const [editing, setEditing] = useState(null); // section id or `article:<i>`
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showPreviews, setShowPreviews] = useState(() => localStorage.getItem('cms_previews') !== 'off');

  useEffect(() => {
    api.get('/site-content')
      .then((r) => setSaved(r.data.data || {}))
      .catch(() => { setSaved({}); toast.error('Could not load website content'); });
  }, []);
  useEffect(() => { localStorage.setItem('cms_previews', showPreviews ? 'on' : 'off'); }, [showPreviews]);

  const original = useMemo(() => clone(saved?.[page]?.content || DEFAULTS[page]), [saved, page]);
  const draft = drafts[page] || original;
  const dirty = JSON.stringify(draft) !== JSON.stringify(original);
  const isCustom = !!saved?.[page];
  const pageInfo = PAGES.find((p) => p.key === page);

  const update = (next) => setDrafts((d) => ({ ...d, [page]: next }));
  const setSections = (sections) => update({ ...draft, sections });
  const sections = draft.sections || [];
  const articles = draft.articles || [];
  const setArticles = (next) => update({ ...draft, articles: next });

  const switchPage = (key) => { setPage(key); setEditing(null); setAdding(false); };

  const moveIn = (list, i, d) => {
    const next = [...list];
    const [x] = next.splice(i, 1);
    next.splice(i + d, 0, x);
    return next;
  };
  const removeSection = (s) => {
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
  const addArticle = () => {
    const today = new Date().toISOString().slice(0, 10);
    const a = { slug: `new-article-${Date.now().toString(36)}`, title: 'New article', category: draft.categories?.[0] || '', image: '', publishedDate: today, excerpt: '', body: [], enabled: true };
    setArticles([a, ...articles]);
    setEditing('article:0');
  };

  const validate = () => {
    const ids = new Set();
    for (const s of sections) {
      if (!s.id) return 'Every section needs an ID';
      if (ids.has(s.id)) return `Two sections share the ID "${s.id}"`;
      ids.add(s.id);
    }
    const slugs = new Set();
    for (const a of articles) {
      if (!a.title?.trim()) return 'Every article needs a title';
      if (!/^[a-z0-9-]+$/.test(a.slug || '')) return `"${a.title}": the web address may only use lowercase letters, numbers and dashes`;
      if (slugs.has(a.slug)) return `Two articles share the web address "${a.slug}"`;
      slugs.add(a.slug);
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

  if (!saved) return <div className="p-8"><PageHeader title="Website Content" /><TableShimmer rows={6} /></div>;

  let legalIndex = 0;

  return (
    <div className="p-8">
      <PageHeader
        title="Website Content"
        subtitle="Edit, hide, reorder, add or delete every section of the website's pages, top to footer."
        action={(
          <div className="flex items-center gap-2">
            <button onClick={() => setShowPreviews((v) => !v)} className="btn-ghost flex items-center gap-1.5">
              <Monitor size={15} /> {showPreviews ? 'Hide previews' : 'Show previews'}
            </button>
            <a href={`${WEB_ORIGIN}${pageInfo.path}`} target="_blank" rel="noopener noreferrer" className="btn-ghost flex items-center gap-1.5">
              <ExternalLink size={15} /> View live page
            </a>
          </div>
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
      <div className="card !p-4 mb-4 flex flex-wrap items-center gap-3 sticky top-16 z-20">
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

      {/* Page settings & SEO */}
      {page !== 'footer' && page !== 'topBar' && (
        <details className="card !p-4 mb-4">
          <summary className="cursor-pointer text-sm font-semibold text-text-primary">Page settings & search engine text</summary>
          <div className="grid gap-3 mt-3">
            {PAGE_SETTINGS[page] && (
              <div className="grid sm:grid-cols-2 gap-3">
                {PAGE_SETTINGS[page].map((field) => (
                  <div key={field.key}>
                    <label className="text-xs text-text-secondary mb-1 block">{field.label}</label>
                    <FieldInput field={field} value={draft.page?.[field.key]} onChange={(v) => update({ ...draft, page: { ...draft.page, [field.key]: v } })} />
                  </div>
                ))}
              </div>
            )}
            {page === 'blog' && (
              <div>
                <label className="text-xs text-text-secondary mb-1 block">Article categories (one per line — shown as filters on the blog)</label>
                <FieldInput field={f('categories', '', 'strings')} value={draft.categories} onChange={(v) => update({ ...draft, categories: v })} />
              </div>
            )}
            <div>
              <label className="text-xs text-text-secondary mb-1 block">Browser tab & Google title</label>
              <input className="input" value={draft.meta?.title || ''} onChange={(e) => update({ ...draft, meta: { ...draft.meta, title: e.target.value } })} />
            </div>
            <div>
              <label className="text-xs text-text-secondary mb-1 block">Google description</label>
              <textarea className="input" rows={2} value={draft.meta?.description || ''} onChange={(e) => update({ ...draft, meta: { ...draft.meta, description: e.target.value } })} />
            </div>
          </div>
        </details>
      )}

      {/* Sections, top to bottom */}
      <p className="text-xs font-semibold uppercase tracking-wide text-text-muted mb-2">Sections — top to bottom</p>
      <div className="space-y-3">
        {sections.length === 0 && <div className="card text-center text-sm text-text-muted">No sections — add one below.</div>}
        {sections.map((s, i) => {
          const def = TYPES[s.type];
          const hidden = s.enabled === false;
          const open = editing === s.id;
          if (s.type === 'legal' && !hidden) legalIndex += 1;
          return (
            <div key={`${s.id}-${i}`} className="card !p-0 overflow-hidden">
              <div className="flex items-center gap-3 px-4 py-3">
                <span className="w-7 h-7 rounded-lg bg-surface-light text-xs font-bold text-text-secondary flex items-center justify-center shrink-0">{i + 1}</span>
                <button className="flex-1 min-w-0 text-left" onClick={() => setEditing(open ? null : s.id)}>
                  <p className="text-sm font-semibold text-text-primary flex items-center gap-2">
                    {def?.label || s.type}
                    {hidden && <span className="badge-gray">Hidden</span>}
                  </p>
                  <p className="text-xs text-text-muted truncate">{sectionSummary(s) || '—'}</p>
                </button>
                <RowActions
                  index={i} count={sections.length} hidden={hidden} open={open}
                  onMove={(d) => setSections(moveIn(sections, i, d))}
                  onToggle={() => setSections(sections.map((x) => (x === s ? { ...x, enabled: hidden } : x)))}
                  onDuplicate={def?.unique ? null : () => duplicate(i)}
                  onEdit={() => setEditing(open ? null : s.id)}
                  onDelete={() => removeSection(s)}
                />
              </div>
              {(showPreviews || open) && (
                <div className={`px-4 pb-4 ${open ? 'grid xl:grid-cols-2 gap-4 border-t border-border pt-4 bg-surface/40' : ''}`}>
                  {open && <SectionEditor section={s} onChange={(next) => { setSections(sections.map((x) => (x === s ? next : x))); if (next.id !== s.id) setEditing(next.id); }} />}
                  <div className={open ? 'xl:sticky xl:top-36 self-start' : ''}>
                    {open && <p className="text-xs text-text-muted mb-1.5">Preview — updates as you type</p>}
                    <button type="button" className="block w-full text-left" onClick={() => !open && setEditing(s.id)} title={open ? undefined : 'Edit this section'}>
                      <SectionPreview payload={{ page, section: s, index: legalIndex }} dim={hidden} />
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Add a section */}
      {addable.length > 0 && (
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
      )}

      {/* Blog articles */}
      {page === 'blog' && (
        <div className="mt-8">
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Articles — shown on the blog in this order</p>
            <button onClick={addArticle} className="btn-primary flex items-center gap-1.5 !py-1.5"><Plus size={14} /> New article</button>
          </div>
          <div className="space-y-3">
            {articles.length === 0 && <div className="card text-center text-sm text-text-muted">No articles yet.</div>}
            {articles.map((a, i) => {
              const id = `article:${i}`;
              const open = editing === id;
              const hidden = a.enabled === false;
              return (
                <div key={i} className="card !p-0 overflow-hidden">
                  <div className="flex items-center gap-3 px-4 py-3">
                    {a.image
                      ? <img src={a.image} alt="" className="w-14 h-10 rounded-lg object-cover shrink-0" />
                      : <span className="w-14 h-10 rounded-lg bg-surface-light shrink-0" />}
                    <button className="flex-1 min-w-0 text-left" onClick={() => setEditing(open ? null : id)}>
                      <p className="text-sm font-semibold text-text-primary truncate flex items-center gap-2">
                        {a.title || 'Untitled'} {hidden && <span className="badge-gray">Hidden</span>}
                      </p>
                      <p className="text-xs text-text-muted truncate">{[a.category, a.publishedDate, `/blog/${a.slug}`].filter(Boolean).join(' · ')}</p>
                    </button>
                    <RowActions
                      index={i} count={articles.length} hidden={hidden} open={open}
                      onMove={(d) => { setArticles(moveIn(articles, i, d)); setEditing(null); }}
                      onToggle={() => setArticles(articles.map((x, j) => (j === i ? { ...x, enabled: hidden } : x)))}
                      onEdit={() => setEditing(open ? null : id)}
                      onDelete={() => {
                        if (!window.confirm(`Delete the article “${a.title}”? It is removed from the website when you save.`)) return;
                        setArticles(articles.filter((_, j) => j !== i));
                        setEditing(null);
                      }}
                    />
                  </div>
                  {open && (
                    <div className="grid xl:grid-cols-2 gap-4 border-t border-border px-4 py-4 bg-surface/40">
                      <Fields
                        fields={ARTICLE_FIELDS(draft.categories || [])}
                        value={a}
                        onChange={(next) => {
                          // Keep the web address in step with the title until it is edited by hand
                          const autoSlug = a.slug === slugify(a.title || '') || a.slug.startsWith('new-article-');
                          if (next.title !== a.title && autoSlug) next = { ...next, slug: slugify(next.title) || a.slug };
                          if (next.slug !== a.slug) next = { ...next, slug: next.slug.toLowerCase().replace(/[^a-z0-9-]/g, '-') };
                          setArticles(articles.map((x, j) => (j === i ? next : x)));
                        }}
                      />
                      <div className="xl:sticky xl:top-36 self-start">
                        <p className="text-xs text-text-muted mb-1.5">Preview — updates as you type</p>
                        <SectionPreview payload={{ page, article: a }} dim={hidden} />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <p className="text-xs text-text-muted mt-4">New sections are added at the bottom — move them with the arrows. Nothing changes on the website until you press Save & publish.</p>
    </div>
  );
}
