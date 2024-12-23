// The hub layout: the link the catalog
// gives its neighbours, the neighbors of a card, the files of history and
// the mark of a revoked module, and what the check of the catalog refuses.

import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

import { latestRelease, nextPatch } from '../scripts/action.mjs'
import { addressProblems } from '../scripts/bytes.mjs'
import { canonical } from '../scripts/card.mjs'
import { ensureCue } from '../scripts/cue.mjs'
import { vetCatalog } from '../scripts/schema.mjs'
import { historyOf } from '../scripts/history.mjs'
import { packagesOf, pageOf } from '../scripts/address.mjs'
import { UsageError } from '../scripts/go.mjs'
import { installOf, link, linkHub, linkOf, urlOf } from '../scripts/link.mjs'
import { COMMAND_IDS, neighborsOf } from '../scripts/neighbors.mjs'
import { publish } from '../scripts/publish.mjs'
import { CATALOG, FakeGitHub, MODULE, SOURCE, makeRepo } from './fake.mjs'

const bytes = (v) => Buffer.from(canonical(v))

test('the link: the page of the module and the commands at the tag', () => {
  assert.equal(urlOf('go.octolab.org/toolset/maintainer'), 'https://go.octolab.org/toolset/maintainer/')
  assert.equal(urlOf('go.octolab.org'), 'https://go.octolab.org/')
  assert.deepEqual(installOf('go.octolab.org/x', ['go.octolab.org/x', 'go.octolab.org/x/cmd/y'], 'v1.2.3'), [
    { id: 'go-install', command: 'go install go.octolab.org/x@v1.2.3' },
    { id: 'go-install', command: 'go install go.octolab.org/x/cmd/y@v1.2.3' },
  ])
  assert.deepEqual(installOf('go.octolab.org/x', [], 'v1.2.3'), [{ id: 'go-get', command: 'go get go.octolab.org/x@v1.2.3' }])
  assert.deepEqual(installOf('go.octolab.org/x', [], null), [{ id: 'go-get', command: 'go get go.octolab.org/x@latest' }])
  assert.deepEqual(Object.keys(linkOf({ module: 'go.octolab.org/x', mainPackages: [], tag: 'v1.0.0' })), ['url', 'install'])
})

test('the rule of addresses checks every value before it enters a command', () => {
  assert.deepEqual(packagesOf('go.octolab.org/x', ['', '/a', '/cmd/b']), ['go.octolab.org/x', 'go.octolab.org/x/a', 'go.octolab.org/x/cmd/b'])
  for (const module of ['example.com/x', 'go.octolab.org/X', 'go.octolab.org/x;rm', 'go.octolab.org/x y', 'go.octolab.org/../x', '', null]) {
    assert.throws(() => pageOf(module), UsageError, String(module))
    assert.throws(() => installOf(module, [], 'v1.0.0'), UsageError, String(module))
    assert.throws(() => packagesOf(module, ['']), UsageError, String(module))
  }
  for (const tag of ['v1.0', 'v1.0.0-rc.1', 'v01.0.0', 'latest', 'v1.0.0;x', '', undefined]) assert.throws(() => installOf('go.octolab.org/x', [], tag), UsageError, String(tag))
  for (const p of ['go.octolab.org/y', 'go.octolab.org/xy', 'go.octolab.org/x/internal/gen', 'go.octolab.org/x/cmd/a b', 'go.octolab.org/x/cmd/a;b', 'go.octolab.org/x/cmd/testdata', 'go.octolab.org/x/cmd/.hidden', 42]) {
    assert.throws(() => installOf('go.octolab.org/x', [p], 'v1.0.0'), UsageError, String(p))
  }
  assert.throws(() => installOf('go.octolab.org/x', 'go.octolab.org/x', 'v1.0.0'), UsageError)
  for (const paths of [[], ['/a'], ['', 'a'], ['', '/a b'], ['', '/../a'], ['', '/a;b'], ['', null], null]) {
    assert.throws(() => packagesOf('go.octolab.org/x', paths), UsageError, JSON.stringify(paths))
  }
})

test('check in CI without a tag: the patch after the latest stable one, the first release without one', () => {
  assert.equal(nextPatch('v1.2.3'), 'v1.2.4')
  assert.equal(nextPatch(null, 'go.octolab.org/x'), 'v0.1.0')
  assert.equal(nextPatch(null, 'go.octolab.org/x/v3'), 'v3.0.0')
  assert.equal(nextPatch(null, ''), 'v0.1.0')
})

