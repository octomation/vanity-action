// describe: the initial fill of a catalog. Run
// once, locally, by the owner or an agent at the owner's request, when the
// catalog is prepared; its result is committed like any edit of the hub.
// It reads the catalog from the working copy and writes its changes there
// (fill.mjs); it never commits to the catalog itself.
// It writes a derived card for every public module that has none, or has an
// old derived one, with the neighbours the links files of the other channels
// give, and the files of history of the versions the catalog already held.
// A published card is never touched: the catalog does not follow the
// repositories, a publisher publishes again. A module whose name has no
// line in ownership.yml gets one, for the repository of its card; a line
// of another repository fails the module. A showcase without the file gets
// one, seeded from its records first; a name left without a line is named
// as a warning, which vet refuses. One failing module does
// not stop the others; the catalog with every change passes vet before
// anything is written.

import { remoteGuide } from '@octolab/hugs/project'
import { canonical, card, cardPath, CARD_SCHEMA, CARDS, mainPackagesOf, picturePath } from './card.mjs'
import { coreOf } from './core.mjs'
import { historyOf, historyPath, HISTORY } from './history.mjs'
import { neighborsOf } from './link.mjs'
import { ensureCue } from '@octolab/hugs/cue'
import { vetFiles } from './vet.mjs'
import { isName, MODULES, parseEntry } from './entry.mjs'
import { claim, FILE as OWNERSHIP, formatOwnership, heldBy, noLine, OwnershipError, readOwnership } from './ownership.mjs'
import { RefusedError, UsageError } from './go.mjs'
import { annotation, printWarning, TOPIC } from './log.mjs'
import { apiSnapshot, cloneArtifact, releaseOf, repositoryById, repositoryByName } from './snapshot.mjs'

// seedOwnership gives the lines the records of a showcase without
// ownership.yml hold: the repository_id of each card, file of a version and
// mark, labelled by the card's repository, else by the repository the
// entry names. A name whose records name two repositories refuses: a
// maintainer decides whose it is. A name whose records carry no id (an
// entry alone) gets no line here; describing it claims one.
export function seedOwnership(files) {
  const ids = new Map()
  const labels = new Map()
  const add = (name, id) => {
    if (!Number.isSafeInteger(id) || id <= 0) return
    if (!ids.has(name)) ids.set(name, new Set())
    ids.get(name).add(id)
  }
  const read = (bytes) => {
    try {
      const v = JSON.parse(Buffer.from(bytes).toString('utf8'))
      return v && typeof v === 'object' && !Array.isArray(v) ? v : null
    } catch {
      return null
    }
  }
  for (const [path, bytes] of files) {
    const v = read(bytes)
    if (!v) continue
    if (path.startsWith(`${MODULES}/`)) {
      const label = /^https:\/\/github\.com\/([^/]+\/[^/]+)$/.exec(v.repository ?? '')?.[1]
      if (typeof v.name === 'string' && label && !labels.has(v.name)) labels.set(v.name, label)
      continue
    }
    const m = /^catalog\/(.+)\/index\.json$/.exec(path) || /^history\/(.+)\/v[0-9]+\.[0-9]+\.[0-9]+\.json$/.exec(path) || /^revoked\/(.+)\.json$/.exec(path)
    if (!m) continue
    add(m[1], v.repository_id)
    if (path.startsWith('catalog/') && typeof v.repository === 'string') labels.set(m[1], v.repository)
  }
  const out = new Map()
  for (const [name, set] of ids) {
    if (set.size > 1) throw new OwnershipError(`${OWNERSHIP} is missing, and the records of ${name} name the repositories ${[...set].join(', ')}: a maintainer writes the line of ${name}`)
    if (labels.has(name) && isName(name)) out.set(name, { id: String([...set][0]), label: labels.get(name) })
  }
  return out
}

