// link: what the vanity channel tells its neighbours about a module, the
// #VanityRef of the contract: the type, the showcase repository the channel
// publishes into, the name of the module there, the tag and the facts of the
// channel, the module path and its packages main:
//
//   { "type": "vanity", "showcase": "example/vanity", "name": "rocket",
//     "tag": "v1.2.0", "module": "go.example.org/rocket",
//     "main_packages": [ "go.example.org/rocket/cmd/rocket" ] }
//
// No address and no command: Hugs makes them from the facts and the site of
// the showcase. "No link" is null: a repository that is not public, a tag
// that is not a stable vX.Y.Z, or a module whose path the contract does not
// read. link reads neither the showcase nor any other repository: the
// checkout and GET /repos of its own. The host of the module path is taken
// from go.mod as it is: publish holds it to the site of the showcase.
//
// neighborsOf takes the links of the other channels, the array the workflow
// of the publisher collects, and gives the neighbors of a card. linkHub
// gives the link of every public card of a showcase checkout, for the
// initial fill of the neighbours.

import { canonical, mainPackagesOf } from './card.mjs'
import { ensureCue } from '@octolab/hugs/cue'
import { checkName, compareStable, isStable, localModule, parseVersion } from './entry.mjs'
import { RefusedError, UsageError, checkoutRoot } from './go.mjs'
import { vet as vetValue, vetMany } from './schema.mjs'
import { releaseMark, repositoryByName } from './snapshot.mjs'

export const CHANNEL = 'vanity'
const REPOSITORY = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/

// refOf is the link of a module of a showcase at tag, in the order of the
// contract.
export const refOf = ({ showcase, name, tag, module, mainPackages }) => ({ type: CHANNEL, showcase, name, tag, module, main_packages: mainPackages })

// link computes the link of the checkout at opts.path for opts.tag. opts:
// path, repository (owner/name), name, tag, showcase (the catalog
// repository the channel publishes into). deps: sourceClient or repo, cue,
// vet, localModule for tests. Returns { link, reason }: link null with the
// reason when there is none.
export async function link(opts, deps = {}) {
  const tag = opts.tag
  if (!tag) throw new UsageError('tag is required: the released tag to link')
  const showcase = opts.showcase
  if (!showcase) throw new UsageError('catalog-repository is required: the showcase the channel publishes into, owner/name')
  if (!REPOSITORY.test(showcase)) throw new UsageError(`catalog-repository ${showcase} is not owner/name`)
  const v = parseVersion(tag)
  if (!v) throw new UsageError(`tag ${tag}: release tags look like vX.Y.Z`)
  if (v.pre.length || !isStable(tag)) return { link: null, reason: `${tag} is a prerelease: the catalog keeps stable releases only` }
  // a release marked a draft or a prerelease is not published, so no link
  // either; a tag without a release is judged by its form alone
  const mark = deps.release !== undefined ? deps.release : deps.sourceClient ? await releaseMark(deps.sourceClient.rest, opts.repository, tag) : null
  if (mark) return { link: null, reason: `the release ${tag} is marked a ${mark}: the catalog keeps stable releases only` }
  const repository = opts.repository
  if (!repository || !REPOSITORY.test(repository)) throw new UsageError(`the repository ${repository} is not owner/name`)
  const repoName = repository.split('/')[1]
  const name = checkName(opts.name || repoName, opts.name ? null : repoName)
  const repo = deps.repo || (await repositoryByName(deps.sourceClient.rest, repository))
  if (!repo) throw new RefusedError(`${repository}: repository not found or not readable with the token`)
  if (repo.visibility !== 'public') return { link: null, reason: `${repository} is ${repo.visibility}: nothing private goes to the neighbours` }
  const root = deps.localModule ? opts.path : checkoutRoot(opts.path)
  if (!root) throw new RefusedError(`${opts.path}: not a git checkout; check out the tag at the workspace root first`)
  const local = (deps.localModule || localModule)(root, { scope: 'root', main: true })
  const ref = refOf({ showcase, name, tag, module: local.module, mainPackages: mainPackagesOf(local.module, local.mains || []) })
  // a module the contract does not read is no link, with its reason
  const problems = (deps.vet || vetValue)(deps.cue || (await ensureCue()), canonical(ref), '#VanityRef')
  if (problems.length) return { link: null, reason: `the link does not pass #VanityRef of the contract: ${problems.join(' ')}`, module: local.module }
  return { link: ref, reason: null, module: local.module }
}

