// Navigation groups, command palette index and OpenGraph/alternate metadata.
import { getPageMap } from 'nextra/page-map'
import { site } from '../site.config.mjs'
import { siteUrl } from '../site.mjs'
import { releases } from './releases.mjs'

export async function docsNav() {
  let map = []
  try {
    map = await getPageMap('/docs')
  } catch {
    return []
  }
  const meta = map.find(item => 'data' in item)?.data || {}
  const pages = new Map(map.filter(item => 'route' in item).map(item => [item.name, item]))
  const groups = []
  let group = { title: 'Onboarding', items: [] }
  const push = () => group.items.length && groups.push(group)
  const title = (name, page) => {
    const entry = meta[name]
    if (typeof entry === 'string') return entry
    return entry?.title || page.frontMatter?.sidebarTitle || page.frontMatter?.title || page.title || name
  }
  const names = [...Object.keys(meta), ...[...pages.keys()].filter(name => !(name in meta))]
  for (const name of names) {
    const entry = meta[name]
    if (entry && typeof entry === 'object' && entry.type === 'separator') {
      push()
      group = { title: entry.title, items: [] }
      continue
    }
    const page = pages.get(name)
    if (!page) continue
    group.items.push({
      name,
      title: title(name, page),
      description: page.frontMatter?.description || '',
      href: `${page.route.replace(/\/$/, '')}/`,
    })
  }
  push()
  return groups
}

export async function paletteIndex() {
  const groups = await docsNav()
  return [
    ...groups.flatMap(group => group.items.map(item => ({ group: 'Documentation', title: item.title, hint: group.title, href: item.href }))),
    { group: 'Releases', title: 'All releases', hint: 'changelog', href: '/changelog/' },
    ...releases().map(release => ({ group: 'Releases', title: release.version, hint: release.slogan, href: `/changelog/${release.version}/` })),
  ]
}

export function social({ path = '', title, description }) {
  const url = `${siteUrl}${path}`
  const images = [{ url: `${siteUrl}thumb.png`, width: 2400, height: 1260, alt: site.name }]
  const feed = path === '' || path === 'changelog/'
  const types = {
    'text/markdown': `${url}index.md`,
    'application/json': `${url}index.json`,
    ...(feed && { 'application/atom+xml': [{ url: `${siteUrl}changelog/feed.xml`, title: `Releases of ${site.name}` }] }),
  }
  return {
    alternates: { canonical: url, types },
    openGraph: { title, description, url, siteName: site.name, type: 'website', images },
    twitter: { card: 'summary_large_image', title, description, images },
  }
}
