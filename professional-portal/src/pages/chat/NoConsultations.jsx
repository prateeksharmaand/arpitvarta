// Shown on Consultations before a professional's first consultation: their
// online status, what to finish so clients can find and book them, and how a
// consultation reaches them.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import toast from 'react-hot-toast'
import {
  MessageSquare, Phone, Video, CheckCircle2, Circle, ArrowRight, Radio, ExternalLink,
  Search, BellRing, Wallet, ShieldCheck, Zap, Clock,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { professionalAPI } from '../../services/api'
import { useFeatures } from '../../lib/features'

const rupees = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`

function AvailabilityCard() {
  const { professional, setProfessional } = useAuth()
  const [busy, setBusy] = useState(false)
  const online = !!professional?.is_available

  async function toggle() {
    setBusy(true)
    try {
      await professionalAPI.updateAvailability(!online)
      setProfessional((p) => ({ ...p, is_available: !online }))
      toast.success(!online ? 'You are online — clients can reach you now' : 'You are offline')
    } catch {
      toast.error('Could not change your status. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={`card flex flex-col sm:flex-row sm:items-center gap-4 ${online ? 'border-success/40' : ''}`}>
      <div className="flex items-center gap-3 flex-1 min-w-0">
        <span className="relative flex w-3 h-3 shrink-0">
          {online && <span className="absolute inline-flex h-full w-full rounded-full bg-success opacity-60 animate-ping" />}
          <span className={`relative inline-flex w-3 h-3 rounded-full ${online ? 'bg-success' : 'bg-text-muted'}`} />
        </span>
        <div className="min-w-0">
          <p className="font-semibold">{online ? 'You’re online' : 'You’re offline'}</p>
          <p className="text-sm text-text-secondary">
            {online
              ? 'Clients can start a chat or call with you. New requests pop up on this page.'
              : 'Clients can’t start a consultation with you until you go online.'}
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={toggle}
        disabled={busy || !professional}
        className={online ? 'btn-outline !w-auto px-5 py-2.5 text-sm' : 'btn-primary !w-auto px-5 py-2.5 text-sm'}
      >
        {busy ? 'Please wait…' : online ? 'Go offline' : 'Go online'}
      </button>
    </div>
  )
}

function ReadinessCard() {
  const { user, professional } = useAuth()
  const p = professional || {}
  const items = [
    { done: !!user?.avatar_url, label: 'Add a profile photo', hint: 'Profiles with a photo get far more requests.', to: '/profile' },
    { done: !!(p.bio && p.bio.trim().length >= 40), label: 'Write a short bio', hint: 'Say who you help and how.', to: '/profile' },
    { done: Number(p.per_minute_rate_chat) > 0 || Number(p.per_minute_rate_call) > 0, label: 'Set your per-minute rates', hint: 'Clients see these before they start.', to: '/profile' },
    { done: (p.languages || []).length > 0 && (p.specializations || []).length > 0, label: 'Add languages and specialisations', hint: 'They help clients find you in search.', to: '/profile' },
    { done: !!p.is_available, label: 'Go online', hint: 'Only online professionals can be booked.', to: null },
  ]
  const done = items.filter((i) => i.done).length
  const pct = Math.round((done / items.length) * 100)

  return (
    <div className="card">
      <div className="flex items-center justify-between mb-1">
        <h3 className="font-semibold">Get ready for your first client</h3>
        <span className="text-sm font-semibold text-brand">{done}/{items.length}</span>
      </div>
      <div className="h-2 rounded-full bg-surface-light overflow-hidden mb-4">
        <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${pct}%` }} />
      </div>
      <ul className="flex flex-col gap-1">
        {items.map((i) => {
          const body = (
            <>
              {i.done
                ? <CheckCircle2 size={18} className="text-success shrink-0 mt-0.5" />
                : <Circle size={18} className="text-text-muted shrink-0 mt-0.5" />}
              <span className="flex-1 min-w-0">
                <span className={`block text-sm font-medium ${i.done ? 'text-text-muted line-through' : ''}`}>{i.label}</span>
                {!i.done && <span className="block text-xs text-text-muted">{i.hint}</span>}
              </span>
              {!i.done && i.to && <ArrowRight size={16} className="text-text-muted shrink-0 mt-0.5" />}
            </>
          )
          return (
            <li key={i.label}>
              {!i.done && i.to ? (
                <Link to={i.to} className="flex items-start gap-3 p-2 -mx-2 rounded-xl hover:bg-surface-light transition-colors">{body}</Link>
              ) : (
                <div className="flex items-start gap-3 p-2 -mx-2">{body}</div>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function RatesCard() {
  const { professional } = useAuth()
  const { video_call_enabled: videoOn } = useFeatures()
  const p = professional || {}
  const rates = [
    { icon: MessageSquare, label: 'Chat', value: p.per_minute_rate_chat, free: p.free_chat },
    { icon: Phone, label: 'Voice call', value: p.per_minute_rate_call, free: p.free_calls },
    ...(videoOn ? [{ icon: Video, label: 'Video call', value: p.per_minute_rate_video, free: p.free_calls }] : []),
  ]
  return (
    <div className="card">
      <div className="flex items-center justify-between mb-3">
        <h3 className="font-semibold">Your rates</h3>
        <Link to="/profile" className="text-sm text-brand font-medium hover:underline">Edit</Link>
      </div>
      <div className="flex flex-col gap-2">
        {rates.map(({ icon: Icon, label, value, free }) => (
          <div key={label} className="flex items-center justify-between rounded-xl bg-surface-light px-3 py-2.5">
            <span className="flex items-center gap-2 text-sm text-text-secondary"><Icon size={16} className="text-brand" /> {label}</span>
            <span className={`text-sm font-semibold ${free ? 'text-success' : ''}`}>{free ? 'Free' : Number(value) > 0 ? `${rupees(value)}/min` : 'Not set'}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

const STEPS = [
  { icon: Search, title: 'A client finds you', text: 'They see your profile on the CounselA website and app, and start a chat or call.' },
  { icon: BellRing, title: 'You get a request', text: 'It appears at the top of this page with a sound. Accept it to begin, or decline.' },
  { icon: Clock, title: 'Billed per minute', text: 'The client pays your rate for every minute. The timer shows here while you talk.' },
  { icon: Wallet, title: 'Earnings in your wallet', text: 'Your share lands in your wallet when the consultation ends, ready to withdraw.' },
]

const TIPS = [
  { icon: Zap, text: 'Reply within the first minute. Quick replies earn better ratings and repeat clients.' },
  { icon: Radio, text: 'Go live to meet new clients. Viewers often book a one-to-one consultation afterwards.' },
  { icon: ShieldCheck, text: 'Keep conversations on CounselA. Phone numbers and emails in chat are blocked automatically.' },
]

export default function NoConsultations() {
  const { professional } = useAuth()

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Consultations</h2>
          <p className="text-text-secondary text-sm mt-1">Your chats and calls with clients will appear here.</p>
        </div>
        <div className="flex gap-2">
          {professional?.id && (
            <a href={`/professional/profile/${professional.id}`} target="_blank" rel="noreferrer"
              className="btn-outline !w-auto px-4 py-2 text-sm inline-flex items-center gap-2">
              <ExternalLink size={15} /> View my public profile
            </a>
          )}
          <Link to="/live" className="btn-primary !w-auto px-4 py-2 text-sm inline-flex items-center gap-2">
            <Radio size={15} /> Go Live
          </Link>
        </div>
      </div>

      <AvailabilityCard />

      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 flex flex-col gap-6">
          <div className="card text-center py-10">
            <div className="w-16 h-16 rounded-2xl bg-brand/10 flex items-center justify-center mx-auto mb-4">
              <MessageSquare size={30} className="text-brand" />
            </div>
            <h2 className="text-lg font-semibold">No consultations yet</h2>
            <p className="text-text-secondary text-sm mt-1 max-w-md mx-auto">
              When a client starts a chat or call with you, it shows up here with its messages,
              voice notes and timer. Finish the checklist and go online to get your first one.
            </p>
          </div>

          <div className="card">
            <h3 className="font-semibold mb-4">How a consultation reaches you</h3>
            <ol className="grid sm:grid-cols-2 gap-4">
              {STEPS.map(({ icon: Icon, title, text }, i) => (
                <li key={title} className="flex gap-3">
                  <div className="relative shrink-0">
                    <div className="w-10 h-10 rounded-xl bg-brand/10 flex items-center justify-center">
                      <Icon size={18} className="text-brand" />
                    </div>
                    <span className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-brand text-white text-[11px] font-bold flex items-center justify-center">{i + 1}</span>
                  </div>
                  <div>
                    <p className="text-sm font-semibold">{title}</p>
                    <p className="text-sm text-text-secondary">{text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>

        <div className="flex flex-col gap-6">
          <ReadinessCard />
          <RatesCard />
          <div className="card">
            <h3 className="font-semibold mb-3">Tips for more consultations</h3>
            <ul className="flex flex-col gap-3">
              {TIPS.map(({ icon: Icon, text }) => (
                <li key={text} className="flex gap-3 text-sm text-text-secondary">
                  <Icon size={16} className="text-brand shrink-0 mt-0.5" /> {text}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  )
}