// cardsByModule indexes the cards of the catalog by their module.
function cardsByModule(files) {
  const out = new Map()
  for (const [path, bytes] of files) {
    if (!new RegExp(`^${CARDS}/.+/index\\.json$`).test(path)) continue
    try {
      const c = JSON.parse(bytes.toString('utf8'))
      if (typeof c?.module === 'string') out.set(c.module, { path, card: c })
    } catch {
      // the schema check names a broken card; describe rewrites by module
    }
  }
  return out
}

// linksFor finds the links of one repository in the links files of the
// neighbours, each { "<repository_id>": link with repository }: by
// repository_id, else by owner/name without ASCII case; one link per file,
// in the order of the files.
export function linksFor(files, id, repository) {
  const out = []
  for (const byId of files || []) {
    let l = byId[String(id)]
    if (!l) l = Object.values(byId).find((x) => typeof x?.repository === 'string' && x.repository.toLowerCase() === String(repository).toLowerCase())
    if (!l) continue
    const { repository: _, ...link } = l
    out.push(link)
  }
  return out
}

// describe runs over the catalog. opts: catalog (the showcase repository,
// owner/name), host (of its site), links (the links files of the
// neighbours), name (one module, optional),
// writtenBy, dryRun. deps: state() for the files of
// the catalog ({ oid, files }), commit(changes, message) that writes the
// changes, the source client that reads GitHub, artifact(repository, ref,
// { scope }) to list a module, versions(entry) for the versions the catalog
// held ([{ tag, commit, listed_at? }]), cue, vet, log, warn.
export async function describe(opts, deps = {}) {
  const log = deps.log || console.log
  const warn = deps.warn || printWarning(log)
  const error = deps.error || ((m) => log(annotation('error', m, TOPIC)))
  const src = deps.sourceClient || deps.catalogClient
  const artifact = deps.artifact || cloneArtifact
  const catalog = opts.catalog
  if (!catalog || !/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(catalog)) throw new UsageError(`catalog-repository ${catalog} is not owner/name`)
  if (typeof deps.state !== 'function' || typeof deps.commit !== 'function') throw new UsageError('describe needs the catalog: state() and commit(), as the local run gives them')

  const state = await deps.state()
  // the names the showcase holds: a broken file stops describe before
  // anything is decided; a missing one is seeded from the records
  const ownedBefore = state.files.get(OWNERSHIP) ?? null
  let owners
  try {
    owners = ownedBefore === null ? seedOwnership(state.files) : readOwnership(ownedBefore, { isName })
  } catch (err) {
    if (err instanceof OwnershipError) throw new RefusedError(`${err.message}; nothing is written`)
    throw err
  }
  const cards = cardsByModule(state.files)
  const entries = []
  const unreadable = []
  for (const [path, bytes] of state.files) {
    if (!path.startsWith(`${MODULES}/`)) continue
    const { entry, errors } = parseEntry(bytes, path)
    if (errors.length) {
      error(`${path}: ${errors.join('; ')}; a maintainer has to fix it`)
      unreadable.push(`${path}: ${errors.join('; ')}`)
      continue
    }
    if (opts.name && entry.name !== opts.name) continue
    entries.push(entry)
  }
  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  if (opts.name && !entries.length) throw new RefusedError(`${catalog} has no entry named ${opts.name}`)

  const files = new Map(state.files)
  const changes = []
  const described = []
  const skipped = []
  const failed = opts.name ? [] : [...unreadable]
  for (const entry of entries) {
    const held = cards.get(entry.module)
    try {
      if (files.has(`revoked/${entry.name}.json`)) {
        // a revoked module keeps its entry for the import path, nothing else
        skipped.push(`${entry.name}: revoked`)
        log(`${entry.name}: skipped, revoked`)
        continue
      }
      // fillHistory writes the files of history of the versions the
      // catalog held: the file of the card's tag from the card,
      // older ones derived from the publisher's tags. A published file
      // stays; of a published card (kept), only missing files are written.
      const fillHistory = async (entry, card, onlyMissing) => {
        let wrote = false
        const versions = deps.versions ? await deps.versions(entry) : [{ tag: card.tag, commit: card.sha }]
        for (const v of versions) {
          const hpath = historyPath(entry.name, v.tag)
          const had = files.get(hpath)
          if (had && onlyMissing) continue
          let prev = null
          try {
            prev = had ? JSON.parse(had.toString('utf8')) : null
          } catch {
            prev = null
          }
          if (prev?.profile === 'published') continue
          let h
          try {
            h = v.tag === card.tag ? historyOf(card, { listedAt: v.listed_at }) : await olderVersion(entry, { card }, v, { src, artifact, writtenBy: opts.writtenBy })
          } catch (err) {
            warn(`${entry.name} ${v.tag}: no file of history, ${err.message}`)
            continue
          }
          if (!h) continue
          const hb = Buffer.from(canonical(h))
          if (!had || !had.equals(hb)) {
            files.set(hpath, hb)
            changes.push({ path: hpath, bytes: hb })
            wrote = true
          }
        }
        return wrote
      }
      const result = await one(entry, held, { src, artifact, warn, writtenBy: opts.writtenBy, links: opts.links, catalog, cue: deps.cue })
      if (result.kept) {
        // a published card stays as it is; its missing files of
        // history are written all the same, and so is the line of its
        // name when there is none, for the repository of the card
        const label = /^https:\/\/github\.com\/([^/]+\/[^/]+)$/.exec(entry.repository)?.[1]
        const c = owners.has(entry.name) || !label ? null : claim(owners, entry.name, result.kept.repository_id, label)
        if (c) owners = c.entries
        const wrote = result.kept.tag ? await fillHistory(entry, result.kept, true) : false
        if (wrote || c) described.push(entry.name)
        else skipped.push(`${entry.name}: ${result.skip}`)
        log(`${entry.name}: kept, ${result.skip}${wrote ? '; its missing files of history written' : ''}`)
        if (c) log(c.notice)
        continue
      }
      if (result.remove) {
        // a card is public: the module is not any more
        // and its files of history go with it: the catalog is public
        const own = `${HISTORY}/${entry.name}/`
        const history = [...files.keys()].filter((p) => p.startsWith(own) && !p.slice(own.length).includes('/'))
        for (const p of [held.path, held.path.replace(/index\.json$/, 'thumb.png'), ...history]) {
          if (!files.has(p)) continue
          files.delete(p)
          changes.push({ path: p, delete: true })
        }
        described.push(entry.name)
        log(`${entry.name}: ${result.remove}`)
        continue
      }
      if (result.skip) {
        skipped.push(`${entry.name}: ${result.skip}`)
        log(`${entry.name}: skipped, ${result.skip}`)
        continue
      }
      // the name is the repository's by ownership.yml: a line of another
      // repository fails the module, no line is claimed, a stale label is
      // rewritten
      const owned = claim(owners, entry.name, result.card.repository_id, result.repository)
      if (owned.status === 'held') throw new RefusedError(heldBy(entry.name, owned.entry))
      const path = cardPath(entry.name)
      const bytes = Buffer.from(canonical(result.card))
      const before = files.get(path)
      let changed = owned.status !== 'yours'
      owners = owned.entries
      if (held && held.path !== path) {
        // a renamed entry: the card and its picture leave the old directory
        for (const p of [held.path, held.path.replace(/index\.json$/, 'thumb.png')]) {
          if (!files.has(p)) continue
          files.delete(p)
          changes.push({ path: p, delete: true })
        }
        changed = true
      }
      if (!before || !before.equals(bytes)) {
        files.set(path, bytes)
        changes.push({ path, bytes })
        changed = true
      }
      const ppath = picturePath(entry.name)
      if (result.thumb) {
        const pic = files.get(ppath)
        if (!pic || !pic.equals(result.thumb)) {
          files.set(ppath, result.thumb)
          changes.push({ path: ppath, bytes: result.thumb })
          changed = true
        }
      } else if (files.has(ppath)) {
        files.delete(ppath)
        changes.push({ path: ppath, delete: true })
        changed = true
      }
      if (result.card.tag && (await fillHistory(entry, result.card, false))) changed = true
      if (changed) described.push(entry.name)
      log(`${entry.name}: case ${result.case}, ${result.card.profile}${result.card.tag ? ` ${result.card.tag}` : ', no version'}${changed ? '' : ', unchanged'}`)
      if (owned.notice) log(owned.notice)
    } catch (err) {
      if (err instanceof UsageError) throw err
      failed.push(`${entry.name}: ${err.message}`)
      error(`${entry.name}: ${err.message}`)
    }
  }

  const out = { decision: 'describe', changed: false, 'catalog-commit': '', described: described.join(','), skipped: skipped.join('\n'), failed: failed.join('\n') }
  log(`described ${described.length}, unchanged ${entries.length - described.length - skipped.length - failed.length}, skipped ${skipped.length}, failed ${failed.length}`)
  const ownership = Buffer.from(formatOwnership(owners))
  if (!ownedBefore || !Buffer.from(ownedBefore).equals(ownership)) {
    files.set(OWNERSHIP, ownership)
    changes.push({ path: OWNERSHIP, bytes: ownership })
  }
  if (!changes.length) return out

  // the check of the working copy, before anything is written: a refusal
  // writes nothing at all
  const cue = deps.cue || (await ensureCue())
  // a card of a newer contract is kept as it is and not checked against the
  // contract this action knows (case 2), nor are its version files
  const all = vetFiles(cue, files, { host: opts.host, ...(deps.vetCatalog ? { vetCatalog: deps.vetCatalog } : {}) })
  // a name describe left without a line (a private module, a revoked one,
  // a module that failed) blocks the check of the showcase, not describe:
  // it is named, and a maintainer adds its line
  const unlined = all.filter((p) => p.endsWith(noLine('')))
  for (const p of unlined) warn(`${p}; the check of the showcase refuses it until a maintainer adds the line`)
  const problems = all.filter((p) => !unlined.includes(p))
  if (problems.length) throw new RefusedError(`the catalog with these cards does not pass vet; nothing is written:\n${problems.join('\n')}`)
  if (opts.dryRun) {
    for (const c of changes) log(`would ${c.delete ? 'delete' : 'write'} ${c.path}`)
    return out
  }
  const message = {
    headline: described.length === 1 ? `chore(${described[0]}): describe` : `chore: describe ${described.length} cards`,
    body: [...described.map((n) => `- ${n}`), '', `Described-by: ${opts.writtenBy}`].join('\n'),
  }
  const oid = await deps.commit(changes, message)
  return { ...out, changed: true, 'catalog-commit': oid || '' }
}

