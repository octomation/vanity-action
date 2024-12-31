// The gate and the card of a publication: PUB_VANITY admits the repository
// by its id before anything is written, and the release writes the module's card
// catalog/<name>/index.json, with its picture, in the commit of its entry.

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

import { canonical, card as cardOf } from '../scripts/card.mjs'
import { check } from '../scripts/check.mjs'
import { ensureCue } from '../scripts/cue.mjs'
import { vet } from '../scripts/schema.mjs'
import { decide, gateOf, MERGE, registration, removal, UNMERGE } from '../scripts/gate.mjs'
import { UNMERGE as SKILL_UNMERGE } from '../skills/vanity-action/scripts/revoke.mjs'
import { publish } from '../scripts/publish.mjs'
import { CATALOG, DESCRIPTION, FakeGitHub, HOMEPAGE, MODULE, ROOT_LINE, SOURCE, SOURCE_ID, entry, makeRepo, png } from './fake.mjs'

const CARD = 'catalog/fixture/index.json'
const PICTURE = 'catalog/fixture/thumb.png'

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
      { workspace: repo.dir, sourceTag: tag, callerRepository: SOURCE, catalog: CATALOG, packages: 'auto', writtenBy: 'octomation/vanity-action@v0.2.0', ...opts, ...more },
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
    type: 'vanity',
    profile: 'published',
    repository_id: SOURCE_ID,
    repository: SOURCE,
    tag: 'v1.0.0',
    sha: repo.sha,
    published_at: '2026-12-01T10:00:00Z',
    slogan: 'First light',
    links: { release: `https://github.com/${SOURCE}/releases/tag/v1.0.0` },
    written_by: 'octomation/vanity-action@v0.2.0',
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
    neighbors: [],
    thumb: 'thumb.png',
    module: MODULE,
    main_packages: [`${MODULE}/cmd/tool`],
    // the packages of the entry of the same commit, full paths
    packages: JSON.parse(head.files[`modules/${MODULE}.json`]).packages.map((p) => `${MODULE}${p}`),
  })
  assert.equal(card.packages[0], MODULE)
  assert.ok(card.packages.includes(`${MODULE}/cmd/tool`))
  // the file of the version says what the card says of the release, and no
  // command: Hugs makes them
  const version = JSON.parse(head.files['history/fixture/v1.0.0.json'])
  assert.deepEqual(Object.keys(version), ['schema', 'type', 'profile', 'repository_id', 'tag', 'sha', 'published_at', 'listed_at', 'slogan', 'links', 'notes', 'written_by', 'module', 'main_packages'])
  assert.equal(version.notes, null)
  assert.deepEqual(version.main_packages, card.main_packages)
  assert.equal(head.files[CARD], canonical(card))
  assert.match(head.files[CARD], /"emoji": "\\ud83e\\uddea"/)
  assert.ok(png().equals(head.files[PICTURE]))
  assert.match(head.message, /^Card: catalog\/fixture\/index\.json with catalog\/fixture\/thumb\.png$/m)
  // the only warning: no links of the neighbours were given; the notice
  // says the name is claimed, in the same commit
  assert.deepEqual(warnings, ['links: none given; the card has no neighbors', `notice: fixture: claimed in ownership.yml for ${SOURCE} (repository 1000001)`])
  assert.equal(head.files['ownership.yml'], `fixture: {"1000001": "${SOURCE}"}\n${ROOT_LINE}`)
})

test('check reads local guides and publish reads the release commit even with a dirty checkout', async () => {
  const { gh, run } = setup({ metadata: { topics: ['kind--library', 'theme--go-toolkit', 'family--lab', 'series--starters'] } })
  const write = (dir, path) => writeFileSync(join(dir, '.github/hugs.json'), JSON.stringify({ guides: { agent: path } }))
  const repo = makeRepo({ edit(dir) {
    mkdirSync(join(dir, '.github'), { recursive: true })
    write(dir, 'release/')
  } })
  const preview = () => check({ path: repo.dir, repository: SOURCE, tag: 'v1.0.0', packages: 'root' }, {
    repo: gh.metadata, listMainPackages: () => [], log: () => {},
  })
  write(repo.dir, 'draft/')
  const { project } = (await preview()).preview
  assert.equal(project.series, 'starters')
  assert.deepEqual(project.guides, { agent: 'draft/' })
  write(repo.dir, '../outside/')
  await assert.rejects(preview, /project.guides: invalid-declaration/)
  await run(repo, 'v1.0.0')
  const card = JSON.parse(gh.head().files[CARD])
  assert.equal(card.schema, 1)
  assert.equal(card.project.series, 'starters')
  assert.deepEqual(card.project.guides, { agent: 'release/' })
})

