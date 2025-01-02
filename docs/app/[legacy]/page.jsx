// Static redirect bridges for legacy top-level documentation paths (e.g.
// /quick-start/, /publish/, /hubs/) moved under /docs/. Preserves ?query and
// #hash in the browser while declaring the canonical /docs/... destination.
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { withBase } from '../../kit/urls.mjs'
import { site } from '../../site.config.mjs'
import { siteUrl } from '../../site.mjs'

export const dynamicParams = false

function legacySlugs() {
  return [...new Set([site.indexDoc, ...(site.legacyDocs || [])].filter(Boolean))]
}

function destOf(legacy) {
  return legacy === site.indexDoc ? '/docs/' : `/docs/${legacy}/`
}

export function generateStaticParams() {
  return legacySlugs().map(legacy => ({ legacy }))
}

export async function generateMetadata({ params }) {
  const { legacy } = await params
  if (!legacySlugs().includes(legacy)) return {}
  const dest = destOf(legacy)
  return {
    title: `Moved to ${dest}`,
    robots: { index: false, follow: true },
    alternates: { canonical: `${siteUrl}${dest.slice(1)}` },
  }
}

export default async function LegacyRedirectPage({ params }) {
  const { legacy } = await params
  if (!legacySlugs().includes(legacy)) notFound()
  const dest = destOf(legacy)
  const targetPath = withBase(dest)
  const redirectJs = `window.location.replace(${JSON.stringify(targetPath)} + window.location.search + window.location.hash)`

  return (
    <main id="content" className="gallery">
      <meta httpEquiv="refresh" content={`0; url=${targetPath}`} />
      <script dangerouslySetInnerHTML={{ __html: redirectJs }} />
      <section className="missing-mod">
        <div className="missing-body">
          <p className="eyebrow">Moved · {site.name}</p>
          <h1 className="display">Documentation moved to {dest}</h1>
          <p className="section-sub">
            Redirecting automatically, preserving section anchors. Follow the link below if your browser did not redirect.
          </p>
          <div className="hero-actions">
            <Link className="btn-optic" href={dest}>
              <span>Continue to {dest}</span>
              <span className="arrow">→</span>
            </Link>
          </div>
        </div>
      </section>
    </main>
  )
}
