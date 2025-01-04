// ownership.yml: the grammar of the file, its writer, the invariant of vet,
// what publish and describe do with it, and the early check of check.

import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

import { owned } from '../scripts/bytes.mjs'
import { isName } from '../scripts/entry.mjs'
import {
  checkRecords, claim, earlyCheck, fetchOwnership, formatOwnership, lineOf, MISSING, OwnershipError, parseOwnership, readOwnership,
} from '../scripts/ownership.mjs'
import { publish } from '../scripts/publish.mjs'
import { CATALOG, FakeGitHub, MODULE, ROOT_LINE, SOURCE, SOURCE_ID, entry, makeRepo } from './fake.mjs'

const GOOD = 'cli: {"175062925": "octolab/cli"}\necosystem/tablo: {"203407151": "octopot/tablo"}\nmaintainer: {"325270885": "octomation/maintainer"}\n'
const parse = (text) => parseOwnership(text, { isName })
const FORM = 'expected <name>: {"<repository id>": "owner/repo"}'

test('the grammar: one line per name, a name of segments joined by /, sorted bytewise, every name once', () => {
  const { entries, problems } = parse(GOOD)
  assert.deepEqual(problems, [])
  assert.deepEqual([...entries.keys()], ['cli', 'ecosystem/tablo', 'maintainer'])
  assert.deepEqual(entries.get('ecosystem/tablo'), { id: '203407151', label: 'octopot/tablo', line: 2 })
  assert.deepEqual(parse(''), { entries: new Map(), problems: [] })
  assert.deepEqual(readOwnership(Buffer.from(GOOD), { isName }), entries)
})

test('the grammar: every other form of a line is refused with its number and the expected form', () => {
  for (const line of [
    '',
    '# a comment',
    '  maintainer: {"325270885": "octomation/maintainer"}',
    'maintainer: {"325270885": "octomation/maintainer"} # the tool',
    'maintainer: {"325270885":"octomation/maintainer"}',
    'maintainer: {325270885: "octomation/maintainer"}',
    '"maintainer": {"325270885": "octomation/maintainer"}',
    'maintainer: {"0325270885": "octomation/maintainer"}',
    'maintainer: {"99999999999999999": "octomation/maintainer"}',
    'maintainer: {"325270885": "octomation"}',
    'maintainer: {"325270885": "octomation/maintainer", "1": "a/b"}',
    'maintainer: 325270885',
    'Maintainer: {"325270885": "octomation/maintainer"}',
    'maintainer/: {"325270885": "octomation/maintainer"}',
    '/maintainer: {"325270885": "octomation/maintainer"}',
    'main--tainer: {"325270885": "octomation/maintainer"}',
    `${'a'.repeat(65)}: {"325270885": "octomation/maintainer"}`,
    'maintainer: {"325270885": "octomation/maintainer"}\r',
  ]) {
    assert.deepEqual(parse(`cli: {"175062925": "octolab/cli"}\n${line}\n`).problems, [`ownership.yml:2: ${FORM}`], JSON.stringify(line))
  }
})

test('the grammar: unsorted, twice, no newline at the end', () => {
  // bytewise: "/" sorts before the letters, so ecosystem/tablo before ecosystemx
  assert.deepEqual(parse('ecosystem/tablo: {"1": "a/b"}\necosystemx: {"2": "c/d"}\n').problems, [])
  assert.deepEqual(parse('ecosystemx: {"2": "c/d"}\necosystem/tablo: {"1": "a/b"}\n').problems, ['ownership.yml:2: ecosystem/tablo is out of order; lines are sorted by name'])
  assert.deepEqual(parse('cli: {"1": "a/b"}\ncli: {"2": "c/d"}\n').problems, ['ownership.yml:2: cli appears twice'])
  assert.deepEqual(parse('cli: {"1": "a/b"}').problems, [`ownership.yml:1: ${FORM}`])
  assert.deepEqual(parse('cli: {"1": "a/b"}\nx/y: {"2": "c/d"}').problems, [`ownership.yml:2: ${FORM}`])
  assert.throws(() => readOwnership('x\n', { isName }), (err) => err instanceof OwnershipError && err.message === `ownership.yml:1: ${FORM}`)
  assert.throws(() => readOwnership(null), (err) => err instanceof OwnershipError && err.message === MISSING)
})

