// The gate and the card of a publication: PUB_VANITY admits the module
// before anything is written, and the release writes the module's card
// cards/<name>/index.json, with its picture, in the commit of its entry.

import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

import { canonical, card as cardOf } from '../scripts/card.mjs'
import { ensureCue } from '../scripts/cue.mjs'
import { vet } from '../scripts/schema.mjs'
import { decide, registration, registryOf } from '../scripts/gate.mjs'
import { publish } from '../scripts/publish.mjs'
import { CATALOG, DESCRIPTION, FakeGitHub, HOMEPAGE, MODULE, SOURCE, SOURCE_ID, entry, makeRepo, png } from './fake.mjs'

const CARD = 'cards/fixture/index.json'
const PICTURE = 'cards/fixture/thumb.png'

// release makes a checkout of the fixture with a picture of the given bytes
// (none when null) and a file that makes its commit differ.
function release(picture, marker = 'a') {
  return makeRepo({
    edit: (dir) => {
      writeFileSync(join(dir, `marker_${marker}.go`), 'package fixture\n')
      if (picture) {
        mkdirSync(join(dir, 'docs/public'), { recursive: true })
        writeFileSync(join(dir, 'docs/public/thumb.png'), picture)
      }
    },
  })
}

function setup({ registry, metadata, ...opts } = {}) {
  const gh = new FakeGitHub({ registry, metadata })
  const warnings = []
  const deps = { ...gh.clients(), warn: (m) => warnings.push(m), notice: (m) => warnings.push(`notice: ${m}`) }
  const run = (repo, tag, more = {}) => {
    gh.tagRelease(tag, repo.sha)
    return publish(
      { workspace: repo.dir, sourceTag: tag, callerRepository: SOURCE, catalog: CATALOG, packages: 'auto', publisher: 'octomation/vanity-action@v0.2.0', ...opts, ...more },
      deps,
    )
  }
  return { gh, run, warnings }
}

test('the card comes with the entry, in the same commit, in canonical bytes', async () => {
  const { gh, run, warnings } = setup({ metadata: { topics: ['go', 'kind--library', 'theme--go-toolkit'], license: { spdx_id: 'MIT' } } })
  gh.releases['v1.0.0'] = { name: 'v1.0.0 — First light.', published_at: '2026-12-01T10:00:00.123Z' }
  const repo = makeRepo({
    edit: (dir) => {
      writeFileSync(join(dir, 'marker_a.go'), 'package fixture\n')
      writeFileSync(join(dir, 'README.md'), '# Fixture\n\nA module to test the publication.\n')
      mkdirSync(join(dir, 'docs/public'), { recursive: true })
      writeFileSync(join(dir, 'docs/public/thumb.png'), png())
    },
  })
  const out = await run(repo, 'v1.0.0')
  assert.equal(out.decision, 'publish')
  assert.equal(out['card-path'], CARD)
  const head = gh.head()
  assert.equal(gh.calls.graphql, 1)
  assert.ok(head.files[`modules/${MODULE}.json`])
  const card = JSON.parse(head.files[CARD])
  assert.deepEqual(card, {
    schema: 1,
    profile: 'published',
    repository_id: SOURCE_ID,
    repository: SOURCE,
    tag: 'v1.0.0',
    sha: repo.sha,
    published_at: '2026-12-01T10:00:00Z',
    slogan: 'First light',
    links: { release: `https://github.com/${SOURCE}/releases/tag/v1.0.0` },
    publisher: 'octomation/vanity-action@v0.2.0',
    project: {
      name: 'fixture',
      title: 'Fixture',
      about: 'A module to test the publication.',
      description: 'A module to test the publication.',
      emoji: '🧪',
      url: HOMEPAGE,
      kind: 'library',
      theme: 'go-toolkit',
      family: null,
      status: 'active',
      archived: false,
      fork: false,
      upstream: null,
      license: 'MIT',
    },
    thumb: 'thumb.png',
    module: MODULE,
    main_packages: [`${MODULE}/cmd/tool`],
    // the packages of the entry of the same commit, full paths
    packages: JSON.parse(head.files[`modules/${MODULE}.json`]).packages.map((p) => `${MODULE}${p}`),
    link: { url: `https://${MODULE}/`, install: [{ id: 'go-install', command: `go install ${MODULE}/cmd/tool@v1.0.0` }] },
  })
  assert.equal(card.packages[0], MODULE)
  assert.ok(card.packages.includes(`${MODULE}/cmd/tool`))
  // the file of the version installs exactly that version, as the card does
  assert.deepEqual(JSON.parse(head.files['history/fixture/v1.0.0.json']).install, card.link.install)
  assert.equal(head.files[CARD], canonical(card))
  assert.match(head.files[CARD], /"emoji": "\\ud83e\\uddea"/)
  assert.ok(png().equals(head.files[PICTURE]))
  assert.match(head.message, /^Card: cards\/fixture\/index\.json with cards\/fixture\/thumb\.png$/m)
  // the only warning: no links of the neighbours were given
  assert.deepEqual(warnings, ['links: none given; the card has no neighbors'])
})

