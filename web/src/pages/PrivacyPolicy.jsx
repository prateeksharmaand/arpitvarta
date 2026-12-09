import LegalPage from '../components/ui/LegalPage'
import { useSiteContent } from '../lib/siteContent'
import { legalProps } from '../lib/legalContent'

// Content comes from the admin panel (Website Content → Privacy Policy).
export default function PrivacyPolicy() {
  return <LegalPage {...legalProps(useSiteContent('privacy'))} />
}
