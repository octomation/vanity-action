// The showcase of the contract: the made-up vanity showcase example/vanity
// of the examples of the Hugs schema package, copied into
// tests/fixtures/showcase. The action writes into it by the contract, and
// refuses a repository that is no vanity showcase of it before anything
// is written.

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { ensureCue } from '@octolab/hugs/cue'
import { format } from '../scripts/entry.mjs'
import { link } from '../scripts/link.mjs'
import { publish } from '../scripts/publish.mjs'
import { vetCatalog, vetMany } from '../scripts/schema.mjs'
import { FakeGitHub, SOURCE, makeRepo } from './fake.mjs'

const DIR = fileURLToPath(new URL('./fixtures/showcase', import.meta.url))
const SHOWCASE = 'example/vanity'
const MODULE = 'go.example.org/fixture'
const CUE = await ensureCue()

// the files of the showcase, path to string or Buffer
function showcaseFiles() {
  const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]))
  return Object.fromEntries(walk(DIR).map((f) => [relative(DIR, f), f.endsWith('.png') ? readFileSync(f) : readFileSync(f, 'utf8')]))
}
const asMap = (files) => new Map(Object.entries(files).map(([p, v]) => [p, Buffer.from(v)]))

// the root module of the site: the action holds a showcase to one, the
// example has none
const ROOT = {
  schema: 1, name: 'go', module: 'go.example.org', repository: 'https://github.com/acme/go', branch: 'main', visibility: 'public', scope: 'all', packages: [''], topics: [], version: null, commit: 'e'.repeat(40),
}

const repo = makeRepo({ edit: (dir) => writeFileSync(join(dir, 'go.mod'), `module ${MODULE}\n\ngo 1.22\n`) })

function setup({ showcase, root = true } = {}) {
  const files = showcaseFiles()
  if (root) files['modules/go.example.org.json'] = format(ROOT)
  if (showcase === null) delete files['hugs.json']
  else if (showcase) files['hugs.json'] = `${JSON.stringify(showcase, null, 2)}\n`
  const gh = new FakeGitHub({ catalog: SHOWCASE, files, showcase: null, metadata: { homepage: 'https://fixture.example.org/' } })
  gh.tagRelease('v1.0.0', repo.sha)
  const options = { workspace: repo.dir, sourceTag: 'v1.0.0', callerRepository: SOURCE, catalog: SHOWCASE, packages: 'auto', writtenBy: 'octomation/vanity-action@v0.2.3' }
  return { gh, options }
}

test('the records of the example showcase pass the package', () => {
  assert.deepEqual(vetCatalog(CUE, asMap(showcaseFiles())), [])
})

test('the bundled action vets the showcase checkout without publisher inputs', (t) => {
  const workspace = mkdtempSync(join(tmpdir(), 'vanity vet-'))
  t.after(() => rmSync(workspace, { recursive: true, force: true }))
  const root = join(workspace, 'showcase')
  mkdirSync(join(root, 'modules'), { recursive: true })
  cpSync(join(DIR, 'hugs.json'), join(root, 'hugs.json'))
  writeFileSync(join(root, 'ownership.yml'), 'go: {"42": "acme/go"}\n')
  const rootEntry = join(root, 'modules/go.example.org.json')
  writeFileSync(rootEntry, format(ROOT))
  const action = fileURLToPath(new URL('../dist/scripts/action.mjs', import.meta.url))
  const run = () => spawnSync(process.execPath, [action], {
    cwd: tmpdir(), encoding: 'utf8', env: { CUE_BIN: CUE, PATH: process.env.PATH, GITHUB_WORKSPACE: workspace, INPUT_COMMAND: 'vet', INPUT_PATH: 'showcase' },
  })
  const valid = run()
  assert.equal(valid.status, 0, valid.stdout + valid.stderr)
  writeFileSync(rootEntry, '{')
  const invalid = run()
  assert.equal(invalid.status, 1, invalid.stdout + invalid.stderr)
})

