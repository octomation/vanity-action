// Every canonical URL of the site for sitemap.xml. Only tagged release pages
// carry lastModified dates, derived directly from git tag refs.
import { docsNav } from '../content.mjs'
import { releases } from '../releases.mjs'
import { absolute } from './entity.mjs'

export async function pages() {
  const docs = (await docsNav()).flatMap(group => group.items)
  return [
    { url: absolute(''), date: null },
    ...docs.map(item => ({ url: absolute(item.href), date: null })),
    { url: absolute('changelog/'), date: null },
    ...releases().map(release => ({ url: absolute(`changelog/${release.version}/`), date: release.date })),
  ]
}
