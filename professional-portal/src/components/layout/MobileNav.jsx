import { NavLink } from 'react-router-dom'
import { NAV } from './ProNav'

export default function MobileNav() {
  return (
    <nav className="lg:hidden fixed bottom-0 left-0 right-0 bg-background/95 backdrop-blur border-t border-border px-2 py-2 z-50" aria-label="Professional">
      <div className="flex items-center justify-around">
        {NAV.filter((n) => !n.desktopOnly).map(({ to, icon: Icon, short }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `flex flex-col items-center gap-1 px-3 py-1.5 rounded-xl transition-colors ${isActive ? 'text-brand' : 'text-text-muted'}`
            }
          >
            <Icon size={20} />
            <span className="text-xs font-medium">{short}</span>
          </NavLink>
        ))}
      </div>
    </nav>
  )
}
