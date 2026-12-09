import { useEffect, useState } from 'react'
import { api } from './api'
import defaults from '../data/siteContent.defaults.json'

// Website CMS content for a page ('home' | 'about' | 'contact' | 'footer').
// Shows the last content seen (or the built-in defaults) at once, then the
// latest from the server. A page never saved in the admin panel uses the defaults.
const KEY = (page) => `site-content:${page}`
const memory = {}

function initial(page) {
  if (memory[page]) return memory[page]
  try {
    const cached = JSON.parse(localStorage.getItem(KEY(page)) || 'null')
    if (cached && Array.isArray(cached.sections)) return cached
  } catch { /* ignore */ }
  return defaults[page]
}

function withDefaults(page, saved) {
  const base = defaults[page]
  if (!saved || !Array.isArray(saved.sections)) return base
  return { ...saved, meta: { ...(base.meta || {}), ...(saved.meta || {}) } }
}

/** Content of a page plus whether the latest version has arrived from the server. */
export function useSiteContentWithStatus(page) {
  const [content, setContent] = useState(() => initial(page))
  const [ready, setReady] = useState(() => !!memory[page])
  useEffect(() => {
    let live = true
    api.get(`/api/site-content/${page}`)
      .then((res) => {
        const next = withDefaults(page, res?.data?.content)
        memory[page] = next
        try {
          if (res?.data?.content) localStorage.setItem(KEY(page), JSON.stringify(next))
          else localStorage.removeItem(KEY(page))
        } catch { /* storage full or blocked */ }
        if (live) setContent(next)
      })
      .catch(() => {})
      .finally(() => { if (live) setReady(true) })
    return () => { live = false }
  }, [page])
  return [content, ready]
}

export function useSiteContent(page) {
  return useSiteContentWithStatus(page)[0]
}

/** Sections to show, in order: hidden ones (enabled === false) are skipped. */
export const visibleSections = (content) => (content?.sections || []).filter((s) => s && s.enabled !== false)

/** Internal links go through the router; anything with a scheme opens normally. */
export const isExternal = (link = '') => /^(https?:|mailto:|tel:|\/\/)/i.test(link)