test('a tag without a GitHub release publishes the card with the release fields null and a warning', async () => {
  const { gh, run, warnings } = setup()
  await run(release(null), 'v1.0.0')
  const card = JSON.parse(gh.head().files[CARD])
  assert.equal(card.profile, 'published')
  assert.equal(card.tag, 'v1.0.0')
  assert.deepEqual([card.published_at, card.slogan, card.links.release], [null, null, null])
  assert.ok(warnings.includes('fixture: published_at: warning no-release'), warnings.join('\n'))
})

test('a module that is not public gets its entry and no card', async () => {
  const { gh, run } = setup({ metadata: { visibility: 'private' }, packages: 'root' })
  const out = await run(release(null), 'v1.0.0')
  assert.equal(out.decision, 'publish')
  assert.equal(out['card-path'], '')
  assert.ok(gh.head().files[`modules/${MODULE}.json`])
  assert.equal(gh.head().files[CARD], undefined)
  assert.match(gh.head().message, /^Card: none, the module is not public$/m)
})

test('a module that turned private loses its card, picture and files of history in the one commit of its entry', async () => {
  const { gh, run } = setup()
  await run(release(png(), 'one'), 'v1.0.0')
  const HISTORY = 'history/fixture/v1.0.0.json'
  assert.ok(gh.head().files[CARD] && gh.head().files[PICTURE] && gh.head().files[HISTORY])
  gh.metadata.visibility = 'private'
  gh.metadata.private = true
  const commits = gh.commits.length
  const out = await run(release(null, 'two'), 'v1.1.0', { packages: 'root' })
  assert.equal(out.decision, 'publish')
  assert.equal(out['card-path'], '')
  assert.equal(out['history-path'], '')
  // one push: the entry, and the card, picture and history/fixture/ gone
  assert.equal(gh.commits.length, commits + 1)
  assert.equal(gh.head().files[CARD], undefined)
  assert.equal(gh.head().files[PICTURE], undefined)
  assert.deepEqual(Object.keys(gh.head().files).filter((p) => p.startsWith('history/')), [])
  assert.equal(JSON.parse(gh.head().files[`modules/${MODULE}.json`]).visibility, 'private')
})

test('a retry, a lost tag and an older version leave the card as it is', async () => {
  const { gh, run } = setup()
  const repo = release(png())
  await run(repo, 'v1.1.0')
  const card = gh.head().files[CARD]
  assert.equal((await run(repo, 'v1.1.0')).decision, 'unchanged')
  delete gh.tags['fixture--v1.1.0']
  const again = await run(repo, 'v1.1.0')
  assert.equal(again.decision, 'unchanged')
  assert.equal(again['card-path'], CARD)
  assert.equal(gh.tags['fixture--v1.1.0'], undefined)
  const old = release(null, 'old')
  // an older version writes its file of history only
  assert.equal((await run(old, 'v1.0.0')).decision, 'history')
  assert.equal(gh.calls.graphql, 2)
  assert.equal(gh.head().files[CARD], card)
})

