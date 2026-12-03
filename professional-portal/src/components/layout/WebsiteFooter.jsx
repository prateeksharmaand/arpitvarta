// The CounselA website's footer, shown on every page of the professional area.
import { Facebook, Instagram, Twitter, Youtube } from 'lucide-react'
import { BrandLogo } from '../Brand'

const columns = [
  {
    heading: 'Consult',
    links: [
      { label: 'All Professionals', href: '/professionals' },
      { label: 'Doctors', href: '/professional/doctor' },
      { label: 'Lawyers', href: '/professional/legal' },
      { label: 'Chartered Accountants', href: '/professional/finance' },
      { label: 'Therapists', href: '/professional/mental-health' },
      { label: 'Career Coaches', href: '/professional/career' },
    ],
  },
  {
    heading: 'Platform',
    links: [
      { label: 'Browse Professionals', href: '/professionals' },
      { label: 'My Account & Wallet', href: '/account' },
      { label: 'Become a Professional', href: '/become-a-professional' },
      { label: 'Blog', href: '/blog' },
    ],
  },
  {
    heading: 'Company',
    links: [
      { label: 'About Us', href: '/about' },
      { label: 'Contact Us', href: '/contact' },
      { label: 'Privacy Policy', href: '/privacy' },
      { label: 'Terms of Use', href: '/terms' },
    ],
  },
]

export default function WebsiteFooter() {
  return (
    <footer className="bg-surface border-t border-border">
      <div className="container-page py-8 grid grid-cols-2 lg:grid-cols-[1.3fr_1fr_1.5fr_1fr] gap-x-8 gap-y-6">
        <div className="col-span-2 lg:col-span-1">
          <a href="/" className="flex items-center gap-2 mb-2" aria-label="CounselA home">
            <BrandLogo className="h-10 w-auto" />
          </a>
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
          <div key={col.heading}>
            <h3 className="text-sm font-semibold text-text-primary mb-2">{col.heading}</h3>
            <ul className="flex flex-col gap-1.5">
              {col.links.map((link) => (
                <li key={link.href + link.label}>
                  <a href={link.href} className="text-sm text-text-secondary hover:text-brand transition-colors">{link.label}</a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="border-t border-border">
        <div className="container-page py-3 flex flex-col sm:flex-row items-center justify-between gap-2">
          <p className="text-xs text-text-muted text-center">&copy; {new Date().getFullYear()} CounselA. All rights reserved.</p>
          <div className="flex items-center gap-4 text-xs text-text-muted">
            <a href="/privacy" className="hover:text-brand transition-colors">Privacy Policy</a>
            <a href="/delete-account" className="hover:text-brand transition-colors">Delete Account</a>
            <a href="/terms" className="hover:text-brand transition-colors">Terms of Use</a>
          </div>
        </div>
      </div>
    </footer>
  )
}
