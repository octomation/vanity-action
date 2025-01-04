// check: before the tag, on the working copy, with zero network calls. It
// reads repository metadata from an explicit local JSON input (event-file or
// repository-file), prints the entry the release would publish and the
// preview of the card, prints the warnings about what the project provides,
// and refuses what the release would publish wrong: a form error, a
// repository identity mismatch against GITHUB_REPOSITORY or
// GITHUB_REPOSITORY_ID, the tag, the module path, or a package the card
// could not list. The host of the module path is taken from go.mod as it is:
// publish holds it to the site of the showcase. Admission (PUB_VANITY) and
// ownership.yml stay enforced by publish and vet. It writes nothing.

import { workingGuide } from '@octolab/hugs/project'
import { cardPath, mainPackagesOf, preview } from './card.mjs'
import { coreOf, outsideDictionary } from './core.mjs'
import { report } from './describe.mjs'
import { buildEntry, checkName, compareStable, entryPath, isStable, majorProblem, normalizePackages, parseVersion, resolveScope } from './entry.mjs'
import { checkRepositoryIdentity, EventInputError, loadRepository, REPOSITORY, validateRepository } from './event.mjs'
import { printWarning } from './log.mjs'
import { RefusedError, UsageError, git, listMainPackages, listPackages, modulePath, checkoutRoot } from './go.mjs'
import { workingFiles } from './snapshot.mjs'

export const MAX_TOPICS = 20
const AXIS_PREFIXES = ['kind--', 'theme--', 'family--', 'series--', 'status--']

// localLatestStable is the newest stable vX.Y.Z tag in the local git
// repository at dir, or null when there is none (or dir is not a git repo).
// When module is given, only tags compatible with its major version are
// considered (vN.x.y for a /vN suffix, v0.x.y / v1.x.y without one).
export function localLatestStable(dir, module = '') {
  let out
  try {
    out = git(dir, ['tag', '--list', 'v*'])
  } catch {
    return null
  }
  let best = null
  for (const line of out.split('\n')) {
    const name = line.trim()
    if (!isStable(name)) continue
    if (module && majorProblem(module, name)) continue
    if (!best || compareStable(name, best) > 0) best = name
  }
  return best
}

// nextPatch is the tag check assumes when none is given: the patch after
// the latest local stable tag, v0.1.0 (vN.0.0 on a /vN path) for the first one.
export function nextPatch(latest, module = '') {
  if (!latest) {
    const major = /\/v([2-9]|[1-9][0-9]+)$/.exec(module)?.[1]
    return major ? `v${major}.0.0` : 'v0.1.0'
  }
  const v = parseVersion(latest)
  return `v${v.major}.${v.minor}.${v.patch + 1n}`
}

// occupancy tells how many of the 20 topics are taken and how many the
// declarations still need.
export function occupancy(topics, diagnostics) {
  const used = topics.length
  const missing = diagnostics.filter((d) => d.class === 'warning' && d.code === 'no-declaration' && ['project.kind', 'project.theme'].includes(d.field)).length
  const short = Math.max(0, used + missing - MAX_TOPICS)
  return { used, missing, short, text: `topics: ${used} of ${MAX_TOPICS} taken; the declarations need ${missing} more${short ? `, ${short} short of room` : ''}` }
}

// check runs one pure, zero-network check on the working copy at opts.path.
// opts:
// - path: working copy directory (defaults to process.cwd())
// - eventFile / repositoryFile (mutually exclusive, one required unless deps.repo is given)
// - allowStdin, stdin: enable '-' for eventFile/repositoryFile in CLI
// - repository: optional owner/name cross-check (GITHUB_REPOSITORY / --repository)
// - repositoryId: optional numeric id cross-check (GITHUB_REPOSITORY_ID)
// - name: module short name (defaults to repo name)
// - packages: 'auto' | 'all' | 'root'
// - tag: optional release tag vX.Y.Z (empty resolves from local git tags / v0.1.0 / vN.0.0)
// deps (for tests): repo, listPackages, listMainPackages, workingFiles, commit, log, warn.
export function check(opts = {}, deps = {}) {
  const log = deps.log || console.log
  const warn = deps.warn || printWarning(log)
  const root = opts.path || process.cwd()

  if (opts.repository && !REPOSITORY.test(opts.repository)) {
    throw new UsageError(`the repository ${opts.repository} is not owner/name`)
  }

  let repo
  try {
    if (deps.repo !== undefined) {
      if (opts.eventFile || opts.repositoryFile) {
        throw new UsageError('repo cannot be combined with event-file or repository-file')
      }
      repo = validateRepository(deps.repo, 'repository', { requireVisibility: true })
    } else {
      repo = loadRepository({
        eventFile: opts.eventFile,
        repositoryFile: opts.repositoryFile,
        cwd: root,
        allowStdin: opts.allowStdin === true,
        stdin: opts.stdin,
        requireVisibility: true,
      })
    }
  } catch (err) {
    if (err instanceof EventInputError) throw new UsageError(err.message)
    throw err
  }

  if (typeof repo.default_branch !== 'string' || !repo.default_branch) {
    throw new UsageError('repository: default_branch is required and must be a non-empty string')
  }

  const repository = repo.full_name
  const repoName = repository.split('/')[1]
  const name = checkName(opts.name || repoName, opts.name ? null : repoName)
  const scope = resolveScope(opts.packages || 'auto', repo.visibility)

  let tag = opts.tag || ''
  if (tag) {
    const v = parseVersion(tag)
    if (!v || v.pre.length || !isStable(tag)) {
      throw new RefusedError(`tag ${tag}: the catalog publishes stable releases, vX.Y.Z`)
    }
  }

  // like publish: only a module with go.mod at the root of its repository
  checkoutRoot(root)
  const module = modulePath(root)
  if (!tag) {
    const latest = localLatestStable(root, module)
    tag = nextPatch(latest, module)
    log(latest ? `tag: ${tag}, the patch after ${latest}; before every tag run check with that tag` : `tag: ${tag}, the first release; name another one in the input tag`)
  }
  const problem = majorProblem(module, tag)
  if (problem) throw new RefusedError(problem)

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
  const previewGuide = () => (repo.visibility === 'public' ? workingGuide(root) : undefined)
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
    if (repo.fork && !p.upstream) {
      log('project.upstream is null: repository is a fork, but parent.full_name is not in the input; publish reads it from the GitHub API')
    }
  }

  const identityRefusals = checkRepositoryIdentity(repo, {
    repository: opts.repository,
    repositoryId: opts.repositoryId,
  })
  const formRefusals = card ? diagnostics.filter((d) => d.class === 'form-error').map((d) => `${d.field}: ${d.code}${d.detail ? ` (${d.detail})` : ''}`) : []
  const refusals = [...identityRefusals, ...formRefusals]
  if (card && (repo.topics.some((t) => AXIS_PREFIXES.some((p) => t.startsWith(p))) || diagnostics.some((d) => d.field.startsWith('project.') && ['kind', 'theme', 'family', 'series', 'status'].includes(d.field.slice(8))))) {
    log(occupancy(repo.topics, diagnostics).text)
  }

  const out = { decision: refusals.length ? 'refuse' : 'pass', module, name, version: tag, 'entry-path': entryPath(module), 'card-path': repo.visibility === 'public' ? cardPath(name) : '', entry, preview: view, diagnostics }
  if (refusals.length) {
    const err = new RefusedError(`check refuses ${tag}:\n${refusals.map((r) => `- ${r}`).join('\n')}`)
    err.out = out
    throw err
  }
  log('decision: pass')
  return out
}
