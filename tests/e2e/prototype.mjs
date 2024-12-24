#!/usr/bin/env node
// A trial run on a publisher: the channel's commands on a real
// checkout of a project, with GitHub answered from the snapshot of the
// package and nothing sent anywhere.
//
//   node tests/e2e/prototype.mjs check <checkout> <repository> <next tag>
//       check on the working copy: the module path (go mod edit -json), the
//       packages and the packages named main (go run of scripts/packages.go,
//       the action's lister on the standard library: the project is not
//       built) and the files are the checkout's own; the repository's
//       metadata is the snapshot's
//   node tests/e2e/prototype.mjs link <checkout> <repository> <tag>
//       link of the checkout at the tag: the JSON the step
//       Link vanity of cd.hub.yml writes into .hub-links/vanity.json
//   node tests/e2e/prototype.mjs publish <checkout> <repository> <tag> <hub dir> <out dir> [<links.json>]
//       publish of the tag over the showcase of <hub dir> (hugs.json, modules/,
//       catalog/):
//       the module, packages, commit and files come from the checkout at the
//       tag, the repository and its release from the snapshot (the tag's
//       signature is not checked); the entry the hub holds for the repository
//       is taken away first (the fake has no catalog tag); the entry and the
//       card it writes go to <out dir> in the layout of the hub, with the
//       version file; <links.json> is the merged output of the job links
//
// Go runs three times per command, one process at a time: go mod edit -json
// and go run of the lister twice. The environment is scripts/go.mjs's:
// GOFLAGS empty, GOPROXY=off, GOTOOLCHAIN=local; GOMAXPROCS of the caller
// passes through.

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

import { readCatalogDir } from '../../scripts/bytes.mjs'
import { check } from '../../scripts/check.mjs'
import { link } from '../../scripts/link.mjs'
import { publish } from '../../scripts/publish.mjs'
import { FakeGitHub } from '../fake.mjs'
import { GATE, WRITTEN_BY, source } from './offline.mjs'

const CATALOG = 'octolab/vanity'

const [command, ...args] = process.argv.slice(2)

if (command === 'check' && args.length === 3) {
  const [dir, repository, tag] = args
  const src = source({ state: 'as-is' })
  const r = src.repos.get(repository)
  if (!r) throw new Error(`no snapshot of ${repository}`)
  // the snapshot keeps the REST fields the core reads; visibility is not one
  // of them, private is
  const repo = { ...r.repo, visibility: r.repo.visibility ?? (r.repo.private ? 'private' : 'public') }
  const out = await check({ path: resolve(dir), repository, tag }, { repo })
} else if (command === 'link' && args.length === 3) {
  const [dir, repository, tag] = args
  const r = source({ state: 'as-is' }).repos.get(repository)
  if (!r) throw new Error(`no snapshot of ${repository}`)
  const repo = { ...r.repo, visibility: r.repo.visibility ?? (r.repo.private ? 'private' : 'public') }
  const res = await link({ path: resolve(dir), repository, tag, showcase: CATALOG }, { repo })
  console.log(res.link ? JSON.stringify(res.link, null, 2) : `no link: ${res.reason}`)
} else if (command === 'publish' && (args.length === 5 || args.length === 6)) {
  const [dir, repository, tag, hub, out, linksFile] = args
  const read = readCatalogDir(resolve(hub))
  if (!read) throw new Error(`${hub}: no modules/ here: not the root of a catalog`)
  const files = Object.fromEntries([...read].map(([p, b]) => [p, p.endsWith('.png') ? b : b.toString('utf8')]))
  // the showcase config publish reads before it writes
  const config = join(resolve(hub), 'hugs.json')
  if (!existsSync(config)) throw new Error(`${hub}: no hugs.json here: not a showcase of the Hugs contract`)
  files['hugs.json'] = readFileSync(config, 'utf8')
  // the fake knows no catalog tag of the hub: the entry the hub holds for
  // this repository is taken away first, so publish writes it as the first
  // release on the new action would (as target() of run.mjs does)
  const url = `https://github.com/${repository}`.toLowerCase()
  for (const p of Object.keys(files)) {
    if (p.startsWith('modules/') && String(JSON.parse(files[p]).repository).toLowerCase() === url) {
      delete files[p]
      console.log(`taken away first: ${p}`)
    }
  }
  const src = source({ state: 'as-is' })
  const r = src.repos.get(repository)
  const rel = r?.releases.get(tag)
  if (!rel) throw new Error(`no snapshot of the release ${repository} ${tag}`)
  const fake = new FakeGitHub({ files, source: src.handler, registry: GATE, showcase: null })
  const gh = { rest: (...a) => fake.rest(...a), graphql: (...a) => fake.graphql(...a) }
  const result = await publish(
    { workspace: resolve(dir), token: 'offline', githubToken: 'offline', sourceTag: tag, callerRepository: repository, repositoryId: String(r.repo.id), catalog: CATALOG, name: '', packages: 'auto', dryRun: false, writtenBy: WRITTEN_BY, links: linksFile ? readFileSync(linksFile, 'utf8') : '' },
    { catalogClient: gh, sourceClient: gh, releaseCommit: async () => rel.sha, warn: (m) => console.log(`warning: ${m}`) },
  )
  const after = fake.head().files
  const changed = Object.keys(after).filter((p) => !(p in files) || !Buffer.from(after[p]).equals(Buffer.from(files[p])))
  rmSync(out, { recursive: true, force: true })
  for (const p of changed.sort()) {
    const f = join(out, ...p.split('/'))
    mkdirSync(dirname(f), { recursive: true })
    writeFileSync(f, after[p])
    console.log(`wrote: ${p}`)
  }
  console.log(`decision: ${result.decision}, catalog-tag: ${result['catalog-tag']}, entry: ${result['entry-path']}, card: ${result['card-path']}, history: ${result['history-path']}`)
} else {
  console.error('usage: node tests/e2e/prototype.mjs check <checkout> <repository> <next tag> | link <checkout> <repository> <tag> | publish <checkout> <repository> <tag> <hub dir> <out dir> [<links.json>]')
  process.exit(2)
}
