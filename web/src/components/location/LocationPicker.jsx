import { useEffect, useMemo, useState } from 'react'
import { MapPin, LocateFixed, Search, X, ChevronRight } from 'lucide-react'
import { fetchLocations } from '../../lib/professionals'
import { detectLocation, setUserLocation } from '../../lib/userLocation'

// "Search your location": use this device's position, or pick a city / area that
// has professionals with an office. Same choices as the user app's location sheet.
export default function LocationPicker({ onClose }) {
  const [places, setPlaces] = useState(null)
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => { fetchLocations().then(setPlaces).catch(() => setPlaces([])) }, [])

  async function useDevice() {
    setBusy(true)
    setError('')
    try {
      setUserLocation(await detectLocation())
      onClose()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  function pick(label, city, lat, lng) {
    setUserLocation({ label, city, lat, lng, source: 'place' })
    onClose()
  }

  const results = useMemo(() => {
    const term = q.trim().toLowerCase()
    const rows = []
    for (const c of places || []) {
      if (!term || c.city.toLowerCase().includes(term)) rows.push({ key: c.city, label: c.city, sub: 'City', city: c.city, lat: c.lat, lng: c.lng })
      for (const l of c.localities) {
        if (!term || l.name.toLowerCase().includes(term) || c.city.toLowerCase().includes(term)) {
          rows.push({ key: `${c.city}/${l.name}`, label: l.name, sub: c.city, city: c.city, lat: l.lat, lng: l.lng })
        }
      }
    }
    return rows.slice(0, 40)
  }, [places, q])

  return (
    <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-2xl bg-surface border border-border p-5 space-y-4 mt-16 sm:mt-0">
        <div className="flex items-start gap-3">
          <span className="w-12 h-12 rounded-2xl bg-brand/10 text-brand flex items-center justify-center shrink-0"><MapPin size={24} /></span>
          <div className="flex-1">
            <h3 className="font-bold text-text-primary text-lg">Search your location</h3>
            <p className="text-sm text-text-secondary">We can help you find professionals near you when we know your location.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="text-text-muted"><X size={20} /></button>
        </div>

        <button type="button" onClick={useDevice} disabled={busy}
          className="w-full rounded-xl bg-brand text-white py-2.5 font-semibold flex items-center justify-center gap-2 disabled:opacity-50">
          <LocateFixed size={18} /> {busy ? 'Finding you…' : 'Enable location'}
        </button>
        {error && <p className="text-xs text-error">{error}</p>}

        <div>
          <label className="relative block">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
            <input className="input-field !pl-9" placeholder="Search locality or city" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          <div className="mt-2 max-h-64 overflow-y-auto divide-y divide-border">
            {places === null && <p className="text-sm text-text-muted py-3">Loading…</p>}
            {places !== null && results.length === 0 && (
              <p className="text-sm text-text-muted py-3">{q ? 'No professionals with an office there yet.' : 'No areas yet.'}</p>
            )}
            {results.map((r) => (
              <button key={r.key} type="button" onClick={() => pick(r.label === r.city ? r.city : `${r.label}, ${r.city}`, r.city, r.lat, r.lng)}
                className="w-full flex items-center gap-3 py-2.5 text-left hover:text-brand">
                <MapPin size={16} className="text-text-muted shrink-0" />
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-medium truncate">{r.label}</span>
                  <span className="block text-xs text-text-muted">{r.sub}</span>
                </span>
                <ChevronRight size={16} className="text-text-muted" />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
