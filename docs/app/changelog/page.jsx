import { social } from '../../kit/content.mjs'
import { Releases } from '../../kit/docs.jsx'
import { ReleasesLd } from '../../kit/ld/index.jsx'
import { releases } from '../../kit/releases.mjs'
import { site } from '../../site.config.mjs'

const title = 'Releases'
const description = `Every release of ${site.name} (${site.repo}), newest first: contract changes, workflow inputs and showcase rules.`

export const metadata = { title, description, ...social({ path: 'changelog/', title: `${title} · ${site.name}`, description }) }

export default function Page() {
  return (
    <>
      <Releases site={site} releases={releases()} />
      <ReleasesLd title={title} description={description} releases={releases()} />
    </>
  )
}
