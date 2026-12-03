import { Link } from 'react-router-dom'
import { Facebook, Instagram, Twitter, Youtube } from 'lucide-react'
import { useTheme } from '../../context/ThemeContext'

const columns = [
  {
    heading: 'Consult',
    links: [
      { label: 'All Professionals', to: '/professionals' },
      { label: 'Doctors', to: '/professional/doctor' },
      { label: 'Lawyers', to: '/professional/legal' },
      { label: 'Chartered Accountants', to: '/professional/finance' },
      { label: 'Therapists', to: '/professional/mental-health' },
      { label: 'Career Coaches', to: '/professional/career' },
    ],
  },
  {
    heading: 'Platform',
    links: [
      { label: 'Browse Professionals', to: '/professionals' },
      { label: 'My Account & Wallet', to: '/account' },
      { label: 'Become a Professional', to: '/become-a-professional' },
      { label: 'Blog', to: '/blog' },
    ],
  },
  {
    heading: 'Company',
    links: [
      { label: 'About Us', to: '/about' },
      { label: 'Contact Us', to: '/contact' },
      { label: 'Privacy Policy', to: '/privacy' },
      { label: 'Terms of Use', to: '/terms' },
    ],
  },
]

export default function Footer() {
  const { isLight } = useTheme()
  return (
    <footer className="bg-surface border-t border-border">
      <div className="container-page py-8 grid grid-cols-2 lg:grid-cols-[1.3fr_1fr_1.5fr_1fr] gap-x-8 gap-y-6">
        <div className="col-span-2 lg:col-span-1">
          <Link to="/" className="flex items-center gap-2 mb-2">
            <img src={isLight ? '/brand/logo.png' : '/brand/logo-white.png'} alt="CounselA" width="520" height="154" className="h-10 w-auto" />
          </Link>
          <p className="text-text-secondary text-sm leading-relaxed">
            Talk to verified doctors, lawyers, chartered accountants, therapists, coaches and
            other experts over chat, voice or video — pay only for the minutes you use.
          </p>
          <div className="flex items-center gap-2 mt-3">
            {[Facebook, Instagram, Twitter, Youtube].map((Icon, i) => (
              <button
                key={i}
                type="button"
                aria-label="Social link (demo)"
                className="w-8 h-8 rounded-lg bg-surface-light flex items-center justify-center text-text-secondary hover:text-brand transition-colors"
              >
                <Icon size={15} />
              </button>
            ))}
          </div>
        </div>

        {columns.map((col) => (
          <div key={col.heading} className={col.twoColumn ? 'col-span-2 order-last lg:col-span-1 lg:order-none' : undefined}>
            <h3 className="text-sm font-semibold text-text-primary mb-2">{col.heading}</h3>
            <ul className={col.twoColumn ? 'grid grid-cols-2 gap-x-6 gap-y-1.5' : 'flex flex-col gap-1.5'}>
              {col.links.map((link) => (
                <li key={link.to}>
                  <Link to={link.to} className="text-sm text-text-secondary hover:text-brand transition-colors">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="border-t border-border">
        <div className="container-page py-3 flex flex-col sm:flex-row items-center justify-between gap-2">
          <p className="text-xs text-text-muted text-center">
            &copy; {new Date().getFullYear()} CounselA. All rights reserved.
          </p>
          <div className="flex items-center gap-4 text-xs text-text-muted">
            <Link to="/privacy" className="hover:text-brand transition-colors">Privacy Policy</Link>
            <Link to="/delete-account" className="hover:text-brand transition-colors">Delete Account</Link>
            <Link to="/terms" className="hover:text-brand transition-colors">Terms of Use</Link>
          </div>
        </div>
      </div>
    </footer>
  )
}