test('invalid guide paths in the tagged tree stop publication before any write', async () => {
  const { gh, run } = setup()
  const repo = makeRepo({ edit(dir) {
    mkdirSync(join(dir, '.github'), { recursive: true })
    writeFileSync(join(dir, '.github/hugs.json'), '{"guides":{"agent":"/absolute/"}}')
  } })
  await assert.rejects(run(repo, 'v1.0.0'), /simple relative/)
  assert.equal(gh.calls.graphql, 0)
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
      { workspace: repo.dir, sourceTag: 'v1.0.0', callerRepository: SOURCE, catalog: CATALOG, writtenBy: 'not a publisher' },
      gh.clients(),
    ),
    /the card does not pass #VanityRecord of the contract:\n.*written_by/s,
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
  await assert.rejects(run(release(png(), 'b'), 'v1.0.1'), /does not admit octopot\/fixture \(repository 1000001\)/)
})

test('the gate refuses before anything is written, with the command that admits', async () => {
  const cases = [
    [{}, /octolab\/vanity does not admit octopot\/fixture \(repository 1000001\)\. The owner admits it: id="\$\(gh api repos\/octopot\/fixture -q \.id\)" && v="\$\(gh variable get PUB_VANITY --org octolab\)" && .*gh api -X PATCH orgs\/octolab\/actions\/variables\/PUB_VANITY .*'\.\[\$id\] != null'\. Then run the job again\.$/],
    // another repository's key admits that repository, not this one
    [{ 7: 'octopot/other' }, /octolab\/vanity does not admit octopot\/fixture \(repository 1000001\)\. The owner admits it: /],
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
    [[], /has no PUB_VANITY shared with it, so it admits no repository\. The owner of octolab creates it with the first repository: .*jq -cn --arg id "\$id" --arg r octopot\/fixture '\{\(\$id\): \$r\}'.*gh api -X POST orgs\/octolab\/actions\/variables /],
    [[{ name: 'PUB_VANITY', value: '[1]' }], /PUB_VANITY is not a JSON object; the gate is \{"<repository id>": "owner\/repo"\}; the owner fixes the variable/],
    [[{ name: 'PUB_VANITY', value: '{"fixture":' }], /PUB_VANITY is not valid JSON; the gate is \{"<repository id>": "owner\/repo"\}; the owner fixes the variable/],
    // the earlier form, module name to id, even with this repository's id: a fixed refusal
    [[{ name: 'PUB_VANITY', value: '{"fixture":1000001}' }], /^octolab\/vanity: PUB_VANITY: a key is not a repository id; the gate is \{"<repository id>": "owner\/repo"\}; the owner fixes the variable$/m],
    [[{ name: 'PUB_VANITY', value: '{"1000001":1000001}' }], /PUB_VANITY: a value is not an owner\/repo string; the gate is /],
    [null, /the organization variables are not readable \(404\); install the App on it/],
    [Object.assign(new Error('Resource not accessible by integration'), { status: 403 }), /cannot read the organization variables shared with it \(403\); grant the App the repository permission Variables: read and mint the token without permission-\* inputs/],
    [Object.assign(new Error('boom'), { status: 502 }), /the organization variables could not be read \(502\); run the job again/],
  ]
  for (const [value, message] of variables) {
    const { gh, run } = setup()
    gh.variables = value
    await assert.rejects(run(release(null), 'v1.0.0'), (err) => {
      assert.match(err.message, message)
      // fixed messages: no key or value of the gate in the log
      assert.ok(!/"fixture"|1000001\}/.test(err.message), err.message)
      return true
    })
    assert.equal(gh.calls.graphql, 0)
  }
})

