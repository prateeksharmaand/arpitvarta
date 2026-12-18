import { useState } from 'react'
import toast from 'react-hot-toast'
import { MapPin, LocateFixed, CheckCircle2 } from 'lucide-react'
import api from '../../services/api'

// Where the professional's office is, so clients find them under "Nearby" in the
// CounselA app and website. Clients see the address and their distance, never the
// exact position. Same as professional_app/lib/screens/settings/office_location_screen.dart.

export default function OfficeLocationCard({ professional, onSaved }) {
  const [form, setForm] = useState({
    office_address: professional.office_address || '',
    locality: professional.locality || '',
    city: professional.city || '',
  })
  const [pin, setPin] = useState(
    professional.latitude != null && professional.longitude != null
      ? { lat: Number(professional.latitude), lng: Number(professional.longitude) }
      : null,
  )
  const [locating, setLocating] = useState(false)
  const [saving, setSaving] = useState(false)
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  function locate() {
    if (!navigator.geolocation) return toast.error('This browser cannot share its location.')
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => { setPin({ lat: pos.coords.latitude, lng: pos.coords.longitude }); setLocating(false) },
      () => { toast.error('Could not get your location. Allow location access for this site and try again.'); setLocating(false) },
      { enableHighAccuracy: true, timeout: 15000 },
    )
  }

  async function save(body, okMsg) {
    setSaving(true)
    try {
      await api.put('/professionals/me', body)
      toast.success(okMsg)
      onSaved?.()
    } catch (e) {
      toast.error(e?.response?.data?.message || 'Could not save. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  function submit(e) {
    e.preventDefault()
    if (!pin) return toast.error('Set the map position first: click "Use my current location" while at your office.')
    if (!form.locality.trim() || !form.city.trim()) return toast.error('Enter your area and city.')
    save({ ...form, latitude: pin.lat, longitude: pin.lng }, 'Office location saved. Clients nearby can now find you.')
  }

  function remove() {
    if (!window.confirm('Remove your office location?\n\nYou will no longer appear under "Nearby". Online consultations are not affected.')) return
    setPin(null)
    setForm((f) => ({ ...f, office_address: '' }))
    save({ latitude: null, longitude: null, office_address: '' }, 'Office location removed.')
  }

  return (
    <form onSubmit={submit} className="card space-y-4">
      <div>
        <h3 className="font-semibold flex items-center gap-2"><MapPin size={18} className="text-brand" /> Office location</h3>
        <p className="text-xs text-text-secondary mt-1">
          Clients near you find you under &quot;Nearby&quot;. They see your address and how far they are from it, not your exact map position. Consultations stay online.
        </p>
      </div>
      <label className="block text-xs text-text-secondary">Office address
        <textarea className="input-field mt-1" rows={2} maxLength={300} placeholder="Building, street" value={form.office_address} onChange={set('office_address')} />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-xs text-text-secondary">Area / locality
          <input className="input-field mt-1" maxLength={120} placeholder="e.g. Koramangala" value={form.locality} onChange={set('locality')} />
        </label>
        <label className="block text-xs text-text-secondary">City
          <input className="input-field mt-1" maxLength={120} placeholder="e.g. Bangalore" value={form.city} onChange={set('city')} />
        </label>
      </div>
      <div className="rounded-xl border border-border p-3 space-y-2">
        <p className="text-sm font-medium flex items-center gap-2">
          {pin ? <CheckCircle2 size={16} className="text-success" /> : <MapPin size={16} className="text-text-muted" />}
          {pin ? 'Map position set' : 'Map position not set'}
          {pin && (
            <a className="ml-auto text-xs text-brand" target="_blank" rel="noreferrer"
              href={`https://www.google.com/maps/search/?api=1&query=${pin.lat},${pin.lng}`}>Check on map</a>
          )}
        </p>
        <p className="text-xs text-text-muted">Do this while at your office. Distances are measured from this point.</p>
        <button type="button" onClick={locate} disabled={locating} className="btn-outline w-full flex items-center justify-center gap-2 disabled:opacity-40">
          <LocateFixed size={16} /> {locating ? 'Finding you…' : 'Use my current location'}
        </button>
      </div>
      <button type="submit" disabled={saving} className="btn-primary w-full disabled:opacity-40">{saving ? 'Saving…' : 'Save office location'}</button>
      {pin && (
        <button type="button" onClick={remove} disabled={saving} className="w-full text-sm text-error">Remove office location</button>
      )}
    </form>
  )
}
