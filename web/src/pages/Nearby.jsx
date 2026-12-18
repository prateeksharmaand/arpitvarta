import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { MapPin, ChevronDown, LocateFixed, Video } from 'lucide-react'
import { useCategories } from '../hooks/useCategories'
import ProfessionalCard from '../components/professional/ProfessionalCard'
import { ProfessionalCardSkeleton } from '../components/ui/Skeleton'
import LocationPicker from '../components/location/LocationPicker'
import { fetchProfessionals } from '../lib/professionals'
import { normalizeProfessional } from '../lib/professionalDisplay'
import { useUserLocation } from '../lib/userLocation'
import { setPageMeta } from '../lib/demo'

// Practo-style "find near you": professionals whose office is close to the visitor,
// closest first. Consultations themselves are still online (chat / call / video).
const RADII = [5, 10, 25, 50]

export default function Nearby() {
  const loc = useUserLocation()
  const categories = useCategories()
  const [params, setParams] = useSearchParams()
  const category = params.get('category') || ''
  const radius = RADII.includes(Number(params.get('km'))) ? Number(params.get('km')) : 25
  const [picker, setPicker] = useState(false)
  const [list, setList] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => { setPageMeta('Professionals near you | CounselA', 'Find verified professionals near you and consult them online.') }, [])
  useEffect(() => { if (!loc) setPicker(true) }, [loc])

  useEffect(() => {
    if (!loc) return undefined
    let live = true
    setList(null)
    setError('')
    fetchProfessionals({ near: loc, nearbyOnly: true, radiusKm: radius, sort: 'distance', category: category || undefined, limit: 50 })
      .then(({ list: rows }) => { if (live) setList(rows.map(normalizeProfessional)) })
      .catch(() => { if (live) { setList([]); setError('Could not load professionals. Please try again.') } })
    return () => { live = false }
  }, [loc, radius, category])

  const setParam = (k, v) => {
    const next = new URLSearchParams(params)
    if (v) next.set(k, String(v)); else next.delete(k)
    setParams(next, { replace: true })
  }

  return (
    <div className="container-page py-8 sm:py-12">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-text-primary">Professionals near you</h1>
          <p className="text-sm text-text-secondary mt-1 flex items-center gap-1.5">
            <Video size={14} className="text-brand" /> Find them close by, consult online by chat, call or video.
          </p>
        </div>
        <button type="button" onClick={() => setPicker(true)}
          className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-4 py-2 text-sm font-semibold hover:border-brand">
          <MapPin size={16} className="text-brand" />
          <span className="max-w-[220px] truncate">{loc ? loc.label : 'Choose location'}</span>
          <ChevronDown size={16} />
        </button>
      </div>

      <div className="flex flex-wrap gap-2 mb-3">
        {RADII.map((km) => (
          <button key={km} type="button" onClick={() => setParam('km', km === 25 ? '' : km)}
            className={`rounded-full border px-3.5 py-1.5 text-sm ${radius === km ? 'border-brand bg-brand text-white' : 'border-border text-text-secondary hover:border-brand'}`}>
            {`Within ${km} km`}
          </button>
        ))}
      </div>
      <div className="flex gap-2 mb-8 overflow-x-auto pb-1">
        <button type="button" onClick={() => setParam('category', '')}
          className={`shrink-0 rounded-full border px-3.5 py-1.5 text-sm ${!category ? 'border-brand bg-brand/10 text-brand font-semibold' : 'border-border text-text-secondary'}`}>
          All
        </button>
        {categories.map((c) => (
          <button key={c.slug} type="button" onClick={() => setParam('category', c.slug)}
            className={`shrink-0 rounded-full border px-3.5 py-1.5 text-sm ${category === c.slug ? 'border-brand bg-brand/10 text-brand font-semibold' : 'border-border text-text-secondary'}`}>
            <span aria-hidden="true">{c.icon}</span> {c.name}
          </button>
        ))}
      </div>

      {!loc ? (
        <div className="card text-center py-12 space-y-3">
          <LocateFixed size={32} className="mx-auto text-brand" />
          <p className="font-semibold">Tell us where you are</p>
          <p className="text-sm text-text-secondary">Allow location or pick your area to see professionals near you.</p>
          <button type="button" onClick={() => setPicker(true)} className="btn-primary">Choose location</button>
        </div>
      ) : list === null ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => <ProfessionalCardSkeleton key={i} />)}
        </div>
      ) : list.length === 0 ? (
        <div className="card text-center py-12 space-y-2">
          <p className="font-semibold">{error || `No professionals within ${radius} km yet`}</p>
          {!error && <p className="text-sm text-text-secondary">Try a wider distance or another area. You can still consult anyone online.</p>}
          {!error && radius < 50 && (
            <button type="button" onClick={() => setParam('km', 50)} className="btn-outline mt-2">Search within 50 km</button>
          )}
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((p) => <ProfessionalCard key={p.id} professional={p} />)}
        </div>
      )}

      {picker && <LocationPicker onClose={() => setPicker(false)} />}
    </div>
  )
}