test('the gate admits by the id alone: a value that does not name the caller is a warning to the owner, never a refusal', async () => {
  const { gh, run, warnings } = setup({ registry: { 1000001: 'octopot/old-name' } })
  assert.equal((await run(release(null), 'v1.0.0')).decision, 'publish')
  assert.ok(gh.tags['fixture--v1.0.0'])
  assert.ok(!warnings.some((w) => w.startsWith('notice: ') && w.includes('PUB_VANITY')), 'a warning, not a notice')
  const notice = warnings.find((w) => w.includes('PUB_VANITY'))
  assert.match(notice, /^octolab\/vanity admits octopot\/fixture by its id, but the value of its key in PUB_VANITY does not name octopot\/fixture; the owner may bring it up to date: id=/)
  assert.ok(!notice.includes('old-name'), notice)
  // the case of the value is not a mismatch
  const same = setup({ registry: { 1000001: 'OctoPot/Fixture' } })
  await same.run(release(null), 'v1.0.0')
  assert.ok(!same.warnings.some((w) => w.includes('PUB_VANITY')), same.warnings.join('\n'))
})

test('one key admits every module of its repository', async () => {
  const { gh, run } = setup()
  await run(release(null), 'v1.0.0')
  // a second module of the same repository, under its own name: the same key admits it
  const two = makeRepo({ edit: (dir) => writeFileSync(join(dir, 'go.mod'), 'module go.octolab.org/toolset/fixture-two\n\ngo 1.22\n') })
  const out = await run(two, 'v1.1.0', { name: 'fixture-two' })
  assert.equal(out.decision, 'publish')
  assert.ok(gh.head().files['modules/go.octolab.org/toolset/fixture-two.json'])
  assert.ok(gh.head().files['catalog/fixture-two/index.json'])
  assert.ok(gh.head().files[CARD])
  assert.deepEqual(JSON.parse(gh.variables[0].value), { 1000001: SOURCE })
})

test('an admitted repository cannot take a module or a name the catalog holds for another repository', async () => {
  // octopot/owner (repository 7) holds the module and the name fixture;
  // octopot/fixture is admitted with its own key
  const held = { ...entry(), repository: 'https://github.com/octopot/owner', version: 'v1.0.0' }
  const { gh, run } = setup()
  gh.pushEntry(held)
  await assert.rejects(run(release(null), 'v1.1.0'), /go\.octolab\.org\/toolset\/fixture is claimed by https:\/\/github\.com\/octopot\/owner; a maintainer moves it/)
  // another module of octopot/owner under the name fixture: the catalog
  // holds the name for that module
  const other = setup()
  other.gh.pushEntry({ ...held, module: 'go.octolab.org/toolset/owned' })
  const head = other.gh.head().oid
  await assert.rejects(other.run(release(null), 'v1.0.0'), /name fixture is taken by both go\.octolab\.org\/toolset\/(fixture and go\.octolab\.org\/toolset\/owned|owned and go\.octolab\.org\/toolset\/fixture)/)
  assert.equal(other.gh.head().oid, head)
  assert.deepEqual(other.gh.tags, {})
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
  gh.push({ ...gh.head().files, 'catalog/fixture/nested/thumb.png': png(), 'catalog/fixture/notes.md': 'kept' }, 'other files')
  await run(release(null), 'v1.0.0')
  assert.ok(gh.head().files['catalog/fixture/nested/thumb.png'])
  assert.equal(gh.head().files['catalog/fixture/notes.md'], 'kept')
})

// --- units ---------------------------------------------------------------------------

