import { Link } from 'react-router-dom'
import { useTheme } from '../../context/ThemeContext'
import { useSiteContent, visibleSections } from '../../lib/siteContent'
import { siteIcon } from '../../lib/siteIcons'
import { SmartLink } from '../site/Sections'

// Content comes from the admin panel (Website Content → Footer): the brand
// block, any number of link columns and the bottom bar, in the order set there.
// content: optional override (admin previews)
export default function Footer({ content }) {
  const { isLight } = useTheme()
  const live = useSiteContent('footer')
  const sections = visibleSections(content || live)
  const brand = sections.find((s) => s.type === 'footerBrand')
  const columns = sections.filter((s) => s.type === 'linkColumn')
  const bottom = sections.find((s) => s.type === 'footerBottom')
  const socials = (brand?.socials || []).filter((x) => x?.url)

  return (
    <footer className="bg-surface border-t border-border">
      <div className="container-page py-8 grid grid-cols-2 lg:grid-cols-[1.3fr_repeat(var(--cols),minmax(0,1fr))] gap-x-8 gap-y-6"
        style={{ '--cols': Math.max(columns.length, 1) }}>
        <div className="col-span-2 lg:col-span-1">
          <Link to="/" className="flex items-center gap-2 mb-2">
            <img src={isLight ? '/brand/logo.png' : '/brand/logo-white.png'} alt="CounselA" width="520" height="154" className="h-10 w-auto" />
          </Link>
          {brand?.text && <p className="text-text-secondary text-sm leading-relaxed">{brand.text}</p>}
          {socials.length > 0 && (
            <div className="flex items-center gap-2 mt-3">
              {socials.map(({ icon, url }, i) => {
                const Icon = siteIcon(icon)
                return (
                  <a key={i} href={url} target="_blank" rel="noopener noreferrer" aria-label={icon}
                    className="w-8 h-8 rounded-lg bg-surface-light flex items-center justify-center text-text-secondary hover:text-brand transition-colors">
                    <Icon size={15} />
                  </a>
                )
              })}
            </div>
          )}
        </div>

        {columns.map((col) => (
          <div key={col.id}>
            {col.heading && <h3 className="text-sm font-semibold text-text-primary mb-2">{col.heading}</h3>}
            <ul className="flex flex-col gap-1.5">
              {(col.links || []).filter((l) => l?.label && l?.link).map((l, i) => (
                <li key={i}>
                  <SmartLink to={l.link} className="text-sm text-text-secondary hover:text-brand transition-colors">{l.label}</SmartLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      {bottom && (
        <div className="border-t border-border">
          <div className="container-page py-3 flex flex-col sm:flex-row items-center justify-between gap-2">
            <p className="text-xs text-text-muted text-center">&copy; {new Date().getFullYear()} {bottom.copyright}</p>
            <div className="flex items-center gap-4 text-xs text-text-muted">
              {(bottom.links || []).filter((l) => l?.label && l?.link).map((l, i) => (
                <SmartLink key={i} to={l.link} className="hover:text-brand transition-colors">{l.label}</SmartLink>
              ))}
            </div>
          </div>
        </div>
      )}
    </footer>
  )
}
