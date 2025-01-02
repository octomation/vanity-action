// The cases of the specification: every rule case of
// the vanity channel in fixtures/rules/ and the expected core of every
// snapshot in fixtures/snapshots/. The data is read from tests/spec/ (see
// REVISION), or from VANITY_SPEC, another copy of the same layout.
// Values are compared, not bytes; diagnostics by the pair field + class.

import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

import { preview } from '../scripts/card.mjs'
import * as core from '../scripts/core.mjs'
import { transition } from '../scripts/describe.mjs'
import { snapshotOf } from '../scripts/snapshot.mjs'
import { SPEC, snapshots } from './e2e/offline.mjs'

const RULES = join(SPEC, 'fixtures/rules')
const load = (f) => JSON.parse(readFileSync(join(RULES, f), 'utf8'))
const pairs = (list) => list.map((d) => `${d.field} ${d.class}`).sort()
const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v)
const same = (got, want, message) => assert.deepEqual(sorted(got), sorted(want), message)
export const COUNTS = {}

// each runs the cases of one group as one test, naming every failing case.
function each(group, cases, fn) {
  test(`${group}: ${cases.length} cases`, () => {
    const failures = []
    for (const c of cases) {
      try {
        fn(c)
      } catch (err) {
        failures.push(`${c.name}: ${err.message}`)
      }
    }
    COUNTS[group] = cases.length
    assert.deepEqual(failures, [])
  })
}

const run = (fn) => {
  const d = new core.Diagnostics()
  return { value: fn(d), diagnostics: d.list }
}

each('description', load('description.json').cases, (c) => {
  const r = run((d) => core.descriptionFields(c.input.description, d))
  same({ ...r.value, diagnostics: pairs(r.diagnostics) }, { emoji: c.expected.emoji, about: c.expected.about, diagnostics: pairs(c.expected.diagnostics) })
})

each('topics', load('topics.json').cases, (c) => {
  const r = run((d) => core.axesFields(c.input.topics, c.input.is_template, d))
  const e = c.expected
  same({ ...r.value, diagnostics: pairs(r.diagnostics) }, { kind: e.kind, theme: e.theme, family: e.family, status: e.status, diagnostics: pairs(e.diagnostics) })
})

each('release-name', load('release-name.json').cases, (c) => {
  const r = run((d) => core.releaseFields('o/r', { tag_name: c.input.tag, sha: 'a'.repeat(40), published_at: '2026-01-01T00:00:00Z', name: c.input.name }, d))
  same({ slogan: r.value.slogan, diagnostics: pairs(r.diagnostics) }, { slogan: c.expected.slogan, diagnostics: pairs(c.expected.diagnostics) })
})

each('release-state', load('release-state.json').cases, (c) => {
  const r = run((d) => core.releaseFields(c.input.repository, c.input.release, d))
  const { diagnostics, ...e } = c.expected
  same({ ...r.value, diagnostics: pairs(r.diagnostics) }, { ...e, diagnostics: pairs(diagnostics) })
})

each('homepage', load('homepage.json').cases, (c) => {
  const r = run((d) => core.homepageField(c.input.homepage, d))
  same({ url: r.value, diagnostics: pairs(r.diagnostics) }, { url: c.expected.url, diagnostics: pairs(c.expected.diagnostics) })
})

each('license', load('license.json').cases, (c) => assert.equal(core.licenseField(c.input.license), c.expected.license))

// channels: vanity carries thumb and no icon; the block has no icon field
// and no pair about it
each('channels (vanity)', load('channels.json').cases.filter((c) => c.input.channel === 'vanity'), (c) => {
  const { icon, ...block } = c.input.core
  same({ core: block, diagnostics: pairs(c.input.diagnostics.filter((d) => d.field !== 'icon')) }, { core: c.expected.core, diagnostics: pairs(c.expected.diagnostics) })
})

const readme = load('readme/expected.json')
each('readme', readme.cases, (c) => {
  const bytes = c.file ? readFileSync(join(RULES, 'readme', c.file)) : null
  const r = run((d) => core.readmeFields(bytes, d))
  same({ ...r.value, diagnostics: pairs(r.diagnostics) }, { title: c.expected.title, description: c.expected.description, diagnostics: pairs(c.expected.diagnostics) })
})

each('media thumb', load('media/expected.json').thumb, (c) => {
  let bytes = c.file ? readFileSync(join(RULES, 'media', c.file)) : null
  if (bytes && c.pad_to) bytes = Buffer.concat([bytes, Buffer.alloc(c.pad_to - bytes.length)])
  const r = run((d) => core.thumbField(bytes, d))
  same({ thumb: r.value, diagnostics: pairs(r.diagnostics) }, { thumb: c.expected.thumb, diagnostics: pairs(c.expected.diagnostics) })
})

