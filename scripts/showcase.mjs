// The showcase: hugs.json at the root of the catalog repository, the
// configuration the contract calls #Showcase. publish reads it through the
// API before anything is written and refuses a catalog that is not a vanity
// showcase of this contract; vet reads it from the checkout. The site it
// names is the one place the host of the module paths comes from: a module
// of this catalog is <host of site> or a path under it.

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { encodePath } from './github.mjs'
import { CONTRACT } from './schema.mjs'

export const CONFIG = 'hugs.json'
export const TYPE = 'vanity'
// #Site of the contract: https, a host in lower case, an optional port, no
// path and no final slash
const SITE = /^https:\/\/[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*(:[0-9]+)?$/

// showcaseProblem judges the value of hugs.json for this action: the
// reason to refuse, or null. The number of the contract is the highest the
// showcase accepts: one below the package of this action refuses.
export function showcaseProblem(config, catalog) {
  if (!config || typeof config !== 'object' || Array.isArray(config)) return `${catalog}: ${CONFIG} is not a JSON object`
  if (!Number.isInteger(config.schema) || config.schema < 0) return `${catalog}: ${CONFIG} has no number of the contract in schema`
  if (config.type !== TYPE) return `${catalog} is a showcase of type ${JSON.stringify(config.type ?? null)}, not ${TYPE}: name the vanity showcase in catalog-repository`
  if (config.schema < CONTRACT) return `${catalog} accepts the contract ${config.schema}, this action writes the contract ${CONTRACT}: the showcase moves to a version of Hugs that accepts it first`
  if (typeof config.site !== 'string' || !SITE.test(config.site)) return `${catalog}: ${CONFIG} has no site of the form https://<host>`
  if (!hostOf(config.site).includes('.')) return `${catalog}: the host of the site ${config.site} has no dot: no Go module path lives under it`
  return null
}

// hostOf is the host of a site, without its port: the host of every module
// path of the showcase.
export const hostOf = (site) => new URL(site).hostname

// moduleHost is the host of a module path, its first element.
export const moduleHost = (module) => String(module).split('/')[0]

// inHost tells a module path of the host: the host itself or a path under it.
export const inHost = (module, host) => module === host || String(module).startsWith(`${host}/`)

// readShowcase reads hugs.json of a catalog on main through the API:
// { config } or { problem }, the reason to refuse.
export async function readShowcase(rest, catalog) {
  const res = await rest('GET', `/repos/${catalog}/contents/${encodePath(CONFIG)}?ref=main`)
  if (!res || res.type !== 'file') return { problem: `${catalog} has no ${CONFIG} on main: it is not a showcase of the Hugs contract; its owner adds ${CONFIG} with the type ${TYPE} and the site` }
  let config
  try {
    config = JSON.parse(Buffer.from(res.content || '', res.encoding === 'utf-8' ? 'utf8' : 'base64').toString('utf8'))
  } catch {
    return { problem: `${catalog}: ${CONFIG} is not JSON` }
  }
  const problem = showcaseProblem(config, catalog)
  return problem ? { problem } : { config, host: hostOf(config.site) }
}

// readShowcaseDir reads hugs.json of a catalog checkout: { config, host } or
// { problem }.
export function readShowcaseDir(root) {
  const file = join(root, CONFIG)
  if (!existsSync(file)) return { problem: `${CONFIG}: none at the root: not a showcase of the Hugs contract` }
  let config
  try {
    config = JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return { problem: `${CONFIG}: not JSON` }
  }
  const problem = showcaseProblem(config, CONFIG)
  return problem ? { problem } : { config, host: hostOf(config.site) }
}