test('the next release replaces the card, keeps an unchanged picture and removes a dropped one', async () => {
  const { gh, run } = setup()
  await run(release(png(), 'one'), 'v1.0.0')
  const before = gh.calls.rest.length
  const seen = []
  const graphql = gh.graphql.bind(gh)
  gh.graphql = async (q, v) => {
    seen.push(v.input.fileChanges)
    return graphql(q, v)
  }
  await run(release(png(), 'two'), 'v1.1.0')
  assert.ok(gh.calls.rest.length > before)
  assert.deepEqual(seen[0].additions.map((a) => a.path), [`modules/${MODULE}.json`, CARD, 'history/fixture/v1.1.0.json'])
  assert.equal(JSON.parse(gh.head().files[CARD]).tag, 'v1.1.0')
  await run(release(null, 'three'), 'v1.2.0')
  assert.deepEqual(seen[1].deletions, [{ path: PICTURE }])
  assert.equal(gh.head().files[PICTURE], undefined)
  assert.equal(JSON.parse(gh.head().files[CARD]).thumb, null)
})

test('a problem of the project leaves the field null with a warning and never stops the release', async () => {
  const { gh, run, warnings } = setup({ metadata: { description: 'No emoji here', homepage: 'http://fixture.example/', topics: ['kind--cli', 'kind--app', 'status--page-'] } })
  const out = await run(release(png(1733, 908)), 'v1.0.0')
  assert.equal(out.decision, 'publish')
  const card = JSON.parse(gh.head().files[CARD])
  assert.equal(card.thumb, null)
  assert.equal(card.project.emoji, null)
  assert.equal(card.project.about, 'No emoji here')
  assert.equal(card.project.url, null)
  assert.equal(card.project.kind, null)
  assert.equal(card.project.status, null)
  assert.equal(gh.head().files[PICTURE], undefined)
  for (const w of ['fixture: thumb: form error wrong-size (1733x908)', 'fixture: project.emoji: warning no-emoji', 'fixture: project.url: warning invalid-homepage', 'fixture: project.kind: form error multiple-values (cli, app)', 'fixture: project.status: form error invalid-value (page-)']) {
    assert.ok(warnings.includes(w), `${w}\n${warnings.join('\n')}`)
  }
})

test('no picture is a warning of the pair thumb, and only of it', async () => {
  const { gh, run, warnings } = setup()
  await run(release(null), 'v1.0.0')
  assert.equal(JSON.parse(gh.head().files[CARD]).thumb, null)
  assert.ok(warnings.includes('fixture: thumb: warning no-file'))
  assert.ok(!warnings.some((w) => /\bicon\b/.test(w)), warnings.join('\n'))
})

test('a card that fails the schema writes nothing', async () => {
  const { gh, run } = setup()
  const repo = release(null)
  gh.tagRelease('v1.0.0', repo.sha)
  const head = gh.head().oid
  await assert.rejects(
    publish(
      { workspace: repo.dir, sourceTag: 'v1.0.0', callerRepository: SOURCE, catalog: CATALOG, publisher: 'not a publisher' },
      gh.clients(),
    ),
    /the card does not pass schema\/vanity\.cue:\n.*publisher/s,
  )
  assert.equal(gh.head().oid, head)
  assert.equal(gh.calls.graphql, 0)
  await run(repo, 'v1.0.0')
})

test('a dry run is gated and checks the card without writing', async () => {
  const { gh, run } = setup({ dryRun: true })
  const out = await run(release(png()), 'v1.0.0')
  assert.equal(out.decision, 'publish')
  assert.equal(out['card-path'], CARD)
  assert.equal(gh.calls.graphql, 0)
  gh.variables = [{ name: 'PUB_VANITY', value: '{}' }]
  await assert.rejects(run(release(png(), 'b'), 'v1.0.1'), /does not admit fixture/)
})

