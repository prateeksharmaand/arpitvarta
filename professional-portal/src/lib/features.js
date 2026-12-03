// Platform switches set in the admin panel (GET /api/settings/public), e.g. video calling.
// Fetched once per page load and refreshed when the tab becomes visible again.
// The server enforces every switch; this only decides what the UI shows.
import { useSyncExternalStore } from 'react'
const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:3000') + '/api'

const CACHE_KEY = 'feature_flags_v1'
let state = { video_call_enabled: false }
try {
  const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null')
  if (cached && typeof cached === 'object') state = { ...state, ...cached }
} catch { /* storage unavailable */ }

const listeners = new Set()
let inFlight = null

export function refreshFeatures() {
  if (inFlight) return inFlight
  inFlight = fetch(`${API_BASE}/settings/public`, { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => {
      if (!j?.data) return
      state = { ...state, ...j.data }
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(j.data)) } catch { /* ignore */ }
      listeners.forEach((l) => l())
    })
    .catch(() => {})
    .finally(() => { inFlight = null })
  return inFlight
}

if (typeof window !== 'undefined') {
  refreshFeatures()
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshFeatures() })
}

function subscribe(l) {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** Current switches: { video_call_enabled } — re-renders when they change. */
export function useFeatures() {
  return useSyncExternalStore(subscribe, () => state)
}