test('link gives nothing for a private repository, a prerelease or a module outside the catalog', async () => {
  const local = (module, mains = ['']) => () => ({ module, mains, commit: 'a'.repeat(40) })
  const opts = { path: '/x', repository: 'octopot/fixture', tag: 'v1.0.0' }
  const pub = { visibility: 'public' }
  const ok = await link(opts, { repo: pub, localModule: local(MODULE) })
  assert.deepEqual(ok.link, { url: `https://${MODULE}/`, install: [{ id: 'go-install', command: `go install ${MODULE}@v1.0.0` }] })
  assert.equal((await link(opts, { repo: { visibility: 'private' }, localModule: local(MODULE) })).link, null)
  assert.equal((await link({ ...opts, tag: 'v1.0.0-rc.1' }, { repo: pub, localModule: local(MODULE) })).link, null)
  assert.equal((await link(opts, { repo: pub, localModule: local('example.com/x') })).link, null)
  // a module of the catalog no command can be made of: no link, with the reason of address.mjs
  for (const module of [`${MODULE}/a b`, `${MODULE}/../x`, `${MODULE}/x;rm`]) {
    const r = await link(opts, { repo: pub, localModule: local(module) })
    assert.equal(r.link, null, module)
    assert.match(r.reason, /not a module path of go\.octolab\.org/, module)
  }
  await assert.rejects(link({ ...opts, tag: 'main' }, { repo: pub, localModule: local(MODULE) }), /release tags look like vX\.Y\.Z/)
  // the GitHub release of the tag, when there is one, has its say
  // a draft is not found by its tag, only in the list of releases
  const source = (rel) => ({ rest: async (method, path) => (path === '/repos/octopot/fixture/releases/tags/v1.0.0' ? (rel?.draft ? null : rel) : path.startsWith('/repos/octopot/fixture/releases?') && rel ? [{ tag_name: 'v0.9.0' }, { tag_name: 'v1.0.0', ...rel }] : null) })
  for (const rel of [{ draft: true }, { prerelease: true }]) {
    const out = await link(opts, { repo: pub, localModule: local(MODULE), sourceClient: source(rel) })
    assert.equal(out.link, null)
    assert.match(out.reason, /the release v1\.0\.0 is marked a (draft|prerelease)/)
  }
  assert.deepEqual((await link(opts, { repo: pub, localModule: local(MODULE), sourceClient: source({ draft: false, prerelease: false }) })).link, ok.link)
  assert.deepEqual((await link(opts, { repo: pub, localModule: local(MODULE), sourceClient: source(null) })).link, ok.link)
})

test('link --hub: every public card, keyed by repository_id, none for a module without one', () => {
  const entry = (name, module, visibility) => ({ schema: 1, name, module, repository: 'https://github.com/o/r', branch: 'main', visibility, scope: 'all', packages: [''], topics: [], version: null, commit: 'a'.repeat(40) })
  const card = (name, module, id, tag, mains) => ({ schema: 1, repository_id: id, repository: `o/${name}`, tag, module, main_packages: mains, project: { name } })
  const files = new Map([
    ['modules/go.octolab.org/a.json', bytes(entry('a', 'go.octolab.org/a', 'public'))],
    ['modules/go.octolab.org/b.json', bytes(entry('b', 'go.octolab.org/b', 'private'))],
    ['modules/go.octolab.org/c.json', bytes(entry('c', 'go.octolab.org/c', 'public'))],
    ['cards/a/index.json', bytes(card('a', 'go.octolab.org/a', 20, 'v1.0.0', ['go.octolab.org/a']))],
    ['cards/c/index.json', bytes(card('c', 'go.octolab.org/c', 3, null, []))],
  ])
  const out = linkHub(files)
  assert.deepEqual(Object.keys(out), ['3', '20'])
  assert.deepEqual(out['20'], { repository: 'o/a', url: 'https://go.octolab.org/a/', install: [{ id: 'go-install', command: 'go install go.octolab.org/a@v1.0.0' }] })
  assert.deepEqual(out['3'].install, [{ id: 'go-get', command: 'go get go.octolab.org/c@latest' }])
  // a card in the folder of another name, or with a value no command is
  // made of, gives no link and a notice
  const notices = []
  const odd = new Map([...files, ['cards/x/index.json', bytes(card('a', 'go.octolab.org/a', 21, 'v1.0.0', []))], ['cards/c/index.json', bytes(card('c', 'go.octolab.org/c', 3, null, ['go.octolab.org/c/internal/x']))]])
  assert.deepEqual(Object.keys(linkHub(odd, (m) => notices.push(m))), ['20'])
  assert.deepEqual(notices, ['cards/x/index.json: the card of "a" in the folder of x; no link', 'o/c: main package "go.octolab.org/c/internal/x": not the root or cmd/<name> of go.octolab.org/c; no link'])
})