test('the writer: the form the parser reads back', () => {
  assert.equal(lineOf('ecosystem/tablo', 203407151, 'octopot/tablo'), 'ecosystem/tablo: {"203407151": "octopot/tablo"}')
  const { entries } = parse(GOOD)
  assert.equal(formatOwnership(new Map([...entries].reverse())), GOOD)
  for (const text of [GOOD, '']) assert.equal(formatOwnership(parse(text).entries), text)
  const c = claim(entries, 'ecosystem', 7, 'o/eco')
  assert.equal(c.status, 'claimed')
  assert.equal(formatOwnership(c.entries), `cli: {"175062925": "octolab/cli"}\necosystem: {"7": "o/eco"}\necosystem/tablo: {"203407151": "octopot/tablo"}\nmaintainer: {"325270885": "octomation/maintainer"}\n`)
  assert.equal(claim(entries, 'cli', 1, 'x/y').status, 'held')
  assert.equal(claim(entries, 'cli', 175062925, 'octolab/cli2').status, 'relabelled')
  assert.deepEqual(checkRecords(entries, new Map([['cli', [{ path: 'modules/go.octolab.org/cli.json', id: undefined }]], ['pkg', []]])), ['pkg has records but no line in ownership.yml'])
})

test('vet: the file is always there, an empty one holds no names', () => {
  assert.deepEqual(owned(new Map()), [MISSING])
  assert.deepEqual(owned(new Map([['ownership.yml', Buffer.from('')]])), [])
  assert.deepEqual(owned(new Map([['ownership.yml', Buffer.from('cli: {"1": "a/b"}')]])), [`ownership.yml:1: ${FORM}`])
})

test('the early check: yours, free, held, a broken file refuses, an unread file is never a pass', async () => {
  const at = (text) => async () => text
  const ask = (name, id, o) => earlyCheck({ showcase: 'octolab/vanity', name, repositoryId: id, isName, ...o })
  assert.deepEqual(await ask('maintainer', 325270885, { raw: at(GOOD) }), { status: 'yours', message: 'maintainer: yours' })
  assert.deepEqual(await ask('pulse', 653571204, { raw: at(GOOD) }), { status: 'free', message: 'pulse: free, claimed by the first publication; a maintainer can reserve it now' })
  assert.deepEqual(await ask('ecosystem/tablo', 1, { raw: at(GOOD) }), { status: 'held', message: 'ecosystem/tablo: held by octopot/tablo (repository 203407151)' })
  assert.deepEqual(await ask('cli', 1, { raw: at('x\n') }), { status: 'invalid', message: `octolab/vanity: ownership.yml:1: ${FORM}` })
  assert.deepEqual(await ask('cli', 1, { raw: at(null), rest: null }), { status: 'unreadable', message: 'not checked: ownership.yml of octolab/vanity is not readable' })
  const calls = []
  const rest = async (method, path) => {
    calls.push(`${method} ${path}`)
    return { type: 'file', content: Buffer.from(GOOD).toString('base64') }
  }
  assert.equal((await ask('maintainer', 325270885, { raw: at(null), rest })).status, 'yours')
  assert.deepEqual(calls, ['GET /repos/octolab/vanity/contents/ownership.yml'])
  assert.deepEqual(await fetchOwnership('octolab/vanity', { raw: null, rest: null }), { unreadable: 'not checked: ownership.yml of octolab/vanity is not readable' })
  // a 404 of the file while the showcase is readable: the file is missing
  const repoOnly = async (method, path) => (path === '/repos/octolab/vanity' ? { full_name: 'octolab/vanity' } : null)
  assert.deepEqual(await ask('cli', 1, { raw: at(null), rest: repoOnly }), { status: 'missing', message: 'octolab/vanity: ownership.yml is missing; every showcase holds its names in it' })
  assert.equal((await ask('cli', 1, { raw: at(null), rest: async () => null })).status, 'unreadable')
})

