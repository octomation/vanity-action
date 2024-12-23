// vanity-action rewrite: the cards and the files of history of a catalog
// checkout in the form of this version, in place and offline, and nothing
// outside the catalog.

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

import { checkBytes, readCatalogDir } from '../scripts/bytes.mjs'
import { canonical } from '../scripts/card.mjs'
import { ensureCue } from '../scripts/cue.mjs'
import { format } from '../scripts/entry.mjs'
import { UsageError } from '../scripts/go.mjs'
import { rewriteCatalog } from '../scripts/rewrite.mjs'
import { vet, vetCatalog } from '../scripts/schema.mjs'

const CLI = fileURLToPath(new URL('../bin/vanity-action.mjs', import.meta.url))

const entry = (name, module, version, packages = ['']) => ({ schema: 1, name, module, repository: `https://github.com/o/${name.replace('/', '-')}`, branch: 'main', visibility: 'public', scope: 'all', packages, topics: [], version, commit: (version ? 'b' : 'c').repeat(40) })
const project = (name) => ({ name, title: null, about: null, description: null, emoji: null, url: null, kind: null, theme: null, family: null, status: 'active', archived: false, fork: false, upstream: null, license: null })
// a card of vanity-action v0.2.1: no packages, no link
const oldCard = (name, module, tag, mains, neighbors) => {
  const c = {
    schema: 1, profile: 'derived', repository_id: 7, repository: `o/${name.replace('/', '-')}`, tag,
    sha: tag ? 'b'.repeat(40) : null, published_at: tag ? '2026-12-01T00:00:00Z' : null, slogan: null,
    links: { release: tag ? `https://github.com/o/${name.replace('/', '-')}/releases/tag/${tag}` : null },
    publisher: 'octomation/vanity-action@v0.2.0', project: project(name), thumb: null, module, main_packages: mains,
  }
  if (neighbors) c.neighbors = neighbors
  return c
}
const oldHistory = (module, tag, mains) => ({ schema: 1, profile: 'derived', repository_id: 7, tag, sha: 'b'.repeat(40), published_at: '2026-12-01T00:00:00Z', listed_at: '2026-12-01T00:01:00Z', slogan: null, links: { release: `https://github.com/o/${module.split('/').slice(1).join('-')}/releases/tag/${tag}` }, publisher: 'octomation/vanity-action@v0.2.0', module, main_packages: mains })

function put(root, rel, bytes) {
  const f = join(root, ...rel.split('/'))
  mkdirSync(join(f, '..'), { recursive: true })
  writeFileSync(f, bytes)
}

// a catalog as vanity-action v0.2.1 left it: a tool, a library of no
// version, a module of a nested name
function catalog() {
  const root = mkdtempSync(join(tmpdir(), 'vanity-rewrite-'))
  const brew = { url: 'https://brew.octolab.org/tool/', install: [{ id: 'brew', command: 'brew install --formula octolab/tap/tool' }], life: [{ role: 'upgrade', command: 'brew upgrade --formula octolab/tap/tool' }], service: false }
  put(root, 'modules/go.octolab.org/tool.json', format(entry('tool', 'go.octolab.org/tool', 'v1.1.0', ['', '/cmd/tool', '/internal/x'])))
  put(root, 'modules/go.octolab.org/lib.json', format(entry('lib', 'go.octolab.org/lib', null, ['', '/api'])))
  put(root, 'modules/go.octolab.org/ecosystem/tablo.json', format(entry('ecosystem/tablo', 'go.octolab.org/ecosystem/tablo', 'v0.1.0')))
  put(root, 'cards/tool/index.json', canonical(oldCard('tool', 'go.octolab.org/tool', 'v1.1.0', ['go.octolab.org/tool/cmd/tool'], { brew })))
  put(root, 'cards/lib/index.json', canonical(oldCard('lib', 'go.octolab.org/lib', null, [])))
  put(root, 'cards/ecosystem/tablo/index.json', canonical(oldCard('ecosystem/tablo', 'go.octolab.org/ecosystem/tablo', 'v0.1.0', ['go.octolab.org/ecosystem/tablo'])))
  put(root, 'history/tool/v1.1.0.json', canonical(oldHistory('go.octolab.org/tool', 'v1.1.0', ['go.octolab.org/tool/cmd/tool'])))
  put(root, 'history/tool/v1.0.0.json', canonical(oldHistory('go.octolab.org/tool', 'v1.0.0', ['go.octolab.org/tool', 'go.octolab.org/tool/cmd/tool'])))
  put(root, 'history/ecosystem/tablo/v0.1.0.json', canonical(oldHistory('go.octolab.org/ecosystem/tablo', 'v0.1.0', ['go.octolab.org/ecosystem/tablo'])))
  return root
}
const read = (root, rel) => JSON.parse(readFileSync(join(root, ...rel.split('/')), 'utf8'))
const raw = (root, rel) => readFileSync(join(root, ...rel.split('/')), 'utf8')