test('neighbors: wget is a known id, and brew gives the commands of the life of a package', () => {
  assert.deepEqual(COMMAND_IDS, ['brew', 'curl', 'wget', 'go-install', 'go-get', 'claude', 'codex', 'skills', 'binary'])
  const install = [{ id: 'curl', command: 'curl -sSf https://install.octolab.org/x | sh -s -- -b ~/.local/bin' }, { id: 'wget', command: 'wget -qO- https://install.octolab.org/x | sh -s -- -b ~/.local/bin' }]
  const life = [
    { role: 'upgrade', command: 'brew upgrade --formula octolab/tap/x' },
    { role: 'remove', command: 'brew uninstall --formula octolab/tap/x' },
    { role: 'start', command: 'brew services start octolab/tap/x' },
    { role: 'stop', command: 'brew services stop octolab/tap/x' },
  ]
  const brew = { url: 'https://brew.octolab.org/x/', install: [{ id: 'brew', command: 'brew install --formula octolab/tap/x' }], life, name: 'x', service: true }
  const w = []
  const n = neighborsOf(JSON.stringify({ brew, install: { url: 'https://install.octolab.org/catalog/x/', install } }), (m) => w.push(m))
  assert.deepEqual(w, [])
  assert.deepEqual(n.install.install, install)
  assert.deepEqual(n.brew, { url: brew.url, install: brew.install, life, service: true })
  assert.deepEqual(Object.keys(n.brew), ['url', 'install', 'life', 'service'])
  // life is read as install is: another role is skipped silently, an element
  // without a role or with a bad command is dropped with a warning
  const w2 = []
  const odd = neighborsOf(JSON.stringify({ brew: { ...brew, life: [{ role: 'reload', command: 'brew services restart x' }, { command: 'x' }, { role: 'stop', command: 'two\nlines' }, life[0]] } }), (m) => w2.push(m))
  assert.deepEqual(odd.brew.life, [life[0]])
  assert.deepEqual(w2, ['links.brew.life: an element without a role; dropped', 'links.brew.life: the stop command is not one line of at most 512 characters; dropped'])
  const w3 = []
  assert.equal(neighborsOf(JSON.stringify({ brew: { ...brew, life: 'brew upgrade x' } }), (m) => w3.push(m)).brew.life, undefined)
  assert.deepEqual(w3, ['links.brew.life is not a list; dropped'])
})

test('neighbors keep the declared neighbours and fields, drop the rest, warn about what is bad', () => {
  const warnings = []
  const n = neighborsOf(
    JSON.stringify({
      vanity: { url: 'https://go.octolab.org/x/' },
      brew: { url: 'https://brew.octolab.org/x/', install: [{ id: 'brew', command: 'brew install octolab/tap/x' }, { id: 'nix', command: 'nix run x' }], name: 'x', service: 'yes', service_url: 'http://x.localhost/' },
      install: { url: 'https://install.octolab.org/catalog/x/', since: 'v1.0.0', platforms: ['linux/amd64'] },
      skills: { url: 'http://skills.octolab.org/x/', skills: ['x'] },
      changelog: { url: 'https://kamil.samigullin.info/notes/x', slogan: 'New things' },
      future: { url: 'https://future.octolab.org/' },
    }),
    (m) => warnings.push(m),
  )
  assert.deepEqual(n, {
    brew: { url: 'https://brew.octolab.org/x/', install: [{ id: 'brew', command: 'brew install octolab/tap/x' }] },
    changelog: { url: 'https://kamil.samigullin.info/notes/x', slogan: 'New things' },
    install: { url: 'https://install.octolab.org/catalog/x/', since: 'v1.0.0' },
  })
  assert.deepEqual(warnings, ['links.brew.service is not valid; dropped', 'links.skills has no https url of one line and at most 2048 characters; the link is dropped'])
  for (const empty of ['', 'not json', '[]']) {
    const w = []
    assert.equal(neighborsOf(empty, (m) => w.push(m)), null, empty)
    assert.equal(w.length, 1, empty)
  }
  // an object with no declared neighbour is no neighbors, without a word
  for (const none of ['{}', JSON.stringify({ vanity: { url: 'https://go.octolab.org/' } })]) {
    const w = []
    assert.equal(neighborsOf(none, (m) => w.push(m)), null, none)
    assert.deepEqual(w, [], none)
  }
})