test('the gate refuses before anything is written, with the command that admits', async () => {
  const cases = [
    [{}, /octolab\/vanity does not admit fixture from octopot\/fixture\. The owner admits it: id="\$\(gh api repos\/octopot\/fixture -q \.id\)" && v="\$\(gh variable get PUB_VANITY --org octolab\)" && .*--repos vanity .*\. Then run the job again\.$/],
    [{ fixture: 7 }, /admits fixture for another repository, not octopot\/fixture; set the name input/],
  ]
  for (const [registry, message] of cases) {
    const { gh, run } = setup({ registry })
    const head = gh.head().oid
    await assert.rejects(run(release(null), 'v1.0.0'), message)
    assert.equal(gh.head().oid, head)
    assert.equal(gh.calls.graphql, 0)
    assert.deepEqual(gh.tags, {})
  }
  const variables = [
    [[], /has no PUB_VANITY shared with it, so it admits no module\. The owner of octolab creates it with the first module: .*v='\{\}'/],
    [[{ name: 'PUB_VANITY', value: '[1]' }], /PUB_VANITY is not a JSON object of module name to repository id; the owner fixes the variable/],
    [[{ name: 'PUB_VANITY', value: '{"fixture":' }], /PUB_VANITY is not valid JSON; the owner fixes the variable/],
    [null, /the organization variables are not readable \(404\); install the App on it/],
    [Object.assign(new Error('Resource not accessible by integration'), { status: 403 }), /cannot read the organization variables shared with it \(403\); grant the App the repository permission Variables: read and mint the token without permission-\* inputs/],
    [Object.assign(new Error('boom'), { status: 502 }), /the organization variables could not be read \(502\); run the job again/],
  ]
  for (const [value, message] of variables) {
    const { gh, run } = setup()
    gh.variables = value
    await assert.rejects(run(release(null), 'v1.0.0'), message)
    assert.equal(gh.calls.graphql, 0)
  }
})

test('the gate reads past the first page of variables', async () => {
  const { gh, run } = setup()
  gh.variables = [...Array.from({ length: 45 }, (_, i) => ({ name: `OTHER_${i}`, value: 'x' })), ...gh.variables]
  assert.equal((await run(release(null), 'v1.0.0')).decision, 'publish')
})

test('a repository id that differs from the workflow\'s is refused; the catalog is required', async () => {
  const { run } = setup({ repositoryId: '42' })
  await assert.rejects(run(release(null), 'v1.0.0'), /octopot\/fixture has id 1000001, but the workflow runs in repository 42/)
  const none = setup({ catalog: '' })
  await assert.rejects(none.run(release(null), 'v1.0.0'), /catalog-repository is required/)
})

test('the card of a name is its own directory, not a nested name\'s', async () => {
  const { gh, run } = setup()
  gh.push({ ...gh.head().files, 'cards/fixture/nested/thumb.png': png(), 'cards/fixture/notes.md': 'kept' }, 'other files')
  await run(release(null), 'v1.0.0')
  assert.ok(gh.head().files['cards/fixture/nested/thumb.png'])
  assert.equal(gh.head().files['cards/fixture/notes.md'], 'kept')
})

// --- units ---------------------------------------------------------------------------

test('registryOf and decide', () => {
  assert.deepEqual(registryOf('{"a":1,"b/c":2}'), { registry: { a: 1, 'b/c': 2 } })
  assert.match(registryOf('{"a":0}').error, /not a repository id/)
  assert.match(registryOf('{"a":"1"}').error, /not a repository id/)
  assert.match(registryOf('null').error, /not a JSON object/)
  assert.deepEqual(decide({ a: 1 }, { name: 'a', repositoryId: 1 }), { admitted: true })
  assert.deepEqual(decide({ a: 1 }, { name: 'a', repositoryId: 2 }), { admitted: false, why: 'taken' })
  assert.deepEqual(decide({ a: 1 }, { name: 'constructor', repositoryId: 1 }), { admitted: false, why: 'unknown' })
})