test('rewrite gives every card its packages and link and every version its install, and the catalog passes both checks', async () => {
  const root = catalog()
  const entries = ['modules/go.octolab.org/tool.json', 'modules/go.octolab.org/lib.json', 'modules/go.octolab.org/ecosystem/tablo.json'].map((p) => raw(root, p))
  const cue = await ensureCue()
  // before: both checks refuse the cards of v0.2.1
  assert.notDeepEqual(vetCatalog(cue, readCatalogDir(root)), [])
  assert.ok(checkBytes(readCatalogDir(root)).some((l) => /no link; vanity-action rewrite --hub \. writes it/.test(l)))

  const out = rewriteCatalog({ root })
  assert.deepEqual(out.problems, [])
  assert.deepEqual(out.rewritten, ['cards/ecosystem/tablo/index.json', 'cards/lib/index.json', 'cards/tool/index.json', 'history/ecosystem/tablo/v0.1.0.json', 'history/tool/v1.0.0.json', 'history/tool/v1.1.0.json'])
  const tool = read(root, 'cards/tool/index.json')
  assert.deepEqual(Object.keys(tool).slice(-5), ['module', 'main_packages', 'packages', 'link', 'neighbors'])
  assert.deepEqual(tool.packages, ['go.octolab.org/tool', 'go.octolab.org/tool/cmd/tool', 'go.octolab.org/tool/internal/x'])
  assert.deepEqual(tool.link, { url: 'https://go.octolab.org/tool/', install: [{ id: 'go-install', command: 'go install go.octolab.org/tool/cmd/tool@v1.1.0' }] })
  assert.deepEqual(read(root, 'cards/lib/index.json').link.install, [{ id: 'go-get', command: 'go get go.octolab.org/lib@latest' }])
  assert.deepEqual(read(root, 'cards/lib/index.json').packages, ['go.octolab.org/lib', 'go.octolab.org/lib/api'])
  assert.equal(read(root, 'cards/ecosystem/tablo/index.json').link.url, 'https://go.octolab.org/ecosystem/tablo/')
  // each version installs itself, from its own packages main
  assert.deepEqual(read(root, 'history/tool/v1.0.0.json').install.map((c) => c.command), ['go install go.octolab.org/tool@v1.0.0', 'go install go.octolab.org/tool/cmd/tool@v1.0.0'])
  assert.deepEqual(read(root, 'history/tool/v1.1.0.json').install, tool.link.install)
  // the entries keep their bytes, every file is canonical
  assert.deepEqual(['modules/go.octolab.org/tool.json', 'modules/go.octolab.org/lib.json', 'modules/go.octolab.org/ecosystem/tablo.json'].map((p) => raw(root, p)), entries)
  assert.deepEqual(checkBytes(readCatalogDir(root)), [])
  assert.deepEqual(vetCatalog(cue, readCatalogDir(root)), [])
  // the brew neighbour with its life passes the card's schema
  assert.deepEqual(vet(cue, raw(root, 'cards/tool/index.json')), [])

  // a second run writes nothing
  assert.deepEqual(rewriteCatalog({ root }), { rewritten: [], problems: [] })
})