// The shared table of the four hub actions: the same links input gives the
// same acceptance in every catalog, cut to what this catalog declares.
test('neighbors: the shared table of link acceptance', () => {
  const run = (links) => {
    const w = []
    return { n: neighborsOf(typeof links === 'string' ? links : JSON.stringify(links), (m) => w.push(m)), w }
  }
  const valid = {
    brew: { url: 'https://brew.octolab.org/x/', install: [{ id: 'brew', command: 'brew install octolab/tap/x' }], name: 'x', service: true, service_url: 'http://x.localhost:17999/' },
    changelog: { url: 'https://changelog.octolab.org/x/v1.0.0/', slogan: 'New things' },
    install: { url: 'https://install.octolab.org/x/', install: [{ id: 'curl', command: 'curl -fsSL https://install.octolab.org/x | sh' }], since: 'v1.0.0', platforms: ['darwin/arm64', 'linux/amd64'] },
    skills: { url: 'https://skills.octolab.org/x/', install: [{ id: 'claude', command: '/plugin install x@octolab' }], skills: ['x', 'x-extra'] },
    vanity: { url: 'https://go.octolab.org/x/', install: [{ id: 'go-install', command: 'go install go.octolab.org/x@v1.0.0' }] },
  }
  // one valid link of every channel: the own channel goes, the rest is cut
  // to the declared fields, without a warning
  const all = run(valid)
  assert.deepEqual(all.w, [])
  assert.deepEqual(all.n, {
    brew: { url: valid.brew.url, install: valid.brew.install, service: true },
    changelog: valid.changelog,
    install: { url: valid.install.url, install: valid.install.install, since: 'v1.0.0' },
    skills: { url: valid.skills.url, skills: ['x', 'x-extra'] },
  })
  // an unknown channel and an unknown field go without a word
  const unknown = run({ future: { url: 'https://future.octolab.org/' }, changelog: { ...valid.changelog, colour: 'red' } })
  assert.deepEqual(unknown.n, { changelog: valid.changelog })
  assert.deepEqual(unknown.w, [])
  // an unknown command id is skipped without a word; a bad command of a
  // known id is dropped with a warning; the others stay
  const ids = run({ brew: { url: valid.brew.url, install: [{ id: 'nix', command: 'nix run x' }, { id: 'brew', command: 'two\nlines' }, { id: 'brew', command: 'x'.repeat(513) }, { id: 'binary', command: 'x' }] } })
  assert.deepEqual(ids.n, { brew: { url: valid.brew.url, install: [{ id: 'binary', command: 'x' }] } })
  assert.equal(ids.w.length, 2)
  assert.ok(ids.w.every((m) => /^links\.brew\.install: the brew command is not one line/.test(m)), ids.w.join('\n'))
  const onlyBad = run({ brew: { url: valid.brew.url, install: [{ id: 'brew', command: '' }] } })
  assert.deepEqual(onlyBad.n, { brew: { url: valid.brew.url } })
  assert.equal(onlyBad.w.length, 1)
  const notList = run({ brew: { url: valid.brew.url, install: { id: 'brew' } } })
  assert.deepEqual(notList.n, { brew: { url: valid.brew.url } })
  assert.deepEqual(notList.w, ['links.brew.install is not a list; dropped'])
  // a bad url drops the whole link, with a warning
  for (const url of [undefined, 'http://changelog.octolab.org/x/', 'https://changelog.octolab.org/x/\nmore', `https://changelog.octolab.org/${'x'.repeat(2048)}`]) {
    const r = run({ changelog: { url, slogan: 'New things' }, brew: valid.brew })
    assert.deepEqual(Object.keys(r.n), ['brew'], String(url))
    assert.equal(r.w.length, 1, String(url))
    assert.match(r.w[0], /^links\.changelog has no https url/)
  }
  // each bad fact is dropped alone, with a warning, on any channel's link
  const facts = {
    since: ['1.0.0', 'v1.0', 'v1.0.0-rc.1', 7],
    platforms: [[], ['Linux/amd64'], ['linux/amd64', 'linux/amd64'], 'linux/amd64'],
    skills: [[], ['X'], ['x', 'x'], 'x'],
    name: ['X', 'x..y', '', 1],
    service: ['yes', 1, null],
    service_url: ['two\nlines', 'x'.repeat(513), 5],
    slogan: ['', 'x'.repeat(49), 'Ends with a period.', ' padded', 3],
  }
  for (const [fact, bad] of Object.entries(facts)) {
    for (const value of bad) {
      const r = run({ install: { url: valid.install.url, since: 'v1.0.0', [fact]: value } })
      assert.equal(r.n.install.url, valid.install.url, `${fact} ${JSON.stringify(value)}`)
      assert.deepEqual(r.w, [`links.install.${fact} is not valid; dropped`], `${fact} ${JSON.stringify(value)}`)
      if (fact !== 'since') assert.equal(r.n.install.since, 'v1.0.0')
      else assert.equal(r.n.install.since, undefined)
    }
  }
  // an ellipsis is not a single closing period
  assert.deepEqual(run({ changelog: { url: valid.changelog.url, slogan: 'More to come...' } }).n.changelog.slogan, 'More to come...')
  // empty and not-JSON input: no neighbors and one warning
  for (const empty of ['', '   ', 'not json', '[]', 'null', '"text"']) {
    const r = run(empty)
    assert.equal(r.n, null, empty)
    assert.equal(r.w.length, 1, empty)
  }
  // the edges every hub action decides the same way
  const edge = (links) => run(links)
  // an unknown channel alone: no neighbors, without a word
  assert.deepEqual(edge({ future: { url: 'https://future.octolab.org/' } }), { n: null, w: [] })
  // an http url: the link is dropped, with exactly one warning
  const http = edge({ changelog: { url: 'http://changelog.octolab.org/x/', slogan: 'New things' } })
  assert.equal(http.n, null)
  assert.equal(http.w.length, 1)
  // an element of install[] without an id: dropped, with one warning
  const noId = edge({ brew: { url: valid.brew.url, install: [{ command: 'brew install x' }] } })
  assert.deepEqual(noId.n, { brew: { url: valid.brew.url } })
  assert.deepEqual(noId.w, ['links.brew.install: an element without an id; dropped'])
  // since with a leading zero is no stable tag: dropped, with a warning
  const zero = edge({ install: { url: valid.install.url, since: 'v01.6.2' } })
  assert.deepEqual(zero.n, { install: { url: valid.install.url } })
  assert.deepEqual(zero.w, ['links.install.since is not valid; dropped'])
  // a skill name over 64 characters: dropped, with a warning
  const long = edge({ skills: { url: valid.skills.url, skills: ['a'.repeat(70)] } })
  assert.deepEqual(long.n, { skills: { url: valid.skills.url } })
  assert.deepEqual(long.w, ['links.skills.skills is not valid; dropped'])
})