const snapshot = (name) => (name ? snapshotOf(join(SPEC, 'fixtures/snapshots', name)) : null)

// describe.json: the transitions of the records of the vanity channel. A
// derived record is compared on its core: the fields of the channel come
// from the artifact, the case has none. The edition names the writer
// publisher; the contract of Hugs names it written_by and adds type and
// neighbors, which the edition does not know.
each('describe (vanity)', load('describe.json').cases.filter((c) => c.input.package.channel === 'vanity'), (c) => {
  c.input.entities.forEach((e, i) => {
    const t = transition({ previous: e.previous, version: e.artifact.version, snapshot: snapshot(e.snapshot), name: e.name, module: e.previous?.module ?? 'go.octolab.org/x', packages: [''], writtenBy: c.input.package.publisher })
    const want = c.expected[i]
    assert.equal(t.action, want.action, e.name)
    if (want.action === 'untouched') return
    let record = t.record
    if (['written', 'replaced-by-derived'].includes(t.action)) {
      const { module, main_packages, packages, type, written_by, neighbors, ...rest } = record
      assert.equal(type, 'vanity', e.name)
      assert.deepEqual(neighbors, [], e.name)
      record = { ...rest, publisher: written_by }
    }
    same(record, want.record, e.name)
  })
})

each('check-preview (vanity)', load('check-preview.json').cases.filter((c) => c.input.channel === 'vanity'), (c) => {
  const s = snapshot(c.input.snapshot)
  const { core: block, diagnostics } = core.coreOf({ ...s, release: null })
  const { module, main_packages, packages, ...view } = preview({ core: block, name: c.input.name, module: 'go.octolab.org/m', mainPackages: [], packages: [''] })
  same({ preview: view, diagnostics: pairs(diagnostics) }, { preview: c.expected.preview, diagnostics: pairs(c.expected.diagnostics) })
})

// the expected core of every snapshot: the block as vanity carries it
each('snapshot expected', snapshots(), (s) => {
  const got = core.coreOf(snapshotOf(s.dir))
  const exp = JSON.parse(readFileSync(join(s.dir, 'expected.json'), 'utf8'))
  const { icon, ...block } = exp.core
  assert.deepEqual(got.core, block, s.block)
  assert.deepEqual(pairs(got.diagnostics), pairs(exp.diagnostics.filter((d) => d.field !== 'icon')), s.block)
})

// the stubs of the package carry the same core
each('stub as-is', snapshots(), (s) => {
  const f = join(SPEC, 'stubs/core/as-is', `${s.block}.json`)
  if (!existsSync(f)) throw new Error(`no stub ${f}`)
  const { icon, ...block } = JSON.parse(readFileSync(f, 'utf8'))
  same(core.coreOf(snapshotOf(s.dir)).core, block, s.block)
})

test('the definitions read code points and the White_Space set', () => {
  assert.equal(core.runes('🧑🏻‍❤️‍💋‍🧑🏼'), 10)
  assert.equal(core.trimEdges('\u0085 x　'), 'x')
  assert.equal(core.trimEdges('​x'), '​x')
  assert.equal(core.asciiLower('ſERVICE'), 'ſervice')
  assert.equal(core.isLine('a  b'), false)
  assert.equal(core.isLine('a b'), false)
  assert.equal(core.releaseLink('o/r', 'v1.0.0-"{x}"'), 'https://github.com/o/r/releases/tag/v1.0.0-%22%7Bx%7D%22')
  // the autolink is <http…> in lower case only
  assert.equal(core.clean('see <HTTP://x.org> and <https://y.org>'), 'see <HTTP://x.org> and https://y.org')
  assert.equal(core.utcSeconds('2026-11-27T21:25:27.999+03:00'), '2026-11-27T18:25:27Z')
})

test('the count of the cases', () => {
  // printed for the report; the groups above fail on their own
  console.log(JSON.stringify(COUNTS))
})

test('the shared diagnostics keep the codes and details printed by Vanity', () => {
  const d = new core.Diagnostics()
  core.axesFields(['kind--service', 'theme--platform'], true, d)
  core.descriptionFields('', d)
  core.readmeFields(Buffer.from('# 🎉\n\n' + 'x'.repeat(401)), d)
  assert.deepEqual(d.list.map(({ field, code, detail }) => [field, code, detail]), [
    ['project.kind', 'kind-with-template-flag', 'service'],
    ['project.emoji', 'no-emoji', undefined],
    ['project.about', 'empty-description', undefined],
    ['project.title', 'empty-title', undefined],
    ['project.description', 'too-long', '401'],
  ])
})
