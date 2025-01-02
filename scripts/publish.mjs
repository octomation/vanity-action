// Publishes a module's release into the showcase the caller names: one entry
// modules/<module path>.json, the module's card catalog/<name>/index.json
// (with thumb.png next to it) and the file of its version
// history/<name>/<tag>.json, written in one GitHub-signed commit on main,
// and one lightweight tag <name>--vX.Y.Z on that commit, once hugs.json of
// the showcase takes the records of this action and its PUB_VANITY admits
// the repository. The name is the repository's by ownership.yml of the
// showcase: the first publication claims its line in the same commit, a
// line of another repository refuses. No clone, no branch, nothing else.
// See README.md for the contract.

import { readFileSync } from 'node:fs'

import { canonical, card as cardOf, cardDir, cardPath, mainPackagesOf, packagesOf, picturePath } from './card.mjs'
import { coreOf } from './core.mjs'
import { historyDir, historyOf, historyPath, utcSecond } from './history.mjs'
import { neighborsOf } from './link.mjs'
import { ensureCue } from '@octolab/hugs/cue'
import { vet } from './schema.mjs'
import { inHost, readShowcase } from './showcase.mjs'
import { claim, FILE as OWNERSHIP, formatOwnership, heldBy, notHolder, OwnershipError, readOwnership } from './ownership.mjs'
import { report } from './describe.mjs'
import { admitted, VARIABLE } from './gate.mjs'
import { printNotice, printWarning } from './log.mjs'
import { client, encodePath, repositoryMetadata } from './github.mjs'
import { RefusedError, UsageError, checkoutRoot, git } from './go.mjs'
import { commitFiles, releaseMark, releaseOf, repoOf } from './snapshot.mjs'
import {
  byteSort,
  catalogProgress,
  catalogTag,
  checkCatalog,
  checkEntry,
  checkName,
  compareStable,
  entryPath,
  format,
  identity,
  isName,
  localModule,
  majorProblem,
  MODULES,
  parseEntry,
  parseVersion,
  resolveScope,
  SCHEMA,
} from './entry.mjs'

export const ATTEMPTS = 5
// written_by of the records when the caller names no writer: this action at
// the version of its package.json
const WRITER = `octomation/vanity-action@v${JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version}`

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const refuse = (message) => {
  throw new RefusedError(message)
}
const backoff = (attempt) => 1000 * 2 ** (attempt - 1) + Math.floor(Math.random() * 500)

// --- the source: the caller's repository and its release tag ---------------------

// releaseCommit requires the tag to be annotated, signed and verified by GitHub,
// and returns the commit it points at.
async function releaseCommit(rest, repository, tag) {
  const fix = `replace it with an annotated tag signed by a key of your GitHub account: git tag -s ${tag}`
  const ref = await rest('GET', `/repos/${encodePath(repository)}/git/ref/tags/${encodePath(tag)}`)
  if (!ref) refuse(`${repository}: tag ${tag} not found`)
  if (ref.object.type !== 'tag') refuse(`${tag}: a lightweight tag; release tags are annotated and signed, ${fix}`)
  const obj = await rest('GET', `/repos/${encodePath(repository)}/git/tags/${ref.object.sha}`)
  if (!obj) refuse(`${tag}: tag object ${ref.object.sha} not found`)
  // the signature covers the tag object, whose own name must be the version:
  // a ref may point at an object signed for another tag
  if (obj.tag !== tag) refuse(`${tag}: the ref points at the tag object of ${JSON.stringify(obj.tag)}; ${fix}`)
  if (obj.object?.type !== 'commit') refuse(`${tag}: points at a ${obj.object?.type}, not a commit; ${fix}`)
  if (!obj.verification?.verified) {
    refuse(`${tag}: GitHub does not verify its signature (${obj.verification?.reason || 'unsigned'}); ${fix}`)
  }
  return obj.object.sha
}

// --- the catalog ------------------------------------------------------------------

async function headOf(rest, catalog) {
  const ref = await rest('GET', `/repos/${catalog}/git/ref/heads/main`)
  if (!ref) refuse(`${catalog}: no main branch, or the token can't read it`)
  return ref.object.sha
}

