import { useNavigate } from 'react-router-dom'
import { Star, Heart, Target, Eye, ChevronRight, ArrowLeft } from 'lucide-react'
import WebsiteHeader from '../components/layout/WebsiteHeader'
import WebsiteFooter from '../components/layout/WebsiteFooter'

const TEAM = [
  { name: 'Prateek Sharma', role: 'Founder & CEO', initials: 'PS' },
  { name: 'Verification Team', role: 'Trust & Quality', initials: 'VT' },
  { name: 'Tech Team', role: 'Engineering', initials: 'TT' },
]

const VALUES = [
  { icon: Heart, title: 'Empathy First', desc: 'We believe every person deserves compassionate, thoughtful guidance through life\'s challenges.' },
  { icon: Target, title: 'Accuracy Matters', desc: 'We hold our professionals to the highest standards of knowledge, skill, and ethical practice.' },
  { icon: Eye, title: 'Transparency', desc: 'Clear pricing, honest reviews, and no hidden fees — ever. What you see is what you get.' },
]

export default function AboutPage() {
  const navigate = useNavigate()

  return (
    <div className="min-h-screen bg-background text-text-primary">
      <WebsiteHeader />

      {/* Hero */}
      <section className="pt-16 pb-16 px-6 text-center relative overflow-hidden">
        <div className="absolute top-20 left-1/2 -translate-x-1/2 w-[500px] h-[300px] bg-brand/10 rounded-full blur-[100px] pointer-events-none" />
        <div className="max-w-3xl mx-auto relative">
          <h1 className="text-4xl md:text-5xl font-bold mb-6">
            Connecting People with{' '}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-brand via-brand-light to-secondary">
              Trusted Experts
            </span>
          </h1>
          <p className="text-text-secondary text-lg leading-relaxed">
            CounselA was born from a simple belief — that expert advice should be one tap away
            for everyone, and that skilled professionals deserve a modern platform to reach clients
            and build sustainable practices.
          </p>
        </div>
      </section>

      {/* Mission */}
      <section className="py-16 px-6 border-y border-border bg-surface">
        <div className="max-w-5xl mx-auto grid md:grid-cols-2 gap-12 items-center">
          <div>
            <h2 className="text-3xl font-bold mb-4">Our Mission</h2>
            <p className="text-text-secondary leading-relaxed mb-4">
              We're on a mission to make professional advice accessible and affordable. Whether you
              need a doctor's opinion, legal help, tax filing or career guidance — our platform
              connects you with verified, experienced professionals in minutes.
            </p>
            <p className="text-text-secondary leading-relaxed">
              For professionals, we provide the tools, technology, and audience to build a
              thriving practice without the overhead of running their own business.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-4">
            {[
              { label: 'Founded', value: '2024' },
              { label: 'Professionals', value: '500+' },
              { label: 'Users Helped', value: '10,000+' },
              { label: 'Cities', value: '100+' },
            ].map(s => (
              <div key={s.label} className="card text-center">
                <p className="text-2xl font-bold text-brand">{s.value}</p>
                <p className="text-text-secondary text-sm mt-1">{s.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Values */}
      <section className="py-16 px-6">
        <div className="max-w-5xl mx-auto">
          <h2 className="text-3xl font-bold text-center mb-12">Our Values</h2>
          <div className="grid md:grid-cols-3 gap-6">
            {VALUES.map(v => (
              <div key={v.title} className="card text-center">
                <div className="w-12 h-12 rounded-2xl bg-brand/20 flex items-center justify-center mx-auto mb-4">
                  <v.icon size={22} className="text-brand" />
                </div>
                <h3 className="font-semibold text-lg mb-2">{v.title}</h3>
                <p className="text-text-secondary text-sm leading-relaxed">{v.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Team */}
      <section className="py-16 px-6 border-t border-border bg-surface">
        <div className="max-w-5xl mx-auto">
          <h2 className="text-3xl font-bold text-center mb-12">The Team</h2>
          <div className="flex flex-wrap justify-center gap-6">
            {TEAM.map(t => (
              <div key={t.name} className="card text-center w-48">
                <div className="w-16 h-16 rounded-full bg-brand/20 flex items-center justify-center mx-auto mb-4 text-brand font-bold text-xl">
                  {t.initials}
                </div>
                <p className="font-semibold">{t.name}</p>
                <p className="text-text-muted text-sm mt-1">{t.role}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-16 px-6 text-center border-t border-border">
        <h2 className="text-2xl font-bold mb-4">Join Our Growing Community</h2>
        <p className="text-text-secondary mb-8">Be part of India's most trusted platform for expert consultations.</p>
      </section>

      <WebsiteFooter />
    </div>
  )
}