test('link --hub: several modules of one repository give the main one\'s link, with a notice', () => {
  const entry = (name, module) => ({ schema: 1, name, module, repository: 'https://github.com/o/tool', branch: 'main', visibility: 'public', scope: 'all', packages: [''], topics: [], version: null, commit: 'a'.repeat(40) })
  const card = (name, module, id, tag, repository = 'o/tool') => ({ schema: 1, repository_id: id, repository, tag, module, main_packages: [], project: { name } })
  const files = (cards) => new Map(cards.flatMap(([name, module, id, tag, repository]) => [
    [`modules/${module}.json`, bytes(entry(name, module))],
    [`cards/${name}/index.json`, bytes(card(name, module, id, tag, repository))],
  ]))
  // the module whose name is the repository's, case ignored
  let notices = []
  let out = linkHub(files([['ecosystem/tool', 'go.octolab.org/ecosystem/tool', 5, 'v2.0.0'], ['tool', 'go.octolab.org/tool', 5, 'v1.0.0', 'o/Tool']]), (m) => notices.push(m))
  assert.equal(out['5'].url, 'https://go.octolab.org/tool/')
  assert.equal(notices.length, 1)
  assert.match(notices[0], /2 modules of one repository; the link is tool's, not ecosystem\/tool's/)
  // else the newest tag, a module without a version last
  notices = []
  out = linkHub(files([['a', 'go.octolab.org/a', 5, null], ['b', 'go.octolab.org/b', 5, 'v1.2.0'], ['c', 'go.octolab.org/c', 5, 'v1.10.0']]), (m) => notices.push(m))
  assert.equal(out['5'].url, 'https://go.octolab.org/c/')
  assert.match(notices[0], /the link is c's, not a, b's/)
  // a tie by name order
  out = linkHub(files([['b', 'go.octolab.org/b', 5, 'v1.0.0'], ['a', 'go.octolab.org/a', 5, 'v1.0.0']]))
  assert.equal(out['5'].url, 'https://go.octolab.org/a/')
  // one module per repository: no notice
  notices = []
  linkHub(files([['a', 'go.octolab.org/a', 5, 'v1.0.0'], ['b', 'go.octolab.org/b', 6, 'v1.0.0']]), (m) => notices.push(m))
  assert.deepEqual(notices, [])
})

test('publish lays the links into the card and the release note into its file of history', async () => {
  const gh = new FakeGitHub()
  const repo = makeRepo({ edit: (dir) => writeFileSync(join(dir, 'marker_links.go'), 'package fixture\n') })
  gh.tagRelease('v1.0.0', repo.sha)
  const links = { changelog: { url: 'https://kamil.samigullin.info/notes/fixture-v1', slogan: 'First light' }, install: { url: 'https://install.octolab.org/catalog/fixture/', install: [{ id: 'curl', command: 'curl -sSfL https://install.octolab.org/fixture | sh' }] } }
  const opts = { workspace: repo.dir, sourceTag: 'v1.0.0', callerRepository: SOURCE, catalog: CATALOG, packages: 'auto', publisher: 'octomation/vanity-action@v0.2.0', links: JSON.stringify(links) }
  const out = await publish(opts, { ...gh.clients(), warn: () => {}, now: () => new Date('2026-12-06T10:00:00.123Z') })
  assert.equal(out.decision, 'publish')
  assert.equal(out['history-path'], 'history/fixture/v1.0.0.json')
  const card = JSON.parse(gh.head().files['cards/fixture/index.json'])
  assert.deepEqual(card.neighbors, links)
  const h = JSON.parse(gh.head().files['history/fixture/v1.0.0.json'])
  assert.deepEqual(Object.keys(h), ['schema', 'profile', 'repository_id', 'tag', 'sha', 'published_at', 'listed_at', 'slogan', 'links', 'notes', 'publisher', 'module', 'main_packages', 'install'])
  assert.deepEqual(h.install, card.link.install)
  assert.equal(h.listed_at, '2026-12-06T10:00:00Z')
  assert.deepEqual(h.notes, links.changelog)
  assert.deepEqual(h.main_packages, card.main_packages)

  // the same tag again with other links: the card and the history follow,
  // listed_at stays, no catalog tag is made
  const tags = { ...gh.tags }
  const again = await publish({ ...opts, links: '' }, { ...gh.clients(), warn: () => {}, now: () => new Date('2027-01-01T00:00:00Z') })
  assert.equal(again.decision, 'publish')
  assert.deepEqual(gh.tags, tags)
  assert.equal(JSON.parse(gh.head().files['cards/fixture/index.json']).neighbors, undefined)
  const h2 = JSON.parse(gh.head().files['history/fixture/v1.0.0.json'])
  assert.equal(h2.listed_at, '2026-12-06T10:00:00Z')
  assert.equal(h2.notes, undefined)
  assert.match(gh.head().message, /^chore\(fixture\): republish v1\.0\.0\n/)
})

