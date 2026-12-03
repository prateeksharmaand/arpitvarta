// The CounselA website's header, shown on every page of the professional area so
// the two read as one site. Its links are website pages (same domain), so they are
// plain <a> links; the account menu holds the professional's own pages.
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Menu, X, Search, ChevronDown, UserRound, LogOut, LayoutDashboard, ArrowUpFromLine } from 'lucide-react'
import toast from 'react-hot-toast'
import api from '../../services/api'
import { useAuth } from '../../context/AuthContext'
import { BrandLogo, ThemeToggle } from '../Brand'
import { SITE_HOME, SITE_LOGIN } from '../../lib/site'

const primaryLinks = [
  { label: 'Home', href: '/' },
  { label: 'Professionals', href: '/professionals' },
]
const trailingLinks = [{ label: 'Blog', href: '/blog' }]

const linkClass = 'px-3 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-colors text-text-secondary hover:text-text-primary hover:bg-surface-light'

let categoriesCache = null
function useCategories() {
  const [list, setList] = useState(categoriesCache || [])
  useEffect(() => {
    if (categoriesCache) return
    let live = true
    api.get('/categories')
      .then((r) => {
        const data = Array.isArray(r.data) ? r.data : Array.isArray(r.data?.data) ? r.data.data : []
        categoriesCache = data
        if (live) setList(data)
      })
      .catch(() => {})
    return () => { live = false }
  }, [])
  return list
}

function useOutsideClose(setOpen) {
  const ref = useRef(null)
  useEffect(() => {
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [setOpen])
  return ref
}

function CategoriesDropdown({ categories }) {
  const [open, setOpen] = useState(false)
  const ref = useOutsideClose(setOpen)
  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        className={`inline-flex items-center gap-1 ${linkClass} ${open ? '!text-brand !bg-brand/10' : ''}`}
      >
        Categories
        <ChevronDown size={14} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div role="menu" className="absolute left-0 top-full mt-2 w-[460px] p-3 rounded-2xl border border-border bg-card shadow-xl grid grid-cols-2 gap-1 z-50">
          {categories.map((c) => (
            <a
              key={c.slug}
              href={`/professional/${c.slug}`}
              role="menuitem"
              className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm text-text-secondary hover:text-text-primary hover:bg-surface-light transition-colors"
            >
              <span className="w-8 h-8 rounded-lg bg-brand/10 flex items-center justify-center shrink-0 text-base">{c.icon}</span>
              {c.name}
            </a>
          ))}
        </div>
      )}
    </div>
  )
}

function signOut(logout) {
  logout()
  toast.success('Signed out')
  window.location.href = SITE_HOME
}

function AccountMenu() {
  const [open, setOpen] = useState(false)
  const ref = useOutsideClose(setOpen)
  const { user, professional, logout } = useAuth()
  const navigate = useNavigate()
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
        className="flex items-center gap-2 pl-1 pr-3 py-1 rounded-full border border-border hover:bg-surface-light transition-colors"
      >
        <span className="w-8 h-8 rounded-full bg-brand/10 flex items-center justify-center text-brand font-semibold text-sm shrink-0">
          {user?.name?.[0]?.toUpperCase() || <UserRound size={16} />}
        </span>
        <span className="text-sm font-medium max-w-[120px] truncate">{(professional?.display_name || user?.name || 'Account').trim().split(/\s+/)[0]}</span>
        <ChevronDown size={14} className={`text-text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full mt-2 w-56 p-1.5 rounded-2xl border border-border bg-card shadow-xl z-50">
          <div className="px-3 py-2 border-b border-divider mb-1">
            <p className="text-sm font-medium truncate">{professional?.display_name || user?.name}</p>
            <p className="text-xs text-text-muted truncate">Professional account</p>
          </div>
          <button type="button" role="menuitem" onClick={() => go('/dashboard')} className={item}><LayoutDashboard size={15} /> Dashboard</button>
          <button type="button" role="menuitem" onClick={() => go('/profile')} className={item}><UserRound size={15} /> My Profile</button>
          <button type="button" role="menuitem" onClick={() => go('/withdrawal')} className={item}><ArrowUpFromLine size={15} /> Withdraw</button>
          <button type="button" role="menuitem" onClick={() => signOut(logout)} className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-error hover:bg-error/10 transition-colors">
            <LogOut size={15} /> Log Out
          </button>
        </div>
      )}
    </div>
  )
}

export default function WebsiteHeader() {
  const [open, setOpen] = useState(false)
  const categories = useCategories()
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const mobileLink = 'px-2 py-3 rounded-xl text-sm font-medium border-b border-divider text-text-secondary'

  return (
    <header className="sticky top-0 z-40 bg-background/95 backdrop-blur border-b border-border">
      <div className="container-page flex items-center justify-between h-16">
        <a href={SITE_HOME} className="flex items-center gap-2 shrink-0" aria-label="CounselA home">
          <BrandLogo className="h-10 w-auto" />
        </a>

        <nav className="hidden lg:flex items-center gap-1" aria-label="Primary">
          {primaryLinks.map((l) => <a key={l.href} href={l.href} className={linkClass}>{l.label}</a>)}
          <CategoriesDropdown categories={categories} />
          {trailingLinks.map((l) => <a key={l.href} href={l.href} className={linkClass}>{l.label}</a>)}
        </nav>

        <div className="hidden lg:flex items-center gap-3 shrink-0">
          <ThemeToggle />
          <a href="/professionals" className="btn-primary !w-auto !py-2 !px-4 text-sm inline-flex items-center gap-2">
            <Search size={15} /> Find the Right Expert
          </a>
          {user ? (
            <AccountMenu />
          ) : (
            <a href={SITE_LOGIN} className={linkClass}>Log In</a>
          )}
        </div>

        <div className="lg:hidden flex items-center gap-1">
          <ThemeToggle />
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
            {primaryLinks.map((l) => <a key={l.href} href={l.href} className={mobileLink}>{l.label}</a>)}
            <p className="px-2 pt-4 pb-1 text-xs font-semibold text-text-muted uppercase tracking-wide">Categories</p>
            {categories.map((c) => (
              <a key={c.slug} href={`/professional/${c.slug}`} className={`flex items-center gap-2.5 ${mobileLink}`}>
                <span className="w-5 text-center shrink-0">{c.icon}</span> {c.name}
              </a>
            ))}
            {trailingLinks.map((l) => <a key={l.href} href={l.href} className={`${mobileLink} last:border-b-0`}>{l.label}</a>)}

            <a href="/professionals" className="btn-primary mt-4 w-full text-sm text-center">Talk to a Professional</a>

            {user ? (
              <>
                <button type="button" onClick={() => { setOpen(false); navigate('/dashboard') }} className="btn-outline mt-3 w-full text-sm inline-flex items-center justify-center gap-2">
                  <LayoutDashboard size={16} /> My Dashboard
                </button>
                <button type="button" onClick={() => signOut(logout)} className="inline-flex items-center justify-center gap-2 mt-3 w-full text-sm text-error py-2">
                  <LogOut size={16} /> Log Out
                </button>
              </>
            ) : (
              <a href={SITE_LOGIN} className="btn-outline mt-3 w-full text-sm text-center">Log In</a>
            )}
          </nav>
        </div>
      )}
    </header>
  )
}
