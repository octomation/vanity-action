// link: what the vanity catalog tells its neighbours about a module, the lean
// link the OctoLab hubs exchange: the address of the
// module's page in the catalog and the commands that install it at the tag.
// vanity adds no fact of its own.
//
//   { "url": "https://go.octolab.org/toolset/maintainer/",
//     "install": [ { "id": "go-install", "command": "go install go.octolab.org/toolset/maintainer@v0.6.3" } ] }
//
// The address rule: https://<module path>/, the page the catalog serves at
// the import path (the module go.octolab.org itself: https://go.octolab.org/).
// The command rule: go install <package>@<tag> for each package main a user
// installs (the module root and cmd/<name>, card.mjs), in their order; a
// module without one gets go get <module>@<tag>.
//
// "No link" is null: a repository that is not public, a tag that is not a
// stable vX.Y.Z, a module outside go.octolab.org. link reads neither the
// catalog nor any other repository: the checkout and GET /repos of its own.
// linkHub prints the links of every public card of a catalog checkout, for
// the initial fill of the neighbours: one link per repository, the main
// module's.

import { canonical, mainPackagesOf } from './card.mjs'
import { checkName, compareStable, isStable, localModule, parseVersion } from './entry.mjs'
import { RefusedError, UsageError, checkoutRoot } from './go.mjs'
import { releaseMark, repositoryByName } from './snapshot.mjs'

export const HOST = 'go.octolab.org'
export const CHANNEL = 'vanity'

// urlOf is the page of a module in the catalog.
export const urlOf = (module) => `https://${module}/`

// installOf is the commands for a version; tag null (a module the catalog
// knows without a version) installs the latest.
export function installOf(module, mainPackages, tag) {
  const at = tag || 'latest'
  if (!mainPackages.length) return [{ id: 'go-get', command: `go get ${module}@${at}` }]
  return mainPackages.map((p) => ({ id: 'go-install', command: `go install ${p}@${at}` }))
}

export const linkOf = ({ module, mainPackages, tag }) => ({ url: urlOf(module), install: installOf(module, mainPackages, tag) })

const inCatalog = (module) => module === HOST || module.startsWith(`${HOST}/`)

// link computes the link of the checkout at opts.path for opts.tag. opts:
// path, repository (owner/name), tag. deps: sourceClient or repo, log,
// localModule for tests. Returns { link, reason }: link null with the reason
// when there is none.
export async function link(opts, deps = {}) {
  const tag = opts.tag
  if (!tag) throw new UsageError('tag is required: the released tag to link')
  const v = parseVersion(tag)
  if (!v) throw new UsageError(`tag ${tag}: release tags look like vX.Y.Z`)
  if (v.pre.length || !isStable(tag)) return { link: null, reason: `${tag} is a prerelease: the catalog keeps stable releases only` }
  // a release marked a draft or a prerelease is not published, so no link
  // either; a tag without a release is judged by its form alone
  const mark = deps.release !== undefined ? deps.release : deps.sourceClient ? await releaseMark(deps.sourceClient.rest, opts.repository, tag) : null
  if (mark) return { link: null, reason: `the release ${tag} is marked a ${mark}: the catalog keeps stable releases only` }
  const repository = opts.repository
  if (!repository || !/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(repository)) throw new UsageError(`the repository ${repository} is not owner/name`)
  if (opts.name) checkName(opts.name)
  const repo = deps.repo || (await repositoryByName(deps.sourceClient.rest, repository))
  if (!repo) throw new RefusedError(`${repository}: repository not found or not readable with the token`)
  if (repo.visibility !== 'public') return { link: null, reason: `${repository} is ${repo.visibility}: nothing private goes to the neighbours` }
  const root = deps.localModule ? opts.path : checkoutRoot(opts.path)
  if (!root) throw new RefusedError(`${opts.path}: not a git checkout; check out the tag at the workspace root first`)
  const local = (deps.localModule || localModule)(root, { scope: 'root', main: true })
  if (!inCatalog(local.module)) return { link: null, reason: `${local.module} is not a ${HOST} module` }
  return { link: linkOf({ module: local.module, mainPackages: mainPackagesOf(local.module, local.mains || []), tag }), reason: null, module: local.module }
}

// linkHub reads the files of a catalog checkout (path to bytes, as
// readCatalogDir gives them) and returns { "<repository_id>": link with
// repository }, every public card, keys in ascending order of the id. An
// entry without a card (a module that is not public) gives none. Several
// modules of one repository give the link of the main one: the module whose
// name equals the repository name (ASCII case ignored), else the one with
// the newest tag, a tie by name; notice names the others.
export function linkHub(files, notice = () => {}) {
  const entries = new Map()
  for (const [p, b] of files) {
    if (!/^modules\/.+\.json$/.test(p)) continue
    const e = JSON.parse(Buffer.from(b).toString('utf8'))
    entries.set(e.module, e)
  }
  const byId = new Map()
  for (const [p, b] of files) {
    if (!/^cards\/.+\/index\.json$/.test(p)) continue
    const c = JSON.parse(Buffer.from(b).toString('utf8'))
    if (c.schema !== 1) continue
    const e = entries.get(c.module)
    if (!e || e.visibility !== 'public') continue
    const id = String(c.repository_id)
    if (!byId.has(id)) byId.set(id, [])
    byId.get(id).push({ name: e.name, card: c })
  }
  const out = {}
  for (const [id, all] of byId) {
    const main = mainOf(all)
    if (all.length > 1) notice(`${main.card.repository}: ${all.length} modules of one repository; the link is ${main.name}'s, not ${all.filter((x) => x !== main).map((x) => x.name).join(', ')}'s`)
    const c = main.card
    out[id] = { repository: c.repository, ...linkOf({ module: c.module, mainPackages: c.main_packages, tag: c.tag }) }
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
