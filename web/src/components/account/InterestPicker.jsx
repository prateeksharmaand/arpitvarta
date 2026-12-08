import { Check } from 'lucide-react'
import { useCategories } from '../../hooks/useCategories'

// Chips for the professional services a user needs (profession categories).
// Used at sign-up and in My Account → Profile; the home page shows online
// professionals from these first. Mirrors user_app's InterestPicker.
export default function InterestPicker({ selected, onChange }) {
  const categories = useCategories()
  const chosen = new Set(selected)

  if (!categories.length) {
    return <p className="text-sm text-text-muted py-4 text-center">Loading services…</p>
  }

  function toggle(id) {
    const next = new Set(chosen)
    next.has(id) ? next.delete(id) : next.add(id)
    onChange([...next])
  }

  return (
    <div className="flex flex-wrap gap-2">
      {categories.map((c) => {
        const on = chosen.has(c.id)
        return (
          <button
            key={c.id}
            type="button"
            aria-pressed={on}
            onClick={() => toggle(c.id)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-full text-sm border transition-colors ${
              on ? 'bg-brand text-white border-brand' : 'border-border text-text-secondary hover:text-text-primary hover:border-brand/50'
            }`}
          >
            {on ? <Check size={14} /> : <span aria-hidden="true">{c.icon}</span>}
            {c.name}
          </button>
        )
      })}
    </div>
  )
}
