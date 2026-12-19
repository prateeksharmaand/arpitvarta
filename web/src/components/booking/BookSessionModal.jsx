import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { X, MessageCircle, Phone, Video, CalendarClock } from 'lucide-react'
import { api } from '../../lib/api'

// Advance session with a chosen professional, offered when they are offline.
// Web version of user_app/lib/screens/booking/book_session_screen.dart (with a professional set):
// fixed price from the admin's session prices, paid from the wallet, booked straight with them.

const TYPES = [['chat', 'Chat', MessageCircle], ['voice', 'Call', Phone], ['video', 'Video call', Video]]
const TOPICS = {
  health: 'Health', legal: 'Legal', finance: 'Finance', tax: 'Tax', career: 'Career',
  education: 'Education', family: 'Family', business: 'Business', other: 'Other',
}
const pad = (n) => String(n).padStart(2, '0')
const toLocalInput = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
const fmtWhen = (d) => d.toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

export default function BookSessionModal({ professional, initialType = 'chat', videoOn, onClose }) {
  const navigate = useNavigate()
  const [prices, setPrices] = useState(null)
  const [rules, setRules] = useState({})
  const [type, setType] = useState(initialType)
  const [duration, setDuration] = useState(null)
  const [when, setWhen] = useState('')
  const [topic, setTopic] = useState('other')
  const [notes, setNotes] = useState('')
  const [booking, setBooking] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    api.get('/api/scheduled-sessions/prices')
      .then((r) => { setPrices(r?.data || []); setRules(r?.rules || {}) })
      .catch(() => setPrices([]))
  }, [])

  const types = TYPES.filter(([t]) => videoOn || t !== 'video')
  const forType = useMemo(() => (prices || []).filter((p) => p.type === type), [prices, type])
  useEffect(() => {
    if (!forType.some((p) => p.duration_minutes === duration)) setDuration(forType[0]?.duration_minutes ?? null)
  }, [forType, duration])
  const price = forType.find((p) => p.duration_minutes === duration)?.price
  // Free with this professional (their free chat / free calls setting); the server checks again
  const free = type === 'chat' ? !!professional.freeChat : !!professional.freeCalls

  const lead = rules.min_lead_minutes ?? 60
  const minWhen = toLocalInput(new Date(Date.now() + (lead + 5) * 60000))
  const maxWhen = toLocalInput(new Date(Date.now() + (rules.max_ahead_days ?? 30) * 86400000))

  async function book(e) {
    e.preventDefault()
    setError('')
    if (!duration || price == null) return setError('Choose a duration')
    const at = when ? new Date(when) : null
    if (!at || Number.isNaN(at.getTime())) return setError('Choose the date and time')
    if (!window.confirm(`${TYPES.find(([t]) => t === type)[1]} · ${duration} min with ${professional.name}\n${fmtWhen(at)}\n\n${free
      ? 'This session is free — nothing is paid from your wallet.'
      : `₹${Math.round(price)} will be paid from your wallet. If the session does not happen, or you cancel in time, the full amount is refunded.`}`)) return
    setBooking(true)
    try {
      await api.post('/api/scheduled-sessions', {
        type, duration_minutes: duration, scheduled_at: at.toISOString(), topic,
        notes: notes.trim() || undefined, professional_id: professional.id,
      }, { auth: true })
      toast.success(`Booked with ${professional.name}! You will get a reminder before it starts.`)
      onClose()
      navigate('/account')
    } catch (err) {
      if (err?.status === 402) {
        setError(`${err.message} Add money to your wallet from your account, then book again.`)
      } else {
        setError(err?.message || 'Could not book. Please try again.')
      }
    } finally {
      setBooking(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <form onSubmit={book} onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-surface border border-border p-5 space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-bold text-text-primary flex items-center gap-2"><CalendarClock size={18} className="text-brand" /> Book with {professional.name}</h3>
            <p className="text-xs text-text-secondary mt-1">
              {professional.name} is offline right now. Pick a time that suits you and the session is booked with them. You will get a reminder before it starts.
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="text-text-muted"><X size={18} /></button>
        </div>

        {prices === null ? (
          <p className="text-sm text-text-muted">Loading…</p>
        ) : (
          <>
            <div>
              <p className="text-xs font-semibold text-text-secondary mb-1.5">Consultation type</p>
              <div className="flex gap-2">
                {types.map(([t, label, Icon]) => (
                  <button key={t} type="button" onClick={() => setType(t)}
                    className={`flex-1 rounded-xl border px-2 py-2 text-sm flex items-center justify-center gap-1.5 ${type === t ? 'border-brand bg-brand/10 text-brand font-semibold' : 'border-border text-text-secondary'}`}>
                    <Icon size={15} /> {label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold text-text-secondary mb-1.5">Duration</p>
              {forType.length === 0 ? (
                <p className="text-sm text-text-muted">Not available right now.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {forType.map((p) => (
                    <button key={p.id} type="button" onClick={() => setDuration(p.duration_minutes)}
                      className={`rounded-xl border px-3 py-2 text-sm text-center min-w-[88px] ${duration === p.duration_minutes ? 'border-brand bg-brand/10' : 'border-border'}`}>
                      <span className="block font-semibold text-text-primary">{p.duration_minutes} min</span>
                      <span className={`block text-xs ${free ? 'text-success font-semibold' : 'text-brand'}`}>{free ? 'Free' : `₹${Math.round(p.price)}`}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <label className="block text-xs font-semibold text-text-secondary">Date and time
              <input type="datetime-local" className="input-field mt-1" value={when} min={minWhen} max={maxWhen}
                onChange={(e) => { setWhen(e.target.value); setError('') }} />
              <span className="block font-normal text-text-muted mt-1">At least {lead >= 60 ? `${lead / 60} hour${lead > 60 ? 's' : ''}` : `${lead} minutes`} from now.</span>
            </label>

            <label className="block text-xs font-semibold text-text-secondary">Topic
              <select className="input-field mt-1" value={topic} onChange={(e) => setTopic(e.target.value)}>
                {Object.entries(TOPICS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>

            <label className="block text-xs font-semibold text-text-secondary">Notes for {professional.name} (optional)
              <textarea className="input-field mt-1" rows={3} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)}
                placeholder="What would you like to discuss?" />
            </label>

            {error && <p className="text-xs text-error">{error}</p>}
            <button type="submit" disabled={booking || price == null}
              className="w-full rounded-xl bg-brand text-white py-2.5 text-sm font-semibold disabled:opacity-40">
              {booking ? 'Booking…' : free ? 'Book free session' : price != null ? `Pay ₹${Math.round(price)} & book` : 'Book'}
            </button>
          </>
        )}
      </form>
    </div>
  )
}
