import { useEffect } from 'react'
import SiteSections from '../components/site/Sections'
import { useSiteContent } from '../lib/siteContent'
import { setPageMeta } from '../lib/demo'

// Content and section order come from the admin panel (Website Content → Become a Professional).
export default function BecomeProfessional() {
  const content = useSiteContent('becomePro')
  useEffect(() => {
    setPageMeta(content.meta?.title, content.meta?.description)
  }, [content.meta?.title, content.meta?.description])
  return <SiteSections content={content} />
}