test('a renamed repository keeps publishing: the same id behind the old name', async () => {
  const gh = new FakeGitHub()
  const repo = makeRepo({ edit: (dir) => writeFileSync(join(dir, 'marker_rename.go'), 'package fixture\n') })
  gh.tagRelease('v1.0.0', repo.sha)
  const opts = { workspace: repo.dir, sourceTag: 'v1.0.0', callerRepository: SOURCE, catalog: CATALOG, packages: 'auto', publisher: 'octomation/vanity-action@v0.2.0' }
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
  const opts = { workspace: repo.dir, sourceTag: 'v1.0.0', callerRepository: SOURCE, catalog: CATALOG, packages: 'auto', publisher: 'octomation/vanity-action@v0.2.0' }
  await publish(opts, { ...gh.clients(), warn: () => {} })
  const h = 'history/fixture/v1.0.0.json'
  gh.push({ ...gh.head().files, [h]: gh.head().files[h].replace('"repository_id": 1000001', '"repository_id": 7') }, 'another id')
  await assert.rejects(publish(opts, { ...gh.clients(), warn: () => {} }), /belongs to repository 7, this release to 1000001/)
})

test('a card behind its entry: a repeat of its tag refreshes its file of history and leaves the card; without a card it refuses', async () => {
  const gh = new FakeGitHub()
  const repo = makeRepo({ edit: (dir) => writeFileSync(join(dir, 'marker_lag.go'), 'package fixture\n') })
  gh.tagRelease('v1.0.0', repo.sha)
  const opts = { workspace: repo.dir, sourceTag: 'v1.0.0', callerRepository: SOURCE, catalog: CATALOG, packages: 'auto', publisher: 'octomation/vanity-action@v0.2.0' }
  const deps = { ...gh.clients(), warn: () => {} }
  await publish(opts, deps)
  const h = 'history/fixture/v1.0.0.json'
  const card = String(gh.head().files['cards/fixture/index.json'])
  // an old pin moved the entry to v1.3.0 and left the card on v1.0.0
  gh.pushEntry({ ...JSON.parse(gh.head().files[`modules/${MODULE}.json`]), version: 'v1.3.0', commit: 'e'.repeat(40) })
  // v1.0.0 again, from another action: its file is refreshed, the card stays
  const out = await publish({ ...opts, publisher: 'octomation/vanity-action@v0.3.1' }, deps)
  assert.equal(out.decision, 'history')
  assert.equal(String(gh.head().files['cards/fixture/index.json']), card)
  const file = JSON.parse(gh.head().files[h])
  assert.equal(file.publisher, 'octomation/vanity-action@v0.3.1')
  assert.equal(file.sha, repo.sha)
  // the hub as it is now passes the schema: the lagging card binds no file
  const files = new Map(Object.entries(gh.head().files).map(([p, b]) => [p, Buffer.from(b)]))
  assert.deepEqual(vetCatalog(await ensureCue(), files), [])

  // an entry with no card at all: the older tag is refused, main stays
  const { [`cards/fixture/index.json`]: _c, ['cards/fixture/thumb.png']: _t, ...rest } = gh.head().files
  gh.push(rest, 'an old pin without a card')
  const head = gh.head().oid
  await assert.rejects(publish(opts, deps), /cards\/fixture\/index\.json is missing, so history\/fixture\/v1\.0\.0\.json would have no card: publish v1\.3\.0, the current version, again first/)
  assert.equal(gh.head().oid, head)
})

