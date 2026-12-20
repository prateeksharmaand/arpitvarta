import { useState } from 'react'
import toast from 'react-hot-toast'
import { Eye, EyeOff } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'

// Go anonymous / show my name during a chat or call. Same account setting as on
// the Account page; the server updates the professional's open screen at once.
export default function AnonymousButton({ professionalName, onDark = false }) {
  const { user, updateSettings } = useAuth()
  const [saving, setSaving] = useState(false)
  const on = !!user?.anonymous_mode

  async function toggle() {
    // Turning it off reveals the name, so ask first
    if (on && !window.confirm(`Show your name? ${professionalName || 'The professional'} will see your name and photo.`)) return
    setSaving(true)
    try {
      await updateSettings({ anonymous_mode: !on })
      toast.success(!on ? 'You are anonymous now. Your name and photo are hidden.' : 'Your name and photo are visible again.')
    } catch (err) {
      toast.error(err?.message || 'Could not change anonymous mode.')
    } finally {
      setSaving(false)
    }
  }

  const Icon = on ? EyeOff : Eye
  const tone = on
    ? 'bg-success/10 text-success'
    : onDark ? 'bg-white/15 text-white' : 'bg-surface-light text-text-secondary hover:text-brand'
  return (
    <button type="button" onClick={toggle} disabled={saving} aria-pressed={on}
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-semibold whitespace-nowrap transition-colors disabled:opacity-50 ${tone}`}>
      <Icon size={14} /> {on ? 'Anonymous' : 'Go anonymous'}
    </button>
  )
}