// catalogState reads main: its head, every file under modules/, the files
// of the module's card directory (its own files, not those of a nested name
// such as catalog/<name>/<segment>/) and ownership.yml (null when there is
// none, false when it is not a regular file). Anything else under catalog/
// is not the action's business.
async function catalogState(rest, catalog, blobs, name) {
  const oid = await headOf(rest, catalog)
  const tree = await rest('GET', `/repos/${catalog}/git/trees/${oid}?recursive=1`)
  if (!tree) refuse(`${catalog}@${oid}: tree not found`)
  if (tree.truncated) refuse(`${catalog}@${oid}: the tree is too large to read in one request`)
  const files = new Map()
  const card = new Map()
  let ownership = null
  const own = `${cardDir(name)}/`
  const ownHistory = `${historyDir(name)}/`
  const mark = `revoked/${name}.json`
  const read = async (item) => {
    if (!blobs.has(item.sha)) {
      const blob = await rest('GET', `/repos/${catalog}/git/blobs/${item.sha}`)
      if (!blob) refuse(`${catalog}: blob ${item.sha} of ${item.path} not found`)
      blobs.set(item.sha, Buffer.from(blob.content, blob.encoding === 'utf-8' ? 'utf8' : 'base64'))
    }
    return blobs.get(item.sha)
  }
  for (const item of tree.tree) {
    if (item.type === 'tree') continue
    if (item.path === OWNERSHIP) {
      ownership = item.type === 'blob' && item.mode !== '120000' ? await read(item) : false
      continue
    }
    const mine = (item.path.startsWith(own) && !item.path.slice(own.length).includes('/')) || (item.path.startsWith(ownHistory) && !item.path.slice(ownHistory.length).includes('/')) || item.path === mark
    if (mine) {
      // a card file that is not a regular file is replaced like any other
      card.set(item.path, item.type === 'blob' && item.mode !== '120000' ? await read(item) : null)
      continue
    }
    if (!item.path.startsWith(`${MODULES}/`)) continue
    if (item.type !== 'blob' || item.mode === '120000') {
      files.set(item.path, Buffer.from(`not a regular file (${item.type} ${item.mode})`))
      continue
    }
    files.set(item.path, await read(item))
  }
  return { oid, files, card, ownership }
}

// owning decides the name by ownership.yml at the head the commit is built
// on: a missing or unreadable file and a line of another repository refuse;
// so do records of the name (ids, read fail closed) that its line, or the
// claim, would not cover: the showcase is inconsistent, a maintainer fixes
// it. Returns null when the line is this repository's as it stands, else
// { bytes, notice }: the file with the line claimed or its label rewritten,
// written in the same commit as the records.
export function owning(catalog, ownership, name, records, id, label) {
  if (ownership === false) refuse(`${catalog}: ${OWNERSHIP} is not a regular file; a maintainer repairs it`)
  let entries
  try {
    entries = readOwnership(ownership, { isName })
  } catch (err) {
    if (err instanceof OwnershipError) refuse(`${catalog}: ${err.message}`)
    throw err
  }
  const c = claim(entries, name, id, label)
  if (c.status === 'held') refuse(heldBy(name, c.entry))
  const line = entries.get(name)
  for (const r of records) {
    if (line && String(r.id) !== line.id) refuse(`${catalog}: ${notHolder(r.path, r.id, name, line)}`)
    if (!line && r.id !== id) refuse(`${catalog}: ${r.path} is of repository ${r.id}, and ${OWNERSHIP} has no line of ${name}; the showcase is inconsistent, a maintainer fixes it`)
  }
  return c.status === 'yours' ? null : { bytes: Buffer.from(formatOwnership(c.entries)), notice: c.notice }
}

// tagCommit returns the commit a catalog tag points at, or null.
async function tagCommit(rest, catalog, tag) {
  const ref = await rest('GET', `/repos/${catalog}/git/ref/tags/${encodePath(tag)}`)
  if (!ref) return null
  if (ref.object.type === 'commit') return ref.object.sha
  const obj = await rest('GET', `/repos/${catalog}/git/tags/${ref.object.sha}`)
  return obj?.object?.type === 'commit' ? obj.object.sha : refuse(`${catalog}: tag ${tag} does not point at a commit`)
}

// entryAt reads the module's entry at a ref, or null. Above 1 MB the contents
// API returns no content (encoding none): the blob API reads it by its sha.
async function entryAt(rest, catalog, module, ref) {
  const res = await rest('GET', `/repos/${catalog}/contents/${encodePath(entryPath(module))}?ref=${encodeURIComponent(ref)}`)
  if (!res || res.type !== 'file') return null
  let content = res.content
  let encoding = res.encoding
  if (encoding !== 'base64') {
    const blob = await rest('GET', `/repos/${catalog}/git/blobs/${res.sha}`)
    if (!blob) return null
    content = blob.content
    encoding = blob.encoding
  }
  try {
    return JSON.parse(Buffer.from(content, encoding === 'utf-8' ? 'utf8' : 'base64').toString('utf8'))
  } catch {
    return null
  }
}

// onMain reports whether a commit is reachable from the head of main.
async function onMain(rest, catalog, sha, head) {
  if (sha === head) return true
  const cmp = await rest('GET', `/repos/${catalog}/compare/${sha}...${head}`)
  return cmp?.status === 'ahead' || cmp?.status === 'identical'
}

