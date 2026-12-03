// The professional area (same domain, /professional-portal/) keeps its sign-in
// under these keys. The website reads them so a signed-in professional sees
// their name in the header, not "Log In".
import { useEffect, useState } from 'react'

const TOKEN = 'token'
const USER = 'user'

function read() {
  try {
    if (!localStorage.getItem(TOKEN)) return null
    const u = JSON.parse(localStorage.getItem(USER) || 'null')
    return u && typeof u === 'object' ? u : null
  } catch {
    return null
  }
}

export function useProSession() {
  const [pro, setPro] = useState(read)
  useEffect(() => {
    const onStorage = (e) => { if (e.key === TOKEN || e.key === USER || e.key === null) setPro(read()) }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])
  function signOut() {
    try { localStorage.removeItem(TOKEN); localStorage.removeItem(USER) } catch { /* ignore */ }
    setPro(null)
  }
  return { pro, signOut }
}

export const PRO_URL = '/professional-portal'
