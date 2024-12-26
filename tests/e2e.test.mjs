// End to end, offline: the commands against the stubs of the catalog and the
// snapshots of the package (tests/e2e/offline.mjs). No network; commits and
// tags land in the fake catalog. Values are compared with the catalog's
// stubs and the examples of the contract, not bytes: the stubs write
// characters outside ASCII as they are, the action escapes them.

import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { canonical } from '../scripts/card.mjs'
import { check } from '../scripts/check.mjs'
import { checkBytes } from '../scripts/bytes.mjs'
import { ensureCue } from '../scripts/cue.mjs'
import { vetFiles } from '../scripts/vet.mjs'
import { artifact, HERE, hubFiles, runDescribe, runPublish, source } from './e2e/offline.mjs'
import { asIs, PUBLISHED, target } from './e2e/run.mjs'

const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v)
const json = (v) => JSON.parse(Buffer.isBuffer(v) ? v.toString('utf8') : v)
const cardsOf = (files) => Object.keys(files).filter((p) => /^catalog\/.+\/index\.json$/.test(p)).sort()
// the pinned cue, the runner's own or a download, as the action takes it
const CUE = await ensureCue()
const vet = (files) => vetFiles(CUE, new Map(Object.entries(files).filter(([p]) => p !== 'hugs.json').map(([p, v]) => [p, Buffer.from(v)])), { host: 'go.octolab.org' })
const identity = (e) => JSON.stringify([e.name, e.module, e.version, e.commit, e.scope, e.packages])

test('describe over the entries of as-is writes the cards of the catalog stub, one commit, and passes the check', async () => {
  const r = await asIs()
  const stub = hubFiles({ state: 'as-is' })
  assert.deepEqual(cardsOf(r.files), cardsOf(stub))
  for (const p of cardsOf(stub)) assert.deepEqual(sorted(json(r.files[p])), sorted(json(stub[p])), p)
  assert.equal(r.out.described.split(',').length, 24)
  assert.equal(r.out.skipped.split('\n').length, 12)
  assert.ok(r.out.skipped.split('\n').every((l) => /: (private|internal): a card is public/.test(l)), r.out.skipped)
  assert.equal(r.out.failed, '')
  assert.equal(r.fake.commits.length, 2)
  assert.match(r.fake.head().message, /^chore: describe 24 cards\n\n- breakit\n/)
  assert.match(r.fake.head().message, /\n\nDescribed-by: octomation\/vanity-action@v0\.2\.0$/)
  for (const p of cardsOf(r.files)) assert.equal(r.files[p], canonical(json(r.files[p])), p)
  assert.deepEqual(vet(r.files), [])

  // a second run over what the first wrote changes nothing
  const again = await runDescribe({ files: r.files })
  assert.equal(again.out.changed, false)
  assert.equal(again.out.described, '')
  assert.equal(again.out.failed, '')
  assert.ok(again.log.includes('described 0, unchanged 24, skipped 12, failed 0'), again.log.join('\n'))
  assert.equal(again.fake.commits.length, 1)
  assert.deepEqual(Object.keys(again.files).sort(), Object.keys(r.files).sort())
  for (const [p, v] of Object.entries(r.files)) assert.ok(Buffer.from(again.files[p]).equals(Buffer.from(v)), p)
})

test('publish of each published card of target writes the card and picture of the catalog stub', async () => {
  const stub = hubFiles({ state: 'target' })
  const t = await target()
  for (const [name] of PUBLISHED) {
    const p = `catalog/${name}/index.json`
    assert.deepEqual(sorted(json(t.files[p])), sorted(json(stub[p])), p)
    const pic = `catalog/${name}/thumb.png`
    assert.equal(Boolean(t.files[pic]), Boolean(stub[pic]), pic)
    if (stub[pic]) assert.ok(Buffer.from(t.files[pic]).equals(Buffer.from(stub[pic])), pic)
    const e = json(t.files[`modules/${json(stub[p]).module}.json`])
    assert.equal(identity(e), identity(json(stub[`modules/${e.module}.json`])), e.module)
  }
  for (const r of t.runs) assert.equal(r.out.decision, 'publish', r.name)
  // the catalog with the published cards, the derived ones and the lagging
  // card of pulse passes the check
  assert.deepEqual(vet(t.files), [])
})

