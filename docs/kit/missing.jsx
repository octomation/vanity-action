'use client'

import Link from 'next/link'
import { withBase } from './urls.mjs'

export function Missing({ site }) {
  return (
    <main id="content" className="gallery">
      <section className="missing-mod">
        <div className="missing-body">
          <p className="eyebrow">404 · {site.name}</p>
          <h1 className="display">Nothing at this path.</h1>
          <p className="section-sub">Return to the {site.name} overview, setup guide, release history, or machine-readable index.</p>
          <div className="hero-actions">
            <Link className="btn-optic" href="/">
              <span>Overview</span>
              <span className="arrow">→</span>
            </Link>
            <Link className="link-quiet" href="/docs/">
              Setup guide <span className="arrow">→</span>
            </Link>
            <a className="link-quiet" href={withBase('/llms.txt')}>
              llms.txt <span className="arrow">→</span>
            </a>
          </div>
        </div>
      </section>
    </main>
  )
}
