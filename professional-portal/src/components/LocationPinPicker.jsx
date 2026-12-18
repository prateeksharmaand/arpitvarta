import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { LocateFixed, Search, MapPin } from 'lucide-react'
import toast from 'react-hot-toast'

// Map with a draggable pin for the professional's office. Click the map or drag the
// pin to move it; "Use my current location" and the search box jump to a place.
// OpenStreetMap tiles and Nominatim search: free, no API key. Nominatim asks for
// low volume, so search runs only on Enter/button and the reverse lookup only
// after the pin moves.

const INDIA = { lat: 22.5, lng: 79 }

const pinIcon = L.divIcon({
  className: '',
  html: `<svg width="34" height="44" viewBox="0 0 34 44" xmlns="http://www.w3.org/2000/svg">
    <path d="M17 0C7.6 0 0 7.6 0 17c0 12.4 17 27 17 27s17-14.6 17-27C34 7.6 26.4 0 17 0z" fill="#e11d48"/>
    <circle cx="17" cy="17" r="6.5" fill="#fff"/></svg>`,
  iconSize: [34, 44],
  iconAnchor: [17, 44],
})

async function nominatim(path) {
  const r = await fetch(`https://nominatim.openstreetmap.org/${path}&format=jsonv2&accept-language=en`)
  if (!r.ok) throw new Error('lookup failed')
  return r.json()
}

/** Best guess at area and city from a Nominatim address. */
function placeParts(a = {}) {
  return {
    locality: a.suburb || a.neighbourhood || a.quarter || a.city_district || a.village || a.town || '',
    city: a.city || a.town || a.county || a.state_district || '',
  }
}

/**
 * value: { lat, lng } | null
 * onChange(point): pin moved
 * onPlace({ locality, city, address }): place details for the new pin (to prefill empty fields)
 */
export default function LocationPinPicker({ value, onChange, onPlace }) {
  const el = useRef(null)
  const map = useRef(null)
  const marker = useRef(null)
  const cb = useRef({ onChange, onPlace })
  cb.current = { onChange, onPlace }
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState('')

  async function describe(p) {
    try {
      const d = await nominatim(`reverse?lat=${p.lat}&lon=${p.lng}&zoom=18&addressdetails=1`)
      const a = d.address || {}
      const street = [a.house_number, a.building || a.amenity, a.road].filter(Boolean).join(', ')
      cb.current.onPlace?.({ ...placeParts(a), address: street })
    } catch { /* prefill is a convenience only */ }
  }

  function place(p, { zoom, lookup = true } = {}) {
    const m = map.current
    if (!m) return
    if (marker.current) marker.current.setLatLng(p)
    else {
      marker.current = L.marker(p, { icon: pinIcon, draggable: true }).addTo(m)
      marker.current.on('dragend', () => {
        const ll = marker.current.getLatLng()
        const np = { lat: ll.lat, lng: ll.lng }
        cb.current.onChange(np)
        describe(np)
      })
    }
    if (zoom) m.setView(p, zoom)
    cb.current.onChange(p)
    if (lookup) describe(p)
  }

  useEffect(() => {
    const m = L.map(el.current, { scrollWheelZoom: false }).setView(value || INDIA, value ? 16 : 4)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(m)
    m.on('click', (e) => place({ lat: e.latlng.lat, lng: e.latlng.lng }))
    map.current = m
    if (value) {
      marker.current = null
      place(value, { lookup: false })
    }
    return () => { m.remove(); map.current = null; marker.current = null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Cleared from outside (e.g. "Remove office location")
  useEffect(() => {
    if (!value && marker.current) { marker.current.remove(); marker.current = null }
  }, [value])

  function locate() {
    if (!navigator.geolocation) return toast.error('This browser cannot share its location.')
    setBusy('locate')
    navigator.geolocation.getCurrentPosition(
      (pos) => { place({ lat: pos.coords.latitude, lng: pos.coords.longitude }, { zoom: 17 }); setBusy('') },
      () => { toast.error('Could not get your location. Allow location access for this site, or search and drop the pin.'); setBusy('') },
      { enableHighAccuracy: true, timeout: 15000 },
    )
  }

  async function search(e) {
    e?.preventDefault()
    const q = query.trim()
    if (q.length < 3) return
    setBusy('search')
    try {
      const r = await nominatim(`search?q=${encodeURIComponent(q)}&countrycodes=in&limit=1&addressdetails=1`)
      if (!r.length) toast.error('Place not found. Try the area and city, e.g. "Koramangala, Bangalore".')
      else place({ lat: Number(r[0].lat), lng: Number(r[0].lon) }, { zoom: 17 })
    } catch {
      toast.error('Search is not available right now. Drop the pin on the map instead.')
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <input className="input-field flex-1" placeholder="Search your office area, e.g. Koramangala, Bangalore"
          value={query} onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && search(e)} />
        <button type="button" onClick={search} disabled={busy === 'search'}
          className="btn-outline px-4 flex items-center gap-1.5 disabled:opacity-40">
          <Search size={16} /> {busy === 'search' ? '…' : 'Find'}
        </button>
      </div>
      <div ref={el} className="h-72 w-full rounded-xl border border-border overflow-hidden z-0" />
      <div className="flex flex-wrap items-center gap-2 text-xs text-text-muted">
        <MapPin size={14} className={value ? 'text-success' : ''} />
        <span className="flex-1">{value ? 'Pin set. Drag it or click the map to adjust.' : 'Click the map to drop a pin at your office.'}</span>
        <button type="button" onClick={locate} disabled={busy === 'locate'}
          className="text-brand font-medium flex items-center gap-1 disabled:opacity-40">
          <LocateFixed size={14} /> {busy === 'locate' ? 'Finding you…' : 'Use my current location'}
        </button>
      </div>
    </div>
  )
}