test('publish on the snapshot as it is gives the published examples of the contract', async () => {
  for (const [name, repository, tag] of [['maintainer', 'octomation/maintainer', 'v0.6.2'], ['cli', 'octolab/cli', 'v0.6.4']]) {
    const files = hubFiles({ state: 'as-is' })
    const example = json(readFileSync(join(HERE, 'examples/catalog', name, 'index.json')))
    delete files[`modules/${example.module}.json`]
    const r = await runPublish({ files, state: 'as-is', repository, tag })
    assert.deepEqual(sorted(json(r.files[`catalog/${name}/index.json`])), sorted(example), name)
    if (name === 'cli') assert.ok(r.log.includes('warning: cli: published_at: warning no-release'), r.log.join('\n'))
  }
})

test('check on the working copy of the same project prints the preview and the warnings', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'vanity-check-'))
  const a = artifact('octomation/maintainer', 'v0.6.2')
  writeFileSync(join(dir, 'go.mod'), `module ${a.module}\n\ngo 1.21\n`)
  const src = source({ state: 'as-is' })
  const files = src.filesAt('octomation/maintainer', 'v0.6.2')
  const lines = []
  const deps = {
    repo: { ...src.repos.get('octomation/maintainer').repo, visibility: 'public' },
    listPackages: () => a.packages,
    listMainPackages: () => a.mains.filter((d) => d === '' || d.startsWith('/cmd/')).concat(a.mains.filter((d) => d !== '' && !d.startsWith('/cmd/'))),
    workingFiles: () => files,
    commit: 'b'.repeat(40),
    log: (m) => lines.push(m),
    warn: (m) => lines.push(`warning: ${m}`),
  }
  const out = await check({ path: dir, repository: 'octomation/maintainer', tag: 'v0.6.3' }, deps)
  const example = json(readFileSync(join(HERE, 'examples/catalog/maintainer/index.json')))
  const { schema, type, profile, written_by, tag, sha, published_at, slogan, links, neighbors, ...rest } = example
  assert.deepEqual(sorted(out.preview), sorted(rest))
  assert.equal(out.decision, 'pass')
  assert.equal(out.entry.version, 'v0.6.3')
  assert.ok(lines.some((l) => l.startsWith("the card's preview")))
  // without the showcase named, the name is not checked, and a plain line says so
  assert.ok(lines.includes('ownership.yml is not checked: no catalog-repository'), lines.join('\n'))
  for (const w of ['project.kind: warning no-declaration', 'project.theme: warning no-declaration', 'project.description: warning no-paragraph', 'thumb: warning no-file']) {
    assert.ok(lines.includes(`warning: maintainer: ${w}`), `${w}\n${lines.join('\n')}`)
  }
  assert.ok(!lines.some((l) => /published_at|slogan|icon/.test(l)), lines.join('\n'))
  // without a warn of its own, check prints each warning as an escaped
  // workflow command titled Vanity
  const printed = []
  await check({ path: dir, repository: 'octomation/maintainer', tag: 'v0.6.3' }, { ...deps, warn: undefined, log: (m) => printed.push(m) })
  assert.ok(printed.includes('::warning title=Vanity::maintainer: thumb: warning no-file'), printed.join('\n'))
})

test('the check of the catalog passes on every state of the stubs, mixed ones included', () => {
  for (const state of ['as-is', 'target']) assert.deepEqual(vet(hubFiles({ state })), [], state)
  // mixed: published cards of target next to derived cards of as-is
  const mixed = { ...hubFiles({ state: 'as-is' }) }
  const t = hubFiles({ state: 'target' })
  for (const [name] of PUBLISHED) for (const f of ['index.json', 'thumb.png']) if (t[`catalog/${name}/${f}`]) mixed[`catalog/${name}/${f}`] = t[`catalog/${name}/${f}`]
  assert.deepEqual(vet(mixed), [])
  // public modules without a card yet: the initial fill has not run
  assert.deepEqual(vet(hubFiles({ state: 'as-is', cards: false })), [])
})

