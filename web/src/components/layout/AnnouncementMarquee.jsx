import { useFeatures } from '../../lib/features'
import { useSiteContent, visibleSections } from '../../lib/siteContent'
import { SmartLink } from '../site/Sections'

// The scrolling blue bar above the header. Messages, links and speed come from
// the admin panel (Website Content → Top bar); hiding the section hides the bar.
function Track({ items, hidden, videoOn }) {
  return (
    <ul className="flex shrink-0 items-center" aria-hidden={hidden || undefined}>
      {items.map((m, i) => {
        const text = !videoOn && m.textNoVideo ? m.textNoVideo : m.text
        const cls = 'px-6 text-xs sm:text-sm font-medium text-white whitespace-nowrap'
        return (
          <li key={i} className="flex items-center">
            {m.link
              ? <SmartLink to={m.link} className={`${cls} hover:underline`}>{text}</SmartLink>
              : <span className={cls}>{text}</span>}
            <span className="text-white/60 text-xs" aria-hidden="true">✦</span>
          </li>
        )
      })}
    </ul>
  )
}

// content: optional override (admin previews)
export default function AnnouncementMarquee({ content }) {
  const { video_call_enabled: videoOn } = useFeatures()
  const live = useSiteContent('topBar')
  const bar = visibleSections(content || live).find((s) => s.type === 'announcementBar')
  const items = (bar?.items || []).filter((m) => m?.text?.trim())
  if (!items.length) return null
  // speed = seconds for one full pass
  const seconds = Math.min(300, Math.max(5, Number(bar.speed) || 40))
  return (
    <div
      className="group overflow-hidden bg-gradient-to-r from-brand-dark via-brand to-brand-light py-2"
      role="region"
      aria-label="Highlights"
    >
      <div className="flex w-max animate-marquee group-hover:[animation-play-state:paused] motion-reduce:animate-none"
        style={{ animationDuration: `${seconds}s` }}>
        <Track items={items} videoOn={videoOn} />
        <Track items={items} hidden videoOn={videoOn} />
      </div>
    </div>
  )
}