// transition is what describe does with the record of one entity: previous is the card held or null, version the version of the
// artifact (the entry's version, null for a seed), snapshot the snapshot on
// that version or null when the repository has no such tag, packages the
// paths of the entry's packages the card lists. Returns
// { action, record, diagnostics }; action is written, replaced-by-derived,
// skipped (a schema newer than this action knows) or
// untouched (a refusal for this entity, with refusal); kept (a published
// card).
export function transition({ previous, version, snapshot, name, module, mains = [], packages, writtenBy }) {
  if (previous && Number.isInteger(previous.schema) && previous.schema > CARD_SCHEMA) {
    return { action: 'skipped', record: previous, reason: `the card has schema ${previous.schema}, newer than this action knows (${CARD_SCHEMA})` }
  }
  // a published card is its publisher's: untouched
  if (previous?.schema === CARD_SCHEMA && previous.profile === 'published') return { action: 'kept', record: previous }
  // case 3: everything else gets a derived card, written whole
  if (!snapshot) return { action: 'untouched', record: previous, refusal: version ? `no tag ${version}` : 'no snapshot' }
  const { core, diagnostics } = coreOf(snapshot)
  const record = card({ core, profile: 'derived', writtenBy, name, module, mainPackages: mainPackagesOf(module, mains), packages })
  return { action: previous ? 'replaced-by-derived' : 'written', record, diagnostics }
}