// publication finds the commit on main, at or before head, that wrote the
// given version of the module: the oldest commit of the newest run of commits
// whose entry holds that version.
async function publication(rest, catalog, module, version, head) {
  const path = encodeURIComponent(entryPath(module))
  let found = null
  // the whole history of the entry: one commit per change of this module
  for (let page = 1; ; page++) {
    const commits = await rest('GET', `/repos/${catalog}/commits?sha=${head}&path=${path}&per_page=100&page=${page}`)
    for (const c of commits || []) {
      const e = await entryAt(rest, catalog, module, c.sha)
      if (e?.version === version) {
        found = { sha: c.sha, entry: e, verified: !!c.commit?.verification?.verified }
      } else if (found) {
        return found
      }
    }
    if (!commits || commits.length < 100) break
  }
  return found
}

// requireVerified waits for GitHub to report the commit as verified: an
// unverified commit is never tagged.
async function requireVerified(rest, catalog, oid, wait) {
  for (let attempt = 1; attempt <= 6; attempt++) {
    const c = await rest('GET', `/repos/${catalog}/commits/${oid}`)
    if (c?.commit?.verification?.verified) return
    if (attempt < 6) await wait(2000 * attempt)
  }
  refuse(`${catalog}@${oid}: GitHub does not report the commit as verified; refusing to tag it`)
}

// createTag creates the catalog tag; when it exists already (a concurrent run
// of the same release), it is accepted only on the same commit or on a commit
// on main that publishes the same release.
async function createTag(rest, catalog, tag, oid, module, same) {
  try {
    await rest('POST', `/repos/${catalog}/git/refs`, { ref: `refs/tags/${tag}`, sha: oid })
    return oid
  } catch (err) {
    if (err.status !== 422) throw err
  }
  const existing = await tagCommit(rest, catalog, tag)
  if (!existing) refuse(`${catalog}: creating ${tag} failed, and the tag doesn't exist`)
  if (existing === oid) return oid
  const published = await entryAt(rest, catalog, module, existing)
  if (!published || !same(published) || !(await onMain(rest, catalog, existing, await headOf(rest, catalog)))) {
    refuse(`${tag} was created concurrently on ${existing} with another release`)
  }
  return existing
}

const sameRepository = (a, b) => a.toLowerCase() === b.toLowerCase()

const isStale = (err) =>
  (err.graphql || []).some((e) => e.type === 'STALE_DATA' || /expected branch to point to/i.test(e.message || ''))

const CREATE_COMMIT = `
mutation ($input: CreateCommitOnBranchInput!) {
  createCommitOnBranch(input: $input) {
    commit { oid url }
  }
}`

// diff is a line diff of two small texts, for the log.
export function diff(before, after) {
  const a = before ? before.split('\n') : []
  const b = after.split('\n')
  if (a.length * b.length > 4e6) return [...a.map((l) => `- ${l}`), ...b.map((l) => `+ ${l}`)].join('\n')
  const n = a.length
  const m = b.length
  const lcs = Array.from({ length: n + 1 }, () => new Int32Array(m + 1))
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1])
  const out = []
  let i = 0
  let j = 0
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) {
      out.push(`  ${a[i]}`)
      i++
      j++
    } else if (j < m && (i >= n || lcs[i][j + 1] >= lcs[i + 1][j])) out.push(`+ ${b[j++]}`)
    else out.push(`- ${a[i++]}`)
  }
  return out.join('\n')
}

// --- publish ------------------------------------------------------------------------

