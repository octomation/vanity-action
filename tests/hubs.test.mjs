// The layout of the showcase: the link the channel gives its neighbours
// (#VanityRef), the neighbors of a card, the files of history and the mark
// of a revoked module, and what the check of the showcase refuses.

import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

import { latestRelease, nextPatch } from '../scripts/action.mjs'
import { canonical } from '../scripts/card.mjs'
import { ensureCue } from '../scripts/cue.mjs'
import { format } from '../scripts/entry.mjs'
import { historyOf } from '../scripts/history.mjs'
import { link, linkHub, neighborsOf } from '../scripts/link.mjs'
import { publish } from '../scripts/publish.mjs'
import { vetFiles } from '../scripts/vet.mjs'
import { CATALOG, FakeGitHub, MODULE, ROOT_ENTRY, ROOT_LINE, SOURCE, makeRepo } from './fake.mjs'

const bytes = (v) => Buffer.from(canonical(v))
const CUE = await ensureCue()

test('check in CI without a tag: the patch after the latest stable one, the first release without one', () => {
  assert.equal(nextPatch('v1.2.3'), 'v1.2.4')
  assert.equal(nextPatch(null, 'go.octolab.org/x'), 'v0.1.0')
  assert.equal(nextPatch(null, 'go.octolab.org/x/v3'), 'v3.0.0')
  assert.equal(nextPatch(null, ''), 'v0.1.0')
})

