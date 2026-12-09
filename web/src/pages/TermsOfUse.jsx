import LegalPage from '../components/ui/LegalPage'
import { useSiteContent } from '../lib/siteContent'
import { legalProps } from '../lib/legalContent'

// Content comes from the admin panel (Website Content → Terms of Use).
export default function TermsOfUse() {
  return <LegalPage {...legalProps(useSiteContent('terms'))} />
}
