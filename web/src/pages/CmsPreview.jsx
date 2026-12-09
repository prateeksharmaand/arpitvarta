import { useEffect, useRef, useState } from 'react'
import { CalendarDays } from 'lucide-react'
import { SingleSection } from '../components/site/Sections'
import Footer from '../components/layout/Footer'
import AnnouncementMarquee from '../components/layout/AnnouncementMarquee'
import Badge from '../components/ui/Badge'

// Shown inside the admin panel (Website Content) to preview one section as the
// website renders it. The admin page sends the section by postMessage from the
// same origin; this page reports its height back so the frame fits it.
const FOOTER_TYPES = ['footerBrand', 'linkColumn', 'footerBottom']

function LegalSection({ s, index }) {
  return (
    <div className="container-page py-6">
      <article className="card card-static">
        <h2 className="text-lg font-semibold mb-3">{index}. {s.heading}</h2>
        {(s.body || []).filter(Boolean).map((p, i) => <p key={i} className="text-sm text-text-secondary leading-relaxed mb-3">{p}</p>)}
        {(s.list || []).filter(Boolean).length > 0 && (
          <ul className="list-disc pl-5 space-y-2 text-sm text-text-secondary leading-relaxed">
            {s.list.filter(Boolean).map((item, i) => <li key={i}>{item}</li>)}
          </ul>
        )}
        {s.after && <p className="text-sm text-text-secondary leading-relaxed mt-3">{s.after}</p>}
      </article>
    </div>
  )
}

function ArticlePreview({ a }) {
  return (
    <div className="container-page py-6">
      <article className="max-w-3xl">
        {a.image && <img src={a.image} alt="" className="w-full h-64 object-cover rounded-2xl border border-border mb-6" />}
        {a.category && <Badge tone="brand" className="w-fit mb-3">{a.category}</Badge>}
        <h1 className="text-2xl sm:text-3xl font-bold mb-2">{a.title}</h1>
        {a.publishedDate && <div className="flex items-center gap-1.5 text-sm text-text-muted mb-4"><CalendarDays size={15} /> {a.publishedDate}</div>}
        {a.excerpt && <p className="text-sm text-text-primary mb-4 italic">{a.excerpt}</p>}
        <div className="flex flex-col gap-4">
          {(a.body || []).filter(Boolean).map((p, i) => <p key={i} className="text-sm sm:text-base text-text-secondary leading-relaxed">{p}</p>)}
        </div>
      </article>
    </div>
  )
}

export default function CmsPreview() {
  const [msg, setMsg] = useState(null)
  const ref = useRef(null)

  useEffect(() => {
    const onMessage = (e) => {
      if (e.origin !== window.location.origin || e.data?.type !== 'cms-preview') return
      setMsg(e.data)
    }
    window.addEventListener('message', onMessage)
    window.parent?.postMessage({ type: 'cms-preview-ready', key: new URLSearchParams(window.location.search).get('key') }, window.location.origin)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  useEffect(() => {
    if (!ref.current) return
    const key = new URLSearchParams(window.location.search).get('key')
    const report = () => window.parent?.postMessage({ type: 'cms-preview-height', key, height: ref.current?.scrollHeight || 0 }, window.location.origin)
    const ro = new ResizeObserver(report)
    ro.observe(ref.current)
    report()
    return () => ro.disconnect()
  }, [msg])

  let body = null
  if (msg?.article) body = <ArticlePreview a={msg.article} />
  else if (msg?.section) {
    const s = msg.section
    if (s.type === 'announcementBar') body = <AnnouncementMarquee content={{ sections: [{ ...s, enabled: true }] }} />
    else if (FOOTER_TYPES.includes(s.type)) body = <Footer content={{ sections: [{ ...s, enabled: true }] }} />
    else if (s.type === 'legal') body = <LegalSection s={s} index={msg.index || 1} />
    else body = <SingleSection section={{ ...s, enabled: true }} variant={msg.page === 'home' ? 'home' : 'page'} />
  }

  return (
    <div ref={ref} className="cms-preview bg-background pointer-events-none select-none">
      {body}
    </div>
  )
}
