// fill: the local run of describe for the initial fill of a catalog, on a
// working copy of the hub: the state is read from the
// directory, the versions the catalog held from its git history (its tags
// <name>--vX.Y.Z and the past states of modules/<module>.json), the changes
// are written to an output directory (or into the working copy), never
// committed or pushed. GitHub is only read: the repositories by their id,
// the releases of the tags, shallow clones of public tags.

import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

import { readCatalogDir } from './bytes.mjs'
import { describe } from './describe.mjs'
import { entryPath, isStable } from './entry.mjs'
import { client } from './github.mjs'
import { UsageError } from './go.mjs'
import { utcSecond } from './history.mjs'
import { cloneArtifact } from './snapshot.mjs'

const git = (dir, args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 << 20 })

// heldVersions lists the stable versions of an entry the catalog held, with
// the commit of each and the date of its catalog tag when there is one.
export function heldVersions(hub, entry) {
  const out = new Map()
  let tags = []
  try {
    tags = git(hub, ['tag', '-l', `${entry.name}--v*`]).split('\n').filter(Boolean)
  } catch {
    tags = []
  }
  for (const t of tags) {
    const v = t.slice(entry.name.length + 2)
    if (!isStable(v)) continue
    let commit = null
    try {
      commit = JSON.parse(git(hub, ['show', `${t}:${entryPath(entry.module)}`])).commit
    } catch {
      commit = null
    }
    out.set(v, { tag: v, commit, listed_at: utcSecond(git(hub, ['log', '-1', '--format=%cI', t]).trim()) })
  }
  let commits = []
  try {
    commits = git(hub, ['log', '--format=%H', '--', entryPath(entry.module)]).split('\n').filter(Boolean)
  } catch {
    commits = []
  }
  for (const c of commits) {
    try {
      const e = JSON.parse(git(hub, ['show', `${c}:${entryPath(entry.module)}`]))
      if (e.version && isStable(e.version) && !out.has(e.version)) out.set(e.version, { tag: e.version, commit: e.commit })
    } catch {
      // a state that does not parse holds no version
    }
  }
  // the entry as it stands in the working copy
  if (entry.version && !out.has(entry.version)) out.set(entry.version, { tag: entry.version, commit: entry.commit })
  return [...out.values()]
}

// readLinks reads --links <channel>=<file> into { channel: { id: link } }.
export function readLinks(specs) {
  const out = {}
  for (const s of specs) {
    const eq = s.indexOf('=')
    if (eq < 1) throw new UsageError(`--links ${s}: <channel>=<file>`)
    out[s.slice(0, eq)] = JSON.parse(readFileSync(s.slice(eq + 1), 'utf8'))
  }
  return out
}

// fill runs describe on the working copy at hub. opts: hub, out (a directory
// for the changed files; the working copy itself when empty), gate (the
// value of PUB_VANITY, a JSON text), links, name, publisher, token.
export async function fill(opts, deps = {}) {
  const files = readCatalogDir(opts.hub)
  if (!files) throw new UsageError(`${opts.hub}: no modules/ here: not the root of a catalog`)
  const gh = deps.sourceClient || client(opts.token)
  const written = []
  const out = await describe(
    { catalog: 'local/hub', gate: opts.gate, links: opts.links, name: opts.name, publisher: opts.publisher, dryRun: false },
    {
      ...deps,
      catalogClient: gh,
      sourceClient: gh,
      artifact: deps.artifact || cloneArtifact,
      versions: deps.versions || ((entry) => heldVersions(opts.hub, entry)),
      state: async () => ({ oid: 'local', files }),
      commit: async (changes) => {
        const root = opts.out || opts.hub
        if (opts.out) rmSync(opts.out, { recursive: true, force: true })
        const deleted = []
        for (const c of changes) {
          const f = join(root, ...c.path.split('/'))
          if (c.delete) {
            deleted.push(c.path)
            if (!opts.out) rmSync(f, { force: true })
            continue
          }
          mkdirSync(dirname(f), { recursive: true })
          writeFileSync(f, c.bytes)
          written.push(c.path)
        }
        if (opts.out && deleted.length) writeFileSync(join(root, 'DELETED.txt'), `${deleted.sort().join('\n')}\n`)
        return ''
      },
    },
  )
  return { ...out, written }
}