test('rewrite leaves what is not its own to write, and follows no link out of the catalog', () => {
  const root = catalog()
  const outside = mkdtempSync(join(tmpdir(), 'vanity-outside-'))
  put(outside, 'index.json', canonical(oldCard('evil', 'go.octolab.org/evil', null, [])))
  put(outside, 'v1.0.0.json', canonical(oldHistory('go.octolab.org/evil', 'v1.0.0', [])))
  const before = [raw(outside, 'index.json'), raw(outside, 'v1.0.0.json')]
  // a card in a linked folder, a linked card, a linked file of version
  symlinkSync(outside, join(root, 'cards', 'evil'))
  mkdirSync(join(root, 'cards', 'other'))
  symlinkSync(join(outside, 'index.json'), join(root, 'cards', 'other', 'index.json'))
  symlinkSync(join(outside, 'v1.0.0.json'), join(root, 'history', 'tool', 'v0.9.0.json'))
  // a folder of no catalog name, a card of another name, a card behind its
  // entry, a card of a newer schema, a card without an entry
  put(root, 'cards/Bad_Name/index.json', canonical(oldCard('lib', 'go.octolab.org/lib', null, [])))
  put(root, 'cards/lib/index.json', canonical(oldCard('tool', 'go.octolab.org/tool', 'v1.1.0', [])))
  put(root, 'cards/ecosystem/tablo/index.json', canonical(oldCard('ecosystem/tablo', 'go.octolab.org/ecosystem/tablo', null, [])))
  put(root, 'cards/next/index.json', canonical({ ...oldCard('next', 'go.octolab.org/next', null, []), schema: 2 }))
  put(root, 'cards/ghost/index.json', canonical(oldCard('ghost', 'go.octolab.org/ghost', null, [])))
  put(root, 'history/tool/v1.2.0.json', canonical({ ...oldHistory('go.octolab.org/tool', 'v1.1.0', []) }))
  put(root, 'history/tool/v1.3.0.json', canonical({ ...oldHistory('go.octolab.org/tool', 'v1.3.0', ['go.octolab.org/tool/internal/x']) }))
  const out = rewriteCatalog({ root })
  assert.deepEqual(out.problems, [
    'cards/evil: not a regular file or a directory; left as it is',
    'cards/other/index.json: not a regular file or a directory; left as it is',
    'cards/Bad_Name/index.json: Bad_Name is not a catalog name; left as it is',
    'cards/ecosystem/tablo/index.json: the card is of (no version), its entry of v0.1.0, and the catalog holds no packages of the card\'s version; left as it is: publish ecosystem/tablo v0.1.0 again',
    'cards/ghost/index.json: no entry of "go.octolab.org/ghost" named ghost under modules/; left as it is',
    'cards/lib/index.json: the card of "tool" in the folder of lib; left as it is',
    'cards/next/index.json: schema 2, not 1; left as it is',
    'history/tool/v0.9.0.json: not a regular file or a directory; left as it is',
    'history/tool/v1.2.0.json: not a file of version v1.2.0 of schema 1; left as it is',
    'history/tool/v1.3.0.json: main package "go.octolab.org/tool/internal/x": not the root or cmd/<name> of go.octolab.org/tool; left as it is',
  ])
  assert.deepEqual(out.rewritten, ['cards/tool/index.json', 'history/ecosystem/tablo/v0.1.0.json', 'history/tool/v1.0.0.json', 'history/tool/v1.1.0.json'])
  assert.deepEqual([raw(outside, 'index.json'), raw(outside, 'v1.0.0.json')], before)
  assert.equal(read(root, 'cards/lib/index.json').link, undefined)

  // the root itself: a catalog checkout, never a link to one
  const link = join(mkdtempSync(join(tmpdir(), 'vanity-link-')), 'hub')
  symlinkSync(root, link)
  assert.throws(() => rewriteCatalog({ root: link }), UsageError)
  assert.throws(() => rewriteCatalog({ root: outside }), /no modules\/ here/)
})

test('vanity-action rewrite --hub prints what it wrote and what it left, exit 1 when it left anything', () => {
  const root = catalog()
  const ok = spawnSync(process.execPath, [CLI, 'rewrite', '--hub', root], { encoding: 'utf8' })
  assert.equal(ok.status, 0, ok.stderr)
  assert.match(ok.stdout, /^rewritten: cards\/tool\/index\.json$/m)
  assert.match(ok.stdout, /rewritten 6 file\(s\), left 0; run vanity-action vet and cue vet next/)
  put(root, 'cards/ghost/index.json', canonical(oldCard('ghost', 'go.octolab.org/ghost', null, [])))
  const left = spawnSync(process.execPath, [CLI, 'rewrite', '--hub', root], { encoding: 'utf8' })
  assert.equal(left.status, 1)
  assert.match(left.stderr, /^left: cards\/ghost\/index\.json: no entry/m)
  assert.equal(spawnSync(process.execPath, [CLI, 'rewrite'], { encoding: 'utf8' }).status, 2)
  assert.equal(spawnSync(process.execPath, [CLI, 'rewrite', '--hub', root, '--name', 'x'], { encoding: 'utf8' }).status, 2)
})
