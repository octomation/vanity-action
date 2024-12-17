// describe: the initial fill of a catalog. Run
// once, locally, by the owner or an agent at the owner's request, when the
// catalog is prepared; its result is committed like any edit of the hub.
// It writes a derived card for every public module that has none, or has an
// old derived one, with the neighbours the links files of the other hubs
// give, and the files of history of the versions the catalog already held.
// A published card is never touched: the catalog does not follow the
// repositories, a publisher publishes again. One failing module does
// not stop the others; the catalog with every change passes the schema
// before anything is written.

import { checkBytes } from './bytes.mjs'
import { canonical, card, cardPath, CARD_SCHEMA, mainPackagesOf, picturePath } from './card.mjs'
import { coreOf } from './core.mjs'
import { historyOf, historyPath, HISTORY } from './history.mjs'
import { neighborsOf } from './neighbors.mjs'
import { ensureCue } from './cue.mjs'
import { vetCatalog } from './schema.mjs'
import { MODULES, parseEntry } from './entry.mjs'
import { registryOf } from './gate.mjs'
import { RefusedError, UsageError } from './go.mjs'
import { apiSnapshot, cloneArtifact, releaseOf, repositoryById } from './snapshot.mjs'

export const ATTEMPTS = 3

const CREATE_COMMIT = `
mutation ($input: CreateCommitOnBranchInput!) {
  createCommitOnBranch(input: $input) {
    commit { oid url }
  }
}`

const isStale = (err) => (err.graphql || []).some((e) => e.type === 'STALE_DATA' || /expected branch to point to/i.test(e.message || ''))

// readCatalog reads main of the catalog: its head and every file under
// modules/ and cards/.
export async function readCatalog(rest, catalog) {
  const ref = await rest('GET', `/repos/${catalog}/git/ref/heads/main`)
  if (!ref) throw new RefusedError(`${catalog}: no main branch, or the token can't read it`)
  const oid = ref.object.sha
  const tree = await rest('GET', `/repos/${catalog}/git/trees/${oid}?recursive=1`)
  if (!tree) throw new RefusedError(`${catalog}@${oid}: tree not found`)
  if (tree.truncated) throw new RefusedError(`${catalog}@${oid}: the tree is too large to read in one request`)
  const files = new Map()
  for (const item of tree.tree) {
    if (item.type !== 'blob' || item.mode === '120000') continue
    if (![`${MODULES}/`, 'cards/', `${HISTORY}/`, 'revoked/'].some((d) => item.path.startsWith(d))) continue
    const blob = await rest('GET', `/repos/${catalog}/git/blobs/${item.sha}`)
    if (!blob) throw new RefusedError(`${catalog}: blob ${item.sha} of ${item.path} not found`)
    files.set(item.path, Buffer.from(blob.content, blob.encoding === 'utf-8' ? 'utf8' : 'base64'))
  }
  return { oid, files }
}

