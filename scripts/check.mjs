// check: before the tag, on the working copy. It prints
// the entry the release would publish and the preview of the card, prints
// the warnings about what the project provides, and refuses what the release would publish
// wrong: a form error, the tag, the module path, a package the card could
// not list, the admission when a token of the catalog is given, and a name
// that ownership.yml of the showcase gives to another repository. The
// host of the module path is taken from go.mod as it is: publish holds it to
// the site of the showcase. It writes nothing.

import { workingGuide } from '@octolab/hugs/project'
import { cardPath, mainPackagesOf, preview } from './card.mjs'
import { coreOf, outsideDictionary } from './core.mjs'
import { report } from './describe.mjs'
import { buildEntry, checkName, entryPath, isName, isStable, majorProblem, normalizePackages, parseVersion, resolveScope } from './entry.mjs'
import { admitted, VARIABLE } from './gate.mjs'
import { earlyCheck, UNCHECKED } from './ownership.mjs'
import { printWarning } from './log.mjs'
import { RefusedError, UsageError, git, listMainPackages, listPackages, modulePath, checkoutRoot } from './go.mjs'
import { repositoryByName, workingFiles } from './snapshot.mjs'

export const MAX_TOPICS = 20
const AXIS_PREFIXES = ['kind--', 'theme--', 'family--', 'series--', 'status--']

// occupancy tells how many of the 20 topics are taken and how many the
// declarations still need.
export function occupancy(topics, diagnostics) {
  const used = topics.length
  const missing = diagnostics.filter((d) => d.class === 'warning' && d.code === 'no-declaration' && ['project.kind', 'project.theme'].includes(d.field)).length
  const short = Math.max(0, used + missing - MAX_TOPICS)
  return { used, missing, short, text: `topics: ${used} of ${MAX_TOPICS} taken; the declarations need ${missing} more${short ? `, ${short} short of room` : ''}` }
}