test('registration admits a name with segments, quoted for the shell', () => {
  const cmd = registration({ catalog: 'octolab/vanity', name: 'ecosystem/tablo', repository: 'octolab/tablo' })
  assert.equal(
    cmd,
    `id="$(gh api repos/octolab/tablo -q .id)" && v="$(gh variable get PUB_VANITY --org octolab)" ` +
      `&& v="$(printf '%s' "$v" | jq -ce --arg p 'ecosystem/tablo' --argjson id "$id" '. + {($p): $id}')" ` +
      `&& gh variable set PUB_VANITY --org octolab --visibility selected --repos vanity --body "$v" ` +
      `&& gh variable get PUB_VANITY --org octolab | jq -e --arg p 'ecosystem/tablo' --argjson id "$id" '.[$p] == $id'`,
  )
})

test('the schema takes the cards the action writes and refuses broken ones', async () => {
  const cue = await ensureCue()
  const core = {
    repository_id: 5, repository: 'octopot/tablo', tag: 'v1.2.3', sha: 'a'.repeat(40), published_at: null, slogan: null, links: { release: null },
    project: { title: null, about: 'A table.', description: null, emoji: '🗂️', url: null, kind: null, theme: null, family: null, status: 'active', archived: false, fork: false, upstream: null, license: null },
    thumb: null,
  }
  const card = cardOf({ core, profile: 'published', publisher: 'octomation/vanity-action@v0.2.0', name: 'ecosystem/tablo', module: 'go.octolab.org/ecosystem/tablo', mainPackages: [], packages: ['', '/api'] })
  assert.deepEqual(card.packages, ['go.octolab.org/ecosystem/tablo', 'go.octolab.org/ecosystem/tablo/api'])
  assert.deepEqual(card.link, { url: 'https://go.octolab.org/ecosystem/tablo/', install: [{ id: 'go-get', command: 'go get go.octolab.org/ecosystem/tablo@v1.2.3' }] })
  assert.deepEqual(vet(cue, canonical(card)), [])
  // a command: go install of each package main, at the card's tag
  const tool = cardOf({ core, profile: 'published', publisher: 'octomation/vanity-action@v0.2.0', name: 'ecosystem/tablo', module: 'go.octolab.org/ecosystem/tablo', mainPackages: ['go.octolab.org/ecosystem/tablo/cmd/a', 'go.octolab.org/ecosystem/tablo/cmd/b'], packages: ['', '/cmd/a', '/cmd/b'] })
  assert.deepEqual(tool.link.install.map((c) => c.command), ['go install go.octolab.org/ecosystem/tablo/cmd/a@v1.2.3', 'go install go.octolab.org/ecosystem/tablo/cmd/b@v1.2.3'])
  assert.deepEqual(vet(cue, canonical(tool)), [])
  // a card of no version installs the latest
  const seed = cardOf({ core: { ...core, tag: null, sha: null }, profile: 'derived', publisher: 'octomation/vanity-action@v0.2.0', name: 'ecosystem/tablo', module: 'go.octolab.org/ecosystem/tablo', mainPackages: [], packages: [''] })
  assert.equal(seed.link.install[0].command, 'go get go.octolab.org/ecosystem/tablo@latest')
  assert.deepEqual(vet(cue, canonical(seed)), [])
  const { link, ...noLink } = card
  const { packages, ...noPackages } = card
  for (const broken of [
    { ...card, project: { ...card.project, name: 'Tablo' } },
    { ...card, module: 'example.com/tablo' },
    { ...card, tag: 'v1.2.3-rc.1' },
    { ...card, project: { ...card.project, about: 'two  spaces' } },
    { ...card, project: { ...card.project, kind: 'Tool' } },
    { ...card, thumb: 'og.png' },
    { ...card, links: { release: 'http://x/' } },
    { ...card, icon: 'icon.svg' },
    { ...card, main_packages: ['go.octolab.org/ecosystem/tablo/internal/gen'] },
    { ...card, extra: true },
    noLink,
    noPackages,
    { ...card, link: { ...card.link, url: 'https://go.octolab.org/other/' } },
    { ...card, link: { ...card.link, install: [{ id: 'go-get', command: 'go get go.octolab.org/ecosystem/tablo@latest' }] } },
    { ...card, link: { ...card.link, install: [{ id: 'go-get', command: 'go get go.octolab.org/ecosystem/tablo@v1.2.3; rm -rf ~' }] } },
    { ...card, link: { ...card.link, install: [{ id: 'go-install', command: 'go install go.octolab.org/ecosystem/tablo@v1.2.3' }] } },
    { ...card, link: { ...card.link, install: [] } },
    { ...card, link: { ...card.link, life: [] } },
    { ...seed, link: card.link },
    { ...tool, link: { ...tool.link, install: tool.link.install.slice(1) } },
    { ...card, packages: ['go.octolab.org/ecosystem/tablo/api'] },
    { ...card, packages: ['go.octolab.org/ecosystem/tablo/api', 'go.octolab.org/ecosystem/tablo'] },
    { ...card, packages: ['go.octolab.org/ecosystem/tablo', 'go.octolab.org/other'] },
    { ...card, packages: ['go.octolab.org/ecosystem/tablo', 'go.octolab.org/ecosystem/tablo'] },
  ]) {
    assert.notDeepEqual(vet(cue, canonical(broken)), [], JSON.stringify(broken))
  }
})