// cardsByModule indexes the cards of the catalog by their module.
function cardsByModule(files) {
  const out = new Map()
  for (const [path, bytes] of files) {
    if (!/^cards\/.+\/index\.json$/.test(path)) continue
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
// neighbours: by repository_id, else by owner/name without ASCII case.
export function linksFor(files, id, repository) {
  const out = {}
  for (const [channel, byId] of Object.entries(files || {})) {
    let l = byId[String(id)]
    if (!l) l = Object.values(byId).find((x) => typeof x?.repository === 'string' && x.repository.toLowerCase() === String(repository).toLowerCase())
    if (!l) continue
    const { repository: _, ...link } = l
    out[channel] = link
  }
  return out
}

// describe runs over the catalog. opts: catalog, gate (the value of
// PUB_VANITY), links ({ <channel>: <links file> } of the neighbours), name
// (one module, optional), publisher, dryRun. deps: rest and graphql of the
// catalog token, the source rest (the same by default), artifact(repository,
// ref, { scope }) to list a module, versions(entry) for the versions the
// catalog held ([{ tag, commit, listed_at? }]), cue, vet, log, warn, and
// commit(changes) to replace the commit (the local run writes a directory
// instead).
export async function describe(opts, deps = {}) {
  const log = deps.log || console.log
  const esc = (m) => String(m).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')
  const warn = deps.warn || ((m) => log(`::warning title=Vanity::${esc(m)}`))
  const error = deps.error || ((m) => log(`::error title=Vanity::${esc(m)}`))
  const cat = deps.catalogClient
  const src = deps.sourceClient || cat
  const artifact = deps.artifact || cloneArtifact
  const catalog = opts.catalog
  if (!catalog || !/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(catalog)) throw new UsageError(`catalog-repository ${catalog} is not owner/name`)
  if (opts.gate === undefined || opts.gate === null || opts.gate === '') throw new UsageError('describe needs the gate: the value of PUB_VANITY')
  const parsed = typeof opts.gate === 'string' ? registryOf(opts.gate) : { registry: opts.gate }
  if (parsed.error) throw new UsageError(`gate: ${parsed.error}`)
  const gate = parsed.registry

  for (let attempt = 1; ; attempt++) {
    const state = deps.state ? await deps.state() : await readCatalog(cat.rest, catalog)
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
              h = v.tag === card.tag ? historyOf(card, { listedAt: v.listed_at }) : await olderVersion(entry, { card }, v, { src, artifact, publisher: opts.publisher })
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
        const result = await one(entry, held, { gate, src, artifact, warn, publisher: opts.publisher, links: opts.links })
        if (result.kept) {
          // a published card stays as it is; its missing files of
          // history are written all the same
          const wrote = result.kept.tag ? await fillHistory(entry, result.kept, true) : false
          if (wrote) described.push(entry.name)
          else skipped.push(`${entry.name}: ${result.skip}`)
          log(`${entry.name}: kept, ${result.skip}${wrote ? '; its missing files of history written' : ''}`)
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
        const path = cardPath(entry.name)
        const bytes = Buffer.from(canonical(result.card))
        const before = files.get(path)
        let changed = false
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
      } catch (err) {
        if (err instanceof UsageError) throw err
        failed.push(`${entry.name}: ${err.message}`)
        error(`${entry.name}: ${err.message}`)
      }
    }

    const out = { decision: 'describe', changed: false, 'catalog-commit': '', described: described.join(','), skipped: skipped.join('\n'), failed: failed.join('\n') }
    log(`described ${described.length}, unchanged ${entries.length - described.length - skipped.length - failed.length}, skipped ${skipped.length}, failed ${failed.length}`)
    if (!changes.length) return out

    // the check of the working copy, before anything is written: a refusal
    // writes nothing at all
    const cue = deps.cue || (await ensureCue())
    // a card of a newer schema is kept as it is and not checked against
    // the schema this action knows (case 2)
    // a version file of such a card is not checked either
    const opaque = new Set([...files].filter(([p, b]) => /^cards\/.+\/index\.json$/.test(p) && newer(b)).map(([p]) => p.slice(6, -11)))
    const known = new Map([...files].filter(([p, b]) => (!/^cards\/.+\/index\.json$/.test(p) || !newer(b)) && ![...opaque].some((n) => p.startsWith(`${HISTORY}/${n}/`))))
    const problems = [...checkBytes(files), ...(deps.vetCatalog || vetCatalog)(cue, known)]
    if (problems.length) throw new RefusedError(`the catalog with these cards does not pass schema/vanity.cue; nothing is written:\n${problems.join('\n')}`)
    if (opts.dryRun) {
      for (const c of changes) log(`would ${c.delete ? 'delete' : 'write'} ${c.path}`)
      return out
    }
    const message = {
      headline: described.length === 1 ? `chore(${described[0]}): describe` : `chore: describe ${described.length} cards`,
      body: [...described.map((n) => `- ${n}`), '', `Described-by: ${opts.publisher}`].join('\n'),
    }
    if (deps.commit) {
      const oid = await deps.commit(changes, message)
      return { ...out, changed: true, 'catalog-commit': oid || '' }
    }
    const additions = changes.filter((c) => !c.delete).map((c) => ({ path: c.path, contents: c.bytes.toString('base64') }))
    const deletions = changes.filter((c) => c.delete).map((c) => ({ path: c.path }))
    try {
      const data = await cat.graphql(CREATE_COMMIT, {
        input: {
          branch: { repositoryNameWithOwner: catalog, branchName: 'main' },
          message,
          expectedHeadOid: state.oid,
          fileChanges: deletions.length ? { additions, deletions } : { additions },
        },
      })
      const created = data.createCommitOnBranch.commit
      log(`described in ${created.url}`)
      return { ...out, changed: true, 'catalog-commit': created.oid }
    } catch (err) {
      if (!isStale(err) || attempt >= ATTEMPTS) throw err
      log(`main moved while describing (attempt ${attempt}); reading it again`)
    }
  }
}

// transition is what describe does with the record of one entity: previous is the card held or null, version the version of the
// artifact (the entry's version, null for a seed), snapshot the snapshot on
// that version or null when the repository has no such tag. Returns
// { action, record, diagnostics }; action is written, replaced-by-derived,
// skipped (a schema newer than this action knows) or
// untouched (a refusal for this entity, with refusal); kept (a published
// card).
export function transition({ previous, version, snapshot, name, module, mains = [], publisher }) {
  if (previous && Number.isInteger(previous.schema) && previous.schema > CARD_SCHEMA) {
    return { action: 'skipped', record: previous, reason: `the card has schema ${previous.schema}, newer than this action knows (${CARD_SCHEMA})` }
  }
  // a published card is its publisher's: untouched
  if (previous?.schema === CARD_SCHEMA && previous.profile === 'published') return { action: 'kept', record: previous }
  // case 3: everything else gets a derived card, written whole
  if (!snapshot) return { action: 'untouched', record: previous, refusal: version ? `no tag ${version}` : 'no snapshot' }
  const { core, diagnostics } = coreOf(snapshot)
  const record = card({ core, profile: 'derived', publisher, name, module, mainPackages: mainPackagesOf(module, mains) })
  return { action: previous ? 'replaced-by-derived' : 'written', record, diagnostics }
}

// one decides the card of one entry: { case, card, thumb } or { skip }.
// gone explains a repository the token of the catalog does not see: deleted,
// or closed (a private repository answers 404 to GITHUB_TOKEN of the catalog).
// It names the module, never the id: the id may be one of a private
// repository, from PUB_VANITY, and the log of a public hub is public.
const gone = (name) => `the repository of ${name} (by its repository_id) is not found: deleted, or private and invisible to the catalog's token; the card stays until the next publish removes it (a private module) or rewrites it (a repository recreated under the same name, once PUB_VANITY admits the new id), or a maintainer removes the card`

// byId reads a repository by its id; an error names the module and the
// status, never the path: the id may be one of a private repository.
async function byId(rest, id, name) {
  try {
    return await repositoryById(rest, id)
  } catch (err) {
    throw new RefusedError(`the repository of ${name} (by its repository_id) could not be read: ${err.status ? `HTTP ${err.status}` : 'no answer'}; the card stays`)
  }
}

// newer tells a card of a schema newer than this action knows.
function newer(bytes) {
  try {
    const s = JSON.parse(bytes.toString('utf8')).schema
    return Number.isInteger(s) && s > CARD_SCHEMA
  } catch {
    return false
  }
}

async function one(entry, held, { gate, src, artifact, warn, publisher, links }) {
  if (entry.visibility !== 'public') {
    // a published card is the publisher's even here: publish of the
    // private module or revoke takes it away, describe keeps it
    if (held?.card?.schema === CARD_SCHEMA && held.card.profile === 'published') return { skip: `${entry.visibility}: the published card stays; the next publish of the module or revoke takes it away` }
    if (held && !(Number.isInteger(held.card?.schema) && held.card.schema > CARD_SCHEMA)) return { remove: `${entry.visibility}: a card is public; the derived card is removed` }
    return { skip: `${entry.visibility}: a card is public, this module gets none` }
  }
  const previous = held?.card ?? null
  const base = { previous, version: entry.version, name: entry.name, module: entry.module, publisher }
  if (previous && Number.isInteger(previous.schema) && previous.schema > CARD_SCHEMA) return { skip: transition({ ...base, snapshot: null }).reason }

  // a published card is the publisher's: describe never touches it.
  // One behind the entry (a publisher on an old pin) is a warning of the
  // hub's check; the next publication on the new pin rewrites it
  if (previous?.schema === CARD_SCHEMA && previous.profile === 'published') {
    if (previous.tag !== entry.version) warn(`${entry.name}: the published card of ${previous.tag ?? '(no version)'} is behind the entry ${entry.version ?? '(no version)'}; the next publication rewrites it`)
    return { kept: previous, skip: 'a published card: describe leaves it to its publisher' }
  }

  // a card whose name the gate admits for another repository_id stays: the
  // gate of the hub refuses a card whose id is not PUB_VANITY[name], and the
  // next publish rewrites it. A derived card whose name is
  // not in the gate is described by its own id
  if (previous && Object.hasOwn(gate, entry.name) && gate[entry.name] !== previous.repository_id) return { skip: `${entry.name} is no longer admitted for repository ${previous.repository_id}; the card stays as it is` }
  const id = previous?.repository_id ?? gate[entry.name]
  if (!Number.isSafeInteger(id)) return { skip: 'no repository_id in gate: describe finds a repository by its id, never by name' }
  const repo = await byId(src.rest, id, entry.name)
  if (!repo) throw new RefusedError(gone(entry.name))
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
  const t = transition({ ...base, snapshot, mains: listed.mains })
  // the neighbours as the links files of the other hubs give them
  if (links) {
    const n = neighborsOf(linksFor(links, repo.id, repo.full_name), () => {})
    if (n) t.record.neighbors = n
  }
  report(entry.name, t.diagnostics, warn)
  renamed(entry, repo, warn)
  return { case: 3, card: t.record, thumb: t.record.thumb ? snapshot.thumb : null }
}

// olderVersion builds the derived file of history of a version older than
// the card's: the release of the publisher's tag and the packages
// main of a checkout of it; the commit must be the one the catalog held.
async function olderVersion(entry, result, v, { src, artifact, publisher }) {
  const repository = result.card.repository
  const release = await releaseOf(src.rest, repository, v.tag)
  if (!release) throw new RefusedError(`${repository} has no tag ${v.tag}`)
  if (v.commit && release.sha !== v.commit) throw new RefusedError(`${repository} ${v.tag} points at ${release.sha}, the catalog held ${v.commit}`)
  const listed = await artifact(repository, v.tag, { scope: 'root' })
  if (listed.commit && listed.commit !== release.sha) throw new RefusedError(`${repository} ${v.tag} checked out at ${listed.commit}, the tag at ${release.sha}`)
  const { core } = coreOf({ repo: { ...REPO_STUB, id: result.card.repository_id, full_name: repository }, release, readme: null, thumb: null })
  const c = { profile: 'derived', repository_id: result.card.repository_id, tag: v.tag, sha: release.sha, published_at: core.published_at, slogan: core.slogan, links: { release: core.links.release }, publisher, module: listed.module, main_packages: mainPackagesOf(listed.module, listed.mains || []) }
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