test('link gives the facts of the module, #VanityRef, and nothing for a private repository or a prerelease', async () => {
  const local = (module, mains = ['']) => () => ({ module, mains, commit: 'a'.repeat(40) })
  const opts = { path: '/x', repository: 'octopot/fixture', tag: 'v1.0.0', showcase: CATALOG }
  const pub = { visibility: 'public' }
  const ok = await link(opts, { repo: pub, localModule: local(MODULE, ['', '/cmd/tool', '/internal/gen']) })
  assert.deepEqual(ok.link, { type: 'vanity', showcase: CATALOG, name: 'fixture', tag: 'v1.0.0', module: MODULE, main_packages: [MODULE, `${MODULE}/cmd/tool`] })
  assert.equal(JSON.stringify(ok.link).includes('install'), false)
  // the name input names the module in the showcase
  assert.equal((await link({ ...opts, name: 'ecosystem/fixture' }, { repo: pub, localModule: local(MODULE) })).link.name, 'ecosystem/fixture')
  // the host is the one of go.mod, as it is: publish holds it to the site
  assert.equal((await link(opts, { repo: pub, localModule: local('go.example.org/rocket', []) })).link.module, 'go.example.org/rocket')
  assert.equal((await link(opts, { repo: { visibility: 'private' }, localModule: local(MODULE) })).link, null)
  assert.equal((await link({ ...opts, tag: 'v1.0.0-rc.1' }, { repo: pub, localModule: local(MODULE) })).link, null)
  // a module path the contract does not read: no link, with the reason
  for (const module of ['localhost/x', 'github.com/Someone/x', `${MODULE}/a b`]) {
    const r = await link(opts, { repo: pub, localModule: local(module) })
    assert.equal(r.link, null, module)
    assert.match(r.reason, /does not pass #VanityRef of the contract/, module)
  }
  await assert.rejects(link({ ...opts, tag: 'main' }, { repo: pub, localModule: local(MODULE) }), /release tags look like vX\.Y\.Z/)
  await assert.rejects(link({ ...opts, showcase: '' }, { repo: pub, localModule: local(MODULE) }), /catalog-repository is required/)
  await assert.rejects(link({ ...opts, showcase: 'vanity' }, { repo: pub, localModule: local(MODULE) }), /catalog-repository vanity is not owner\/name/)
  // the GitHub release of the tag, when there is one, has its say
  // a draft is not found by its tag, only in the list of releases
  const source = (rel) => ({ rest: async (method, path) => (path === '/repos/octopot/fixture/releases/tags/v1.0.0' ? (rel?.draft ? null : rel) : path.startsWith('/repos/octopot/fixture/releases?') && rel ? [{ tag_name: 'v0.9.0' }, { tag_name: 'v1.0.0', ...rel }] : null) })
  const main = local(MODULE, ['', '/cmd/tool'])
  for (const rel of [{ draft: true }, { prerelease: true }]) {
    const out = await link(opts, { repo: pub, localModule: main, sourceClient: source(rel) })
    assert.equal(out.link, null)
    assert.match(out.reason, /the release v1\.0\.0 is marked a (draft|prerelease)/)
  }
  assert.deepEqual((await link(opts, { repo: pub, localModule: main, sourceClient: source({ draft: false, prerelease: false }) })).link, ok.link)
  assert.deepEqual((await link(opts, { repo: pub, localModule: main, sourceClient: source(null) })).link, ok.link)
})

test('link --hub: every public card, keyed by repository_id, none for a module without one', () => {
  const entry = (name, module, visibility) => ({ schema: 1, name, module, repository: 'https://github.com/o/r', branch: 'main', visibility, scope: 'all', packages: [''], topics: [], version: null, commit: 'a'.repeat(40) })
  const card = (name, module, id, tag, mains) => ({ schema: 1, repository_id: id, repository: `o/${name}`, tag, module, main_packages: mains, project: { name } })
  const files = new Map([
    ['modules/go.octolab.org/a.json', bytes(entry('a', 'go.octolab.org/a', 'public'))],
    ['modules/go.octolab.org/b.json', bytes(entry('b', 'go.octolab.org/b', 'private'))],
    ['modules/go.octolab.org/c.json', bytes(entry('c', 'go.octolab.org/c', 'public'))],
    ['catalog/a/index.json', bytes(card('a', 'go.octolab.org/a', 20, 'v1.0.0', ['go.octolab.org/a']))],
    ['catalog/c/index.json', bytes(card('c', 'go.octolab.org/c', 3, null, []))],
  ])
  const out = linkHub(files, CATALOG)
  assert.deepEqual(Object.keys(out), ['3', '20'])
  assert.deepEqual(out['20'], { repository: 'o/a', type: 'vanity', showcase: CATALOG, name: 'a', tag: 'v1.0.0', module: 'go.octolab.org/a', main_packages: ['go.octolab.org/a'] })
  assert.equal(out['3'].tag, null)
  // a card in the folder of another name gives no link and a notice
  const notices = []
  const odd = new Map([...files, ['catalog/x/index.json', bytes(card('a', 'go.octolab.org/a', 21, 'v1.0.0', []))]])
  assert.deepEqual(Object.keys(linkHub(odd, CATALOG, (m) => notices.push(m))), ['3', '20'])
  assert.deepEqual(notices, ['catalog/x/index.json: the card of "a" in the folder of x; no link'])
  assert.throws(() => linkHub(files, ''), /--catalog-repository/)
})

test('link --hub: several modules of one repository give the main one\'s link, with a notice', () => {
  const entry = (name, module) => ({ schema: 1, name, module, repository: 'https://github.com/o/tool', branch: 'main', visibility: 'public', scope: 'all', packages: [''], topics: [], version: null, commit: 'a'.repeat(40) })
  const card = (name, module, id, tag, repository = 'o/tool') => ({ schema: 1, repository_id: id, repository, tag, module, main_packages: [], project: { name } })
  const files = (cards) => new Map(cards.flatMap(([name, module, id, tag, repository]) => [
    [`modules/${module}.json`, bytes(entry(name, module))],
    [`catalog/${name}/index.json`, bytes(card(name, module, id, tag, repository))],
  ]))
  // the module whose name is the repository's, case ignored
  let notices = []
  let out = linkHub(files([['ecosystem/tool', 'go.octolab.org/ecosystem/tool', 5, 'v2.0.0'], ['tool', 'go.octolab.org/tool', 5, 'v1.0.0', 'o/Tool']]), CATALOG, (m) => notices.push(m))
  assert.equal(out['5'].module, 'go.octolab.org/tool')
  assert.equal(notices.length, 1)
  assert.match(notices[0], /2 modules of one repository; the link is tool's, not ecosystem\/tool's/)
  // else the newest tag, a module without a version last
  notices = []
  out = linkHub(files([['a', 'go.octolab.org/a', 5, null], ['b', 'go.octolab.org/b', 5, 'v1.2.0'], ['c', 'go.octolab.org/c', 5, 'v1.10.0']]), CATALOG, (m) => notices.push(m))
  assert.equal(out['5'].module, 'go.octolab.org/c')
  assert.match(notices[0], /the link is c's, not a, b's/)
  // a tie by name order
  out = linkHub(files([['b', 'go.octolab.org/b', 5, 'v1.0.0'], ['a', 'go.octolab.org/a', 5, 'v1.0.0']]), CATALOG)
  assert.equal(out['5'].module, 'go.octolab.org/a')
  // one module per repository: no notice
  notices = []
  linkHub(files([['a', 'go.octolab.org/a', 5, 'v1.0.0'], ['b', 'go.octolab.org/b', 6, 'v1.0.0']]), CATALOG, (m) => notices.push(m))
  assert.deepEqual(notices, [])
})

// the links of one release of acme/rocket, as the channels of the made-up
// family of the contract give them
const LINKS = [
  { type: 'install', showcase: 'example/install', name: 'rocket', tag: 'v1.2.0', since: 'v1.0.0', platforms: ['darwin/arm64', 'linux/amd64'] },
  { type: 'brew', showcase: 'example/homebrew-tap', name: 'rocket', tag: 'v1.2.0', package: 'formula', service: true },
  { type: 'brew', showcase: 'acme/homebrew-tap', name: 'rocket', tag: 'v1.2.0', package: 'formula', service: true },
  { type: 'skills', showcase: 'example/skills', name: 'rocket', tag: 'v1.2.0', skills: ['rocket'] },
  { type: 'changelog', showcase: 'example/changelog', name: 'rocket', tag: 'v1.2.0', notes: 'https://rocket.acme.example/changelog/v1.2.0/', slogan: 'Launch from anywhere' },
]

test('neighbors: the links of the contract, the own showcase dropped, a second channel of one type and showcase and a link of unknown form refused', async () => {
  const run = async (links, showcase = 'example/vanity') => {
    const w = []
    const n = []
    const out = await neighborsOf(typeof links === 'string' ? links : JSON.stringify(links), showcase, { cue: CUE, warn: (m) => w.push(m), notice: (m) => n.push(m) })
    return { out, w, n }
  }
  // every type, two channels of one type into two showcases, in their order
  const all = await run(LINKS)
  assert.deepEqual(all.out, LINKS)
  assert.deepEqual(all.w, [])
  // the link to the showcase itself goes, whatever the case of its name
  const own = { type: 'vanity', showcase: 'Example/Vanity', name: 'rocket', tag: 'v1.2.0', module: 'go.example.org/rocket', main_packages: [] }
  const dropped = await run([own, ...LINKS])
  assert.deepEqual(dropped.out, LINKS)
  assert.deepEqual(dropped.n, ['links[0]: the link to Example/Vanity itself; dropped'])
  // a vanity link into another showcase is a neighbour like any other
  assert.deepEqual((await run([own], 'example/other')).out, [own])
  // no links: no neighbours, with a warning; an empty array: none, silently
  for (const empty of ['', '   ']) {
    const r = await run(empty)
    assert.deepEqual(r.out, [], empty)
    assert.deepEqual(r.w, ['links: none given; the card has no neighbors'], empty)
  }
  assert.deepEqual((await run('[]')).out, [])
  // a second channel of one type and showcase
  await assert.rejects(run([LINKS[1], { ...LINKS[1], name: 'rocket-cask', package: 'cask' }]), /links\[1\]: a second link of type brew to example\/homebrew-tap \(links\[0\] is the first\)/)
  await assert.rejects(run([LINKS[1], { ...LINKS[1], showcase: 'Example/Homebrew-Tap' }]), /a second link of type brew/)
  // a link of a form the contract does not know
  for (const [what, bad] of Object.entries({
    'an unknown type': { ...LINKS[0], type: 'future' },
    'no showcase': (({ showcase, ...l }) => l)(LINKS[1]),
    'an extra field': { ...LINKS[3], url: 'https://skills.example.org/catalog/rocket/' },
    'a command': { ...LINKS[1], install: [{ id: 'brew', command: 'brew install example/tap/rocket' }] },
    'the link of the previous contract': { url: 'https://brew.example.org/rocket/', install: [] },
    'a fact of another type': { ...LINKS[0], package: 'formula' },
    'a fact out of its form': { ...LINKS[0], since: '1.0.0' },
  })) {
    await assert.rejects(run([LINKS[0], bad]), /links: a link of a form the contract does not know:\n.*links\[1\]\.json/s, what)
  }
  // not JSON, not an array: the object of the previous contract is refused
  for (const bad of ['not json', '{"brew":{"url":"https://brew.example.org/rocket/"}}', 'null', '"text"']) {
    await assert.rejects(run(bad), /links: not (JSON|a JSON array)/, bad)
  }
})

test('publish lays the links into the card and the release note into its file of the version', async () => {
  const gh = new FakeGitHub()
  const repo = makeRepo({ edit: (dir) => writeFileSync(join(dir, 'marker_links.go'), 'package fixture\n') })
  gh.tagRelease('v1.0.0', repo.sha)
  const links = [
    { type: 'changelog', showcase: 'octolab/changelog', name: 'fixture', tag: 'v1.0.0', notes: 'https://fixture.octolab.org/changelog/v1.0.0/', slogan: 'First light' },
    { type: 'vanity', showcase: CATALOG, name: 'fixture', tag: 'v1.0.0', module: MODULE, main_packages: [`${MODULE}/cmd/tool`] },
    { type: 'install', showcase: 'octolab/install', name: 'fixture', tag: 'v1.0.0', since: 'v1.0.0', platforms: ['linux/amd64'] },
  ]
  const opts = { workspace: repo.dir, sourceTag: 'v1.0.0', callerRepository: SOURCE, catalog: CATALOG, packages: 'auto', writtenBy: 'octomation/vanity-action@v0.2.0', links: JSON.stringify(links) }
  const notices = []
  const out = await publish(opts, { ...gh.clients(), warn: () => {}, notice: (m) => notices.push(m), now: () => new Date('2026-12-06T10:00:00.123Z') })
  assert.equal(out.decision, 'publish')
  assert.equal(out['history-path'], 'history/fixture/v1.0.0.json')
  const card = JSON.parse(gh.head().files['catalog/fixture/index.json'])
  // the link to this showcase is dropped, the others are kept in their order
  assert.deepEqual(card.neighbors, [links[0], links[2]])
  assert.deepEqual(notices, ['links[1]: the link to octolab/vanity itself; dropped', 'fixture: claimed in ownership.yml for octopot/fixture (repository 1000001)'])
  const h = JSON.parse(gh.head().files['history/fixture/v1.0.0.json'])
  assert.deepEqual(Object.keys(h), ['schema', 'type', 'profile', 'repository_id', 'tag', 'sha', 'published_at', 'listed_at', 'slogan', 'links', 'notes', 'written_by', 'module', 'main_packages'])
  assert.equal(h.type, 'vanity')
  assert.equal(h.written_by, 'octomation/vanity-action@v0.2.0')
  assert.equal(h.listed_at, '2026-12-06T10:00:00Z')
  assert.deepEqual(h.notes, { url: links[0].notes, slogan: 'First light' })
  assert.deepEqual(h.main_packages, card.main_packages)

  // the same tag again without links: the card and the history follow,
  // listed_at stays, no catalog tag is made
  const tags = { ...gh.tags }
  const again = await publish({ ...opts, links: '' }, { ...gh.clients(), warn: () => {}, now: () => new Date('2027-01-01T00:00:00Z') })
  assert.equal(again.decision, 'publish')
  assert.deepEqual(gh.tags, tags)
  assert.deepEqual(JSON.parse(gh.head().files['catalog/fixture/index.json']).neighbors, [])
  const h2 = JSON.parse(gh.head().files['history/fixture/v1.0.0.json'])
  assert.equal(h2.listed_at, '2026-12-06T10:00:00Z')
  assert.equal(h2.notes, null)
  assert.match(gh.head().message, /^chore\(fixture\): republish v1\.0\.0\n/)

  // a link of unknown form refuses before anything is written
  const head = gh.head().oid
  await assert.rejects(publish({ ...opts, links: JSON.stringify([{ ...links[2], url: 'https://install.octolab.org/fixture' }]) }, { ...gh.clients(), warn: () => {} }), /a link of a form the contract does not know/)
  await assert.rejects(publish({ ...opts, links: JSON.stringify([links[2], links[2]]) }, { ...gh.clients(), warn: () => {} }), /a second link of type install to octolab\/install/)
  assert.equal(gh.head().oid, head)
})

test('a renamed repository keeps publishing: the same id behind the old name', async () => {
  const gh = new FakeGitHub()
  const repo = makeRepo({ edit: (dir) => writeFileSync(join(dir, 'marker_rename.go'), 'package fixture\n') })
  gh.tagRelease('v1.0.0', repo.sha)
  const opts = { workspace: repo.dir, sourceTag: 'v1.0.0', callerRepository: SOURCE, catalog: CATALOG, packages: 'auto', writtenBy: 'octomation/vanity-action@v0.2.0' }
  const deps = { ...gh.clients(), warn: () => {} }
  await publish(opts, deps)
  // the entry was published under the old name; GitHub answers it with the same id
  gh.pushEntry({ ...JSON.parse(gh.head().files[`modules/${MODULE}.json`]), repository: 'https://github.com/octopot/old-fixture' })
  gh.alias = 'octopot/old-fixture'
  assert.equal((await publish(opts, deps)).decision, 'unchanged')
  const next = makeRepo({ edit: (dir) => writeFileSync(join(dir, 'marker_rename2.go'), 'package fixture\n') })
  gh.tagRelease('v1.1.0', next.sha)
  const out = await publish({ ...opts, workspace: next.dir, sourceTag: 'v1.1.0' }, deps)
  assert.equal(out.decision, 'publish')
  assert.equal(JSON.parse(gh.head().files[`modules/${MODULE}.json`]).repository, `https://github.com/${SOURCE}`)
  // an entry moved to a repository of another id is refused
  gh.alias = null
  gh.pushEntry({ ...JSON.parse(gh.head().files[`modules/${MODULE}.json`]), repository: 'https://github.com/octopot/other' })
  const third = makeRepo({ edit: (dir) => writeFileSync(join(dir, 'marker_rename3.go'), 'package fixture\n') })
  gh.tagRelease('v1.2.0', third.sha)
  await assert.rejects(publish({ ...opts, workspace: third.dir, sourceTag: 'v1.2.0' }, deps), /is claimed by https:\/\/github\.com\/octopot\/other/)
})

test('a version file never changes its repository_id', async () => {
  const gh = new FakeGitHub()
  const repo = makeRepo({ edit: (dir) => writeFileSync(join(dir, 'marker_rid.go'), 'package fixture\n') })
  gh.tagRelease('v1.0.0', repo.sha)
  const opts = { workspace: repo.dir, sourceTag: 'v1.0.0', callerRepository: SOURCE, catalog: CATALOG, packages: 'auto', writtenBy: 'octomation/vanity-action@v0.2.0' }
  await publish(opts, { ...gh.clients(), warn: () => {} })
  const h = 'history/fixture/v1.0.0.json'
  gh.push({ ...gh.head().files, [h]: gh.head().files[h].replace('"repository_id": 1000001', '"repository_id": 7') }, 'another id')
  await assert.rejects(publish(opts, { ...gh.clients(), warn: () => {} }), /^Error: octolab\/vanity: history\/fixture\/v1\.0\.0\.json: repository 7 does not hold fixture; ownership\.yml gives it to octopot\/fixture \(1000001\)$/)
})

test('a card behind its entry: a repeat of its tag refreshes its file of history and leaves the card; without a card it refuses', async () => {
  const gh = new FakeGitHub()
  const repo = makeRepo({ edit: (dir) => writeFileSync(join(dir, 'marker_lag.go'), 'package fixture\n') })
  gh.tagRelease('v1.0.0', repo.sha)
  const opts = { workspace: repo.dir, sourceTag: 'v1.0.0', callerRepository: SOURCE, catalog: CATALOG, packages: 'auto', writtenBy: 'octomation/vanity-action@v0.2.0' }
  const deps = { ...gh.clients(), warn: () => {} }
  await publish(opts, deps)
  const h = 'history/fixture/v1.0.0.json'
  const card = String(gh.head().files['catalog/fixture/index.json'])
  // an old pin moved the entry to v1.3.0 and left the card on v1.0.0
  gh.pushEntry({ ...JSON.parse(gh.head().files[`modules/${MODULE}.json`]), version: 'v1.3.0', commit: 'e'.repeat(40) })
  // v1.0.0 again, from another action: its file is refreshed, the card stays
  const out = await publish({ ...opts, writtenBy: 'octomation/vanity-action@v0.3.1' }, deps)
  assert.equal(out.decision, 'history')
  assert.equal(String(gh.head().files['catalog/fixture/index.json']), card)
  const file = JSON.parse(gh.head().files[h])
  assert.equal(file.written_by, 'octomation/vanity-action@v0.3.1')
  assert.equal(file.sha, repo.sha)
  // the showcase as it is now passes vet: the lagging card binds no file
  const files = new Map(Object.entries(gh.head().files).filter(([p]) => p !== 'hugs.json').map(([p, b]) => [p, Buffer.from(b)]))
  assert.deepEqual(vetFiles(CUE, files, { host: 'go.octolab.org' }), [])

  // an entry with no card at all: the older tag is refused, main stays
  const { [`catalog/fixture/index.json`]: _c, ['catalog/fixture/thumb.png']: _t, ...rest } = gh.head().files
  gh.push(rest, 'an old pin without a card')
  const head = gh.head().oid
  await assert.rejects(publish(opts, deps), /catalog\/fixture\/index\.json is missing, so history\/fixture\/v1\.0\.0\.json would have no card: publish v1\.3\.0, the current version, again first/)
  assert.equal(gh.head().oid, head)
})

test('a new version of a repository with another id is refused: the line of the name is the old one\'s', async () => {
  const gh = new FakeGitHub()
  const repo = makeRepo({ edit: (dir) => writeFileSync(join(dir, 'marker_newid.go'), 'package fixture\n') })
  gh.tagRelease('v1.0.0', repo.sha)
  const opts = { workspace: repo.dir, sourceTag: 'v1.0.0', callerRepository: SOURCE, catalog: CATALOG, packages: 'auto', writtenBy: 'octomation/vanity-action@v0.2.0' }
  const deps = { ...gh.clients(), warn: () => {} }
  await publish(opts, deps)
  // the repository is recreated under the same name and admitted by its new id
  gh.metadata = { ...gh.metadata, id: 2000002 }
  gh.admit(2000002)
  const next = makeRepo({ edit: (dir) => writeFileSync(join(dir, 'marker_newid2.go'), 'package fixture\n') })
  gh.tagRelease('v1.1.0', next.sha)
  const head = gh.head().oid
  await assert.rejects(publish({ ...opts, workspace: next.dir, sourceTag: 'v1.1.0' }, deps), /^Error: fixture is held by octopot\/fixture \(repository 1000001\) in ownership\.yml; choose another name, or a maintainer moves the line$/)
  assert.equal(gh.head().oid, head)
})

test('a revoked module is refused by publish', async () => {
  const gh = new FakeGitHub()
  const repo = makeRepo({ edit: (dir) => writeFileSync(join(dir, 'marker_rev.go'), 'package fixture\n') })
  gh.tagRelease('v1.0.0', repo.sha)
  gh.push({ ...gh.head().files, 'revoked/fixture.json': canonical({ schema: 1, name: 'fixture', module: MODULE, repository_id: 1000001, reason: 'test', revoked_at: '2026-12-06T00:00:00Z' }) }, 'revoke')
  const opts = { workspace: repo.dir, sourceTag: 'v1.0.0', callerRepository: SOURCE, catalog: CATALOG, packages: 'auto', writtenBy: 'octomation/vanity-action@v0.2.0' }
  await assert.rejects(publish(opts, { ...gh.clients(), warn: () => {} }), /fixture is revoked in octolab\/vanity/)
})

// a showcase of one module with a card at v1.1.0 and two versions of history
function catalog() {
  const entry = { schema: 1, name: 'x', module: 'go.octolab.org/x', repository: 'https://github.com/o/x', branch: 'main', visibility: 'public', scope: 'all', packages: [''], topics: [], version: 'v1.1.0', commit: 'b'.repeat(40) }
  const card = {
    schema: 1, type: 'vanity', profile: 'published', repository_id: 7, repository: 'o/x', tag: 'v1.1.0', sha: 'b'.repeat(40), published_at: '2026-12-01T00:00:00Z', slogan: 'Second', links: { release: 'https://github.com/o/x/releases/tag/v1.1.0' }, written_by: 'octomation/vanity-action@v0.2.3',
    project: { name: 'x', title: null, about: null, description: null, emoji: null, url: null, kind: null, theme: null, family: null, status: 'active', archived: false, fork: false, upstream: null, license: null },
    neighbors: [], thumb: null, module: 'go.octolab.org/x', main_packages: ['go.octolab.org/x'], packages: ['go.octolab.org/x'],
  }
  const older = { ...card, tag: 'v1.0.0', sha: 'a'.repeat(40), published_at: '2026-11-01T00:00:00Z', slogan: 'First', links: { release: 'https://github.com/o/x/releases/tag/v1.0.0' } }
  return new Map([
    ['modules/go.octolab.org.json', Buffer.from(format(ROOT_ENTRY))],
    ['modules/go.octolab.org/x.json', Buffer.from(format(entry))],
    ['catalog/x/index.json', bytes(card)],
    ['history/x/v1.1.0.json', bytes(historyOf(card, { listedAt: '2026-12-01T00:01:00Z' }))],
    ['history/x/v1.0.0.json', bytes(historyOf(older, {}))],
    ['ownership.yml', Buffer.from(`${ROOT_LINE}x: {"7": "o/x"}\n`)],
  ])
}
const change = (files, path, fn) => {
  const f = new Map(files)
  f.set(path, path.startsWith('modules/') ? Buffer.from(format(fn(JSON.parse(f.get(path).toString('utf8'))))) : bytes(fn(JSON.parse(f.get(path).toString('utf8')))))
  return f
}
const vet = (files, more) => vetFiles(CUE, files, { host: 'go.octolab.org', ...more })

test('the check of the showcase takes the files of history and refuses what breaks them', () => {
  const base = catalog()
  assert.deepEqual(vet(base), [])
  const broken = {
    'another schema': change(base, 'history/x/v1.0.0.json', (h) => ({ ...h, schema: 2, written_by: 'x' })),
    'a version file of another type': change(base, 'history/x/v1.0.0.json', (h) => ({ ...h, type: 'brew' })),
    'a tag other than the name of the file': change(base, 'history/x/v1.0.0.json', (h) => ({ ...h, tag: 'v0.9.0', links: { release: 'https://github.com/o/x/releases/tag/v0.9.0' } })),
    'the slogan of the current tag differs from the card': change(base, 'history/x/v1.1.0.json', (h) => ({ ...h, slogan: 'Other' })),
    'the packages of the current tag differ from the card': change(base, 'history/x/v1.1.0.json', (h) => ({ ...h, main_packages: [] })),
    'another writer of the current tag': change(base, 'history/x/v1.1.0.json', (h) => ({ ...h, written_by: 'manual' })),
    'another repository_id': change(base, 'history/x/v1.0.0.json', (h) => ({ ...h, repository_id: 8 })),
    'a version newer than the entry': new Map([...base, ['history/x/v1.2.0.json', bytes({ ...JSON.parse(base.get('history/x/v1.1.0.json')), tag: 'v1.2.0', links: { release: 'https://github.com/o/x/releases/tag/v1.2.0' } })]]),
    'history without a card': new Map([...base].filter(([p]) => p !== 'catalog/x/index.json')),
    'an unknown key': change(base, 'history/x/v1.0.0.json', (h) => ({ ...h, extra: 1 })),
    'a command in a version file': change(base, 'history/x/v1.0.0.json', (h) => ({ ...h, install: [{ id: 'go-install', command: 'go install go.octolab.org/x@v1.0.0' }] })),
    'neighbors of the previous contract': change(base, 'catalog/x/index.json', (c) => ({ ...c, neighbors: {} })),
    'an axis value outside the form': change(base, 'catalog/x/index.json', (c) => ({ ...c, project: { ...c.project, kind: 'Cli' } })),
    'a card with its link': change(base, 'catalog/x/index.json', (c) => ({ ...c, link: { url: 'https://go.octolab.org/x/', install: [] } })),
    'a card with publisher': change(base, 'catalog/x/index.json', ({ written_by, ...c }) => ({ ...c, publisher: written_by })),
    'a card without its packages': change(base, 'catalog/x/index.json', ({ packages, ...c }) => c),
    'packages other than the entry': change(base, 'catalog/x/index.json', (c) => ({ ...c, packages: ['go.octolab.org/x', 'go.octolab.org/x/y'] })),
    'a card in the folder of another name': new Map([...[...base].filter(([p]) => p !== 'catalog/x/index.json'), ['catalog/y/index.json', base.get('catalog/x/index.json')]]),
    'a card of a private module': change(base, 'modules/go.octolab.org/x.json', (e) => ({ ...e, visibility: 'private', scope: 'root' })),
    'a card newer than its entry': change(base, 'modules/go.octolab.org/x.json', (e) => ({ ...e, version: 'v1.0.5' })),
    'a card of another commit than its entry': change(base, 'modules/go.octolab.org/x.json', (e) => ({ ...e, commit: 'c'.repeat(40) })),
    'a card without its entry': new Map([...base].filter(([p]) => p !== 'modules/go.octolab.org/x.json')),
    'a picture the card does not name': new Map([...base, ['catalog/x/thumb.png', Buffer.from('png')]]),
    'a card not in canonical bytes': new Map([...base, ['catalog/x/index.json', Buffer.from(JSON.stringify(JSON.parse(base.get('catalog/x/index.json'))))]]),
    'a module of another host': new Map([...base, ['modules/go.example.org/y.json', Buffer.from(format({ ...JSON.parse(base.get('modules/go.octolab.org/x.json')), name: 'y', module: 'go.example.org/y', version: null }))]]),
  }
  for (const [what, files] of Object.entries(broken)) assert.notDeepEqual(vet(files), [], what)
  // the agreement names what it refuses
  assert.deepEqual(vet(broken['a card of a private module']), ['catalog/x/index.json: its module is private; a card is public'])
  assert.deepEqual(vet(broken['packages other than the entry']).filter((l) => !l.startsWith(' ') && !/^packages/.test(l)), ['catalog/x/index.json: packages are not the 1 of its entry modules/go.octolab.org/x.json; publish x again'])
  assert.deepEqual(vet(broken['a card newer than its entry']), ['catalog/x/index.json: the card is of v1.1.0, newer than its entry v1.0.5', 'history/x/v1.1.0.json: newer than its entry v1.0.5'])
  assert.deepEqual(vet(broken['another writer of the current tag']), ['history/x/v1.1.0.json: differs from catalog/x/index.json in written_by'])
  // a card behind its entry binds neither its packages nor its file
  const lagging = change(base, 'modules/go.octolab.org/x.json', (e) => ({ ...e, version: 'v1.2.0', commit: 'c'.repeat(40), packages: ['', '/y'] }))
  assert.deepEqual(vet(lagging), [])
  // an open value is carried as it is
  assert.deepEqual(vet(change(base, 'catalog/x/index.json', (c) => ({ ...c, project: { ...c.project, kind: 'game' } }))), [])
})

test('the check of the showcase reads no gate: one module name, one line of ownership.yml, over the entries, the cards and the files of the versions', () => {
  const base = catalog()
  // published records pass with no admission to hold them to
  assert.deepEqual(vet(base), [])
  // every record of x carries the repository_id of the line of x
  assert.deepEqual(vet(change(base, 'history/x/v1.0.0.json', (h) => ({ ...h, repository_id: 8 }))), ['history/x/v1.0.0.json: repository 8 does not hold x; ownership.yml gives it to o/x (7)'])
  const card = change(change(change(base, 'catalog/x/index.json', (c) => ({ ...c, repository_id: 8 })), 'history/x/v1.0.0.json', (h) => ({ ...h, repository_id: 8 })), 'history/x/v1.1.0.json', (h) => ({ ...h, repository_id: 8 }))
  assert.deepEqual(vet(card), ['catalog/x/index.json', 'history/x/v1.1.0.json', 'history/x/v1.0.0.json'].map((p) => `${p}: repository 8 does not hold x; ownership.yml gives it to o/x (7)`))
  // a name with records and no line, an entry alone included
  assert.deepEqual(vet(new Map([...base, ['ownership.yml', Buffer.from(ROOT_LINE)]])), ['x has records but no line in ownership.yml'])
  assert.deepEqual(vet(new Map([...base, ['ownership.yml', Buffer.from('x: {"7": "o/x"}\n')]])), ['pkg has records but no line in ownership.yml'])
  // a line without records is a reservation
  assert.deepEqual(vet(new Map([...base, ['ownership.yml', Buffer.from(`${ROOT_LINE}reserved: {"9": "o/reserved"}\nx: {"7": "o/x"}\n`)]])), [])
  // no file, or one that breaks its form
  assert.deepEqual(vet(new Map([...base].filter(([p]) => p !== 'ownership.yml'))), ['ownership.yml is missing; every showcase holds its names in it'])
  assert.deepEqual(vet(new Map([...base, ['ownership.yml', Buffer.from(`x: {"7": "o/x"}\n${ROOT_LINE}`)]])), ['ownership.yml:2: pkg is out of order; lines are sorted by name'])
  assert.deepEqual(vet(new Map([...base, ['ownership.yml', Buffer.from(`${ROOT_LINE}x: 7\n`)]])), ['ownership.yml:2: expected <name>: {"<repository id>": "owner/repo"}'])
  // the name x is one module's: a second module named x is refused
  const twice = new Map(base)
  twice.set('modules/go.octolab.org/x2.json', Buffer.from(format({ ...JSON.parse(base.get('modules/go.octolab.org/x.json')), module: 'go.octolab.org/x2', packages: [''] })))
  assert.ok(vet(twice).includes('name x is taken by both go.octolab.org/x and go.octolab.org/x2'), vet(twice).join('\n'))
  // a card of x in the folder of another name is refused
  const moved = new Map(base)
  moved.set('catalog/y/index.json', base.get('catalog/x/index.json'))
  assert.ok(vet(moved).some((l) => l.startsWith('catalog/y/index.json: the card of "x" in the folder of y')), vet(moved).join('\n'))
  // a card of a newer contract is kept as it is, and named in the check of a showcase
  const newer = change(base, 'catalog/x/index.json', (c) => ({ ...c, schema: 2, repository_id: 9 }))
  assert.deepEqual(vet(newer), [])
  assert.deepEqual(vet(newer, { newer: 'problem' }), ["catalog/x/index.json: schema 2, not the contract 1 this vet reads; move the showcase's check to a version of the action that writes it"])
})

test('the check of the showcase names a file under catalog/ or history/ that is no record', () => {
  const base = catalog()
  const odd = new Map([...base, ['catalog/x/extra.json', Buffer.from('{}\n')], ['history/x/v9.9.9-rc.1.json', Buffer.from('{}\n')], ['history/ghost/notes.json', Buffer.from('x')]])
  assert.deepEqual(vet(odd).filter((l) => /no record of the contract/.test(l)).map((l) => l.split(':')[0]), ['catalog/x/extra.json', 'history/ghost/notes.json', 'history/x/v9.9.9-rc.1.json'])
})

test('a revoked module keeps its entry and has neither card nor history', () => {
  const mark = { schema: 1, name: 'x', module: 'go.octolab.org/x', repository_id: 7, reason: 'Abandoned', revoked_at: '2026-12-06T00:00:00Z' }
  const revoked = new Map([...catalog()].filter(([p]) => p.startsWith('modules/') || p === 'ownership.yml'))
  revoked.set('revoked/x.json', bytes(mark))
  assert.deepEqual(vet(revoked), [])
  // a revocation does not free the name: its line stays, and the mark
  // carries its id
  assert.deepEqual(vet(new Map([...revoked, ['ownership.yml', Buffer.from(ROOT_LINE)]])), ['x has records but no line in ownership.yml'])
  assert.deepEqual(vet(new Map([...revoked, ['revoked/x.json', bytes({ ...mark, repository_id: 8 })]])), ['revoked/x.json: repository 8 does not hold x; ownership.yml gives it to o/x (7)'])
  assert.deepEqual(vet(new Map([...catalog(), ['revoked/x.json', bytes(mark)]])), ['revoked/x.json: x is revoked and still has its card catalog/x/index.json'])
  assert.deepEqual(vet(new Map([...revoked, ['revoked/x.json', bytes({ ...mark, module: 'go.octolab.org/y' })]])), ['revoked/x.json: no entry modules/go.octolab.org/y.json; a revoked module keeps its entry'])
  assert.notDeepEqual(vet(new Map([...revoked, ['revoked/x.json', bytes({ ...mark, reason: '' })]])), [], 'a mark without a reason')
})

test('publish with an empty tag takes the latest stable release, not the latest tag', async () => {
  const pages = {
    1: [
      { tag_name: 'v1.4.0', draft: true, prerelease: false },
      { tag_name: 'v1.3.0-rc.1', draft: false, prerelease: true },
      { tag_name: 'v1.3.0', draft: false, prerelease: true },
      { tag_name: 'v1.2.0', draft: false, prerelease: false },
      { tag_name: 'v1.10.0-beta', draft: false, prerelease: false },
      { tag_name: 'release-2', draft: false, prerelease: false },
      { tag_name: 'v1.2.10', draft: false, prerelease: false },
    ],
  }
  const asked = []
  const rest = async (method, path) => {
    asked.push(path)
    return pages[Number(/[?&]page=(\d+)/.exec(path)[1])] || []
  }
  assert.equal(await latestRelease(rest, 'o/x'), 'v1.2.10')
  assert.deepEqual(asked, ['/repos/o/x/releases?per_page=100&page=1'])
  assert.equal(await latestRelease(async () => [], 'o/x'), null)
})

test('latestRelease reads every page of the releases', async () => {
  const rest = async (method, path) => {
    const page = Number(/[?&]page=(\d+)/.exec(path)[1])
    if (page < 60) return Array.from({ length: 100 }, (_, i) => ({ tag_name: `v9.${page}.${i}-rc`, draft: false, prerelease: true }))
    return page === 60 ? [{ tag_name: 'v1.0.0', draft: false, prerelease: false }] : []
  }
  assert.equal(await latestRelease(rest, 'o/x'), 'v1.0.0')
})
