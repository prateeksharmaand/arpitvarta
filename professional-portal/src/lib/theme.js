// Light/dark theme shared with the CounselA website: same storage key and the
// same <html data-theme> switch, so the website, this portal and the other
// portal on this domain always show the same theme.
import { useSyncExternalStore } from 'react'

const KEY = 'arpitvarta-theme-v2'
const listeners = new Set()

function read() {
  try {
    return localStorage.getItem(KEY) === 'dark' ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

let theme = read()
document.documentElement.setAttribute('data-theme', theme)

function set(next) {
  theme = next
  document.documentElement.setAttribute('data-theme', theme)
  try { localStorage.setItem(KEY, theme) } catch { /* storage unavailable */ }
  listeners.forEach((l) => l())
}

// Another tab (or the website) changed it
window.addEventListener('storage', (e) => { if (e.key === KEY) set(read()) })

export function useTheme() {
  const value = useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, () => theme)
  return { theme: value, isLight: value === 'light', toggleTheme: () => set(theme === 'dark' ? 'light' : 'dark') }
}

/** Logo for the current theme: navy wordmark on light, white wordmark on dark. */
export function useLogo() {
  const { isLight } = useTheme()
  return `${import.meta.env.BASE_URL.replace(/\/?$/, '/')}brand/${isLight ? 'logo.png' : 'logo-white.png'}`
}
