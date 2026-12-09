import { useEffect } from 'react'
import SiteSections from '../components/site/Sections'
import { useSiteContent } from '../lib/siteContent'
import { setPageMeta } from '../lib/demo'

// Content and section order come from the admin panel (Website Content → Home).
export default function Home() {
  const content = useSiteContent('home')
  useEffect(() => {
    setPageMeta(content.meta?.title, content.meta?.description)
  }, [content.meta?.title, content.meta?.description])
  return <SiteSections content={content} variant="home" />
}