// one decides the card of one entry: { case, card, thumb } or { skip }.
// gone explains a repository the token of the catalog does not see: deleted,
// or closed (a private repository answers 404 to GITHUB_TOKEN of the catalog).
// It names the module, never the id: the id may be one of a private
// repository, and the log of a public hub is public.
const gone = (name) => `the repository of ${name} (by its repository_id) is not found: deleted, or private and invisible to the catalog's token; the card stays until the next publish removes it (a private module) or rewrites it, or a maintainer removes the card`

// unnamed explains an entry whose repository the token does not see: the
// entry is public in the catalog, so its repository may be named.
const unnamed = (entry) => `${entry.repository}, the repository of the entry of ${entry.name}, is not found: deleted, or private and invisible to the token; no card is written`

// byId reads a repository by its id; an error names the module and the
// status, never the path: the id may be one of a private repository.
async function byId(rest, id, name) {
  try {
    return await repositoryById(rest, id)
  } catch (err) {
    throw new RefusedError(`the repository of ${name} (by its repository_id) could not be read: ${err.status ? `HTTP ${err.status}` : 'no answer'}; the card stays`)
  }
}

// byEntry reads the repository an entry names, https://github.com/owner/name.
async function byEntry(rest, entry) {
  const name = /^https:\/\/github\.com\/([^/]+\/[^/]+)$/.exec(entry.repository)?.[1]
  if (!name) throw new RefusedError(`${entry.name}: the entry names ${entry.repository}, not a repository on github.com`)
  try {
    return await repositoryByName(rest, name)
  } catch (err) {
    throw new RefusedError(`${entry.repository}, the repository of the entry of ${entry.name}, could not be read: ${err.status ? `HTTP ${err.status}` : 'no answer'}`)
  }
}