// check runs on the working copy at opts.path. opts: path, repository
// (owner/name), name, packages, tag, catalog, token presence via deps.
// deps: sourceClient (reads the repository), catalogClient (with a token of
// the catalog, optional), raw (reads ownership.yml of a public showcase
// without a token; null: never), log, warn, files and listing for tests.
export async function check(opts, deps = {}) {
  const log = deps.log || console.log
  const warn = deps.warn || printWarning(log)
  const tag = opts.tag
  if (!tag) throw new UsageError('tag is required: check runs before the tag, name the tag the release will get')
  const v = parseVersion(tag)
  if (!v || v.pre.length || !isStable(tag)) throw new RefusedError(`tag ${tag}: the catalog publishes stable releases, vX.Y.Z`)
  const repository = opts.repository
  if (!repository || !/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(repository)) throw new UsageError(`the repository ${repository} is not owner/name`)
  const repoName = repository.split('/')[1]
  const name = checkName(opts.name || repoName, opts.name ? null : repoName)

  const repo = deps.repo || (await repositoryByName(deps.sourceClient.rest, repository))
  if (!repo) throw new RefusedError(`${repository}: repository not found or not readable with the token`)
  const root = opts.path
  // like publish: only a module with go.mod at the root of its repository
  checkoutRoot(root)
  const module = modulePath(root)
  const problem = majorProblem(module, tag)
  if (problem) throw new RefusedError(problem)
  const scope = resolveScope(opts.packages || 'auto', repo.visibility)
  const packages = scope === 'root' ? [''] : normalizePackages((deps.listPackages || listPackages)(root))
  const mains = (deps.listMainPackages || listMainPackages)(root)
  let commit = deps.commit
  if (!commit) {
    try {
      commit = git(root, ['rev-parse', 'HEAD'])
    } catch {
      commit = '0'.repeat(40)
    }
  }
  const entry = buildEntry({
    name,
    module,
    repository: `https://github.com/${repo.full_name}`,
    branch: repo.default_branch,
    visibility: repo.visibility,
    scope,
    packages,
    topics: repo.topics,
    version: tag,
    commit,
  })

  // no release yet: the core of the working copy without the release fields
  const { readme, thumb } = (deps.workingFiles || workingFiles)(root)
  const previewGuide = () => repo.visibility === 'public' ? workingGuide(root) : undefined
  const { core, diagnostics } = coreOf({ repo, release: null, readme, thumb, previewGuide })
  // the card's packages by the code publish writes them with
  const view = preview({ core, name, module, mainPackages: mainPackagesOf(module, mains), packages: entry.packages })

  log(`${entryPath(module)}:\n${JSON.stringify(entry, null, 2)}`)
  if (repo.visibility === 'public') log(`the card's preview (no profile, written_by, neighbors or release fields; the contract does not apply):\n${JSON.stringify(view, null, 2)}`)
  else log(`${repository} is ${repo.visibility}: the module gets an entry and no card`)
  // the warnings and form errors are about the card: a module that is not
  // public gets none, so they neither warn nor refuse
  const card = repo.visibility === 'public'
  if (card) report(name, diagnostics.filter((d) => d.class === 'warning'), warn)
  if (card) {
    // the axes as the card will carry them; a value outside the
    // dictionary in use is information, so a typo such as kind--clii shows
    const p = view.project
    log(`axes: kind ${p.kind ?? '—'}, theme ${p.theme ?? '—'}, family ${p.family ?? '—'}${p.series ? `, series ${p.series}` : ''}, status ${p.status ?? '—'}`)
    for (const [axis, value] of outsideDictionary(p)) log(`axes: ${axis} ${value} is outside the dictionary in use; carried as it is`)
  }

  const refusals = card ? diagnostics.filter((d) => d.class === 'form-error').map((d) => `${d.field}: ${d.code}${d.detail ? ` (${d.detail})` : ''}`) : []
  if (card && (repo.topics.some((t) => AXIS_PREFIXES.some((p) => t.startsWith(p))) || diagnostics.some((d) => d.field.startsWith('project.') && ['kind', 'theme', 'family', 'series', 'status'].includes(d.field.slice(8))))) {
    log(occupancy(repo.topics, diagnostics).text)
  }

  // the admission, when a token of the catalog is given
  let admission = 'not checked: no token of the catalog'
  if (deps.catalogClient && opts.catalog) {
    const gate = await admitted({ rest: deps.catalogClient.rest, catalog: opts.catalog, repository: repo.full_name, repositoryId: repo.id })
    if (gate.status !== 'admitted') refusals.push(gate.reason)
    else admission = `${opts.catalog} admits ${repo.full_name} (repository ${repo.id})`
    if (gate.warning) warn(gate.warning, { title: VARIABLE, command: gate.command })
  }
  log(`admission: ${admission}`)

  // whose the name is in the showcase now: ownership.yml, read without a
  // token from a public showcase, else with the token of the catalog or,
  // without one, the token that reads the repository. A file that cannot
  // be read is said, never passed in silence
  let ownership = null
  if (opts.catalog) {
    ownership = await earlyCheck({ showcase: opts.catalog, name, repositoryId: repo.id, isName, raw: deps.raw ?? null, rest: deps.catalogClient?.rest ?? deps.sourceClient?.rest ?? null })
    if (ownership.status === 'held' || ownership.status === 'invalid') refusals.push(ownership.message)
    else if (ownership.status === 'unreadable' || ownership.status === 'missing') warn(ownership.message)
    else log(`ownership: ${ownership.message}`)
  } else log(UNCHECKED)

  const out = { decision: refusals.length ? 'refuse' : 'pass', ownership: ownership?.status ?? null, module, name, 'entry-path': entryPath(module), 'card-path': repo.visibility === 'public' ? cardPath(name) : '', entry, preview: view, diagnostics }
  if (refusals.length) {
    const err = new RefusedError(`check refuses ${tag}:\n${refusals.map((r) => `- ${r}`).join('\n')}`)
    err.out = out
    throw err
  }
  log('decision: pass')
  return out
}