test('gateOf and decide', () => {
  assert.deepEqual(gateOf('{"1":"a/b","22":"c/d.e"}'), { gate: { 1: 'a/b', 22: 'c/d.e' } })
  for (const v of ['{"a":1}', '{"b/c":2}', '{"01":"a/b"}', '{"0":"a/b"}', '{"99999999999999999999":"a/b"}']) assert.match(gateOf(v).error, /^PUB_VANITY: a key is not a repository id; the gate is /, v)
  for (const v of ['{"1":1}', '{"1":"a"}', '{"1":"a/b/c"}', '{"1":null}']) assert.match(gateOf(v).error, /^PUB_VANITY: a value is not an owner\/repo string; the gate is /, v)
  assert.match(gateOf('null').error, /not a JSON object/)
  assert.match(gateOf('[]').error, /not a JSON object/)
  assert.deepEqual(decide({ 1: 'a/b' }, { repositoryId: 1, repository: 'a/b' }), { admitted: true, stale: false })
  assert.deepEqual(decide({ 1: 'a/b' }, { repositoryId: 1, repository: 'A/B' }), { admitted: true, stale: false })
  assert.deepEqual(decide({ 1: 'a/b' }, { repositoryId: 1, repository: 'a/c' }), { admitted: true, stale: true })
  assert.deepEqual(decide({ 1: 'a/b' }, { repositoryId: 2, repository: 'a/b' }), { admitted: false, stale: false })
  assert.deepEqual(decide({ 1: 'a/b' }, { repositoryId: 'constructor', repository: 'a/b' }), { admitted: false, stale: false })
})