// a publication of v1.0.0 into a fake catalog whose ownership.yml is given
const repo = makeRepo({ edit: (dir) => writeFileSync(join(dir, 'marker_owner.go'), 'package fixture\n') })
function setup({ ownership = ROOT_LINE, metadata, entries } = {}) {
  const gh = new FakeGitHub({ ownership, metadata, entries })
  gh.tagRelease('v1.0.0', repo.sha)
  const notices = []
  const logs = []
  const run = (more = {}) => publish({ workspace: repo.dir, sourceTag: 'v1.0.0', callerRepository: SOURCE, catalog: CATALOG, packages: 'auto', writtenBy: 'octomation/vanity-action@v0.3.0', ...more }, { ...gh.clients(), warn() {}, notice: (m) => notices.push(m), log: (m) => logs.push(m) })
  return { gh, run, notices, logs }
}
const MINE = `fixture: {"${SOURCE_ID}": "${SOURCE}"}\n`

test('publish: the first publication claims the name in the commit of its records; a dry run says it would', async () => {
  const dry = setup()
  await dry.run({ dryRun: true })
  assert.ok(dry.logs.includes(`would write ownership.yml: fixture: claimed in ownership.yml for ${SOURCE} (repository ${SOURCE_ID})`), dry.logs.join('\n'))
  assert.equal(dry.gh.head().files['ownership.yml'], ROOT_LINE)
  assert.deepEqual(dry.notices, [])

  const { gh, run, notices } = setup()
  const out = await run()
  assert.equal(out.decision, 'publish')
  assert.equal(gh.head().files['ownership.yml'], `${MINE}${ROOT_LINE}`)
  assert.ok(gh.head().files['catalog/fixture/index.json'])
  assert.deepEqual(notices, [`fixture: claimed in ownership.yml for ${SOURCE} (repository ${SOURCE_ID})`])
  // the line stands: a repeat writes nothing more
  notices.length = 0
  assert.equal((await run()).decision, 'unchanged')
  assert.deepEqual(notices, [])
})

test('publish: a stale label of this repository is rewritten in the same commit; a reservation of it is published into', async () => {
  const { gh, run, notices } = setup({ ownership: `fixture: {"${SOURCE_ID}": "octopot/old-name"}\n${ROOT_LINE}` })
  assert.equal((await run()).decision, 'publish')
  assert.equal(gh.head().files['ownership.yml'], `${MINE}${ROOT_LINE}`)
  assert.deepEqual(notices, [`fixture: the line of ownership.yml named octopot/old-name, now ${SOURCE} (repository ${SOURCE_ID}); rewritten`])
  // a line reserved by a maintainer for this repository: nothing to write
  const reserved = setup({ ownership: `${MINE}${ROOT_LINE}` })
  assert.equal((await reserved.run()).decision, 'publish')
  assert.equal(reserved.gh.head().files['ownership.yml'], `${MINE}${ROOT_LINE}`)
  assert.deepEqual(reserved.notices, [])
})

