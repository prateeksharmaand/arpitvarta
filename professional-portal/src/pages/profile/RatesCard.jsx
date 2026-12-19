import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { IndianRupee } from 'lucide-react'
import { professionalAPI } from '../../services/api'

// Rates and free sessions, edited right on the profile page.
// A free kind of session is never billed (not even the ₹1 minimum).
export default function RatesCard({ professional, videoOn, onSaved }) {
  const init = () => ({
    free_chat: professional.free_chat === true,
    free_calls: professional.free_calls === true,
    per_minute_rate_chat: Number(professional.per_minute_rate_chat) || 10,
    per_minute_rate_call: Number(professional.per_minute_rate_call) || 15,
    per_minute_rate_video: Number(professional.per_minute_rate_video) || 20,
  })
  const [f, setF] = useState(init)
  const [saving, setSaving] = useState(false)
  useEffect(() => { setF(init()) }, [professional]) // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k, v) => setF((p) => ({ ...p, [k]: v }))
  const dirty = JSON.stringify(f) !== JSON.stringify(init())

  async function save() {
    const rates = ['per_minute_rate_chat', 'per_minute_rate_call', ...(videoOn ? ['per_minute_rate_video'] : [])]
    if (rates.some((k) => !(f[k] >= 1 && f[k] <= 10000))) return toast.error('Rates must be between ₹1 and ₹10000 per minute')
    setSaving(true)
    try {
      await professionalAPI.updateMe(f)
      await onSaved?.()
      toast.success('Rates saved')
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not save rates')
    } finally {
      setSaving(false)
    }
  }

  const rows = [
    { key: 'per_minute_rate_chat', label: 'Chat', free: f.free_chat },
    { key: 'per_minute_rate_call', label: 'Voice call', free: f.free_calls },
    ...(videoOn ? [{ key: 'per_minute_rate_video', label: 'Video call', free: f.free_calls }] : []),
  ]

  return (
    <div className="card space-y-4">
      <h3 className="font-semibold flex items-center gap-2"><IndianRupee size={18} className="text-brand" /> Rates &amp; free sessions</h3>

      <div className="space-y-2">
        {[
          { key: 'free_chat', title: 'Offer chat for free' },
          { key: 'free_calls', title: videoOn ? 'Offer calls for free (voice & video)' : 'Offer voice calls for free' },
        ].map(({ key, title }) => (
          <label key={key} className="flex items-center justify-between gap-3 rounded-xl bg-surface-light border border-border px-3 py-2.5 cursor-pointer">
            <span className="text-sm font-medium">{title}</span>
            <input type="checkbox" className="h-4 w-4 accent-brand" checked={f[key]} onChange={(e) => set(key, e.target.checked)} />
          </label>
        ))}
      </div>

      <div className="space-y-2">
        {rows.map(({ key, label, free }) => (
          <div key={key} className="flex items-center justify-between gap-3">
            <span className="text-sm text-text-secondary">{label}</span>
            {free ? (
              <span className="text-sm font-semibold text-success">Free</span>
            ) : (
              <span className="flex items-center gap-1">
                <span className="text-sm text-text-muted">₹</span>
                <input type="number" min="1" max="10000" className="input-field !w-24 !py-1.5 text-right"
                  value={f[key]} onChange={(e) => set(key, parseFloat(e.target.value))} />
                <span className="text-sm text-text-muted">/min</span>
              </span>
            )}
          </div>
        ))}
      </div>

      <p className="text-xs text-text-muted">{f.free_chat || f.free_calls
        ? 'Free sessions are never billed, not even the ₹1 minimum.'
        : 'You receive 80% of every consultation minute.'}</p>

      <button type="button" onClick={save} disabled={saving || !dirty} className="btn-primary w-full disabled:opacity-50">
        {saving ? 'Saving…' : 'Save rates'}
      </button>
    </div>
  )
}
