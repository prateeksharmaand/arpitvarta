import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { Menu, X, Search, Sun, Moon, ChevronDown, UserRound, LogOut, Wallet, History, MessageCircle, LayoutDashboard, Radio } from 'lucide-react'
import { useCategories } from '../../hooks/useCategories'
import { useTheme } from '../../context/ThemeContext'
import { useAuth } from '../../context/AuthContext'
import { useOpenLogin } from '../../context/RequireAuthContext'
import LanguageSwitcher from './LanguageSwitcher'
import { useProSession, PRO_URL } from '../../lib/proSession'

const primaryLinks = [
  { label: 'Home', to: '/' },
  { label: 'Professionals', to: '/professionals' },
  { label: 'Nearby', to: '/nearby' },
]

const trailingLinks = [
  { label: 'Blog', to: '/blog' },
]

const navLinkClass = ({ isActive }) =>
  `px-3 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-colors ${
    isActive ? 'text-brand bg-brand/10' : 'text-text-secondary hover:text-text-primary hover:bg-surface-light'
  }`

function CategoriesDropdown() {
  const [open, setOpen] = useState(false)
  const containerRef = useRef(null)
  const location = useLocation()
  const categories = useCategories()
  const isToolsActive = location.pathname.startsWith('/professional/')

  useEffect(() => {
    function handleClickOutside(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    function handleEscape(e) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [])

  useEffect(() => {
    setOpen(false)
  }, [location.pathname])

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        className={`inline-flex items-center gap-1 px-3 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-colors ${
          isToolsActive || open
            ? 'text-brand bg-brand/10'
            : 'text-text-secondary hover:text-text-primary hover:bg-surface-light'
        }`}
      >
        Categories
        <ChevronDown size={14} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute left-0 top-full mt-2 w-[460px] p-3 rounded-2xl border border-border bg-card shadow-xl grid grid-cols-2 gap-1 animate-fade-in"
        >
          {categories.map((c) => (
            <Link
              key={c.slug}
              to={`/professional/${c.slug}`}
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm text-text-secondary hover:text-text-primary hover:bg-surface-light transition-colors"
            >
              <span className="w-8 h-8 rounded-lg bg-brand/10 flex items-center justify-center shrink-0 text-base">
                {c.icon}
              </span>
              {c.name}
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}

const USER_LINKS = [
  { label: 'My Profile', to: '/account?tab=profile', icon: UserRound },
  { label: 'Wallet', to: '/account?tab=wallet', icon: Wallet },
  { label: 'Consultations', to: '/account?tab=consultations', icon: History },
  { label: 'Chat History', to: '/account?tab=chats', icon: MessageCircle },
]

const PRO_LINKS = [
  { label: 'Dashboard', href: `${PRO_URL}/dashboard`, icon: LayoutDashboard },
  { label: 'Consultations', href: `${PRO_URL}/chat`, icon: MessageCircle },
  { label: 'Go Live', href: `${PRO_URL}/live`, icon: Radio },
  { label: 'Wallet', href: `${PRO_URL}/wallet`, icon: Wallet },
  { label: 'My Profile', href: `${PRO_URL}/profile`, icon: UserRound },
]

const menuItem = 'flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-text-secondary hover:text-text-primary hover:bg-surface-light transition-colors'

// "Dr. Kavita Rao" → "Dr. Kavita": a title alone ("Dr.") says nothing
const TITLES = /^(dr|mr|mrs|ms|miss|prof|adv|ca|er|ar)\.?$/i
const firstName = (name) => {
  const words = (name || '').trim().split(/\s+/).filter(Boolean)
  if (!words.length) return 'Account'
  return TITLES.test(words[0]) && words[1] ? `${words[0]} ${words[1]}` : words[0]
}

/** Name button + menu for whoever is signed in: a client (website) or a professional. */
function AccountMenu({ name, role, onLogout }) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef(null)
  const location = useLocation()

  useEffect(() => {
    function handleClickOutside(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])
  useEffect(() => setOpen(false), [location.pathname, location.search])

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account menu for ${name}`}
        className="flex items-center gap-2 pl-1 pr-3 py-1 rounded-full border border-border hover:bg-surface-light transition-colors"
      >
        <span className="w-8 h-8 rounded-full bg-brand/10 flex items-center justify-center text-brand font-semibold text-sm shrink-0">
          {name?.[0]?.toUpperCase() || <UserRound size={16} />}
        </span>
        <span className="text-sm font-medium max-w-[120px] truncate">{firstName(name)}</span>
        <ChevronDown size={14} className={`text-text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div role="menu" className="absolute right-0 top-full mt-2 w-56 p-1.5 rounded-2xl border border-border bg-card shadow-xl animate-fade-in z-50">
          <div className="px-3 py-2 border-b border-divider mb-1">
            <p className="text-sm font-medium truncate">{name}</p>
            <p className="text-xs text-text-muted">{role === 'professional' ? 'Professional account' : 'My account'}</p>
          </div>
          {role === 'professional'
            ? PRO_LINKS.map(({ label, href, icon: Icon }) => (
                <a key={label} href={href} role="menuitem" className={menuItem}><Icon size={15} /> {label}</a>
              ))
            : USER_LINKS.map(({ label, to, icon: Icon }) => (
                <Link key={label} to={to} role="menuitem" className={menuItem}><Icon size={15} /> {label}</Link>
              ))}
          <button
            type="button"
            role="menuitem"
            onClick={() => { setOpen(false); onLogout() }}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-error hover:bg-error/10 transition-colors"
          >
            <LogOut size={15} /> Log Out
          </button>
        </div>
      )}
    </div>
  )
}

export default function Header() {
  const [open, setOpen] = useState(false)
  const categories = useCategories()
  const { isLight, toggleTheme } = useTheme()
  const { isAuthenticated, user, logout } = useAuth()
  const { pro, signOut: proSignOut } = useProSession()
  const openLogin = useOpenLogin()
  const navigate = useNavigate()
  // A client signed in on the website, or else a professional signed in to their area
  const account = isAuthenticated && user
    ? { name: user.name, role: 'user', logout: () => { logout(); navigate('/') } }
    : pro
      ? { name: pro.name, role: 'professional', logout: () => { proSignOut(); navigate('/') } }
      : null

  return (
    <header className="sticky top-0 z-40 bg-background/95 backdrop-blur border-b border-border">
      <div className="container-page flex items-center justify-between h-16">
        <Link to="/" className="flex items-center gap-2 shrink-0" aria-label="CounselA home">
          <img src={isLight ? '/brand/logo.png' : '/brand/logo-white.png'} alt="CounselA" width="520" height="154" className="h-10 w-auto" />
        </Link>

        <nav className="hidden lg:flex items-center gap-1" aria-label="Primary">
          {primaryLinks.map((link) => (
            <NavLink key={link.to} to={link.to} className={navLinkClass}>
              {link.label}
            </NavLink>
          ))}
          <CategoriesDropdown />
          {trailingLinks.map((link) => (
            <NavLink key={link.to} to={link.to} className={navLinkClass}>
              {link.label}
            </NavLink>
          ))}
        </nav>

        <div className="hidden lg:flex items-center gap-3 shrink-0">
          <LanguageSwitcher />
          <button
            type="button"
            onClick={toggleTheme}
            className="p-2 rounded-xl hover:bg-surface-light text-text-secondary hover:text-text-primary transition-colors"
            aria-label={isLight ? 'Switch to dark theme' : 'Switch to day theme'}
          >
            {isLight ? <Moon size={20} /> : <Sun size={20} />}
          </button>
          <Link to="/professionals" className="btn-primary !py-2 !px-4 text-sm">
            <Search size={15} /> Find the Right Expert
          </Link>
          {account ? (
            <AccountMenu name={account.name} role={account.role} onLogout={account.logout} />
          ) : (
            <button
              type="button"
              onClick={() => openLogin()}
              className="px-3 py-2 rounded-xl text-sm font-medium text-text-secondary hover:text-text-primary hover:bg-surface-light transition-colors"
            >
              Log In
            </button>
          )}
        </div>

        <div className="lg:hidden flex items-center gap-1">
          <button
            type="button"
            onClick={toggleTheme}
            className="p-2 rounded-xl hover:bg-surface-light text-text-secondary"
            aria-label={isLight ? 'Switch to dark theme' : 'Switch to day theme'}
          >
            {isLight ? <Moon size={20} /> : <Sun size={20} />}
          </button>
          <button
            type="button"
            className="p-2 rounded-xl hover:bg-surface-light"
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </div>

      {open && (
        <div className="lg:hidden border-t border-border bg-background max-h-[calc(100vh-4rem)] overflow-y-auto">
          <nav className="container-page flex flex-col py-3" aria-label="Mobile">
            {primaryLinks.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                onClick={() => setOpen(false)}
                className={({ isActive }) =>
                  `px-2 py-3 rounded-xl text-sm font-medium border-b border-divider ${
                    isActive ? 'text-brand' : 'text-text-secondary'
                  }`
                }
              >
                {link.label}
              </NavLink>
            ))}

            <p className="px-2 pt-4 pb-1 text-xs font-semibold text-text-muted uppercase tracking-wide">
              Categories
            </p>
            {categories.map((c) => (
              <NavLink
                key={c.slug}
                to={`/professional/${c.slug}`}
                onClick={() => setOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 px-2 py-3 rounded-xl text-sm font-medium border-b border-divider ${
                    isActive ? 'text-brand' : 'text-text-secondary'
                  }`
                }
              >
                <span className="w-5 text-center shrink-0">{c.icon}</span> {c.name}
              </NavLink>
            ))}

            {trailingLinks.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                onClick={() => setOpen(false)}
                className={({ isActive }) =>
                  `px-2 py-3 rounded-xl text-sm font-medium border-b border-divider last:border-b-0 ${
                    isActive ? 'text-brand' : 'text-text-secondary'
                  }`
                }
              >
                {link.label}
              </NavLink>
            ))}

            <div className="mt-3 border-t border-divider pt-2">
              <LanguageSwitcher inline />
            </div>

            <Link
              to="/professionals"
              onClick={() => setOpen(false)}
              className="btn-primary mt-4 w-full text-sm"
            >
              Talk to a Professional
            </Link>

            {account ? (
              <>
                <p className="mt-4 px-2 text-xs font-semibold text-text-muted uppercase tracking-wide">
                  {account.name} · {account.role === 'professional' ? 'Professional' : 'My account'}
                </p>
                {account.role === 'professional'
                  ? PRO_LINKS.map(({ label, href, icon: Icon }) => (
                      <a key={label} href={href} className="flex items-center gap-2.5 px-2 py-3 rounded-xl text-sm font-medium border-b border-divider text-text-secondary">
                        <Icon size={16} /> {label}
                      </a>
                    ))
                  : USER_LINKS.map(({ label, to, icon: Icon }) => (
                      <Link key={label} to={to} onClick={() => setOpen(false)} className="flex items-center gap-2.5 px-2 py-3 rounded-xl text-sm font-medium border-b border-divider text-text-secondary">
                        <Icon size={16} /> {label}
                      </Link>
                    ))}
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false)
                    account.logout()
                  }}
                  className="inline-flex items-center justify-center gap-2 mt-3 w-full text-sm text-error py-2"
                >
                  <LogOut size={16} /> Log Out
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setOpen(false)
                  openLogin()
                }}
                className="btn-outline mt-3 w-full text-sm"
              >
                Log In
              </button>
            )}
          </nav>
        </div>
      )}
    </header>
  )
}