test('a new version of a repository with another id is refused while the name holds versions of the old one', async () => {
  const gh = new FakeGitHub()
  const repo = makeRepo({ edit: (dir) => writeFileSync(join(dir, 'marker_newid.go'), 'package fixture\n') })
  gh.tagRelease('v1.0.0', repo.sha)
  const opts = { workspace: repo.dir, sourceTag: 'v1.0.0', callerRepository: SOURCE, catalog: CATALOG, packages: 'auto', publisher: 'octomation/vanity-action@v0.2.0' }
  const deps = { ...gh.clients(), warn: () => {} }
  await publish(opts, deps)
  // the repository is recreated under the same name, the gate moved to it
  gh.metadata = { ...gh.metadata, id: 2000002 }
  gh.admit('fixture', 2000002)
  const next = makeRepo({ edit: (dir) => writeFileSync(join(dir, 'marker_newid2.go'), 'package fixture\n') })
  gh.tagRelease('v1.1.0', next.sha)
  const head = gh.head().oid
  await assert.rejects(publish({ ...opts, workspace: next.dir, sourceTag: 'v1.1.0' }, deps), /history\/fixture\/v1\.0\.0\.json belongs to repository 1000001, this release to 2000002/)
  assert.equal(gh.head().oid, head)
})

test('a revoked module is refused by publish', async () => {
  const gh = new FakeGitHub()
  const repo = makeRepo({ edit: (dir) => writeFileSync(join(dir, 'marker_rev.go'), 'package fixture\n') })
  gh.tagRelease('v1.0.0', repo.sha)
  gh.push({ ...gh.head().files, 'revoked/fixture.json': canonical({ schema: 1, name: 'fixture', module: MODULE, repository_id: 1000001, reason: 'test', revoked_at: '2026-12-06T00:00:00Z' }) }, 'revoke')
  const opts = { workspace: repo.dir, sourceTag: 'v1.0.0', callerRepository: SOURCE, catalog: CATALOG, packages: 'auto', publisher: 'octomation/vanity-action@v0.2.0' }
  await assert.rejects(publish(opts, { ...gh.clients(), warn: () => {} }), /fixture is revoked in octolab\/vanity/)
})

// a catalog of one module with a card at v1.1.0 and two versions of history
function catalog() {
  const entry = { schema: 1, name: 'x', module: 'go.octolab.org/x', repository: 'https://github.com/o/x', branch: 'main', visibility: 'public', scope: 'all', packages: [''], topics: [], version: 'v1.1.0', commit: 'b'.repeat(40) }
  const card = {
    schema: 1, profile: 'published', repository_id: 7, repository: 'o/x', tag: 'v1.1.0', sha: 'b'.repeat(40), published_at: '2026-12-01T00:00:00Z', slogan: 'Second', links: { release: 'https://github.com/o/x/releases/tag/v1.1.0' }, publisher: 'octomation/vanity-action@v0.2.0',
    project: { name: 'x', title: null, about: null, description: null, emoji: null, url: null, kind: null, theme: null, family: null, status: 'active', archived: false, fork: false, upstream: null, license: null },
    thumb: null, module: 'go.octolab.org/x', main_packages: ['go.octolab.org/x'], packages: ['go.octolab.org/x'],
    link: { url: 'https://go.octolab.org/x/', install: [{ id: 'go-install', command: 'go install go.octolab.org/x@v1.1.0' }] },
  }
  const older = { ...card, tag: 'v1.0.0', sha: 'a'.repeat(40), published_at: '2026-11-01T00:00:00Z', slogan: 'First', links: { release: 'https://github.com/o/x/releases/tag/v1.0.0' } }
  return new Map([
    ['modules/go.octolab.org/x.json', bytes(entry)],
    ['cards/x/index.json', bytes(card)],
    ['history/x/v1.1.0.json', bytes(historyOf(card, { listedAt: '2026-12-01T00:01:00Z' }))],
    ['history/x/v1.0.0.json', bytes(historyOf(older, {}))],
  ])
}
const change = (files, path, fn) => {
  const f = new Map(files)
  f.set(path, bytes(fn(JSON.parse(f.get(path).toString('utf8')))))
  return f
}