// neighborsOf turns the input links (a JSON text of an array, or the array)
// into the neighbors of a card of showcase: each link passes #Neighbor of
// the contract, the link to showcase itself is dropped with a notice, and
// two links of one type and showcase refuse. Empty, the card has no
// neighbours, with a warning. A link of unknown form refuses: the
// publication stops before anything is written. deps: cue, vet, warn,
// notice.
export async function neighborsOf(links, showcase, deps = {}) {
  const warn = deps.warn || (() => {})
  const notice = deps.notice || (() => {})
  if (links === undefined || links === null || (typeof links === 'string' && links.trim() === '')) {
    warn('links: none given; the card has no neighbors')
    return []
  }
  let value = links
  if (typeof links === 'string') {
    try {
      value = JSON.parse(links)
    } catch {
      throw new RefusedError('links: not JSON; give the array the workflow collects with jq -s from .hub-links/*.json')
    }
  }
  if (!Array.isArray(value)) throw new RefusedError('links: not a JSON array; give the array the workflow collects with jq -s from .hub-links/*.json')
  if (!value.length) return []
  const cue = deps.cue || (await ensureCue())
  const problems = (deps.vetMany || vetMany)(
    cue,
    value.map((l, i) => [`links[${i}].json`, canonical(l)]),
    '#Neighbor',
  )
  if (problems.length) throw new RefusedError(`links: a link of a form the contract does not know:\n${problems.join('\n')}`)
  const own = showcase.toLowerCase()
  const out = []
  const seen = new Map()
  value.forEach((l, i) => {
    if (l.showcase.toLowerCase() === own) {
      notice(`links[${i}]: the link to ${l.showcase} itself; dropped`)
      return
    }
    const pair = `${l.type} ${l.showcase.toLowerCase()}`
    if (seen.has(pair)) throw new RefusedError(`links[${i}]: a second link of type ${l.type} to ${l.showcase} (links[${seen.get(pair)}] is the first); one channel per type and showcase`)
    seen.set(pair, i)
    out.push(l)
  })
  return out
}

// linkHub reads the files of a showcase checkout (path to bytes, as
// readCatalogDir gives them) and returns { "<repository_id>": link with
// repository }, every public card, keys in ascending order of the id.
// showcase: the repository of the checkout. An entry without a card (a
// module that is not public) gives none. Several modules of one repository
// give the link of the main one: the module whose name equals the
// repository name (ASCII case ignored), else the one with the newest tag, a
// tie by name; notice names the others.
export function linkHub(files, showcase, notice = () => {}) {
  if (!showcase || !REPOSITORY.test(showcase)) throw new UsageError(`--catalog-repository ${showcase}: the showcase of the checkout, owner/name`)
  const entries = new Map()
  for (const [p, b] of files) {
    if (!/^modules\/.+\.json$/.test(p)) continue
    const e = JSON.parse(Buffer.from(b).toString('utf8'))
    entries.set(e.module, e)
  }
  const byId = new Map()
  for (const [p, b] of files) {
    const at = /^catalog\/(.+)\/index\.json$/.exec(p)
    if (!at) continue
    const c = JSON.parse(Buffer.from(b).toString('utf8'))
    if (c.schema !== 1) continue
    const e = entries.get(c.module)
    if (!e || e.visibility !== 'public') continue
    // a card in the folder of another name is no one's link
    if (c.project?.name !== at[1] || e.name !== at[1]) {
      notice(`${p}: the card of ${JSON.stringify(c.project?.name ?? null)} in the folder of ${at[1]}; no link`)
      continue
    }
    const id = String(c.repository_id)
    if (!byId.has(id)) byId.set(id, [])
    byId.get(id).push({ name: e.name, card: c })
  }
  const out = {}
  for (const [id, all] of byId) {
    const main = mainOf(all)
    if (all.length > 1) notice(`${main.card.repository}: ${all.length} modules of one repository; the link is ${main.name}'s, not ${all.filter((x) => x !== main).map((x) => x.name).join(', ')}'s`)
    const c = main.card
    out[id] = { repository: c.repository, ...refOf({ showcase, name: main.name, tag: c.tag, module: c.module, mainPackages: c.main_packages }) }
  }
  return Object.fromEntries(Object.entries(out).sort((a, b) => Number(a[0]) - Number(b[0])))
}

// mainOf picks the main module of one repository among [{ name, card }].
export function mainOf(all) {
  const repoName = (c) => String(c.repository || '').split('/').pop()
  const lower = (s) => s.replace(/[A-Z]/g, (ch) => ch.toLowerCase())
  const byName = [...all].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  const named = byName.find((x) => lower(x.name) === lower(repoName(x.card)))
  if (named) return named
  const newer = (a, b) => (!b ? !!a : !!a && compareStable(a, b) > 0)
  let best = byName[0]
  for (const x of byName.slice(1)) if (newer(x.card.tag, best.card.tag)) best = x
  return best
}

export const linkBytes = (value) => canonical(value)