async function one(entry, held, { src, artifact, warn, writtenBy, links, catalog, cue }) {
  if (entry.visibility !== 'public') {
    // a published card is the publisher's even here: publish of the
    // private module or revoke takes it away, describe keeps it
    if (held?.card?.schema === CARD_SCHEMA && held.card.profile === 'published') return { skip: `${entry.visibility}: the published card stays; the next publish of the module or revoke takes it away` }
    if (held && !(Number.isInteger(held.card?.schema) && held.card.schema > CARD_SCHEMA)) return { remove: `${entry.visibility}: a card is public; the derived card is removed` }
    return { skip: `${entry.visibility}: a card is public, this module gets none` }
  }
  const previous = held?.card ?? null
  const base = { previous, version: entry.version, name: entry.name, module: entry.module, packages: entry.packages, writtenBy }
  if (previous && Number.isInteger(previous.schema) && previous.schema > CARD_SCHEMA) return { skip: transition({ ...base, snapshot: null }).reason }

  // a published card is the publisher's: describe never touches it.
  // One behind the entry (a publisher on an old pin) is a warning of the
  // hub's check; the next publication on the new pin rewrites it
  if (previous?.schema === CARD_SCHEMA && previous.profile === 'published') {
    if (previous.tag !== entry.version) warn(`${entry.name}: the published card of ${previous.tag ?? '(no version)'} is behind the entry ${entry.version ?? '(no version)'}; the next publication rewrites it`)
    return { kept: previous, skip: 'a published card: describe leaves it to its publisher' }
  }

  // the repository of the module: a derived card's by its repository_id,
  // which a rename or a transfer keeps; a module with no card yet by the
  // repository its entry names, which GitHub answers with its id even after
  // a rename. The gate is not read: it admits publishers, and describe
  // publishes nothing of theirs
  let repo
  if (Number.isSafeInteger(previous?.repository_id)) {
    repo = await byId(src.rest, previous.repository_id, entry.name)
    if (!repo) throw new RefusedError(gone(entry.name))
  } else {
    repo = await byEntry(src.rest, entry)
    if (!repo) throw new RefusedError(unnamed(entry))
  }
  if (repo.private) return previous ? { remove: `${repo.full_name} is private now: a card is public; the card is removed` } : { skip: `${repo.full_name} is private: a card is public, this module gets none` }
  const tag = entry.version
  let release = null
  if (tag) {
    release = await releaseOf(src.rest, repo.full_name, tag)
    if (!release) throw new RefusedError(`${repo.full_name} has no tag ${tag}, the version of the entry`)
    if (release.sha !== entry.commit) throw new RefusedError(`${repo.full_name} ${tag} points at ${release.sha}, the entry at ${entry.commit}`)
  }
  const snapshot = await apiSnapshot(src.rest, repo, tag, release)
  const listed = await artifact(repo.full_name, tag ?? repo.default_branch, { scope: 'root' })
  if (listed.module !== entry.module) warn(`${entry.name}: go.mod at ${tag ?? repo.default_branch} declares ${listed.module}, the entry ${entry.module}`)
  if (tag && listed.commit && listed.commit !== entry.commit) throw new RefusedError(`${repo.full_name} ${tag} checked out at ${listed.commit}, the entry at ${entry.commit}`)
  snapshot.guideFile = await remoteGuide(src.rest, repo.full_name, tag ? entry.commit : listed.commit)
  const t = transition({ ...base, snapshot, mains: listed.mains })
  // the neighbours as the links files of the other channels give them; a
  // set the contract refuses is left out with a warning
  if (links) {
    try {
      t.record.neighbors = await neighborsOf(linksFor(links, repo.id, repo.full_name), catalog, { cue })
    } catch (err) {
      warn(`${entry.name}: no neighbors, ${err.message}`)
    }
  }
  report(entry.name, t.diagnostics, warn)
  renamed(entry, repo, warn)
  return { case: 3, card: t.record, thumb: t.record.thumb ? snapshot.thumb : null, repository: repo.full_name }
}

