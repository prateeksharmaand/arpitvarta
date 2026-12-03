import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { LayoutDashboard, MessageSquare, Radio, Users, Wallet, User, ArrowUpFromLine, LogOut, Globe } from 'lucide-react'
import toast from 'react-hot-toast'
import { useAuth } from '../../context/AuthContext'
import { BrandLogo, ThemeToggle } from '../Brand'
import { SITE_HOME } from '../../lib/site'

export const NAV = [
  { to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard', short: 'Home' },
  { to: '/chat', icon: MessageSquare, label: 'Consultations', short: 'Chats' },
  { to: '/live', icon: Radio, label: 'Go Live', short: 'Live' },
  { to: '/community', icon: Users, label: 'Community', short: 'Community' },
  { to: '/wallet', icon: Wallet, label: 'Wallet', short: 'Wallet' },
]

const navLinkClass = ({ isActive }) =>
  `inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-colors ${
    isActive ? 'text-brand bg-brand/10' : 'text-text-secondary hover:text-text-primary hover:bg-surface-light'
  }`

function AccountMenu() {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const { user, professional, logout } = useAuth()
  const navigate = useNavigate()

  useEffect(() => {
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])

  function signOut() {
    logout()
    toast.success('Signed out')
    window.location.href = SITE_HOME
  }

  const item = 'w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-text-secondary hover:text-text-primary hover:bg-surface-light transition-colors'
  const go = (to) => { setOpen(false); navigate(to) }

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account menu for ${user?.name || 'you'}`}
        className="w-9 h-9 rounded-full bg-brand/10 flex items-center justify-center text-brand font-semibold text-sm shrink-0"
      >
        {user?.name?.[0]?.toUpperCase() || <User size={16} />}
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full mt-2 w-56 p-1.5 rounded-2xl border border-border bg-card shadow-xl z-50">
          <div className="px-3 py-2 border-b border-divider mb-1">
            <p className="text-sm font-medium truncate">{professional?.display_name || user?.name}</p>
            <p className="text-xs text-text-muted truncate">{user?.email}</p>
          </div>
          <button type="button" role="menuitem" onClick={() => go('/profile')} className={item}><User size={15} /> My Profile</button>
          <button type="button" role="menuitem" onClick={() => go('/withdrawal')} className={item}><ArrowUpFromLine size={15} /> Withdraw</button>
          <a role="menuitem" href={SITE_HOME} className={item}><Globe size={15} /> CounselA website</a>
          <button type="button" role="menuitem" onClick={signOut} className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-error hover:bg-error/10 transition-colors">
            <LogOut size={15} /> Log Out
          </button>
        </div>
      )}
    </div>
  )
}

/** The website's header, with the professional's own sections as its links. */
export default function SiteHeader({ nav = true }) {
  const { user } = useAuth()
  return (
    <header className="sticky top-0 z-40 bg-background/95 backdrop-blur border-b border-border">
      <div className="container-page flex items-center justify-between h-16 gap-4">
        <div className="flex items-center gap-3 shrink-0">
          <a href={SITE_HOME} aria-label="CounselA home"><BrandLogo className="h-10 w-auto" /></a>
          <span className="hidden sm:inline-flex badge-brand">Professional</span>
        </div>

        {nav && (
          <nav className="hidden lg:flex items-center gap-1" aria-label="Professional">
            {NAV.map(({ to, icon: Icon, label }) => (
              <NavLink key={to} to={to} className={navLinkClass}>
                <Icon size={16} /> {label}
              </NavLink>
            ))}
          </nav>
        )}

        <div className="flex items-center gap-2 shrink-0">
          <ThemeToggle />
          {user ? <AccountMenu /> : <Link to="/register" className="btn-primary !py-2 !px-4 text-sm">Join</Link>}
        </div>
      </div>
    </header>
  )
}
