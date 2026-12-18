import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { MessageSquare, Phone, Video, RefreshCw, CalendarClock } from 'lucide-react'
import api from '../../services/api'

// Advance bookings made by clients — the web version of the app's Advance sessions
// screen (professional_app/lib/screens/professional/scheduled_sessions_screen.dart).
// Open: nobody has taken it yet, the first professional to apply gets it.
// Upcoming: sessions you will take, including ones a client booked with you directly.

const STATUS = {
  open: 'Waiting for a professional', assigned: 'Confirmed by you', in_progress: 'In progress',
  completed: 'Completed', cancelled: 'Cancelled', expired: 'Expired', missed: 'Missed', paused: 'Paused',
}
const TOPICS = {
  health: 'Health', legal: 'Legal', finance: 'Finance', tax: 'Tax', career: 'Career',
  education: 'Education', family: 'Family', business: 'Business', other: 'General',
}
const TYPE = { chat: ['Chat', MessageSquare], voice: ['Call', Phone], video: ['Video call', Video] }
const WITHDRAW_MIN_HOURS = 2 // keep in step with SCHEDULED_PRO_WITHDRAW_HOURS on the server

const when = (iso) => new Date(iso).toLocaleString('en-IN', {
  weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
})
const rupees = (n) => `₹${Math.round(Number(n || 0)).toLocaleString('en-IN')}`
const errMsg = (e) => e?.response?.data?.message || 'Something went wrong. Please try again.'

function Chip({ children, accent }) {
  return (
    <span className={`text-[11px] px-2 py-1 rounded-full border ${accent ? 'bg-brand/15 text-brand border-brand/30 font-semibold' : 'border-border text-text-secondary'}`}>
      {children}
    </span>
  )
}

function SessionCard({ s, kind, busy, onApply, onWithdraw }) {
  const [label, Icon] = TYPE[s.type] || TYPE.chat
  const minutesLeft = (new Date(s.scheduled_at).getTime() - Date.now()) / 60000
  return (
    <div className={`card space-y-3 ${kind === 'open' ? 'border-brand/50' : ''}`}>
      <div className="flex items-start gap-3">
        <span className="w-10 h-10 rounded-full bg-brand/15 text-brand flex items-center justify-center shrink-0"><Icon size={18} /></span>
        <div className="flex-1 min-w-0">
          <p className="font-bold text-text-primary">{label} · {s.duration_minutes} min</p>
          <p className="text-xs font-semibold text-brand">{when(s.scheduled_at)}</p>
        </div>
        <div className="text-right">
          <p className="font-bold text-success">{rupees(kind === 'past' && s.status === 'completed' ? s.professional_earning ?? s.your_earning : s.your_earning)}</p>
          <p className="text-[10px] text-text-muted">{kind === 'past' && s.status === 'completed' ? 'earned' : 'you earn'}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {s.booked_directly && <Chip accent>Booked you directly</Chip>}
        <Chip>{s.user_name}</Chip>
        <Chip>{TOPICS[s.topic] || 'General'}</Chip>
        {s.language && <Chip>{s.language}</Chip>}
        {kind !== 'open' && <Chip>{STATUS[s.status] || s.status}</Chip>}
      </div>
      {s.notes && <p className="text-xs italic text-text-secondary">“{s.notes}”</p>}
      {kind === 'open' && (
        <button type="button" disabled={busy} onClick={() => onApply(s)} className="btn-primary w-full disabled:opacity-40">
          {busy ? 'Applying…' : 'Apply — I will take this session'}
        </button>
      )}
      {kind === 'upcoming' && s.status === 'assigned' && (
        <div className="flex items-center gap-3">
          <p className="text-[11px] text-text-muted flex-1">
            Stay online at the session time — the client joins from their app or the website and you get the usual request.
          </p>
          {minutesLeft >= WITHDRAW_MIN_HOURS * 60 && (
            <button type="button" disabled={busy} onClick={() => onWithdraw(s)} className="text-sm text-error font-medium disabled:opacity-40">Withdraw</button>
          )}
        </div>
      )}
    </div>
  )
}