test('a card of a newer schema stays and does not stop the others; a module turned private loses its card', async () => {
  // from the catalog as describe wrote it: the stubs are not in canonical bytes
  const files = { ...(await asIs()).files }
  const newer = 'catalog/cli/index.json'
  files[newer] = files[newer].replace('"schema": 1', '"schema": 2')
  const entry = 'modules/go.octolab.org/toolset/indexit.json'
  files[entry] = files[entry].replace('"visibility": "public"', '"visibility": "private"')
  // a published card of a repository turned private stays: the next
  // publish of the module or revoke takes it away. (An entry private next to
  // a card is no state of main: the schema refuses it.)
  files['catalog/maintainer/index.json'] = files['catalog/maintainer/index.json'].replace('"profile": "derived"', '"profile": "published"')
  for (const p of Object.keys(files).filter((p) => p.startsWith('history/maintainer/'))) files[p] = files[p].replace('"profile": "derived"', '"profile": "published"')
  assert.match(files['catalog/indexit/index.json'], /"profile": "derived"/)
  assert.ok(Object.keys(files).some((p) => p.startsWith('history/indexit/')))
  delete files['catalog/try/index.json']
  const r = await runDescribe({ files, private: ['octomation/maintainer'] })
  assert.equal(r.out.failed, '')
  assert.ok(r.out.skipped.split('\n').some((l) => l.startsWith('cli: ')), r.out.skipped)
  assert.equal(r.files[newer], files[newer])
  // the derived card of indexit goes, with its picture and history
  assert.equal(r.files['catalog/indexit/index.json'], undefined)
  assert.equal(r.files['catalog/indexit/thumb.png'], undefined)
  assert.deepEqual(Object.keys(r.files).filter((p) => p.startsWith('history/indexit/')), [])
  // the published card of maintainer and its history stay byte for byte
  assert.equal(r.files['catalog/maintainer/index.json'], files['catalog/maintainer/index.json'])
  for (const p of Object.keys(files).filter((p) => p.startsWith('history/maintainer/'))) assert.equal(r.files[p], files[p], p)
  assert.ok(r.out.skipped.split('\n').some((l) => /^maintainer: a published card: describe leaves it to its publisher/.test(l)), r.out.skipped)
  assert.deepEqual(r.out.described.split(',').sort(), ['indexit', 'try'])
})

test('a published card stays as it is, and its missing file of history is written from it', async () => {
  const files = { ...(await asIs()).files }
  files['catalog/maintainer/index.json'] = files['catalog/maintainer/index.json'].replace('"profile": "derived"', '"profile": "published"')
  for (const p of Object.keys(files).filter((p) => p.startsWith('history/maintainer/'))) delete files[p]
  delete files['catalog/try/index.json']
  const r = await runDescribe({ files })
  assert.equal(r.out.failed, '')
  assert.equal(r.files['catalog/maintainer/index.json'], files['catalog/maintainer/index.json'])
  const card = JSON.parse(files['catalog/maintainer/index.json'])
  const h = JSON.parse(r.files[`history/maintainer/${card.tag}.json`])
  assert.equal(h.profile, 'published')
  assert.equal(h.sha, card.sha)
  assert.ok(r.out.described.split(',').includes('maintainer'))
})

test('a card of a newer schema with its picture stays out of the byte check', async () => {
  const files = { ...(await asIs()).files }
  const t = hubFiles({ state: 'target' })
  files['catalog/reminders/index.json'] = t['catalog/reminders/index.json'].replace('"schema": 1', '"schema": 2')
  files['catalog/reminders/thumb.png'] = t['catalog/reminders/thumb.png']
  delete files['catalog/try/index.json']
  const r = await runDescribe({ files })
  assert.equal(r.out.failed, '')
  assert.deepEqual(r.out.described.split(','), ['try'])
  assert.ok(Buffer.from(r.files['catalog/reminders/thumb.png']).equals(Buffer.from(t['catalog/reminders/thumb.png'])))
  assert.deepEqual(checkBytes(new Map(Object.entries(r.files).map(([p, v]) => [p, Buffer.from(v)]))), [])
})

