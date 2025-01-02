// Structured JSON-LD graphs for landing, doc, release list and release note pages.
import { absolute, ids, source, website } from './entity.mjs'

function JsonLd({ graph }) {
  const data = { '@context': 'https://schema.org', '@graph': graph }
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }} />
}

export function HomeLd() {
  return <JsonLd graph={[website(), { ...source(), mainEntityOfPage: absolute('') }]} />
}

export function DocLd({ path, title, description }) {
  const url = absolute(path)
  const article = {
    '@type': 'TechArticle',
    '@id': `${url}#article`,
    url,
    headline: title,
    ...(description && { description }),
    inLanguage: 'en',
    isPartOf: { '@id': ids.website },
    about: { '@id': ids.source },
  }
  return <JsonLd graph={[website(), source(), article]} />
}

export function ReleasesLd({ title, description, releases }) {
  const url = absolute('changelog/')
  const page = {
    '@type': 'CollectionPage',
    '@id': `${url}#page`,
    url,
    name: title,
    description,
    inLanguage: 'en',
    isPartOf: { '@id': ids.website },
    about: { '@id': ids.source },
    mainEntity: {
      '@type': 'ItemList',
      itemListOrder: 'https://schema.org/ItemListOrderDescending',
      numberOfItems: releases.length,
      itemListElement: releases.map((release, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        url: absolute(`changelog/${release.version}/`),
        name: release.title,
      })),
    },
  }
  return <JsonLd graph={[website(), source(), page]} />
}

export function ReleaseLd({ release }) {
  const url = absolute(`changelog/${release.version}/`)
  const repository = source()
  const version = {
    '@type': 'SoftwareSourceCode',
    '@id': `${url}#release`,
    name: `${repository.name} ${release.version}`,
    version: release.version,
    softwareVersion: release.version,
    programmingLanguage: repository.programmingLanguage,
    isPartOf: { '@id': ids.source },
    ...(release.date && {
      datePublished: release.date,
      codeRepository: `${repository.codeRepository}/tree/${release.version}`,
      sameAs: [`${repository.codeRepository}/releases/tag/${release.version}`],
    }),
  }
  const note = {
    '@type': 'TechArticle',
    '@id': `${url}#article`,
    url,
    headline: release.title,
    ...(release.description && { description: release.description }),
    ...(release.date && { datePublished: release.date }),
    inLanguage: 'en',
    isPartOf: { '@id': ids.website },
    about: { '@id': version['@id'] },
  }
  return <JsonLd graph={[website(), repository, version, note]} />
}