// olderVersion builds the derived file of history of a version older than
// the card's: the release of the publisher's tag and the packages
// main of a checkout of it; the commit must be the one the catalog held.
async function olderVersion(entry, result, v, { src, artifact, writtenBy }) {
  const repository = result.card.repository
  const release = await releaseOf(src.rest, repository, v.tag)
  if (!release) throw new RefusedError(`${repository} has no tag ${v.tag}`)
  if (v.commit && release.sha !== v.commit) throw new RefusedError(`${repository} ${v.tag} points at ${release.sha}, the catalog held ${v.commit}`)
  const listed = await artifact(repository, v.tag, { scope: 'root' })
  if (listed.commit && listed.commit !== release.sha) throw new RefusedError(`${repository} ${v.tag} checked out at ${listed.commit}, the tag at ${release.sha}`)
  const { core } = coreOf({ repo: { ...REPO_STUB, id: result.card.repository_id, full_name: repository }, release, readme: null, thumb: null })
  const c = { profile: 'derived', repository_id: result.card.repository_id, tag: v.tag, sha: release.sha, published_at: core.published_at, slogan: core.slogan, links: { release: core.links.release }, written_by: writtenBy, module: listed.module, main_packages: mainPackagesOf(listed.module, listed.mains || []) }
  return historyOf(c, { listedAt: v.listed_at })
}
const REPO_STUB = { description: null, homepage: null, topics: [], is_template: false, archived: false, fork: false, parent: null, license: null, default_branch: 'main', private: false, visibility: 'public' }

function renamed(entry, repo, warn) {
  if (entry.repository.toLowerCase() !== `https://github.com/${repo.full_name}`.toLowerCase()) {
    warn(`${entry.name}: the entry names ${entry.repository}, repository ${repo.id} is ${repo.full_name} now`)
  }
}

// report prints the warnings and form errors, one line each.
export function report(name, diagnostics, warn) {
  for (const d of diagnostics) warn(`${name}: ${d.field}: ${d.class === 'form-error' ? 'form error' : 'warning'} ${d.code}${d.detail ? ` (${d.detail})` : ''}`)
}