test('describe reads no gate: a derived card by its own id, a module with no card by the repository its entry names', async () => {
  const files = { ...(await asIs()).files }
  const fresh = files['catalog/try/index.json']
  files['catalog/try/index.json'] = fresh.replace(/"about": "[^"]*"/, '"about": "stale"')
  const own = await runDescribe({ files })
  assert.equal(own.files['catalog/try/index.json'], fresh)
  assert.deepEqual(own.out.described.split(','), ['try'])
  // with no card, the entry's repository gives the id: the same card
  delete files['catalog/try/index.json']
  const none = await runDescribe({ files })
  assert.equal(none.files['catalog/try/index.json'], fresh)
  assert.equal(none.out.failed, '')
  // an entry whose repository is not found is named, the module fails alone
  files['modules/go.octolab.org/toolset/try.json'] = files['modules/go.octolab.org/toolset/try.json'].replace('https://github.com/octolab/try', 'https://github.com/octolab/gone')
  const gone = await runDescribe({ files })
  assert.match(gone.out.failed, /^try: https:\/\/github\.com\/octolab\/gone, the repository of the entry of try, is not found: /m)
  assert.ok(!gone.files['catalog/try/index.json'])
})

test('describe claims the line of a name that has none, refuses a name another line holds, seeds a missing file and stops on a broken one', async () => {
  const files = { ...(await asIs()).files }
  const line = /^try: .*\n/m.exec(files['ownership.yml'])[0]
  // no line of try: describe writes it for the repository of its card
  const claimed = await runDescribe({ files: { ...files, 'ownership.yml': files['ownership.yml'].replace(line, '') } })
  assert.equal(claimed.files['ownership.yml'], files['ownership.yml'])
  assert.deepEqual(claimed.out.described.split(','), ['try'])
  assert.ok(claimed.log.includes(`try: claimed in ownership.yml for ${/"([^"]+)"\}$/m.exec(line)[1]} (repository ${/\{"(\d+)"/.exec(line)[1]})`), claimed.log.join('\n'))
  // the line of another repository: try, with no card yet, fails alone
  const { 'catalog/try/index.json': _card, ...uncarded } = files
  const held = await runDescribe({ files: { ...uncarded, 'ownership.yml': files['ownership.yml'].replace(line, 'try: {"7": "other/try"}\n') } })
  assert.match(held.out.failed, /^try: try is held by other\/try \(repository 7\) in ownership\.yml; choose another name, or a maintainer moves the line$/m)
  assert.ok(!held.files['catalog/try/index.json'])
  // a missing file is seeded from the records: the cards, files of
  // versions and marks give their ids; the private modules, entries alone,
  // are named, and vet refuses them until a maintainer adds their lines
  const { 'ownership.yml': _, ...none } = files
  const seeded = await runDescribe({ files: none })
  const lines = seeded.files['ownership.yml'].split('\n').filter(Boolean)
  assert.equal(lines.length, 24)
  for (const l of lines) assert.ok(files['ownership.yml'].includes(`${l}\n`), l)
  assert.ok(seeded.log.includes('warning: beads has records but no line in ownership.yml; the check of the showcase refuses it until a maintainer adds the line'), seeded.log.join('\n'))
  assert.equal(seeded.log.filter((l) => / has records but no line in ownership\.yml; /.test(l)).length, 12)
  // a broken one stops describe before anything is written
  await assert.rejects(runDescribe({ files: { ...files, 'ownership.yml': 'try: 7\n' } }), /^Error: ownership\.yml:1: expected <name>: \{"<repository id>": "owner\/repo"\}; nothing is written$/)
})

test('a repository its id does not find is named by its module in failed, never by its id', async () => {
  const files = { ...(await asIs()).files }
  files['catalog/try/index.json'] = files['catalog/try/index.json'].replace(/"repository_id": \d+/, '"repository_id": 999999999')
  const r = await runDescribe({ files })
  assert.match(r.out.failed, /^try: the repository of try \(by its repository_id\) is not found: /m)
  assert.ok(!r.out.failed.includes('999999999'), r.out.failed)
  assert.ok(!r.log.join('\n').includes('999999999'))
})

test('an entry that does not parse is listed in failed; with other changes main is invalid and nothing is written', async () => {
  const files = { ...(await asIs()).files }
  const entry = 'modules/go.octolab.org/toolset/indexit.json'
  files[entry] = files[entry].replace('{\n  "schema"', '{"schema"')
  const quiet = await runDescribe({ files })
  assert.match(quiet.out.failed, /^modules\/go\.octolab\.org\/toolset\/indexit\.json: /)
  assert.equal(quiet.out.changed, false)
  delete files['catalog/try/index.json']
  await assert.rejects(runDescribe({ files }), /indexit\.json: not in canonical bytes/)
})