export default function SessionsPage() {
  const [tab, setTab] = useState('upcoming')
  const [data, setData] = useState({ open: null, upcoming: null, past: null })
  const [busy, setBusy] = useState(null)

  const load = useCallback(async () => {
    try {
      const [o, m, p] = await Promise.all([
        api.get('/scheduled-sessions/professional/open'),
        api.get('/scheduled-sessions/professional/mine?scope=upcoming'),
        api.get('/scheduled-sessions/professional/mine?scope=past'),
      ])
      const byTime = (a, b) => new Date(a.scheduled_at) - new Date(b.scheduled_at)
      setData({ open: o.data.data || [], upcoming: (m.data.data || []).sort(byTime), past: p.data.data || [] })
    } catch (e) {
      toast.error(errMsg(e))
      setData((d) => ({ open: d.open || [], upcoming: d.upcoming || [], past: d.past || [] }))
    }
  }, [])

  useEffect(() => {
    load()
    const t = setInterval(load, 60000)
    window.addEventListener('focus', load)
    return () => { clearInterval(t); window.removeEventListener('focus', load) }
  }, [load])

  async function apply(s) {
    if (!window.confirm(`Take this session?\n\n${TYPE[s.type]?.[0] || 'Chat'} · ${s.duration_minutes} min\n${when(s.scheduled_at)}\n\nYou earn ${rupees(s.your_earning)} when it is completed. Please be online at that time.`)) return
    setBusy(s.id)
    try {
      const r = await api.post(`/scheduled-sessions/${s.id}/apply`, {})
      toast.success(r.data.message || 'Session confirmed')
      setTab('upcoming')
    } catch (e) {
      toast.error(errMsg(e))
    } finally {
      setBusy(null)
      load()
    }
  }

  async function withdraw(s) {
    if (!window.confirm('Give this session back?\n\nIt goes back to the open list so another professional can take it.')) return
    setBusy(s.id)
    try {
      const r = await api.post(`/scheduled-sessions/${s.id}/withdraw`, {})
      toast.success(r.data.message || 'Session given back')
    } catch (e) {
      toast.error(errMsg(e))
    } finally {
      setBusy(null)
      load()
    }
  }

  const list = data[tab]
  const empty = {
    open: 'No open sessions right now. New bookings appear here.',
    upcoming: 'No upcoming sessions. Clients can book you directly when you are offline, or apply for one from Open.',
    past: 'No past sessions yet.',
  }[tab]
  const count = (k) => (data[k]?.length ? ` (${data[k].length})` : '')

  return (
    <div className="space-y-6 max-w-2xl">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold flex items-center gap-2"><CalendarClock size={20} className="text-brand" /> Advance Sessions</h2>
        <button type="button" onClick={load} className="text-text-secondary hover:text-text-primary" aria-label="Refresh"><RefreshCw size={18} /></button>
      </div>

      <div className="flex gap-2 bg-surface rounded-xl p-1">
        {[['open', `Open${count('open')}`], ['upcoming', `Upcoming${count('upcoming')}`], ['past', 'Past']].map(([key, label]) => (
          <button key={key} type="button" onClick={() => setTab(key)}
            className={`flex-1 py-2 rounded-lg text-sm font-medium transition-colors ${tab === key ? 'bg-brand text-white' : 'text-text-secondary hover:text-text-primary'}`}>
            {label}
          </button>
        ))}
      </div>

      {list === null ? (
        <p className="text-sm text-text-muted">Loading…</p>
      ) : list.length === 0 ? (
        <div className="card text-center text-sm text-text-secondary py-10">{empty}</div>
      ) : (
        <div className="space-y-3">
          {list.map((s) => (
            <SessionCard key={s.id} s={s} kind={tab} busy={busy === s.id} onApply={apply} onWithdraw={withdraw} />
          ))}
        </div>
      )}
    </div>
  )
}
