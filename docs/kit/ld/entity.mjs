// Schema.org entities for the site and the GitHub Action repository it presents.
import { copy } from '../../landing/copy.mjs'
import { site } from '../../site.config.mjs'
import { siteUrl } from '../../site.mjs'
import { latestStable } from '../releases.mjs'

export const absolute = path => `${siteUrl}${String(path || '').replace(/^\/+/, '')}`

export const ids = {
  website: `${siteUrl}#website`,
  source: `${siteUrl}#source`,
}

export function owner() {
  const address = new URL(site.github)
  const name = address.pathname.split('/').filter(Boolean)[0]
  return name ? { name, url: `${address.origin}/${name}` } : null
}

export function homes() {
  const bridge = copy.bridge || {}
  const links = [
    site.github,
    site.showcase?.url,
    bridge.hugsUrl,
    ...(bridge.channels || []).map(channel => channel.href),
  ]
  return [...new Set(links.filter(link => /^https?:\/\//.test(link || '')))]
}

export function website() {
  return {
    '@type': 'WebSite',
    '@id': ids.website,
    url: siteUrl,
    name: site.name,
    description: site.description,
    inLanguage: 'en',
    about: { '@id': ids.source },
  }
}

export function source() {
  const version = latestStable()?.version
  return {
    '@type': 'SoftwareSourceCode',
    '@id': ids.source,
    name: site.name,
    description: site.description,
    url: siteUrl,
    image: absolute('thumb.png'),
    codeRepository: site.github,
    runtimePlatform: 'GitHub Actions (Node.js 24)',
    programmingLanguage: { '@type': 'ComputerLanguage', name: 'JavaScript', url: 'https://nodejs.org/' },
    license: 'https://opensource.org/licenses/MIT',
    ...(version && { version, softwareVersion: version }),
    sameAs: homes(),
  }
}