test('the fake metadata reads as a card', () => {
  assert.match(DESCRIPTION, /^🧪 /)
})

test('a module published under another name is refused with its fix before the gate', async () => {
  // the name other is not admitted: the name check speaks first
  const { gh, run } = setup({ name: 'other', registry: {} })
  gh.pushEntry(entry())
  await assert.rejects(run(release(null), 'v1.0.0'), /is published under the name fixture, not other; set the name input to fixture/)
})

test('a retry of a published release stays green after a maintainer moved the entry to another repository', async () => {
  const { gh, run } = setup()
  const repo = release(null)
  await run(repo, 'v1.0.0')
  gh.pushEntry({ ...JSON.parse(gh.head().files[`modules/${MODULE}.json`]), repository: 'https://github.com/octopot/other' })
  assert.equal((await run(repo, 'v1.0.0')).decision, 'unchanged')
  // a new release from the old repository is refused by the loop
  await assert.rejects(run(release(null, 'b'), 'v1.1.0'), /is claimed by https:\/\/github\.com\/octopot\/other/)
})

test('a picture over 2 MiB is left out with a warning', async () => {
  const { gh, run, warnings } = setup()
  await run(release(png(2400, 1260, 2 * 1024 * 1024 + 1)), 'v1.0.0')
  assert.equal(JSON.parse(gh.head().files[CARD]).thumb, null)
  assert.ok(warnings.some((w) => /thumb: form error too-large/.test(w)), warnings.join('\n'))
})

test('card files that are not regular files are replaced, or removed', async () => {
  const { gh, run } = setup()
  gh.push({ ...gh.head().files, [CARD]: 'link', [PICTURE]: 'link' }, 'links')
  gh.modes[CARD] = '120000'
  gh.modes[PICTURE] = '120000'
  await run(release(null), 'v1.0.0')
  assert.equal(JSON.parse(gh.head().files[CARD]).project.name, 'fixture')
  assert.equal(gh.head().files[PICTURE], undefined)
})

test('main moving under a run that writes a card and removes a picture is retried with the same files', async () => {
  const { gh, run } = setup()
  await run(release(png(), 'one'), 'v1.0.0')
  let moved = false
  gh.beforeCommit = () => {
    if (moved) return
    moved = true
    gh.push({ ...gh.head().files, 'modules/go.octolab.org/other.json': gh.head().files['modules/go.octolab.org.json'].replace('"pkg"', '"other"').replace('"go.octolab.org"', '"go.octolab.org/other"').replace('"packages": [\n    "",\n    "/async",\n    "/errors"\n  ]', '"packages": [\n    ""\n  ]') }, 'another module')
  }
  const out = await run(release(null, 'two'), 'v1.1.0')
  assert.equal(out.decision, 'publish')
  assert.equal(gh.calls.graphql, 3)
  assert.equal(gh.head().files[PICTURE], undefined)
  assert.equal(JSON.parse(gh.head().files[CARD]).tag, 'v1.1.0')
  assert.ok(gh.head().files['modules/go.octolab.org/other.json'])
})