test('publish replay: stale owner/repo auto-relabels in one commit, unchanged replay writes no commit, foreign id refuses', async () => {
  const { gh, run, notices } = setup()
  assert.equal((await run()).decision, 'publish')
  const firstGraphql = gh.calls.graphql
  notices.length = 0

  // unchanged replay writes no commit
  const unchanged = await run()
  assert.equal(unchanged.decision, 'unchanged')
  assert.equal(unchanged.changed, false)
  assert.equal(gh.calls.graphql, firstGraphql)
  assert.deepEqual(notices, [])

  // stale owner/repo label for the same repository id is auto-relabelled on replay
  const beforeReplay = gh.head().files
  gh.push({ ...beforeReplay, 'ownership.yml': `fixture: {"${SOURCE_ID}": "octopot/old-name"}\n${ROOT_LINE}` }, 'stale label')
  const relabelled = await run()
  assert.equal(relabelled.decision, 'publish')
  assert.equal(relabelled.changed, true)
  assert.equal(gh.calls.graphql, firstGraphql + 1)
  assert.equal(gh.head().files['ownership.yml'], `${MINE}${ROOT_LINE}`)
  assert.deepEqual(notices, [`fixture: the line of ownership.yml named octopot/old-name, now ${SOURCE} (repository ${SOURCE_ID}); rewritten`])

  // subsequent unchanged replay writes no commit
  notices.length = 0
  const afterReplay = await run()
  assert.equal(afterReplay.decision, 'unchanged')
  assert.equal(afterReplay.changed, false)
  assert.equal(gh.calls.graphql, firstGraphql + 1)
  assert.deepEqual(notices, [])

  // replay when ownership.yml holds a foreign id refuses before writing
  gh.push({ ...gh.head().files, 'ownership.yml': `fixture: {"7": "other/fixture"}\n${ROOT_LINE}` }, 'foreign holder')
  const headBeforeRefusal = gh.head().oid
  await assert.rejects(run(), /^Error: fixture is held by other\/fixture \(repository 7\) in ownership\.yml; choose another name, or a maintainer moves the line$/)
  assert.equal(gh.head().oid, headBeforeRefusal)
  assert.equal(gh.calls.graphql, firstGraphql + 1)
})

test('publish: a name another line holds, a missing or broken file refuse before anything is written', async () => {
  for (const [ownership, message] of [
    [`fixture: {"7": "other/fixture"}\n${ROOT_LINE}`, /^Error: fixture is held by other\/fixture \(repository 7\) in ownership\.yml; choose another name, or a maintainer moves the line$/],
    [null, /^Error: octolab\/vanity: ownership\.yml is missing; every showcase holds its names in it$/],
    [`${ROOT_LINE}fixture: {"1000001": "octopot/fixture"}\n`, /^Error: octolab\/vanity: ownership\.yml:2: fixture is out of order; lines are sorted by name$/],
    ['fixture: 1000001\n', /^Error: octolab\/vanity: ownership\.yml:1: expected <name>: \{"<repository id>": "owner\/repo"\}$/],
  ]) {
    const { gh, run } = setup({ ownership })
    const head = gh.head().oid
    await assert.rejects(run(), message, String(ownership))
    assert.equal(gh.head().oid, head)
    assert.deepEqual(gh.tags, {})
  }
  // a dry run reads it too
  await assert.rejects(setup({ ownership: null }).run({ dryRun: true }), /ownership\.yml is missing/)
})

test('publish: an older version claims the line with its file of history; a private module with its entry', async () => {
  const { gh, run } = setup()
  gh.pushEntry(entry({ version: 'v1.1.0', commit: 'e'.repeat(40) }))
  gh.push({ ...gh.head().files, 'catalog/fixture/index.json': JSON.stringify({ repository_id: SOURCE_ID }) }, 'a card')
  const out = await run()
  assert.equal(out.decision, 'history')
  assert.equal(gh.head().files['ownership.yml'], `${MINE}${ROOT_LINE}`)
  assert.ok(gh.head().files['history/fixture/v1.0.0.json'])
  // a module that is not public gets an entry and no card; its name is
  // claimed all the same: the entry is a record of it
  const closed = setup({ metadata: { visibility: 'private' } })
  assert.equal((await closed.run()).decision, 'publish')
  assert.equal(closed.gh.head().files['catalog/fixture/index.json'], undefined)
  assert.equal(closed.gh.head().files['ownership.yml'], `${MINE}${ROOT_LINE}`)
  assert.equal(JSON.parse(closed.gh.head().files[`modules/${MODULE}.json`]).visibility, 'private')
})
