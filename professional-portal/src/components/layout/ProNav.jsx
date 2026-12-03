import { NavLink } from 'react-router-dom'
import { LayoutDashboard, MessageSquare, Radio, Users, Wallet, User } from 'lucide-react'

export const NAV = [
  { to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard', short: 'Home' },
  { to: '/chat', icon: MessageSquare, label: 'Consultations', short: 'Chats' },
  { to: '/live', icon: Radio, label: 'Go Live', short: 'Live' },
  { to: '/community', icon: Users, label: 'Community', short: 'Community' },
  { to: '/wallet', icon: Wallet, label: 'Wallet', short: 'Wallet' },
  { to: '/profile', icon: User, label: 'My Profile', short: 'Profile', desktopOnly: true },
]

const tabClass = ({ isActive }) =>
  `inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-colors ${
    isActive ? 'text-brand bg-brand/10' : 'text-text-secondary hover:text-text-primary hover:bg-surface-light'
  }`

/** The professional's own sections, in a bar under the website header (desktop). */
export default function ProNav() {
  return (
    <div className="hidden lg:block border-b border-border bg-surface/60">
      <div className="container-page flex items-center gap-3 h-12">
        <span className="badge-brand shrink-0">Professional</span>
        <nav className="flex items-center gap-1 overflow-x-auto" aria-label="Professional">
          {NAV.map(({ to, icon: Icon, label }) => (
            <NavLink key={to} to={to} className={tabClass}>
              <Icon size={16} /> {label}
            </NavLink>
          ))}
        </nav>
      </div>
    </div>
  )
}