test('the check of the catalog takes the files of history and refuses what breaks them', async () => {
  const cue = await ensureCue()
  const base = catalog()
  assert.deepEqual(vetCatalog(cue, base), [])
  const broken = {
    'another schema': change(base, 'history/x/v1.0.0.json', (h) => ({ ...h, schema: 2 })),
    'a tag other than the name of the file': change(base, 'history/x/v1.0.0.json', (h) => ({ ...h, tag: 'v0.9.0', links: { release: 'https://github.com/o/x/releases/tag/v0.9.0' } })),
    'the slogan of the current tag differs from the card': change(base, 'history/x/v1.1.0.json', (h) => ({ ...h, slogan: 'Other' })),
    'the packages of the current tag differ from the card': change(base, 'history/x/v1.1.0.json', (h) => ({ ...h, main_packages: [] })),
    'another repository_id': change(base, 'history/x/v1.0.0.json', (h) => ({ ...h, repository_id: 8 })),
    'a version newer than the card': new Map([...base, ['history/x/v1.2.0.json', bytes({ ...JSON.parse(base.get('history/x/v1.1.0.json')), tag: 'v1.2.0', links: { release: 'https://github.com/o/x/releases/tag/v1.2.0' } })]]),
    'history without a card': new Map([...base].filter(([p]) => p !== 'cards/x/index.json')),
    'an unknown key': change(base, 'history/x/v1.0.0.json', (h) => ({ ...h, extra: 1 })),
    'neighbors without a neighbour': change(base, 'cards/x/index.json', (c) => ({ ...c, neighbors: {} })),
    'an axis value outside the form': change(base, 'cards/x/index.json', (c) => ({ ...c, project: { ...c.project, kind: 'Cli' } })),
    'a card without its link': change(base, 'cards/x/index.json', ({ link, ...c }) => c),
    'a card without its packages': change(base, 'cards/x/index.json', ({ packages, ...c }) => c),
    'a link of another version': change(base, 'cards/x/index.json', (c) => ({ ...c, link: { ...c.link, install: [{ id: 'go-install', command: 'go install go.octolab.org/x@v1.0.0' }] } })),
    'packages other than the entry': change(base, 'cards/x/index.json', (c) => ({ ...c, packages: ['go.octolab.org/x', 'go.octolab.org/x/y'] })),
    'a file of version without install': change(base, 'history/x/v1.0.0.json', ({ install, ...h }) => h),
    'a file of version that installs another version': change(base, 'history/x/v1.0.0.json', (h) => ({ ...h, install: [{ id: 'go-install', command: 'go install go.octolab.org/x@v1.1.0' }] })),
    'a file of version with go get for a command': change(base, 'history/x/v1.0.0.json', (h) => ({ ...h, install: [{ id: 'go-get', command: 'go get go.octolab.org/x@v1.0.0' }] })),
  }
  for (const [what, files] of Object.entries(broken)) assert.notDeepEqual(vetCatalog(cue, files), [], what)
  // the byte check names the fix of each of the last ones
  const named = {
    'a card without its link': 'cards/x/index.json: no link; vanity-action rewrite --hub . writes it, or publish x again',
    'a card without its packages': 'cards/x/index.json: no packages; vanity-action rewrite --hub . writes it, or publish x again',
    'a link of another version': 'cards/x/index.json: link is not the one the rule of addresses gives for go.octolab.org/x at v1.1.0, {"url":"https://go.octolab.org/x/","install":[{"id":"go-install","command":"go install go.octolab.org/x@v1.1.0"}]}; vanity-action rewrite --hub . writes it',
    'packages other than the entry': 'cards/x/index.json: packages are not the 1 of its entry modules/go.octolab.org/x.json; vanity-action rewrite --hub . writes it',
    'a file of version without install': 'history/x/v1.0.0.json: no install; vanity-action rewrite --hub . writes it',
    'a file of version that installs another version': 'history/x/v1.0.0.json: install is not the commands of go.octolab.org/x at v1.0.0, [{"id":"go-install","command":"go install go.octolab.org/x@v1.0.0"}]; vanity-action rewrite --hub . writes it',
  }
  assert.deepEqual(addressProblems(base), [])
  for (const [what, line] of Object.entries(named)) assert.deepEqual(addressProblems(broken[what]), [line], what)
  // a card behind its entry is held to its link; its packages are its tag's
  const lagging = change(base, 'modules/go.octolab.org/x.json', (e) => ({ ...e, version: 'v1.2.0', commit: 'c'.repeat(40), packages: ['', '/y'] }))
  assert.deepEqual(addressProblems(lagging), [])
  assert.deepEqual(addressProblems(change(lagging, 'cards/x/index.json', ({ packages, ...c }) => c)), ['cards/x/index.json: no packages, and the card is behind its entry v1.2.0; publish x v1.2.0 again'])
  // an open value is carried as it is
  assert.deepEqual(vetCatalog(cue, change(base, 'cards/x/index.json', (c) => ({ ...c, project: { ...c.project, kind: 'game' } }))), [])
})

test('a revoked module keeps its entry and has neither card nor history', async () => {
  const cue = await ensureCue()
  const mark = { schema: 1, name: 'x', module: 'go.octolab.org/x', repository_id: 7, reason: 'Abandoned', revoked_at: '2026-12-06T00:00:00Z' }
  const revoked = new Map([...catalog()].filter(([p]) => p.startsWith('modules/')))
  revoked.set('revoked/x.json', bytes(mark))
  assert.deepEqual(vetCatalog(cue, revoked), [])
  assert.notDeepEqual(vetCatalog(cue, new Map([...catalog(), ['revoked/x.json', bytes(mark)]])), [], 'a card next to the mark')
  assert.notDeepEqual(vetCatalog(cue, new Map([...revoked, ['revoked/x.json', bytes({ ...mark, module: 'go.octolab.org/y' })]])), [], 'another module')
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