test('publish writes into the example showcase what the contract takes', async () => {
  const { gh, options } = setup()
  const links = [
    { type: 'vanity', showcase: SHOWCASE, name: 'fixture', tag: 'v1.0.0', module: MODULE, main_packages: [] },
    { type: 'changelog', showcase: 'example/changelog', name: 'fixture', tag: 'v1.0.0', notes: 'https://fixture.example.org/changelog/v1.0.0/', slogan: 'First light' },
    { type: 'brew', showcase: 'example/homebrew-tap', name: 'fixture', tag: 'v1.0.0', package: 'formula', service: false },
  ]
  const out = await publish({ ...options, links: JSON.stringify(links) }, { ...gh.clients(), warn: () => {}, notice: () => {} })
  assert.equal(out.decision, 'publish')
  assert.equal(out['card-path'], 'catalog/fixture/index.json')
  assert.equal(out['entry-path'], `modules/${MODULE}.json`)
  const after = gh.head().files
  const card = JSON.parse(after['catalog/fixture/index.json'])
  assert.equal(card.type, 'vanity')
  assert.equal(card.written_by, 'octomation/vanity-action@v0.2.3')
  assert.equal(card.module, MODULE)
  assert.deepEqual(card.neighbors, links.slice(1))
  for (const key of ['link', 'publisher', 'install']) assert.equal(key in card, false, key)
  // the card, the version file and the entry of the action pass the package
  // with the records of the example around them
  assert.deepEqual(vetMany(CUE, [['index.json', Buffer.from(after['catalog/fixture/index.json'])]], '#VanityRecord'), [])
  assert.deepEqual(vetMany(CUE, [['v1.0.0.json', Buffer.from(after['history/fixture/v1.0.0.json'])]], '#VanityVersion'), [])
  assert.deepEqual(vetMany(CUE, [['fixture.json', Buffer.from(after[`modules/${MODULE}.json`])]], '#VanityEntry'), [])
  assert.deepEqual(vetCatalog(CUE, asMap(after)), [])
  // the ref link gives of the same release passes #VanityRef
  const ref = await link({ path: repo.dir, repository: SOURCE, tag: 'v1.0.0', showcase: SHOWCASE }, { repo: { visibility: 'public' } })
  assert.deepEqual(ref.link, { type: 'vanity', showcase: SHOWCASE, name: 'fixture', tag: 'v1.0.0', module: MODULE, main_packages: card.main_packages })
  assert.deepEqual(vetMany(CUE, [['ref.json', Buffer.from(JSON.stringify(ref.link))]], '#VanityRef'), [])
  // the ref of one channel is the neighbour of another
  assert.deepEqual(vetMany(CUE, [['ref.json', Buffer.from(JSON.stringify(ref.link))]], '#Neighbor'), [])
})

test('the gate: no hugs.json, another type, an older contract: refused before anything is written', async () => {
  for (const [what, showcase, message] of [
    ['no hugs.json', null, /example\/vanity has no hugs\.json on main: it is not a showcase of the Hugs contract/],
    ['another type', { schema: 1, type: 'brew', site: 'https://go.example.org' }, /example\/vanity is a showcase of type "brew", not vanity: name the vanity showcase in catalog-repository/],
    ['an older contract', { schema: 0, type: 'vanity', site: 'https://go.example.org' }, /example\/vanity accepts the contract 0, this action writes the contract 1/],
    ['no site', { schema: 1, type: 'vanity' }, /hugs\.json has no site of the form https:\/\/<host>/],
    ['a site of no dot', { schema: 1, type: 'vanity', site: 'https://localhost' }, /the host of the site https:\/\/localhost has no dot/],
    ['no contract', { type: 'vanity', site: 'https://go.example.org' }, /hugs\.json has no number of the contract in schema/],
  ]) {
    const { gh, options } = setup({ showcase })
    const head = gh.head().oid
    await assert.rejects(publish(options, { ...gh.clients(), warn: () => {} }), message, what)
    assert.equal(gh.head().oid, head, what)
    assert.deepEqual(gh.tags, {}, what)
  }
})

test('the gate: a module outside the host of the site of the showcase is skipped, nothing written', async () => {
  const { gh, options } = setup({ showcase: { schema: 1, type: 'vanity', site: 'https://go.other.org' } })
  const head = gh.head().oid
  const warnings = []
  const out = await publish(options, { ...gh.clients(), warn: (m) => warnings.push(m) })
  assert.equal(out.decision, 'skip')
  assert.equal(out.changed, false)
  assert.match(warnings[0], /go\.example\.org\/fixture is not a module of go\.other\.org, the site of example\/vanity: nothing to publish/)
  assert.equal(gh.head().oid, head)
})

test('a showcase without the root module of its site is refused', async () => {
  const { gh, options } = setup({ root: false })
  const head = gh.head().oid
  await assert.rejects(publish(options, { ...gh.clients(), warn: () => {} }), /modules\/go\.example\.org\.json/)
  assert.equal(gh.head().oid, head)
})

test('the gate: hugs.json that is no JSON refuses; a newer contract of the showcase is accepted', async () => {
  const broken = setup()
  broken.gh.push({ ...broken.gh.head().files, 'hugs.json': '{ not json' }, 'break hugs.json')
  const head = broken.gh.head().oid
  await assert.rejects(publish(broken.options, { ...broken.gh.clients(), warn: () => {} }), /example\/vanity: hugs\.json is not JSON/)
  assert.equal(broken.gh.head().oid, head)
  // a showcase that accepts a later contract accepts this one too
  const { gh, options } = setup({ showcase: { schema: 2, type: 'vanity', site: 'https://go.example.org' } })
  assert.equal((await publish(options, { ...gh.clients(), warn: () => {}, notice: () => {} })).decision, 'publish')
})
