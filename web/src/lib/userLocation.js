// The visitor's chosen location for "Nearby" (Practo-style): either this device's
// position ("Current location") or a city / area picked from the list. Kept in
// localStorage; components re-render through useUserLocation().
import { useSyncExternalStore } from 'react'

const KEY = 'counsela_location'
const listeners = new Set()

function read() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null')
    return v && Number.isFinite(v.lat) && Number.isFinite(v.lng) ? v : null
  } catch {
    return null
  }
}

let current = read()

export function setUserLocation(loc) {
  current = loc
  try {
    if (loc) localStorage.setItem(KEY, JSON.stringify(loc))
    else localStorage.removeItem(KEY)
  } catch { /* storage unavailable */ }
  listeners.forEach((l) => l())
}

export function useUserLocation() {
  return useSyncExternalStore(
    (l) => { listeners.add(l); return () => listeners.delete(l) },
    () => current,
    () => null,
  )
}

/** Asks the browser for its position. Resolves { label, lat, lng } or rejects with a message. */
export function detectLocation() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('This browser cannot share its location.'))
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ label: 'Current location', lat: pos.coords.latitude, lng: pos.coords.longitude, source: 'device' }),
      (err) => reject(new Error(err.code === 1
        ? 'Location access is blocked. Allow it for this site in your browser, or search for your area.'
        : 'Could not get your location. Please try again or search for your area.')),
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 300000 },
    )
  })
}

export const fmtKm = (km) => (km == null ? '' : km < 1 ? `${Math.max(100, Math.round(km * 10) * 100)} m away` : `${km.toFixed(km < 10 ? 1 : 0)} km away`)