test('registration adds the pair id to owner/repo, refuses a gate of the earlier form, and reads the key back', () => {
  const cmd = registration({ catalog: 'octolab/vanity', repository: 'octolab/tablo' })
  assert.equal(
    cmd,
    `id="$(gh api repos/octolab/tablo -q .id)" && v="$(gh variable get PUB_VANITY --org octolab)" ` +
      `&& v="$(printf '%s' "$v" | jq -ce --arg id "$id" --arg r octolab/tablo '${MERGE}')" ` +
      `&& gh api -X PATCH orgs/octolab/actions/variables/PUB_VANITY -f value="$v" ` +
      `&& gh variable get PUB_VANITY --org octolab | jq -e --arg id "$id" '.[$id] != null'`,
  )
  assert.match(MERGE, /^if type == "object" and \(keys \| all\(test\("\^\[1-9\]\[0-9\]\*\$"\)\)\) and all\(\.\[\]; type == "string"\) then \. \+ \{\(\$id\): \$r\} else error\(/)
  assert.match(registration({ catalog: 'octolab/vanity', repository: 'octolab/tablo', first: true }), /cid="\$\(gh api repos\/octolab\/vanity -q \.id\)" .*-f visibility=selected -F "selected_repository_ids\[\]=\$cid"/)
  assert.equal(
    removal({ catalog: 'octolab/vanity', repositoryId: 7 }),
    `v="$(gh variable get PUB_VANITY --org octolab)" && v="$(printf '%s' "$v" | jq -ce --arg id 7 '${UNMERGE}')" && gh api -X PATCH orgs/octolab/actions/variables/PUB_VANITY -f value="$v" && gh variable get PUB_VANITY --org octolab | jq -e --arg id 7 '.[$id] == null'`,
  )
  assert.throws(() => removal({ catalog: 'octolab/vanity', repositoryId: '7"])' }), /not a positive integer/)
})

// jq runs the filters of the commands as the owner's shell would; the cases
// need jq on PATH
const JQ = spawnSync('jq', ['--version']).status === 0
const jq = (filter, value, args) => spawnSync('jq', ['-ce', ...args, filter], { input: value, encoding: 'utf8' })

test('the filters of the commands that admit and remove change only a gate of the form', { skip: !JQ && 'no jq' }, () => {
  const admit = (value) => jq(MERGE, value, ['--arg', 'id', '7', '--arg', 'r', 'octopot/fixture'])
  const remove = (value) => jq(UNMERGE, value, ['--arg', 'id', '7'])
  for (const [filter, run] of [['revoke.mjs', (v) => jq(SKILL_UNMERGE, v, ['--arg', 'id', '7'])], ['removal', remove], ['registration', admit]]) {
    // the earlier form, a mix of both, null, an array: an error, nothing written
    for (const bad of ['{"fixture":1000001}', '{"7":"octopot/fixture","fixture":7}', '{"7":7}', 'null', '[]']) {
      const r = run(bad)
      assert.notEqual(r.status, 0, `${filter} ${bad}`)
      assert.equal(r.stdout, '', `${filter} ${bad}`)
      assert.match(r.stderr, /PUB_VANITY is not of the form \{"<repository id>": "owner\/repo"\}, the earlier form perhaps; rewrite it first/, `${filter} ${bad}`)
    }
  }
  assert.equal(admit('{}').stdout, '{"7":"octopot/fixture"}\n')
  assert.equal(admit('{"8":"a/b"}').stdout, '{"8":"a/b","7":"octopot/fixture"}\n')
  assert.equal(admit('{"7":"octopot/old"}').stdout, '{"7":"octopot/fixture"}\n')
  assert.equal(remove('{"7":"octopot/fixture","8":"a/b"}').stdout, '{"8":"a/b"}\n')
  assert.equal(remove('{}').stdout, '{}\n')
  assert.equal(jq(SKILL_UNMERGE, '{"7":"a/b"}', ['--arg', 'id', '7']).stdout, '{}\n')
  assert.equal(SKILL_UNMERGE, UNMERGE)
  // the read-back of each command
  assert.equal(spawnSync('jq', ['-e', '--arg', 'id', '7', '.[$id] != null'], { input: '{"7":"a/b"}' }).status, 0)
  assert.notEqual(spawnSync('jq', ['-e', '--arg', 'id', '7', '.[$id] == null'], { input: '{"7":"a/b"}' }).status, 0)
})

// a card or a file of version on main is replaced only when it is this
// repository's: whose a broken one is can't be told
const heldCase = async (files, modes = {}, { held = entry(), metadata = {} } = {}) => {
  const gh = new FakeGitHub({ metadata })
  gh.pushEntry(held)
  Object.assign(gh.modes, modes)
  gh.push({ ...gh.head().files, ...files }, 'held')
  const head = gh.head().oid
  const repo = makeRepo({ edit: (dir) => writeFileSync(join(dir, 'marker_held.go'), 'package fixture\n') })
  gh.tagRelease('v1.0.0', repo.sha)
  const run = publish({ workspace: repo.dir, sourceTag: 'v1.0.0', callerRepository: SOURCE, catalog: CATALOG, packages: 'auto', writtenBy: 'octomation/vanity-action@v0.2.0' }, { ...gh.clients(), warn() {}, notice() {} })
  return { gh, head, run }
}

test('a held card of another repository, or one whose repository can\'t be read, is never replaced', async () => {
  const cases = [
    ['another id', JSON.stringify({ schema: 1, type: 'vanity', profile: 'derived', repository_id: 7, project: { name: 'fixture' } }), /^Error: octolab\/vanity: catalog\/fixture\/index\.json is of repository 7, and ownership\.yml has no line of fixture; the showcase is inconsistent, a maintainer fixes it$/],
    ['not JSON', 'garbage', /: catalog\/fixture\/index\.json is not a card whose repository can be read; a maintainer repairs it$/],
    ['no id', '{}', /: catalog\/fixture\/index\.json is not a card whose repository can be read; a maintainer repairs it$/],
    ['an id that is a text', JSON.stringify({ repository_id: '1000001' }), /is not a card whose repository can be read/],
  ]
  for (const [label, card, message] of cases) {
    const { gh, head, run } = await heldCase({ [CARD]: card })
    await assert.rejects(run, message, label)
    assert.equal(gh.head().oid, head, label)
    assert.deepEqual(gh.tags, {}, label)
  }
  // the line of the name decides: another repository's refuses whatever
  // the card says, and a card of another id than this repository's line
  // is an inconsistent showcase
  const foreign = JSON.stringify({ schema: 1, repository_id: 7, project: { name: 'fixture' } })
  const held = await heldCase({ [CARD]: foreign, 'ownership.yml': `fixture: {"7": "other/fixture"}\n${ROOT_LINE}` })
  await assert.rejects(held.run, /^Error: fixture is held by other\/fixture \(repository 7\) in ownership\.yml; choose another name, or a maintainer moves the line$/)
  assert.equal(held.gh.head().oid, held.head)
  const mixed = await heldCase({ [CARD]: foreign, 'ownership.yml': `fixture: {"1000001": "${SOURCE}"}\n${ROOT_LINE}` })
  await assert.rejects(mixed.run, /^Error: octolab\/vanity: catalog\/fixture\/index\.json: repository 7 does not hold fixture; ownership\.yml gives it to octopot\/fixture \(1000001\)$/)
  assert.equal(mixed.gh.head().oid, mixed.head)
  const link = await heldCase({ [CARD]: 'catalog/other/index.json' }, { [CARD]: '120000' })
  await assert.rejects(link.run, /is not a card whose repository can be read; a maintainer repairs it/)
  // this repository's own card is replaced as before
  const own = await heldCase({ [CARD]: JSON.stringify({ repository_id: 1000001 }) })
  assert.equal((await own.run).decision, 'publish')
})

test('an older version and a module gone private never touch records of another repository', async () => {
  const foreign = JSON.stringify({ schema: 1, repository_id: 7, project: { name: 'fixture' } })
  const version = JSON.stringify({ schema: 1, repository_id: 7, tag: 'v1.1.0' })
  // an older version: no file of it is written next to another repository's card
  const newer = entry({ version: 'v1.1.0', commit: 'e'.repeat(40) })
  const older = await heldCase({ [CARD]: foreign }, {}, { held: newer })
  await assert.rejects(older.run, /: catalog\/fixture\/index\.json is of repository 7, and ownership\.yml has no line of fixture/)
  assert.equal(older.gh.head().oid, older.head)
  // a module gone private: another repository's card and files of versions are not deleted
  const closed = { visibility: 'private' }
  const card = await heldCase({ [CARD]: foreign }, {}, { metadata: closed })
  await assert.rejects(card.run, /: catalog\/fixture\/index\.json is of repository 7, and ownership\.yml has no line of fixture/)
  assert.equal(card.gh.head().oid, card.head)
  const history = await heldCase({ [CARD]: foreign, 'history/fixture/v1.1.0.json': version }, {}, { metadata: closed })
  await assert.rejects(history.run, /: history\/fixture\/v1\.1\.0\.json is of repository 7, and ownership\.yml has no line of fixture/)
  assert.equal(history.gh.head().oid, history.head)
  // this repository's own records go as before
  const own = await heldCase({ [CARD]: JSON.stringify({ repository_id: 1000001 }), 'history/fixture/v1.1.0.json': JSON.stringify({ repository_id: 1000001 }) }, {}, { metadata: closed })
  await own.run
  assert.equal(own.gh.head().files[CARD], undefined)
  assert.equal(own.gh.head().files['history/fixture/v1.1.0.json'], undefined)
})

test('a file of version of the name that is not a regular file, or not a JSON object, refuses', async () => {
  const H = 'history/fixture/v0.9.0.json'
  for (const [files, modes, message] of [
    [{ [H]: 'garbage' }, {}, /: history\/fixture\/v0\.9\.0\.json is not a JSON object; a maintainer repairs it$/],
    [{ [H]: '[]' }, {}, /: history\/fixture\/v0\.9\.0\.json is not a JSON object; a maintainer repairs it$/],
    [{ [H]: 'history/fixture/v0.8.0.json' }, { [H]: '120000' }, /: history\/fixture\/v0\.9\.0\.json is not a regular file; a maintainer repairs it$/],
    [{ 'history/fixture/v1.0.0.json': 'garbage' }, {}, /: history\/fixture\/v1\.0\.0\.json is not a JSON object; a maintainer repairs it$/],
  ]) {
    const { gh, head, run } = await heldCase(files, modes)
    await assert.rejects(run, message)
    assert.equal(gh.head().oid, head)
  }
})

test('the contract takes the cards the action writes and refuses broken ones', async () => {
  const cue = await ensureCue()
  const core = {
    repository_id: 5, repository: 'octopot/tablo', tag: 'v1.2.3', sha: 'a'.repeat(40), published_at: null, slogan: null, links: { release: null },
    project: { title: null, about: 'A table.', description: null, emoji: '🗂️', url: null, kind: null, theme: null, family: null, status: 'active', archived: false, fork: false, upstream: null, license: null },
    thumb: null,
  }
  const card = cardOf({ core, profile: 'published', writtenBy: 'octomation/vanity-action@v0.2.0', name: 'ecosystem/tablo', module: 'go.octolab.org/ecosystem/tablo', mainPackages: [], packages: ['', '/api'] })
  assert.deepEqual(card.packages, ['go.octolab.org/ecosystem/tablo', 'go.octolab.org/ecosystem/tablo/api'])
  assert.deepEqual(card.neighbors, [])
  assert.deepEqual(vet(cue, canonical(card), '#VanityRecord'), [])
  // the packages main a user installs
  const tool = cardOf({ core, profile: 'published', writtenBy: 'octomation/vanity-action@v0.2.0', name: 'ecosystem/tablo', module: 'go.octolab.org/ecosystem/tablo', mainPackages: ['go.octolab.org/ecosystem/tablo/cmd/a', 'go.octolab.org/ecosystem/tablo/cmd/b'], packages: ['', '/cmd/a', '/cmd/b'] })
  assert.deepEqual(vet(cue, canonical(tool), '#VanityRecord'), [])
  // a card of no version
  const seed = cardOf({ core: { ...core, tag: null, sha: null }, profile: 'derived', writtenBy: 'octomation/vanity-action@v0.2.0', name: 'ecosystem/tablo', module: 'go.octolab.org/ecosystem/tablo', mainPackages: [], packages: [''] })
  assert.deepEqual(vet(cue, canonical(seed), '#VanityRecord'), [])
  // any host: the contract names none, the site of the showcase does
  const elsewhere = cardOf({ core, profile: 'published', writtenBy: 'manual', name: 'rocket', module: 'go.example.org/rocket', mainPackages: [], packages: [''] })
  assert.deepEqual(vet(cue, canonical(elsewhere), '#VanityRecord'), [])
  const { packages, ...noPackages } = card
  const { neighbors, ...noNeighbors } = card
  for (const broken of [
    { ...card, project: { ...card.project, name: 'Tablo' } },
    { ...card, module: 'tablo' },
    { ...card, tag: 'v1.2.3-rc.1' },
    { ...card, project: { ...card.project, about: 'two  spaces' } },
    { ...card, project: { ...card.project, kind: 'Tool' } },
    { ...card, thumb: 'og.png' },
    { ...card, links: { release: 'http://x/' } },
    { ...card, icon: 'icon.svg' },
    { ...card, main_packages: ['go.octolab.org/ecosystem/tablo/internal/gen'] },
    { ...card, extra: true },
    { ...card, type: 'brew' },
    { ...card, written_by: 'octomation/vanity-action' },
    { ...card, publisher: 'octomation/vanity-action@v0.2.0' },
    { ...card, link: { url: 'https://go.octolab.org/ecosystem/tablo/', install: [] } },
    noPackages,
    noNeighbors,
    { ...card, neighbors: [{ type: 'brew', showcase: 'octolab/homebrew-tap', name: 'tablo', tag: 'v1.2.3' }] },
    { ...card, packages: ['go.octolab.org/ecosystem/tablo/api'] },
    { ...card, packages: ['go.octolab.org/ecosystem/tablo/api', 'go.octolab.org/ecosystem/tablo'] },
    { ...card, packages: ['go.octolab.org/ecosystem/tablo', 'go.octolab.org/other'] },
    { ...card, packages: ['go.octolab.org/ecosystem/tablo', 'go.octolab.org/ecosystem/tablo'] },
  ]) {
    assert.notDeepEqual(vet(cue, canonical(broken), '#VanityRecord'), [], JSON.stringify(broken))
  }
})

test('the fake metadata reads as a card', () => {
  assert.match(DESCRIPTION, /^🧪 /)
})

test('a module published under another name is refused with its fix before the gate', async () => {
  // the repository is not admitted: the name check speaks first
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

test('a picture that is not a regular file is removed; a card that is not one refuses, whose it is can\'t be told', async () => {
  const { gh, run } = setup()
  gh.push({ ...gh.head().files, [PICTURE]: 'link' }, 'link')
  gh.modes[PICTURE] = '120000'
  await run(release(null), 'v1.0.0')
  assert.equal(JSON.parse(gh.head().files[CARD]).project.name, 'fixture')
  assert.equal(gh.head().files[PICTURE], undefined)
  const card = setup()
  card.gh.push({ ...card.gh.head().files, [CARD]: 'link' }, 'link')
  card.gh.modes[CARD] = '120000'
  await assert.rejects(card.run(release(null, 'b'), 'v1.0.0'), /catalog\/fixture\/index\.json is not a card whose repository can be read; a maintainer repairs it/)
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
