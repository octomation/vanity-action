// The offline mode: the action against a fake GitHub whose repositories are
// the snapshots of the conformance package and whose catalog is a stub of
// the catalog, with no network. Pushes, tags and commits land in the fake
// catalog, which run.mjs writes into a local directory. The checkout of a
// module is replaced by the artifacts recorded once by record.mjs.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe } from '../../scripts/describe.mjs'
import { publish } from '../../scripts/publish.mjs'
import { CATALOG, FakeGitHub } from '../fake.mjs'

export const HERE = fileURLToPath(new URL('.', import.meta.url))
// the data of the specification and the stubs of the catalog: VANITY_SPEC
// names another copy of the same layout (fixtures/ and stubs/), VANITY_HUB a
// directory with hugs.json, modules/ and <state>/catalog/; by default the
// copies here
export const SPEC = process.env.VANITY_SPEC || join(HERE, '../spec')
export const HUB = process.env.VANITY_HUB || join(HERE, 'hub')
export const SNAPSHOTS = join(SPEC, 'fixtures/snapshots')
export const ARTIFACTS = JSON.parse(readFileSync(join(HERE, 'artifacts.json'), 'utf8'))
export const GATE = JSON.parse(readFileSync(join(HERE, 'gate.json'), 'utf8'))
export const WRITTEN_BY = 'octomation/vanity-action@v0.2.0'

const read = (p) => (existsSync(p) ? readFileSync(p) : null)
const isDir = (p) => existsSync(p) && statSync(p).isDirectory()

// snapshots lists every snapshot directory with its block name, as
// tests/spec/stubs/core/ names them.
export function snapshots(dir = SNAPSHOTS) {
  const out = []
  for (const r of readdirSync(dir).sort()) {
    const d = join(dir, r)
    if (!isDir(d)) continue
    out.push({ block: r, dir: d })
    if (isDir(join(d, 'head'))) out.push({ block: `${r}--head`, dir: join(d, 'head') })
    if (isDir(join(d, 'tags'))) for (const t of readdirSync(join(d, 'tags')).sort()) out.push({ block: `${r}--${t}`, dir: join(d, 'tags', t) })
  }
  return out
}

// source serves the snapshots as GitHub would: the repository by name and
// by id, its tags, the releases of tags, and README.md and the picture at a
// ref. state 'target' lays the overlay of the package over it: the topics of
// the axes and the picture prepared from og.png.
export function source({ dir = SNAPSHOTS, state = 'as-is', spec = SPEC } = {}) {
  const overlay = state === 'target' ? JSON.parse(readFileSync(join(spec, 'stubs/core/overlay-target.json'), 'utf8')).projects : {}
  const repos = new Map()
  for (const { block, dir: d } of snapshots(dir)) {
    const repo = JSON.parse(readFileSync(join(d, 'repo.json'), 'utf8'))
    const release = JSON.parse(readFileSync(join(d, 'release.json'), 'utf8'))
    const files = JSON.parse(readFileSync(join(d, 'files.json'), 'utf8'))
    const key = repo.full_name
    if (!repos.has(key)) repos.set(key, { repo: { ...repo, topics: [...repo.topics, ...(overlay[key]?.add_topics || [])] }, refs: new Map(), releases: new Map() })
    const r = repos.get(key)
    const media = join(spec, 'stubs/core/media', block, 'thumb.png')
    const thumb = state === 'target' && existsSync(media) ? readFileSync(media) : read(join(d, 'thumb.png'))
    r.refs.set(files.ref, { readme: read(join(d, 'README.md')), thumb })
    if (release?.tag_name) r.releases.set(release.tag_name, release)
  }
  const byId = new Map([...repos.values()].map((r) => [r.repo.id, r]))
  const file = (bytes) => (bytes ? { type: 'file', encoding: 'base64', content: bytes.toString('base64'), sha: 'offline' } : null)

  const handler = async (method, seg, q) => {
    if (method !== 'GET') return undefined
    if (seg[1] === 'repositories') return byId.get(Number(seg[2]))?.repo ?? null
    if (seg[1] !== 'repos') return undefined
    const r = repos.get(`${seg[2]}/${seg[3]}`)
    if (!r) return null
    const rest = seg.slice(4)
    if (!rest.length) return r.repo
    // These legacy snapshots predate .github/hugs.json. A complete tree
    // lacking .github confirms its absence only at a known artifact commit.
    if (rest[0] === 'git' && rest[1] === 'trees' && Object.entries(ARTIFACTS).some(([key, artifact]) => key.startsWith(`${r.repo.full_name}@`) && artifact.commit === rest[2])) return { truncated: false, tree: [] }
    if (rest[0] === 'git' && rest[1] === 'ref' && rest[2] === 'tags') {
      const rel = r.releases.get(rest.slice(3).join('/'))
      return rel ? { object: { type: 'commit', sha: rel.sha } } : null
    }
    if (rest[0] === 'releases' && rest[1] === 'tags') {
      const rel = r.releases.get(rest.slice(2).join('/'))
      return rel?.published_at ? { tag_name: rel.tag_name, name: rel.name, published_at: rel.published_at, draft: false, prerelease: Boolean(rel.prerelease) } : null
    }
    if (rest[0] === 'contents') {
      const at = r.refs.get(q.get('ref'))
      const path = rest.slice(1).join('/')
      if (!at) return null
      if (path === 'README.md') return file(at.readme)
      if (path === 'docs/public/thumb.png') return file(at.thumb)
      return null
    }
    return null
  }
  return { handler, repos, filesAt: (repository, ref) => repos.get(repository)?.refs.get(ref) ?? { readme: null, thumb: null } }
}