test('the byte check sees what cue cannot: ASCII, canonical form, the picture next to its card', () => {
  const files = new Map(Object.entries(hubFiles({ state: 'target' })).map(([p, v]) => [p, Buffer.from(v)]))
  assert.deepEqual(checkBytes(files), [])
  const card = 'catalog/maintainer/index.json'
  const raw = new Map(files)
  raw.set(card, Buffer.from(files.get(card).toString().replace('"\\ud83d\\udc68\\u200d\\ud83d\\udd27"', '"👨‍🔧"')))
  assert.deepEqual(checkBytes(raw), [`${card}: not ASCII: characters from U+007F on are written as \\uXXXX`])
  const loose = new Map(files)
  loose.set(card, Buffer.from(files.get(card).toString().replaceAll('\n  ', '\n    ')))
  assert.match(checkBytes(loose)[0], /not in canonical bytes/)
  const lost = new Map(files)
  lost.delete('catalog/reminders/thumb.png')
  assert.deepEqual(checkBytes(lost), ['catalog/reminders/index.json: thumb is thumb.png, catalog/reminders/thumb.png is missing'])
})

test('vet, the check of a showcase, judges a checkout as the action does', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vanity-vet-'))
  for (const [p, v] of Object.entries(hubFiles({ state: 'target' }))) {
    mkdirSync(dirname(join(dir, p)), { recursive: true })
    writeFileSync(join(dir, p), v)
  }
  const bin = join(HERE, '../../bin/vanity-action.mjs')
  // vet reads no gate: a gate of any form in the environment changes nothing
  const env = { ...process.env, PUB_VANITY: '{"fixture":1}' }
  const ok = spawnSync(process.execPath, [bin, 'vet', dir], { encoding: 'utf8', env })
  assert.equal(ok.status, 0, ok.stdout + ok.stderr)
  // the stubs have no files of history: a warning per card with a version, not a refusal
  assert.ok(ok.stdout.endsWith('OK 60 records\n'), ok.stdout)
  assert.match(ok.stdout, /^warning: catalog\/maintainer\/index\.json: the version v0\.6\.2 has no file history\/maintainer\/v0\.6\.2\.json; publish it again$/m)
  assert.equal(ok.stdout.split('\n').filter((l) => l.startsWith('warning: ')).length, 8)
  assert.ok(!ok.stdout.includes('admission'), ok.stdout)
  const { PUB_VANITY: _, ...bare } = env
  const without = spawnSync(process.execPath, [bin, 'vet', dir], { encoding: 'utf8', env: bare })
  assert.equal(without.status, 0, without.stdout + without.stderr)
  assert.equal(without.stdout, ok.stdout)
  writeFileSync(join(dir, 'catalog/try/index.json'), readFileSync(join(dir, 'catalog/try/index.json'), 'utf8').replace('\\u267b\\ufe0f', '♻️'))
  const bad = spawnSync(process.execPath, [bin, 'vet', dir], { encoding: 'utf8', env })
  assert.equal(bad.status, 1)
  assert.match(bad.stdout, /catalog\/try\/index\.json: not ASCII/)
  // the layout of the previous contract and a directory that is no showcase
  mkdirSync(join(dir, 'cards'))
  const old = spawnSync(process.execPath, [bin, 'vet', dir], { encoding: 'utf8', env })
  assert.equal(old.status, 1)
  assert.equal(spawnSync(process.execPath, [bin, 'vet', join(dir, 'none')], { encoding: 'utf8', env }).status, 1)
})

test('a refusal of one module is isolated: the others are written, its card stays', async () => {
  const files = hubFiles({ state: 'as-is' })
  const path = 'modules/go.octolab.org/toolset/maintainer.json'
  files[path] = files[path].replace('"version": "v0.6.2"', '"version": "v0.6.9"')
  const card = 'catalog/maintainer/index.json'
  delete files['catalog/try/index.json']
  const r = await runDescribe({ files })
  assert.match(r.out.failed, /^maintainer: octomation\/maintainer has no tag v0\.6\.9, the version of the entry$/)
  assert.equal(r.files[card], files[card])
  assert.ok(r.out.described.split(',').includes('try'))
})
