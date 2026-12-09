import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, Briefcase, Clock, Globe, HelpCircle, Mail, MapPin, MessageCircle, Phone, Search, Smartphone, Sparkles } from 'lucide-react'
import Reveal from '../ui/Reveal'
import SectionHeading from '../ui/SectionHeading'
import TestimonialSlider from '../ui/TestimonialSlider'
import ProfessionalCard from '../professional/ProfessionalCard'
import { ProfessionalCardSkeleton } from '../ui/Skeleton'
import { fetchProfessionals } from '../../lib/professionals'
import { normalizeProfessional } from '../../lib/professionalDisplay'
import { useCategories } from '../../hooks/useCategories'
import { useFeatures } from '../../lib/features'
import { useAuth } from '../../context/AuthContext'
import { siteIcon, SITE_ICONS } from '../../lib/siteIcons'
import { isExternal, useSiteContent, visibleSections } from '../../lib/siteContent'

// Renders the sections a page's CMS content lists, in order. Each section is
// { id, type, enabled, ...fields }; unknown types are skipped.

/** Link for CMS-provided targets: router links inside the site, plain anchors elsewhere. */
export function SmartLink({ to, className, children }) {
  if (!to) return null
  if (isExternal(to)) {
    const newTab = /^https?:/i.test(to)
    return <a href={to} className={className} {...(newTab ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{children}</a>
  }
  return <Link to={to} className={className}>{children}</Link>
}

const homeWrap = 'container-page py-12 sm:py-16'

// With only a few categories, each gets a prominent card instead of a small tile
const FEATURED_MAX = 4

function FeaturedCategoryCard({ c, compact = false }) {
  const subs = (c.sub_specialities || []).slice(0, compact ? 3 : 4)
  return (
    <Link
      to={`/professional/${c.slug}`}
      className={`group card relative overflow-hidden flex ${compact ? 'items-start gap-4 !p-5' : 'flex-col gap-4 !p-7'} hover:border-brand/50 hover:shadow-xl hover:-translate-y-0.5 transition-all`}
    >
      <span className="absolute -top-16 -right-16 w-44 h-44 rounded-full bg-brand/10 blur-2xl group-hover:bg-brand/20 transition-colors" aria-hidden="true" />
      <span className={`relative shrink-0 rounded-2xl bg-gradient-to-br from-brand/15 to-gold/15 border border-brand/20 flex items-center justify-center ${compact ? 'w-14 h-14 text-3xl' : 'w-16 h-16 text-4xl'}`} aria-hidden="true">
        {c.icon}
      </span>
      <span className="relative flex flex-col gap-2 min-w-0 flex-1">
        <span className={`font-bold text-text-primary leading-tight ${compact ? 'text-base' : 'text-xl'}`}>{c.name}</span>
        {c.description && <span className={`text-text-secondary leading-relaxed ${compact ? 'text-xs line-clamp-2' : 'text-sm'}`}>{c.description}</span>}
        {subs.length > 0 && (
          <span className="flex flex-wrap gap-1.5 mt-0.5">
            {subs.map((sp) => (
              <span key={sp} className="text-[11px] px-2 py-0.5 rounded-full bg-surface-light text-text-secondary border border-border">{sp}</span>
            ))}
          </span>
        )}
        <span className={`inline-flex items-center gap-1.5 font-semibold text-brand ${compact ? 'text-xs mt-1' : 'text-sm mt-auto pt-2'}`}>
          <span className={`inline-flex items-center gap-1.5 rounded-xl bg-brand text-white group-hover:bg-brand-light transition-colors ${compact ? 'px-3 py-1.5' : 'px-4 py-2'}`}>
            Explore <ArrowRight size={compact ? 13 : 15} className="group-hover:translate-x-0.5 transition-transform" />
          </span>
        </span>
      </span>
    </Link>
  )
}

function Heading({ s, level }) {
  if (!s.title && !s.eyebrow) return null
  return <SectionHeading level={level} eyebrow={s.eyebrow} title={s.title} subtitle={s.subtitle}
    actionLabel={s.actionLabel} actionTo={s.actionLink} />
}

// ─── Home-only sections ─────────────────────────────────────────────────────

function Hero({ s }) {
  const navigate = useNavigate()
  const categories = useCategories()
  const [problem, setProblem] = useState('')
  const submit = (e) => {
    e.preventDefault()
    const q = problem.trim()
    navigate(q ? `/professionals?q=${encodeURIComponent(q)}` : '/professionals')
  }
  return (
    <section className="relative overflow-hidden">
      <div className="absolute inset-0 bg-gradient-to-br from-brand/10 via-transparent to-gold/10" aria-hidden="true" />
      <div className="absolute -top-24 -left-24 w-96 h-96 rounded-full bg-brand/15 blur-3xl" aria-hidden="true" />
      <div className="absolute -bottom-32 right-0 w-[28rem] h-[28rem] rounded-full bg-gold/10 blur-3xl" aria-hidden="true" />
      <div className={`container-page relative pt-12 pb-28 sm:pt-16 sm:pb-32 lg:pt-20 grid ${s.showCategoryMosaic !== false ? 'lg:grid-cols-[1.15fr_1fr]' : ''} gap-12 items-center`}>
        <div className="animate-fade-in">
          {s.badge && <p className="badge-brand mb-5"><Briefcase size={12} /> {s.badge}</p>}
          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold leading-[1.08] mb-5">
            {s.titleBefore}{s.titleBefore ? ' ' : ''}
            {s.titleHighlight && (
              <span className="bg-gradient-to-r from-brand via-brand-light to-secondary bg-clip-text text-transparent">{s.titleHighlight}</span>
            )}
            {s.titleAfter ? ` ${s.titleAfter}` : ''}
          </h1>
          {s.subtitle && <p className="text-text-secondary text-base sm:text-lg mb-7 max-w-xl">{s.subtitle}</p>}

          <form onSubmit={submit} className="card !p-2 flex items-center gap-2 max-w-xl mb-3 shadow-lg">
            <Search size={18} className="text-brand ml-2 shrink-0" />
            <input value={problem} onChange={(e) => setProblem(e.target.value)} placeholder={s.searchPlaceholder}
              className="flex-1 bg-transparent outline-none text-sm sm:text-base py-2 min-w-0" aria-label="Describe your problem" />
            <button type="submit" className="btn-primary !py-2.5 !px-4 text-sm shrink-0">{s.searchButton || 'Search'} <ArrowRight size={15} /></button>
          </form>
          {s.examplePrompts?.length > 0 && (
            <div className="flex flex-wrap gap-2 mb-8 max-w-xl">
              {s.examplePrompts.filter(Boolean).map((p) => (
                <button key={p} type="button" onClick={() => navigate(`/professionals?q=${encodeURIComponent(p)}`)}
                  className="text-xs px-3 py-1.5 rounded-full bg-surface-light text-text-secondary hover:text-brand transition-colors">{p}</button>
              ))}
            </div>
          )}
          {s.trustChips?.length > 0 && (
            <ul className="flex flex-wrap gap-x-6 gap-y-2">
              {s.trustChips.map(({ icon, text }, i) => {
                const Icon = siteIcon(icon)
                return <li key={i} className="flex items-center gap-2 text-sm text-text-secondary"><Icon size={16} className="text-brand" /> {text}</li>
              })}
            </ul>
          )}
        </div>

        {s.showCategoryMosaic !== false && categories.length > 0 && categories.length <= FEATURED_MAX && (
          <div className="hidden lg:flex flex-col gap-4">
            {categories.map((c, i) => (
              <div key={c.slug} className={i % 2 ? 'animate-float-delayed lg:ml-10' : 'animate-float'}>
                <FeaturedCategoryCard c={c} compact />
              </div>
            ))}
          </div>
        )}
        {s.showCategoryMosaic !== false && categories.length > FEATURED_MAX && (
          <div className="hidden lg:grid grid-cols-3 gap-3">
            {categories.slice(0, 9).map((c, i) => (
              <Link key={c.slug} to={`/professional/${c.slug}`}
                className={`card !p-4 flex flex-col items-center text-center gap-2 hover:border-brand/50 hover:-translate-y-1 transition-all ${i % 2 ? 'animate-float-delayed' : 'animate-float'}`}>
                <span className="text-3xl" aria-hidden="true">{c.icon}</span>
                <span className="text-xs font-semibold leading-tight">{c.name}</span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}

function QuickActions({ s, afterHero }) {
  const { video_call_enabled: videoOn } = useFeatures()
  const items = (s.items || []).filter((a) => videoOn || a.icon !== 'Video')
  if (!items.length) return null
  return (
    <section className={`container-page relative z-10 ${afterHero ? '-mt-16 sm:-mt-20' : 'py-8'}`}>
      <div className={`grid grid-cols-2 ${items.length >= 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-3'} gap-3`}>
        {items.map(({ label, hint, icon, link }, i) => {
          const Icon = siteIcon(icon)
          return (
            <SmartLink key={i} to={link || '/professionals'} className="card flex items-center gap-3 hover:border-brand/50 transition-colors shadow-lg">
              <span className="w-11 h-11 rounded-xl bg-brand/10 text-brand flex items-center justify-center shrink-0"><Icon size={20} /></span>
              <span>
                <span className="block font-semibold text-sm">{label}</span>
                <span className="block text-xs text-text-muted">{hint}</span>
              </span>
            </SmartLink>
          )
        })}
      </div>
    </section>
  )
}

function Categories({ s }) {
  const categories = useCategories()
  return (
    <Reveal as="section" className={homeWrap}>
      <Heading s={{ ...s, actionLink: s.actionLabel ? '/professionals' : undefined }} />
      {categories.length <= FEATURED_MAX ? (
        <div className={`grid grid-cols-1 ${categories.length > 1 ? 'md:grid-cols-2' : ''} gap-5 stagger-children`}>
          {categories.map((c) => <FeaturedCategoryCard key={c.slug} c={c} />)}
        </div>
      ) : (
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 stagger-children">
        {categories.map((c) => (
          <Link key={c.slug} to={`/professional/${c.slug}`} className="card flex flex-col gap-2 hover:border-brand/50 transition-colors">
            <span className="text-2xl" aria-hidden="true">{c.icon}</span>
            <span className="font-semibold text-sm">{c.name}</span>
            <span className="text-xs text-text-muted line-clamp-2">{(c.sub_specialities || []).slice(0, 3).join(' · ') || c.description}</span>
          </Link>
        ))}
      </div>
      )}
    </Reveal>
  )
}

// Signed-in users who chose services at sign-up: who from those is online now
function ForYou() {
  const { user } = useAuth()
  const categories = useCategories()
  const interestKey = (user?.interest_category_ids || []).join(',')
  const [forYou, setForYou] = useState(null)
  useEffect(() => {
    if (!interestKey) { setForYou(null); return }
    let cancelled = false
    fetchProfessionals({ limit: 8, onlineOnly: true, categoryIds: interestKey.split(',') })
      .then(({ list }) => { if (!cancelled) setForYou(list.map(normalizeProfessional)) })
      .catch(() => { if (!cancelled) setForYou([]) })
    return () => { cancelled = true }
  }, [interestKey])
  if (!interestKey || !forYou?.length) return null
  const names = categories.filter((c) => (user?.interest_category_ids || []).includes(c.id)).map((c) => c.name)
  return (
    <Reveal as="section" className="container-page pt-12 sm:pt-16">
      <SectionHeading eyebrow="Online for you" title="Available right now"
        subtitle={names.length ? `Online ${names.slice(0, 3).join(', ')}${names.length > 3 ? ' and more' : ''}. Change your services in My Account.` : undefined}
        actionLabel="Change services" actionTo="/account" />
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 stagger-children">
        {forYou.map((p) => <ProfessionalCard key={p.id} professional={p} />)}
      </div>
    </Reveal>
  )
}

function TopProfessionals({ s }) {
  const [pros, setPros] = useState(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    let cancelled = false
    fetchProfessionals({ limit: 8, sort: 'rating' })
      .then(({ list }) => { if (!cancelled) setPros(list.map(normalizeProfessional)) })
      .catch(() => { if (!cancelled) setError(true) })
    return () => { cancelled = true }
  }, [])
  return (
    <Reveal as="section" className={homeWrap}>
      <Heading s={{ ...s, actionLink: s.actionLabel ? '/professionals' : undefined }} />
      {pros === null && !error ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => <ProfessionalCardSkeleton key={i} />)}
        </div>
      ) : error || !pros?.length ? (
        <div className="card text-center py-12">
          <p className="text-text-secondary text-sm">Professionals will appear here once the service is reachable.</p>
          <Link to="/professionals" className="btn-outline mt-4 inline-flex">Browse professionals</Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 stagger-children">
          {pros.map((p) => <ProfessionalCard key={p.id} professional={p} />)}
        </div>
      )}
    </Reveal>
  )
}

function Blog({ s }) {
  const blog = useSiteContent('blog')
  const teasers = useMemo(
    () => (blog.articles || []).filter((a) => a.enabled !== false).slice(0, Math.max(1, Number(s.count) || 4)),
    [blog.articles, s.count],
  )
  if (!teasers.length) return null
  return (
    <Reveal as="section" className={homeWrap}>
      <Heading s={{ ...s, actionLink: s.actionLabel ? '/blog' : undefined }} />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 stagger-children">
        {teasers.map((post) => (
          <Link key={post.slug} to={`/blog/${post.slug}`} className="card text-left flex flex-col gap-2 hover:border-brand/50 transition-colors">
            <span className="badge-gold w-fit">{post.category}</span>
            <h3 className="font-semibold text-sm leading-snug line-clamp-2">{post.title}</h3>
            <p className="text-xs text-text-secondary leading-relaxed">{post.excerpt}</p>
          </Link>
        ))}
      </div>
    </Reveal>
  )
}

function Testimonials({ s, wrap }) {
  const items = (s.items || []).filter((t) => t?.text).map((t, i) => ({ id: i + 1, ...t, rating: Number(t.rating) || 5 }))
  if (!items.length) return null
  return (
    <Reveal as="section" className={wrap}>
      <Heading s={s} />
      <TestimonialSlider items={items} />
    </Reveal>
  )
}

function Banner({ s, wrap }) {
  return (
    <Reveal as="section" className={wrap}>
      <div className="card grid md:grid-cols-[1fr_auto] gap-6 items-center !p-8">
        <div>
          {s.eyebrow && <p className="text-brand text-xs font-semibold uppercase tracking-wide mb-1">{s.eyebrow}</p>}
          {s.title && <h2 className="text-xl sm:text-2xl font-bold mb-2">{s.title}</h2>}
          {s.text && <p className="text-sm text-text-secondary max-w-2xl whitespace-pre-line">{s.text}</p>}
        </div>
        {s.buttonLabel && (
          <SmartLink to={s.buttonLink || '/'} className="btn-primary shrink-0"><Clock size={16} /> {s.buttonLabel}</SmartLink>
        )}
      </div>
    </Reveal>
  )
}

function Cta({ s, wrap }) {
  return (
    <Reveal as="section" className={wrap}>
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-brand-dark via-brand to-brand-light px-6 py-12 sm:px-12 sm:py-14 text-center text-white shadow-xl">
        <Briefcase size={160} className="absolute -left-6 -top-8 text-white/10" aria-hidden="true" />
        <Sparkles size={120} className="absolute -right-4 -bottom-6 text-white/10" aria-hidden="true" />
        {s.title && <h2 className="relative text-2xl sm:text-4xl font-extrabold mb-3">{s.title}</h2>}
        {s.text && <p className="relative text-white/90 max-w-xl mx-auto mb-7 text-sm sm:text-base whitespace-pre-line">{s.text}</p>}
        <div className="relative flex flex-wrap justify-center gap-3">
          {s.primaryLabel && (
            <SmartLink to={s.primaryLink || '/professionals'} className="inline-flex items-center gap-2 bg-white text-brand-dark font-semibold py-3 px-6 rounded-xl hover:bg-white/90 transition-colors">
              <MessageCircle size={18} /> {s.primaryLabel}
            </SmartLink>
          )}
          {s.secondaryLabel && (
            <SmartLink to={s.secondaryLink || '/'} className="inline-flex items-center gap-2 border border-white/70 text-white font-semibold py-3 px-6 rounded-xl hover:bg-white/10 transition-colors">
              <Briefcase size={16} /> {s.secondaryLabel}
            </SmartLink>
          )}
        </div>
      </div>
    </Reveal>
  )
}

// ─── Generic sections (any page) ────────────────────────────────────────────

function PageHeading({ s, wrap, first }) {
  return (
    <section className={wrap}>
      <SectionHeading level={first ? 'h1' : 'h2'} eyebrow={s.eyebrow} title={s.title} subtitle={s.subtitle} />
    </section>
  )
}

function TextBlock({ s, wrap }) {
  if (!s.title && !s.text) return null
  return (
    <Reveal as="section" className={wrap}>
      <div className="card card-static max-w-3xl">
        {s.title && <h2 className="text-lg font-bold mb-2">{s.title}</h2>}
        {s.text && <p className="text-sm text-text-secondary leading-relaxed whitespace-pre-line">{s.text}</p>}
      </div>
    </Reveal>
  )
}

function Cards({ s, wrap }) {
  const { video_call_enabled: videoOn } = useFeatures()
  const items = (s.items || []).filter((c) => videoOn || c.icon !== 'Video')
  if (!items.length) return null
  const cols = items.length % 4 === 0 ? 'lg:grid-cols-4' : 'lg:grid-cols-3'
  return (
    <Reveal as="section" className={wrap}>
      <Heading s={s} />
      <div className={`grid grid-cols-1 sm:grid-cols-2 ${cols} gap-4 stagger-children`}>
        {items.map(({ icon, title, text }, i) => {
          const Icon = siteIcon(icon)
          return (
            <div key={i} className="card">
              <span className="w-10 h-10 rounded-xl bg-brand/10 text-brand flex items-center justify-center mb-3"><Icon size={20} /></span>
              {title && <h3 className="font-semibold mb-1">{title}</h3>}
              {text && <p className="text-sm text-text-secondary leading-relaxed">{text}</p>}
            </div>
          )
        })}
      </div>
    </Reveal>
  )
}

function Steps({ s, wrap }) {
  const items = s.items || []
  if (!items.length) return null
  return (
    <Reveal as="section" className={wrap}>
      <Heading s={s} />
      <ol className={`grid grid-cols-1 ${items.length === 4 ? 'md:grid-cols-4' : items.length === 2 ? 'md:grid-cols-2' : 'md:grid-cols-3'} gap-4 stagger-children`}>
        {items.map(({ icon, title, text }, i) => {
          const Icon = icon && SITE_ICONS[icon]
          return (
            <li key={i} className="card relative">
              <span className="absolute top-4 right-5 text-4xl font-extrabold text-brand/10">{i + 1}</span>
              {Icon
                ? <span className="w-11 h-11 rounded-xl bg-brand/10 text-brand flex items-center justify-center mb-3"><Icon size={20} /></span>
                : <span className="w-8 h-8 rounded-full bg-brand text-white text-sm font-bold flex items-center justify-center mb-3">{i + 1}</span>}
              {title && <h3 className="font-semibold mb-1">{title}</h3>}
              {text && <p className="text-sm text-text-secondary">{text}</p>}
            </li>
          )
        })}
      </ol>
    </Reveal>
  )
}

function Callout({ s, wrap }) {
  return (
    <Reveal as="section" className={wrap}>
      <div className="card card-static max-w-3xl">
        {s.title && <h2 className="text-lg font-bold mb-2">{s.title}</h2>}
        {s.text && <p className="text-sm text-text-secondary leading-relaxed mb-5 whitespace-pre-line">{s.text}</p>}
        {(s.primaryLabel || s.secondaryLabel) && (
          <div className="flex flex-wrap gap-3">
            {s.primaryLabel && <SmartLink to={s.primaryLink || '/'} className="btn-primary">{s.primaryLabel}</SmartLink>}
            {s.secondaryLabel && <SmartLink to={s.secondaryLink || '/'} className="btn-outline">{s.secondaryLabel}</SmartLink>}
          </div>
        )}
      </div>
    </Reveal>
  )
}

function List({ s, wrap }) {
  const items = (s.items || []).filter(Boolean)
  return (
    <Reveal as="section" className={wrap}>
      <div className="card card-static max-w-3xl">
        {s.title && <h2 className="font-semibold mb-3 flex items-center gap-2"><HelpCircle size={18} className="text-gold" /> {s.title}</h2>}
        {items.length > 0 && (
          <ul className="list-disc pl-5 space-y-2 text-sm text-text-secondary">
            {items.map((t, i) => <li key={i}>{t}</li>)}
          </ul>
        )}
        {s.footnote && <p className="text-xs text-text-muted mt-5 whitespace-pre-line">{s.footnote}</p>}
      </div>
    </Reveal>
  )
}

const digits = (v = '') => v.replace(/[^\d+]/g, '')

const METHOD_ICONS = { email: Mail, phone: Phone, whatsapp: MessageCircle, address: MapPin, link: ArrowRight }

function ContactMethods({ s, wrap }) {
  const items = (s.items || []).filter((m) => m && m.kind !== 'livechat' && m.value)
  if (!items.length) return null
  return (
    <section className={wrap}>
      <div className="grid md:grid-cols-2 gap-4 max-w-3xl">
        {items.map((m, i) => {
          const Icon = METHOD_ICONS[m.kind] || Sparkles
          const href = m.kind === 'email' ? `mailto:${m.value}`
            : m.kind === 'phone' ? `tel:${digits(m.value)}`
            : m.kind === 'whatsapp' ? `https://wa.me/${digits(m.value).replace('+', '')}`
            : m.kind === 'link' ? m.value : null
          return (
            <div key={i} className="card">
              <span className="w-10 h-10 rounded-xl bg-brand/10 text-brand flex items-center justify-center mb-3"><Icon size={20} /></span>
              {m.title && <h2 className="font-semibold mb-1">{m.title}</h2>}
              {m.text && <p className="text-sm text-text-secondary mb-4 whitespace-pre-line">{m.text}</p>}
              {m.kind === 'address' ? (
                <p className="text-sm text-text-primary whitespace-pre-line">{m.value}</p>
              ) : (
                <a href={href} className="btn-outline" {...(/^https?:/i.test(href || '') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
                  {m.buttonLabel || m.value}
                </a>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}

const PORTAL_URL = import.meta.env.VITE_PROFESSIONAL_PORTAL_URL || '/professional-portal/'

// Become a Professional: the banner with the portal and app links
function ProHero({ s, wrap }) {
  const { pro_app_android_url: androidUrl, pro_app_ios_url: iosUrl } = useFeatures()
  return (
    <section className={wrap}>
      <div className="card !p-8 sm:!p-12 relative overflow-hidden">
        <div className="absolute -top-24 -right-24 w-80 h-80 rounded-full bg-brand/15 blur-3xl" aria-hidden="true" />
        {s.badge && <p className="badge-brand mb-4 relative">{s.badge}</p>}
        {s.title && <h1 className="text-3xl sm:text-5xl font-extrabold leading-tight mb-4 max-w-3xl relative">{s.title}</h1>}
        {s.text && <p className="text-text-secondary max-w-2xl mb-8 relative whitespace-pre-line">{s.text}</p>}
        <div className="flex flex-wrap gap-3 relative">
          {s.joinLabel && <a href={`${PORTAL_URL}register`} className="btn-primary"><Globe size={16} /> {s.joinLabel}</a>}
          {s.signInLabel && <a href={`${PORTAL_URL}login`} className="btn-outline">{s.signInLabel} <ArrowRight size={15} /></a>}
        </div>
        {s.appsText && (
          <p className="text-xs text-text-muted mt-4 flex items-center gap-1.5 relative flex-wrap">
            <Smartphone size={13} /> {s.appsText}
            {androidUrl && <a href={androidUrl} target="_blank" rel="noreferrer" className="text-brand font-semibold hover:underline">Google Play</a>}
            {androidUrl && iosUrl && <span>·</span>}
            {iosUrl ? <a href={iosUrl} target="_blank" rel="noreferrer" className="text-brand font-semibold hover:underline">App Store</a> : <span>iOS coming soon</span>}
          </p>
        )}
      </div>
    </section>
  )
}

// Every category as a chip linking to its professionals
function CategoryChips({ s, wrap }) {
  const categories = useCategories()
  return (
    <Reveal as="section" className={wrap}>
      <Heading s={s} />
      <div className="flex flex-wrap gap-2">
        {categories.map((c) => (
          <Link key={c.slug} to={`/professional/${c.slug}`} className="px-3 py-2 rounded-xl bg-surface-light text-sm text-text-secondary hover:text-brand">
            {c.icon} {c.name}
          </Link>
        ))}
      </div>
    </Reveal>
  )
}

const RENDERERS = {
  proHero: ProHero, categoryChips: CategoryChips,
  hero: Hero, quickActions: QuickActions, categories: Categories, forYou: ForYou, topProfessionals: TopProfessionals, blog: Blog,
  testimonials: Testimonials, banner: Banner, cta: Cta,
  heading: PageHeading, text: TextBlock, cards: Cards, steps: Steps, callout: Callout, list: List, contactMethods: ContactMethods,
}

/** Renders one section on its own (admin previews). */
export function SingleSection({ section, variant = 'page' }) {
  const Render = RENDERERS[section?.type]
  if (!Render) return null
  const wrap = variant === 'home' ? homeWrap : ''
  const body = <Render s={section} wrap={wrap} first afterHero={false} />
  return variant === 'home' ? body : <div className="container-page py-6">{body}</div>
}

/**
 * variant 'home': full-width sections with their own padding.
 * variant 'page': sections stacked inside one page container (About, Contact).
 */
export default function SiteSections({ content, variant = 'page' }) {
  const sections = visibleSections(content)
  const wrap = variant === 'home' ? homeWrap : 'mb-10 sm:mb-12'
  const body = sections.map((s, i) => {
    const Render = RENDERERS[s.type]
    if (!Render) return null
    return <Render key={s.id || i} s={s} wrap={wrap} first={i === 0} afterHero={sections[i - 1]?.type === 'hero'} />
  })
  if (variant === 'home') return <div>{body}</div>
  return <div className="container-page py-8 sm:py-12">{body}</div>
}
