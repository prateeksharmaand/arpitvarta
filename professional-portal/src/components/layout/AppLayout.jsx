// Laid out like the website's My Account page: the website header and footer,
// a heading, a menu of sections on the left and the section on the right.
import { NavLink, Outlet } from 'react-router-dom'
import toast from 'react-hot-toast'
import { LayoutDashboard, MessageSquare, CalendarClock, Radio, Users, Wallet, ArrowUpFromLine, UserRound, LogOut } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { SITE_HOME } from '../../lib/site'
import WebsiteHeader from './WebsiteHeader'
import WebsiteFooter from './WebsiteFooter'

export const NAV = [
  { to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
  { to: '/chat', icon: MessageSquare, label: 'Consultations' },
  { to: '/sessions', icon: CalendarClock, label: 'Advance Sessions' },
  { to: '/live', icon: Radio, label: 'Go Live' },
  { to: '/community', icon: Users, label: 'Community' },
  { to: '/wallet', icon: Wallet, label: 'Wallet' },
  { to: '/withdrawal', icon: ArrowUpFromLine, label: 'Withdraw' },
  { to: '/profile', icon: UserRound, label: 'My Profile' },
]

const pill = ({ isActive }) =>
  `inline-flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium whitespace-nowrap transition-colors ${
    isActive ? 'bg-brand text-white' : 'text-text-secondary hover:bg-surface-light hover:text-text-primary'
  }`

export default function AppLayout() {
  const { user, professional, logout } = useAuth()

  function handleLogout() {
    logout()
    toast.success('Signed out')
    window.location.href = SITE_HOME
  }

  return (
    <div className="min-h-screen flex flex-col">
      <WebsiteHeader />
      <main className="flex-1">
        <div className="container-page py-6">
          <div className="mb-5 flex items-baseline gap-3 flex-wrap">
            <h1 className="text-lg sm:text-xl font-bold text-text-primary">
              {professional?.display_name || user?.name || 'My Workspace'}
            </h1>
            <span className="text-brand text-xs font-semibold uppercase tracking-wide">Professional Account</span>
          </div>

          <div className="flex flex-col lg:flex-row gap-6">
            <aside className="lg:w-56 shrink-0">
              <nav className="flex lg:flex-col gap-1 overflow-x-auto lg:overflow-visible lg:sticky lg:top-24" aria-label="Professional">
                {NAV.map(({ to, icon: Icon, label }) => (
                  <NavLink key={to} to={to} className={pill}>
                    <Icon size={16} /> {label}
                  </NavLink>
                ))}
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium text-error hover:bg-error/10 transition-colors whitespace-nowrap"
                >
                  <LogOut size={16} /> Log Out
                </button>
              </nav>
            </aside>

            <div className="flex-1 min-w-0">
              <Outlet />
            </div>
          </div>
        </div>
      </main>
      <WebsiteFooter />
    </div>
  )
}
