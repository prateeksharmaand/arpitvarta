import { visibleSections } from './siteContent'

/** Maps CMS content of a legal page (privacy / terms) to LegalPage props. */
export function legalProps(content) {
  const page = content.page || {}
  return {
    title: page.title,
    metaTitle: content.meta?.title,
    metaDescription: content.meta?.description,
    effectiveDate: page.effectiveDate,
    sections: visibleSections(content)
      .filter((s) => s.type === 'legal')
      .map((s) => ({
        id: s.id,
        heading: s.heading,
        body: (s.body || []).filter(Boolean),
        list: (s.list || []).filter(Boolean).length ? s.list.filter(Boolean) : undefined,
        after: s.after || undefined,
      })),
    seeAlso: page.seeAlsoLabel && page.seeAlsoLink ? { to: page.seeAlsoLink, label: page.seeAlsoLabel } : undefined,
  }
}