// publish runs one publication. opts: workspace, token, githubToken,
// sourceTag, sourceSha, callerRepository, repositoryId, catalog, name,
// packages, links, dryRun, writtenBy. deps replace the API clients, the listing of
// the module and the files of the commit, cue, logging and waiting in tests
// and in the offline mode.
export async function publish(opts, deps = {}) {
  const log = deps.log || console.log
  const notice = deps.notice || printNotice(log)
  const warn = deps.warn || printWarning(log)
  const wait = deps.wait || sleep
  const cat = deps.catalogClient || client(opts.token)
  const src = deps.sourceClient || client(opts.githubToken)
  // the catalog is the caller's choice: no default, a workflow names its hub
  const catalog = opts.catalog
  const tag = opts.sourceTag
  const caller = opts.callerRepository
  if (!caller || !/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(caller)) throw new UsageError(`the caller repository ${caller} is not owner/name`)
  if (!catalog) throw new UsageError('catalog-repository is required: the catalog to publish into, owner/name')
  if (!/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(catalog)) throw new UsageError(`catalog-repository ${catalog} is not owner/name`)

  // an invalid tag fails only after the skips below: a generated project may
  // push any v* tag
  const v = parseVersion(tag)
  if (v?.pre.length) {
    notice(`${tag} is a prerelease: the catalog keeps stable releases only, nothing to publish`)
    return { decision: 'skip', changed: false, 'catalog-commit': '' }
  }
  // a GitHub release marked a draft or a prerelease is not a stable release
  // either; a tag without a release is judged by its form alone
  const mark = v ? await releaseMark(src.rest, caller, tag) : null
  if (mark) {
    notice(`the release ${tag} is marked a ${mark}: the catalog keeps stable releases only, nothing to publish`)
    return { decision: 'skip', changed: false, 'catalog-commit': '' }
  }

  if (opts.name) checkName(opts.name)
  if (!['auto', 'all', 'root'].includes(opts.packages || 'auto')) throw new UsageError(`packages must be auto, all or root, not ${opts.packages}`)
  const meta = await repositoryMetadata(src.rest, caller)
  if (opts.repositoryId && Number(opts.repositoryId) !== meta.id) {
    refuse(`${caller} has id ${meta.id}, but the workflow runs in repository ${opts.repositoryId}`)
  }
  const scope = resolveScope(opts.packages || 'auto', meta.visibility)

  const root = deps.localModule ? opts.workspace : checkoutRoot(opts.workspace)
  if (!root) refuse(`${opts.workspace}: not a git checkout; check out the repository at the workspace root first`)
  const head = deps.head || git(root, ['rev-parse', 'HEAD'])
  if (opts.sourceSha && opts.sourceSha !== head) refuse(`source-sha ${opts.sourceSha} is not the checked out commit ${head}`)

  // all packages are listed whatever the scope: with packages auto, a
  // published release keeps the scope it was published with
  const local = (deps.localModule || localModule)(root, { commit: head, scope: 'all', main: true })

  // A project generated from a template keeps the template's job. It has
  // nothing to publish while its module path is outside the catalog, or is
  // still the template's own: a warning and a green run, never a failure.
  // Checked before the release tag, which such a project may not sign.
  const skip = (message) => {
    warn(message)
    log('decision: skip')
    return { decision: 'skip', changed: false, module: local.module, 'entry-path': '', 'catalog-commit': '', 'catalog-tag': '', 'card-path': '' }
  }
  // the showcase, before anything is decided: hugs.json names its type, the
  // contract it accepts and its site, whose host is the host of its modules
  const showcase = deps.showcase || (await readShowcase(cat.rest, catalog))
  if (showcase.problem) refuse(showcase.problem)
  const host = showcase.host
  if (!inHost(local.module, host)) {
    return skip(`${local.module} is not a module of ${host}, the site of ${catalog}: nothing to publish. Remove the vanity job, or declare a ${host} module path in go.mod.`)
  }
  if (meta.template) {
    const claimed = await entryAt(cat.rest, catalog, local.module, 'main')
    if (claimed && sameRepository(claimed.repository, `https://github.com/${meta.template}`) && !sameRepository(claimed.repository, `https://github.com/${caller}`)) {
      return skip(`${local.module} belongs to ${meta.template}, the template this repository was generated from: nothing to publish. Rename the module in go.mod, or remove the vanity job.`)
    }
  }

  if (!v) throw new UsageError(`tag ${tag}: release tags look like vX.Y.Z`)
  const name = checkName(opts.name || caller.split('/')[1], opts.name ? null : caller.split('/')[1])
  const released = deps.releaseCommit ? await deps.releaseCommit(caller, tag) : await releaseCommit(src.rest, caller, tag)
  if (released !== head) refuse(`${tag} points at ${released}, but the checkout is at ${head}; check out the tag`)
  const problem = majorProblem(local.module, tag)
  if (problem) refuse(problem)
  const entryFor = (s) => ({
    schema: SCHEMA,
    name,
    module: local.module,
    repository: `https://github.com/${caller}`,
    branch: meta.branch,
    visibility: meta.visibility,
    scope: s,
    packages: s === 'root' ? [''] : local.packages,
    topics: byteSort(new Set(meta.topics)),
    version: tag,
    commit: local.commit,
  })
  const entry = entryFor(scope)
  // the release itself must be valid now; the repository metadata only when
  // an entry is written, so that it never fails a retry
  const problems = checkEntry({ ...entry, repository: 'https://github.com/o/r', branch: 'main', visibility: 'public', topics: [] })
  if (problems.length) refuse(problems.join('; '))
  // sameRelease compares a published entry with this release: with packages
  // auto, in the scope it was published with, so a visibility change never
  // fails a retry
  const sameRelease = (published) => {
    const s = opts.packages === 'auto' || !opts.packages ? published.scope : scope
    return identity(published) === identity(s === 'all' || s === 'root' ? entryFor(s) : entry)
  }
  const path = entryPath(entry.module)
  const ctag = catalogTag(name, tag)
  const base = { module: entry.module, 'entry-path': path, name, scope, packageCount: entry.packages.length, version: tag }
  log(`${entry.module} ${tag} (${name}): scope ${scope}, ${entry.packages.length} package(s), commit ${entry.commit}`)

  // the name of the entry on main comes before the gate: a module published
  // under another name is refused with its own fix first. The repository is
  // left to the loop: a retry of a published release from a moved
  // repository stays green there.
  const owned = await entryAt(cat.rest, catalog, entry.module, 'main')
  if (typeof owned?.name === 'string' && owned.name !== name) {
    refuse(`${entry.module} is published under the name ${owned.name}, not ${name}; set the name input to ${owned.name}, or a maintainer renames it`)
  }

  // the gate, before anything is written or decided: a dry run and a retry
  // read it too, and a gate that cannot be read refuses. It admits the
  // repository by its id, nothing else: that the module and its name are
  // this repository's is the rule of the catalog, held below on the files
  // the commit would leave
  const gate = await admitted({ rest: cat.rest, catalog, repository: caller, repositoryId: meta.id })
  if (gate.status !== 'admitted') refuse(gate.reason)
  log(`${catalog} admits ${caller} (repository ${meta.id})`)
  // the owner's to do: a warning under the variable's name
  if (gate.warning) warn(gate.warning, { title: VARIABLE, command: gate.command })

  // the card, built and checked once, when the entry is written: the core
  // of the release and the fields of the channel. A
  // module that is not public gets none: the catalog is public.
  const public_ = meta.visibility === 'public'
  // the links of the neighbours, checked by the contract before anything is
  // written: a link of unknown form or a second channel of one type and
  // showcase refuses, the link to this showcase is dropped
  const neighbors = public_ ? await neighborsOf(opts.links, catalog, { cue: deps.cue, vetMany: deps.vetMany, warn, notice }) : []
  if (!public_) log(`${caller} is ${meta.visibility}: the catalog is public, the module gets an entry and no card`)
  let built = null
  let release_ = null
  // cardOfRelease builds the card of the release next to the entry whose
  // packages it lists: the entry main holds after this run
  const cardOfRelease = async (packages) => {
    if (built && JSON.stringify(built.card.packages) === JSON.stringify(packagesOf(entry.module, packages))) return built
    if (!release_) {
      const repo = repoOf(await src.rest('GET', `/repos/${encodePath(caller)}`))
      const release = await releaseOf(src.rest, caller, tag, { sha: head })
      const files = (deps.files || commitFiles)(root, head)
      const { core, diagnostics } = coreOf({ repo, release, ...files })
      // Invalid series or guides stop publication in coreOf. Other card
      // diagnostics leave the affected field null and explain why.
      report(name, diagnostics, warn)
      release_ = { core, files }
    }
    const { core, files } = release_
    const record = cardOf({ core, profile: 'published', writtenBy: opts.writtenBy || WRITER, name, module: entry.module, mainPackages: mainPackagesOf(entry.module, local.mains || []), packages, neighbors })
    const bytes = canonical(record)
    // the contract, before anything is written: the card the showcase's
    // site reads is never unchecked
    const cue = deps.cue || (await ensureCue())
    const problems = (deps.vet || vet)(cue, bytes, '#VanityRecord')
    if (problems.length) refuse(`the card does not pass #VanityRecord of the contract:\n${problems.join('\n')}`)
    built = { card: record, bytes: Buffer.from(bytes), thumb: core.thumb ? files.thumb : null }
    return built
  }

  const blobs = new Map()
  const done = (decision, fields) => {
    const out = { ...base, decision, changed: false, 'catalog-commit': '', 'catalog-tag': '', 'card-path': '', 'history-path': '', ...fields }
    log(`decision: ${decision}${opts.dryRun ? ' (dry run, nothing written)' : ''}`)
    return out
  }
  const hpath = historyPath(name, tag)
  const now = () => utcSecond((deps.now ? deps.now() : new Date()).toISOString())
  // heldHistory parses the version file of this tag on main, or null
  const heldHistory = (state) => {
    const b = state.card.get(hpath)
    if (!b) return null
    try {
      return JSON.parse(b.toString('utf8'))
    } catch {
      return null
    }
  }
  // dateOf is when a catalog commit was made: listed_at of a version file
  // written after the version's catalog tag
  const dateOf = async (sha) => {
    const c = await cat.rest('GET', `/repos/${catalog}/commits/${sha}`)
    const d = c?.commit?.committer?.date
    return d ? utcSecond(d) : now()
  }

  for (let attempt = 1; ; attempt++) {
    // A published release is frozen: its tag either holds this release or
    // the run fails. Checked on every attempt: a concurrent run may have
    // finished in between.
    const tagged = await tagCommit(cat.rest, catalog, ctag)
    if (tagged) {
      const published = await entryAt(cat.rest, catalog, entry.module, tagged)
      if (!published || published.name !== name) {
        refuse(`${ctag} already exists on ${tagged} for another module: the name ${name} belongs to another module, set the name input`)
      }
      if (!sameRelease(published)) {
        refuse(`${ctag} already exists on ${tagged} with another release of ${entry.module}; a published release is frozen, ship a new version`)
      }
      if (!(await onMain(cat.rest, catalog, tagged, await headOf(cat.rest, catalog)))) {
        refuse(`${ctag} points at ${tagged}, which is not on main of ${catalog}; a maintainer has to look at it`)
      }
      if (published.repository.toLowerCase() !== entry.repository.toLowerCase()) {
        warn(`${ctag} was published from ${published.repository}, not ${entry.repository}`)
      }
      log(`${ctag} is already published on ${tagged}`)
    }

    const state = await catalogState(cat.rest, catalog, blobs, name)
    const raw = state.files.get(path)
    let current = null
    if (raw) {
      const { entry: e, errors } = parseEntry(raw, path)
      if (errors.length) refuse(`${catalog}: ${errors.join('; ')}; a maintainer has to fix it`)
      current = e
    }
    if (tagged && !current) refuse(`${ctag} exists, but main of ${catalog} holds no ${path}; a maintainer has to look at it`)
    if (current) {
      // a renamed or transferred repository keeps its id, and GitHub answers
      // its old name with it: the same entity, whose card follows the new
      // name. An entry a maintainer moved to another repository answers
      // with another id (or none)
      let renamed = false
      if (current.repository.toLowerCase() !== entry.repository.toLowerCase()) {
        const was = /^https:\/\/github\.com\/(.+)$/.exec(current.repository)?.[1]
        const old = was ? await src.rest('GET', `/repos/${encodePath(was)}`).catch(() => null) : null
        renamed = old?.id === meta.id
      }
      if (renamed) log(`${entry.module}: ${current.repository} is ${entry.repository} now, the same repository ${meta.id}; the entry keeps its URL, the card follows`)
      if (!renamed && current.repository.toLowerCase() !== entry.repository.toLowerCase()) {
        // a retry of a published release stays green: the maintainer's move
        // stands, and the card is not this repository's to rewrite
        if (tagged) {
          warn(`${entry.module} is claimed by ${current.repository} now; ${ctag} stays, nothing is republished from ${entry.repository}`)
          return done('unchanged', { 'catalog-tag': ctag })
        }
        refuse(`${entry.module} is claimed by ${current.repository}; a maintainer moves it to ${entry.repository}`)
      }
      if (current.name !== entry.name) {
        refuse(`${entry.module} is published under the name ${current.name}, not ${entry.name}; set the name input to ${current.name}, or a maintainer renames it`)
      }
      // keep the stored spelling: a module never changes repository here; a
      // renamed one takes its new name with its next version
      if (!renamed || !current.version || compareStable(tag, current.version) <= 0) entry.repository = current.repository
    }
    if (state.card.has(`revoked/${name}.json`)) refuse(`${name} is revoked in ${catalog}; a maintainer lifts the revocation first`)

    const heldH = heldHistory(state)

    const order = current?.version ? compareStable(tag, current.version) : 1
    const additions = []
    const deletions = []
    const put = (p, bytes, held) => {
      if (held && Buffer.from(held).equals(bytes)) return false
      additions.push({ path: p, contents: Buffer.from(bytes).toString('base64') })
      log(`${p}:\n${diff(held ? Buffer.from(held).toString('utf8') : '', Buffer.from(bytes).toString('utf8'))}`)
      return true
    }
    // the records of the name on main are read before any branch writes or
    // deletes one: the files of its versions, then its card. A record that
    // is not a regular file, or does not read, is never replaced or deleted:
    // whose it is can't be told. Whose the name is, ownership.yml says: a
    // repository recreated under the same name is another repository
    const records = []
    for (const [p, b] of state.card) {
      if (!p.startsWith(`${historyDir(name)}/`) || p.slice(historyDir(name).length + 1).includes('/')) continue
      if (!b) refuse(`${p} is not a regular file; a maintainer repairs it`)
      let other
      try {
        other = JSON.parse(Buffer.from(b).toString('utf8'))
      } catch {
        other = null
      }
      if (!other || typeof other !== 'object' || Array.isArray(other)) refuse(`${p} is not a JSON object; a maintainer repairs it`)
      if (!Number.isSafeInteger(other.repository_id) || other.repository_id <= 0) refuse(`${p} names no repository_id of a repository; a maintainer repairs it`)
      records.push({ path: p, id: other.repository_id })
    }
    if (state.card.has(cardPath(name))) {
      const b = state.card.get(cardPath(name))
      let held = null
      try {
        held = b ? JSON.parse(Buffer.from(b).toString('utf8')) : null
      } catch {
        held = null
      }
      const id = held && typeof held === 'object' && !Array.isArray(held) ? held.repository_id : undefined
      if (!Number.isSafeInteger(id) || id <= 0) refuse(`${cardPath(name)} is not a card whose repository can be read; a maintainer repairs it`)
      records.push({ path: cardPath(name), id })
    }
    const claimed = owning(catalog, state.ownership, name, records, meta.id, caller)

    // a card is public: a module that is not any more loses it, its picture
    // and its files of history (the catalog is public)
    const dropPrivate = () => {
      for (const p of state.card.keys()) {
        if (p.startsWith('revoked/')) continue
        deletions.push({ path: p })
        log(`${p}: removed, the module is ${entry.visibility}; a card is public`)
      }
    }
    // the history of this version, built from what the card says about it
    const historyFor = async (c, held) => {
      // the version file of this tag: its sha never changes
      if (held && held.sha !== entry.commit) refuse(`${hpath} holds ${tag} at ${held.sha}, this release is ${entry.commit}; a published release is frozen`)
      const listedAt = held ? (held.listed_at ?? null) : tagged ? await dateOf(tagged) : now()
      const h = historyOf(c, { listedAt })
      const bytes = Buffer.from(canonical(h))
      const problems = (deps.vet || vet)(deps.cue || (await ensureCue()), bytes, '#VanityVersion')
      if (problems.length) refuse(`${hpath} does not pass #VanityVersion of the contract:\n${problems.join('\n')}`)
      return bytes
    }

    let decision
    if (order < 0) {
      // an older version: its file of history only; the entry, the
      // card and the catalog tags stay. A version that reached main once
      // must be the same release.
      const pub = await publication(cat.rest, catalog, entry.module, tag, state.oid)
      if (pub && !sameRelease(pub.entry)) {
        refuse(`${entry.module} ${tag} was published on ${pub.sha} with another commit, scope or packages; a published release is frozen, ship a new version`)
      }
      if (!public_) {
        notice(`${entry.module} ${tag} is older than ${current.version}, and the module is ${meta.visibility}: no file of history`)
        return done('history', {})
      }
      // a version file lies next to its card: a public entry without one (a
      // publisher on an old pin) gets it from a repeat of its current version
      if (!state.card.get(cardPath(name))) refuse(`${cardPath(name)} is missing, so ${hpath} would have no card: publish ${current.version}, the current version, again first`)
      // a card that lags behind the entry stays; the file of this tag
      // takes the release as GitHub tells it now
      const card = await cardOfRelease(entry.packages)
      put(hpath, await historyFor({ ...card.card, profile: 'published' }, heldH), state.card.get(hpath))
      decision = 'history'
    } else if (order === 0) {
      // the current version again: the card and its file of history
      // from what GitHub tells now; the entry is the artifact and stays
      const pub = await publication(cat.rest, catalog, entry.module, tag, state.oid)
      if (!pub) refuse(`${entry.module} ${tag} is on main, but no commit on main wrote it; a maintainer has to look at it`)
      if (!sameRelease(pub.entry)) {
        refuse(`${entry.module} ${tag} was published on ${pub.sha} with another commit, scope or packages; a published release is frozen, ship a new version`)
      }
      if (identity(current) !== identity(pub.entry)) {
        refuse(`${entry.module} ${tag} on main holds another commit, scope or packages than its publication ${pub.sha}; a published release is frozen, a maintainer has to look at it`)
      }
      // the entry is the artifact and stays, but for its visibility: a card
      // is only for a public entry, so the entry follows GitHub there and the
      // card follows it (a module turned public or private between runs).
      // Branch and topics wait for the next release.
      if (current.visibility !== entry.visibility) {
        log(`${path}: ${current.visibility} is ${entry.visibility} now; the entry follows, the artifact stays`)
        put(path, Buffer.from(format({ ...current, visibility: entry.visibility })), raw)
      } else if (format(current) !== format(entry)) log(`${path}: the repository metadata changed since ${tag} was published; the entry is the artifact and stays`)
      decision = 'again'
    } else {
      // a new version: the entry, the card, its file of history, the tag
      const bytes = format(entry)
      const files = new Map(state.files)
      files.set(path, Buffer.from(bytes))
      const errors = checkCatalog(files, host)
      if (errors.length) refuse(`the catalog with this entry is invalid: ${errors.join('; ')}`)
      // the contract, before anything is written: the entry is #VanityEntry
      const problems = (deps.vet || vet)(deps.cue || (await ensureCue()), bytes, '#VanityEntry')
      if (problems.length) refuse(`${path} does not pass #VanityEntry of the contract:\n${problems.join('\n')}`)
      base.progress = catalogProgress(files).text
      log(`${base.progress}${opts.dryRun ? ' (with this release)' : ''}`)
      put(path, Buffer.from(bytes), raw)
      decision = 'publish'
    }

    if (order >= 0) {
      if (public_) {
        // the card lists the packages of the entry main holds after this
        // run: the new one, or the published one of this version again
        const card = await cardOfRelease(order > 0 ? entry.packages : current.packages)
        const cpath = cardPath(name)
        const ppath = picturePath(name)
        const hbytes = await historyFor(card.card, heldH)
        put(cpath, card.bytes, state.card.get(cpath))
        if (card.thumb) {
          const picture = state.card.get(ppath)
          if (!picture || !picture.equals(card.thumb)) additions.push({ path: ppath, contents: card.thumb.toString('base64') })
          log(`${ppath}: ${card.thumb.length} bytes${picture && picture.equals(card.thumb) ? ', unchanged' : ''}`)
        } else if (state.card.has(ppath)) {
          deletions.push({ path: ppath })
          log(`${ppath}: removed, the release has no picture that passes the check`)
        }
        put(hpath, hbytes, state.card.get(hpath))
      } else dropPrivate()
    }

    // the card of the current version and its file agree after this run
    //, whatever the branch: checked on the files as the commit would
    // leave them; a card that lags behind its entry binds no file
    {
      const after = (p) => {
        if (deletions.some((x) => x.path === p)) return null
        const a = additions.findLast((x) => x.path === p)
        const b = a ? Buffer.from(a.contents, 'base64') : (state.card.get(p) ?? state.files.get(p))
        return b ? JSON.parse(Buffer.from(b).toString('utf8')) : null
      }
      const c = after(cardPath(name))
      const e = after(path)
      const h = c?.tag && c.tag === e?.version ? after(historyPath(name, c.tag)) : null
      if (c && h) {
        const want = historyOf(c, {})
        const differ = ['profile', 'repository_id', 'tag', 'sha', 'published_at', 'slogan', 'links', 'notes', 'written_by', 'module', 'main_packages'].filter((k) => JSON.stringify(k === 'links' ? { release: h.links?.release } : h[k]) !== JSON.stringify(want[k]))
        if (differ.length) refuse(`${historyPath(name, c.tag)} would differ from ${cardPath(name)} in ${differ.join(', ')}; a maintainer has to look at it`)
      }
    }

    // the line of the name, claimed or relabelled, goes with the records
    if (claimed) {
      put(OWNERSHIP, claimed.bytes, state.ownership)
      if (opts.dryRun) log(`would write ${OWNERSHIP}: ${claimed.notice}`)
    }

    const cpath = public_ ? cardPath(name) : ''
    const outPaths = { 'card-path': order >= 0 ? cpath : '', 'history-path': public_ ? hpath : '' }
    if (!additions.length && !deletions.length) {
      log(`${entry.module} ${tag}: nothing changed`)
      return done('unchanged', { ...outPaths, 'catalog-tag': tagged ? ctag : '' })
    }
    // the decision says what the run wrote: a version published again whose
    // record changed is a publish as well; the commit and the log tell
    // the two apart
    const outcome = decision === 'again' ? 'publish' : decision
    if (opts.dryRun) return done(outcome, { ...outPaths, progress: base.progress })

    const packages = scope === 'root' ? 'root (1 package)' : `all (${entry.packages.length} packages)`
    const verb = { publish: 'publish', again: 'republish', history: 'add the history of' }[decision]
    let created
    try {
      const data = await cat.graphql(CREATE_COMMIT, {
        input: {
          branch: { repositoryNameWithOwner: catalog, branchName: 'main' },
          message: {
            headline: `chore(${name}): ${verb} ${tag}`,
            body: [
              `Source: ${caller}@${entry.commit} (${tag})`,
              `Module: ${entry.module}`,
              `Scope: ${packages}`,
              public_ ? (order >= 0 ? `Card: ${cpath}${built?.thumb ? ` with ${picturePath(name)}` : ''}` : 'Card: unchanged, an older version') : 'Card: none, the module is not public',
              ...(public_ ? [`History: ${hpath}`] : []),
              ...(claimed ? [`Ownership: ${claimed.notice}`] : []),
              `Written-by: ${opts.writtenBy || WRITER}`,
            ].join('\n'),
          },
          expectedHeadOid: state.oid,
          fileChanges: deletions.length ? { additions, deletions } : { additions },
        },
      })
      created = data.createCommitOnBranch.commit
    } catch (err) {
      if (!isStale(err)) throw err
      if (attempt >= ATTEMPTS) refuse(`main of ${catalog} kept moving; ${ATTEMPTS} attempts failed, run it again`)
      log(`main moved while publishing (attempt ${attempt}); retrying`)
      await wait(backoff(attempt))
      continue
    }

    await requireVerified(cat.rest, catalog, created.oid, wait)
    if (claimed) notice(claimed.notice)
    // a repeat never tags: the catalog tag belongs to the first publication
    if (decision !== 'publish') {
      log(`${decision === 'history' ? 'added the history in' : 'published again in'} ${created.url}`)
      return done(outcome, { ...outPaths, changed: true, 'catalog-commit': created.oid, 'catalog-tag': decision === 'again' && tagged ? ctag : '' })
    }
    const oid = await createTag(cat.rest, catalog, ctag, created.oid, entry.module, (e) => identity(e) === identity(entry))
    log(`published ${created.url} as ${ctag}`)
    return done('publish', { ...outPaths, changed: true, 'catalog-commit': oid, 'catalog-tag': ctag, progress: base.progress })
  }
}