// hubFiles reads a stub of the showcase: hugs.json, modules/ and the cards
// of a state.
export function hubFiles({ hub = HUB, state = 'as-is', cards = true } = {}) {
  const files = { 'hugs.json': readFileSync(join(hub, 'hugs.json'), 'utf8'), 'ownership.yml': readFileSync(join(hub, 'ownership.yml'), 'utf8') }
  const walk = (d) => readdirSync(d).flatMap((f) => (isDir(join(d, f)) ? walk(join(d, f)) : [join(d, f)]))
  for (const f of walk(join(hub, 'modules'))) files[`modules/${relative(join(hub, 'modules'), f)}`] = readFileSync(f, 'utf8')
  if (cards) {
    const base = join(hub, state, 'catalog')
    for (const f of walk(base)) files[`catalog/${relative(base, f)}`] = f.endsWith('.png') ? readFileSync(f) : readFileSync(f, 'utf8')
  }
  return files
}

export const artifact = (repository, ref) => {
  const a = ARTIFACTS[`${repository}@${ref}`]
  if (!a) throw new Error(`offline: no artifact ${repository}@${ref}; record it with tests/e2e/record.mjs`)
  return a
}

const quiet = { log: () => {}, notice: () => {}, warn: () => {}, error: () => {}, wait: async () => {} }

// runDescribe runs describe over a catalog of files; returns its outputs, the
// catalog after it and the log.
export async function runDescribe({ files, state = 'as-is', name = '', cue, private: closed = [] }) {
  const src = source({ state })
  // repositories the snapshot answers as private now
  for (const repository of closed) Object.assign(src.repos.get(repository).repo, { private: true, visibility: 'private' })
  const fake = new FakeGitHub({ files, source: src.handler, showcase: null })
  const lines = []
  const gh = { rest: (...a) => fake.rest(...a), graphql: (...a) => fake.graphql(...a) }
  // the catalog as the local run gives it: the files of the head, and the
  // changes written as one commit of the fake
  const kept = ['modules/', 'catalog/', 'history/', 'revoked/', 'ownership.yml']
  const read = async () => ({ oid: fake.head().oid, files: new Map(Object.entries(fake.head().files).filter(([p]) => kept.some((d) => p.startsWith(d))).map(([p, v]) => [p, Buffer.from(v)])) })
  const commit = async (changes, message) => {
    const next = { ...fake.head().files }
    for (const c of changes) {
      if (c.delete) delete next[c.path]
      else next[c.path] = c.path.endsWith('.png') ? Buffer.from(c.bytes) : Buffer.from(c.bytes).toString()
    }
    return fake.push(next, `${message.headline}\n\n${message.body}`)
  }
  const out = await describe(
    { catalog: CATALOG, host: 'go.octolab.org', name, writtenBy: WRITTEN_BY },
    { sourceClient: gh, artifact, cue, state: read, commit, ...quiet, log: (m) => lines.push(m), warn: (m) => lines.push(`warning: ${m}`), error: (m) => lines.push(`error: ${m}`) },
  )
  return { out, files: fake.head().files, log: lines, fake }
}

// runPublish runs publish of one release: the repository's snapshot on the
// tag, the artifact recorded for it, the catalog of files.
export async function runPublish({ files, state = 'target', repository, tag, name = '', gate = GATE, cue }) {
  const src = source({ state })
  const r = src.repos.get(repository)
  const rel = r.releases.get(tag)
  const fake = new FakeGitHub({ files, source: src.handler, registry: gate, showcase: null })
  const gh = { rest: (...a) => fake.rest(...a), graphql: (...a) => fake.graphql(...a) }
  const a = artifact(repository, tag)
  const lines = []
  const out = await publish(
    { workspace: `/offline/${repository}`, token: 'offline', githubToken: 'offline', sourceTag: tag, callerRepository: repository, repositoryId: String(r.repo.id), catalog: CATALOG, name, packages: 'auto', dryRun: false, writtenBy: WRITTEN_BY },
    {
      catalogClient: gh,
      sourceClient: gh,
      cue,
      head: rel.sha,
      releaseCommit: async () => rel.sha,
      localModule: () => ({ module: a.module, packages: a.packages, commit: rel.sha, mains: a.mains }),
      files: () => src.filesAt(repository, tag),
      ...quiet,
      log: (m) => lines.push(m),
      warn: (m) => lines.push(`warning: ${m}`),
      notice: (m) => lines.push(`notice: ${m}`),
    },
  )
  return { out, files: fake.head().files, tags: fake.tags, log: lines }
}
