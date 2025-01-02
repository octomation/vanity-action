import { social } from '../kit/content.mjs'
import { Landing } from '../kit/landing.jsx'
import { HomeLd } from '../kit/ld/index.jsx'
import { latest, latestStable } from '../kit/releases.mjs'
import { copy } from '../landing/copy.mjs'
import { Lab } from '../landing/lab.jsx'
import { site } from '../site.config.mjs'

export const metadata = {
  title: { absolute: `${site.name} — ${copy.hero.title.replace(/\s+/g, ' ')}` },
  description: copy.hero.lead,
  ...social({ path: '', title: site.name, description: copy.hero.lead }),
}

export default function Page() {
  const release = latest()
  return (
    <>
      <Landing site={site} copy={copy} latest={release && { version: release.version, slogan: release.slogan, stable: latestStable()?.version }}>
        <Lab />
      </Landing>
      <HomeLd />
    </>
  )
}
