// Pure zero-network check tests: both in-process and offline subprocess
// integration tests against the bundled dist/scripts/action.mjs and
// dist/bin/vanity-action.mjs with network proxies poisoned, no tokens, a
// fetch/http/https/net blocker preloaded via --import, and a local trap HTTP
// server asserting zero outbound requests on valid and malformed inputs.

import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { check } from '../scripts/check.mjs'
import { UsageError } from '../scripts/go.mjs'
import { DESCRIPTION, FIXTURE_PACKAGES, HOMEPAGE, MODULE, SOURCE, SOURCE_ID, git, makeRepo } from './fake.mjs'

const DIST_ACTION = fileURLToPath(new URL('../dist/scripts/action.mjs', import.meta.url))
const DIST_CLI = fileURLToPath(new URL('../dist/bin/vanity-action.mjs', import.meta.url))

const repo = makeRepo()
const blockerDir = mkdtempSync(join(tmpdir(), 'vanity-net-blocker-'))
const BLOCKER = join(blockerDir, 'block-network.mjs')
writeFileSync(
  BLOCKER,
  `import http from 'node:http'
import https from 'node:https'
import net from 'node:net'

const fail = (what) => () => { throw new Error('network blocked in zero-network check test: ' + what) }
globalThis.fetch = fail('fetch')
http.request = fail('http.request')
http.get = fail('http.get')
https.request = fail('https.request')
https.get = fail('https.get')
net.connect = fail('net.connect')
net.createConnection = fail('net.createConnection')
`,
)

let trapServer
let trapUrl
let trapHits = 0

before(async () => {
  trapServer = createServer((_req, res) => {
    trapHits++
    res.writeHead(500)
    res.end('unexpected network call')
  })
  await new Promise((resolve) => trapServer.listen(0, '127.0.0.1', resolve))
  trapUrl = `http://127.0.0.1:${trapServer.address().port}`
})

after(async () => {
  if (trapServer) await new Promise((resolve) => trapServer.close(resolve))
  rmSync(blockerDir, { recursive: true, force: true })
})

function sampleRepo(overrides = {}) {
  return {
    id: SOURCE_ID,
    full_name: SOURCE,
    default_branch: 'main',
    visibility: 'public',
    topics: ['go', 'kind--cli', 'theme--dev-workflow'],
    is_template: false,
    archived: false,
    fork: false,
    description: DESCRIPTION,
    homepage: HOMEPAGE,
    ...overrides,
  }
}

function writeJson(name, value) {
  const dir = mkdtempSync(join(tmpdir(), 'vanity-check-input-'))
  const file = join(dir, name)
  writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value))
  return file
}

function offlineEnv(extra = {}) {
  return {
    ...process.env,
    HTTP_PROXY: 'http://127.0.0.1:1',
    HTTPS_PROXY: 'http://127.0.0.1:1',
    ALL_PROXY: 'http://127.0.0.1:1',
    NO_PROXY: '',
    GITHUB_TOKEN: '',
    GH_TOKEN: '',
    GITHUB_API_URL: trapUrl,
    GITHUB_GRAPHQL_URL: `${trapUrl}/graphql`,
    ...extra,
  }
}

function runBundledAction(inputs, { workspace = repo.dir, env = {} } = {}) {
  const tmp = mkdtempSync(join(tmpdir(), 'vanity-check-action-'))
  const outFile = join(tmp, 'output')
  const sumFile = join(tmp, 'summary')
  writeFileSync(outFile, '')
  writeFileSync(sumFile, '')
  const vars = offlineEnv({
    GITHUB_OUTPUT: outFile,
    GITHUB_STEP_SUMMARY: sumFile,
    GITHUB_WORKSPACE: workspace,
    GITHUB_REPOSITORY: SOURCE,
    GITHUB_REPOSITORY_ID: String(SOURCE_ID),
    RUNNER_TEMP: tmp,
    INPUT_COMMAND: 'check',
    'INPUT_GITHUB-TOKEN': 'ignored-token',
    INPUT_PACKAGES: 'auto',
    'INPUT_DRY-RUN': 'false',
    ...Object.fromEntries(Object.entries(inputs).map(([k, v]) => [`INPUT_${k.toUpperCase()}`, v])),
    ...env,
  })
  const res = spawnSync(process.execPath, ['--import', pathToFileURL(BLOCKER).href, DIST_ACTION], {
    cwd: workspace,
    env: vars,
    encoding: 'utf8',
  })
  const outputs = Object.fromEntries(
    readFileSync(outFile, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]),
  )
  return { status: res.status, stdout: res.stdout, stderr: res.stderr, outputs, summary: readFileSync(sumFile, 'utf8') }
}

function runBundledCli(args, { cwd = repo.dir, env = {}, input } = {}) {
  return spawnSync(process.execPath, ['--import', pathToFileURL(BLOCKER).href, DIST_CLI, ...args], {
    cwd,
    env: offlineEnv({ GITHUB_REPOSITORY: '', GITHUB_REPOSITORY_ID: '', ...env }),
    encoding: 'utf8',
    input,
  })
}

test('offline bundled action: valid event-file and repository-file with visibility auto scope', () => {
  const hitsBefore = trapHits
  const eventFile = writeJson('event.json', { repository: sampleRepo({ visibility: 'public' }) })
  const pub = runBundledAction({ 'event-file': eventFile, tag: 'v1.0.0', packages: 'auto' })
  assert.equal(pub.status, 0, pub.stdout + pub.stderr)
  assert.equal(pub.outputs.decision, 'pass')
  assert.equal(pub.outputs['card-path'], 'catalog/fixture/index.json')
  assert.match(pub.stdout, /"scope": "all"/)
  assert.match(pub.stdout, /"visibility": "public"/)
  assert.match(pub.stdout, /"\/cmd\/tool"/)

  // private repository with packages: auto -> root only, no card
  const privFile = writeJson('private.json', sampleRepo({ visibility: 'private', private: true }))
  const priv = runBundledAction({ 'repository-file': privFile, tag: 'v1.0.0', packages: 'auto' })
  assert.equal(priv.status, 0, priv.stdout + priv.stderr)
  assert.equal(priv.outputs.decision, 'pass')
  assert.equal(priv.outputs['card-path'], '')
  assert.match(priv.stdout, /"scope": "root"/)
  assert.match(priv.stdout, /"visibility": "private"/)
  assert.match(priv.stdout, /octopot\/fixture is private: the module gets an entry and no card/)
  assert.doesNotMatch(priv.stdout, /"\/cmd\/tool"/)

  // internal repository with packages: auto -> root only, no card
  const internalFile = writeJson('internal.json', sampleRepo({ visibility: 'internal', private: true }))
  const internal = runBundledAction({ 'repository-file': internalFile, tag: 'v1.0.0', packages: 'auto' })
  assert.equal(internal.status, 0, internal.stdout + internal.stderr)
  assert.equal(internal.outputs.decision, 'pass')
  assert.equal(internal.outputs['card-path'], '')
  assert.match(internal.stdout, /"scope": "root"/)

  // private repository with explicit packages: all -> all packages, still no card
  const privAll = runBundledAction({ 'repository-file': privFile, tag: 'v1.0.0', packages: 'all' })
  assert.equal(privAll.status, 0, privAll.stdout + privAll.stderr)
  assert.equal(privAll.outputs['card-path'], '')
  assert.match(privAll.stdout, /"scope": "all"/)
  assert.match(privAll.stdout, /"\/cmd\/tool"/)

  assert.equal(trapHits, hitsBefore, 'zero network calls on valid check runs')
})

test('offline bundled action: empty tag resolves locally from git tags or defaults without network', () => {
  const hitsBefore = trapHits
  const eventFile = writeJson('event.json', { repository: sampleRepo() })

  // no local tags -> v0.1.0
  const noTags = makeRepo()
  const first = runBundledAction({ 'event-file': eventFile, tag: '' }, { workspace: noTags.dir })
  assert.equal(first.status, 0, first.stdout + first.stderr)
  assert.match(first.stdout, /tag: v0\.1\.0, the first release/)
  assert.match(first.stdout, /"version": "v0\.1\.0"/)

  // local stable tags -> next patch after highest stable tag (prereleases ignored)
  git(noTags.dir, 'tag', 'v1.2.3')
  git(noTags.dir, 'tag', 'v1.2.9-rc.1')
  const patched = runBundledAction({ 'event-file': eventFile, tag: '' }, { workspace: noTags.dir })
  assert.equal(patched.status, 0, patched.stdout + patched.stderr)
  assert.match(patched.stdout, /tag: v1\.2\.4, the patch after v1\.2\.3/)
  assert.match(patched.stdout, /"version": "v1\.2\.4"/)

  // /v3 module with no local tags -> v3.0.0
  const v3 = makeRepo({ edit: (dir) => writeFileSync(join(dir, 'go.mod'), `module ${MODULE}/v3\n\ngo 1.22\n`) })
  const v3Run = runBundledAction({ 'event-file': eventFile, tag: '' }, { workspace: v3.dir })
  assert.equal(v3Run.status, 0, v3Run.stdout + v3Run.stderr)
  assert.match(v3Run.stdout, /tag: v3\.0\.0, the first release/)
  assert.match(v3Run.stdout, /"version": "v3\.0\.0"/)

  // major bump: existing v1.2.3 tag with go.mod bumped to /v2 -> v2.0.0 (passes majorProblem)
  const v2 = makeRepo({ edit: (dir) => writeFileSync(join(dir, 'go.mod'), `module ${MODULE}/v2\n\ngo 1.22\n`) })
  git(v2.dir, 'tag', 'v1.2.3')
  const v2First = runBundledAction({ 'event-file': eventFile, tag: '' }, { workspace: v2.dir })
  assert.equal(v2First.status, 0, v2First.stdout + v2First.stderr)
  assert.match(v2First.stdout, /tag: v2\.0\.0, the first release/)
  assert.match(v2First.stdout, /"version": "v2\.0\.0"/)

  // existing v1.2.3 and v2.0.1 tags with go.mod on /v2 -> v2.0.2 (ignores v3.0.0 and v1.2.3)
  git(v2.dir, 'tag', 'v2.0.1')
  git(v2.dir, 'tag', 'v3.0.0')
  const v2Patch = runBundledAction({ 'event-file': eventFile, tag: '' }, { workspace: v2.dir })
  assert.equal(v2Patch.status, 0, v2Patch.stdout + v2Patch.stderr)
  assert.match(v2Patch.stdout, /tag: v2\.0\.2, the patch after v2\.0\.1/)
  assert.match(v2Patch.stdout, /"version": "v2\.0\.2"/)

  // v0/v1 module ignores incompatible v2.0.0 tags
  git(noTags.dir, 'tag', 'v2.0.0')
  const v1Still = runBundledAction({ 'event-file': eventFile, tag: '' }, { workspace: noTags.dir })
  assert.equal(v1Still.status, 0, v1Still.stdout + v1Still.stderr)
  assert.match(v1Still.stdout, /tag: v1\.2\.4, the patch after v1\.2\.3/)
  assert.match(v1Still.stdout, /"version": "v1\.2\.4"/)

  // shallow clone (0 tags) with v0/v1 module -> v0.1.0, and /v2 module -> v2.0.0
  const shallowV1 = join(mkdtempSync(join(tmpdir(), 'vanity-shallow-v1-')), 'repo')
  git(tmpdir(), 'clone', '--quiet', '--depth', '1', '--no-tags', `file://${noTags.dir}`, shallowV1)
  const shallowV1Run = runBundledAction({ 'event-file': eventFile, tag: '' }, { workspace: shallowV1 })
  assert.equal(shallowV1Run.status, 0, shallowV1Run.stdout + shallowV1Run.stderr)
  assert.match(shallowV1Run.stdout, /tag: v0\.1\.0, the first release/)
  assert.match(shallowV1Run.stdout, /"version": "v0\.1\.0"/)

  const shallowV2 = join(mkdtempSync(join(tmpdir(), 'vanity-shallow-v2-')), 'repo')
  git(tmpdir(), 'clone', '--quiet', '--depth', '1', '--no-tags', `file://${v2.dir}`, shallowV2)
  const shallowV2Run = runBundledAction({ 'event-file': eventFile, tag: '' }, { workspace: shallowV2 })
  assert.equal(shallowV2Run.status, 0, shallowV2Run.stdout + shallowV2Run.stderr)
  assert.match(shallowV2Run.stdout, /tag: v2\.0\.0, the first release/)
  assert.match(shallowV2Run.stdout, /"version": "v2\.0\.0"/)

  assert.equal(trapHits, hitsBefore, 'zero network calls resolving empty tag')
})

test('offline bundled action & CLI: malformed inputs, missing files, no implicit GITHUB_EVENT_PATH fallback, foreign inputs', () => {
  const hitsBefore = trapHits
  const eventFile = writeJson('event.json', { repository: sampleRepo() })
  const repoFile = writeJson('repo.json', sampleRepo())

  // missing both event-file and repository-file, even when GITHUB_EVENT_PATH is set
  const noInput = runBundledAction({ tag: 'v1.0.0' }, { env: { GITHUB_EVENT_PATH: eventFile } })
  assert.equal(noInput.status, 2, noInput.stdout + noInput.stderr)
  assert.match(noInput.stdout, /one of event-file or repository-file is required/)

  // mutually exclusive event-file and repository-file
  const both = runBundledAction({ 'event-file': eventFile, 'repository-file': repoFile, tag: 'v1.0.0' })
  assert.equal(both.status, 2)
  assert.match(both.stdout, /event-file and repository-file exclude each other/)

  // schedule event payload omitting .repository
  const scheduleEvent = writeJson('schedule.json', { schedule: '0 7 1 * *' })
  const sched = runBundledAction({ 'event-file': scheduleEvent, tag: 'v1.0.0' })
  assert.equal(sched.status, 2)
  assert.match(sched.stdout, /event payload has no repository object/)
  assert.match(sched.stdout, /repository-file/)

  // malformed JSON, non-object JSON, missing file
  const badJson = writeJson('bad.json', '{not json')
  assert.equal(runBundledAction({ 'repository-file': badJson, tag: 'v1.0.0' }).status, 2)
  const arrayJson = writeJson('array.json', '[]')
  assert.equal(runBundledAction({ 'repository-file': arrayJson, tag: 'v1.0.0' }).status, 2)
  assert.equal(runBundledAction({ 'repository-file': join(tmpdir(), 'definitely-missing-vanity.json'), tag: 'v1.0.0' }).status, 2)

  // strict validation: missing required fields fail with exit 2 (no silent defaults)
  for (const [label, mutated] of [
    ['missing visibility', (() => { const r = sampleRepo(); delete r.visibility; return r })()],
    ['invalid visibility', sampleRepo({ visibility: 'secret' })],
    ['missing topics', (() => { const r = sampleRepo(); delete r.topics; return r })()],
    ['missing is_template', (() => { const r = sampleRepo(); delete r.is_template; return r })()],
    ['missing archived', (() => { const r = sampleRepo(); delete r.archived; return r })()],
    ['missing fork', (() => { const r = sampleRepo(); delete r.fork; return r })()],
    ['missing default_branch', (() => { const r = sampleRepo(); delete r.default_branch; return r })()],
    ['bad id', sampleRepo({ id: 0 })],
    ['bad full_name', sampleRepo({ full_name: 'not-a-repo' })],
  ]) {
    const f = writeJson('mutated.json', mutated)
    const r = runBundledAction({ 'repository-file': f, tag: 'v1.0.0' })
    assert.equal(r.status, 2, `${label}: expected exit 2, got ${r.status}\n${r.stdout}`)
  }

  // foreign inputs rejected on action check (exit 2)
  for (const [field, value] of [
    ['catalog-repository', 'octolab/vanity'],
    ['token', 'secret-token'],
    ['dry-run', 'true'],
    ['links', '[]'],
    ['link-file', '.hub-links/vanity.json'],
    ['source-sha', repo.sha],
  ]) {
    const r = runBundledAction({ 'event-file': eventFile, tag: 'v1.0.0', [field]: value })
    assert.equal(r.status, 2, `action foreign ${field}`)
    assert.match(r.stdout, new RegExp(`check does not take the input\\(s\\): ${field}`))
  }

  // CLI: stdin works for both --repository-file - and --event-file -
  const cliRepo = runBundledCli(['check', '--repository-file', '-', '--tag', 'v1.0.0', '--packages', 'auto'], {
    input: JSON.stringify(sampleRepo()),
  })
  assert.equal(cliRepo.status, 0, cliRepo.stdout + cliRepo.stderr)
  assert.match(cliRepo.stdout, /decision: pass/)

  const cliEvent = runBundledCli(['check', '--event-file', '-', '--packages', 'auto'], {
    input: JSON.stringify({ repository: sampleRepo() }),
  })
  assert.equal(cliEvent.status, 0, cliEvent.stdout + cliEvent.stderr)
  assert.match(cliEvent.stdout, /decision: pass/)

  // CLI: foreign flags rejected (exit 2)
  const cliCat = runBundledCli(['check', '--repository-file', repoFile, '--catalog-repository', 'octolab/vanity'])
  assert.equal(cliCat.status, 2)
  assert.match(cliCat.stderr, /--catalog-repository: not with check/)

  const cliTok = runBundledCli(['check', '--repository-file', repoFile, '--token', 't'])
  assert.equal(cliTok.status, 2)
  assert.match(cliTok.stderr, /--token: not with check/)

  // CLI: missing --event-file / --repository-file exits 2 even with GITHUB_EVENT_PATH set
  const cliMissing = runBundledCli(['check', '--tag', 'v1.0.0'], { env: { GITHUB_EVENT_PATH: eventFile } })
  assert.equal(cliMissing.status, 2)
  assert.match(cliMissing.stderr, /one of event-file or repository-file is required/)

  assert.equal(trapHits, hitsBefore, 'zero network calls across all malformed/CLI cases')
})

test('offline bundled action: identity mismatch refuses for both public and private repos; missing Go toolchain gives clear exit 2 error', () => {
  const hitsBefore = trapHits
  const privFile = writeJson('priv.json', sampleRepo({ visibility: 'private', private: true }))

  // private repo still enforces identity cross-checks
  const badRepo = runBundledAction({ 'repository-file': privFile, tag: 'v1.0.0' }, { env: { GITHUB_REPOSITORY: 'octopot/wrong' } })
  assert.equal(badRepo.status, 1)
  assert.equal(badRepo.outputs.decision, 'refuse')
  assert.match(badRepo.stdout, /octopot\/fixture does not match repository octopot\/wrong/)

  const badId = runBundledAction({ 'repository-file': privFile, tag: 'v1.0.0' }, { env: { GITHUB_REPOSITORY_ID: '999' } })
  assert.equal(badId.status, 1)
  assert.equal(badId.outputs.decision, 'refuse')
  assert.match(badId.stdout, /octopot\/fixture has id 1000001, but the workflow runs in repository 999/)

  // git on PATH, go missing on PATH -> clear UsageError (exit 2)
  const gitBin = execFileSync('which', ['git'], { encoding: 'utf8' }).trim()
  const gitOnly = mkdtempSync(join(tmpdir(), 'vanity-git-only-'))
  try {
    symlinkSync(gitBin, join(gitOnly, 'git'))
    const noGo = runBundledAction({ 'repository-file': privFile, tag: 'v1.0.0' }, { env: { PATH: gitOnly } })
    assert.equal(noGo.status, 2, noGo.stdout + noGo.stderr)
    assert.match(noGo.stdout, /::error::go is not on PATH; set it up before the action/)
  } finally {
    rmSync(gitOnly, { recursive: true, force: true })
  }

  assert.equal(trapHits, hitsBefore, 'zero network calls on identity/toolchain failures')
})

test('in-process check maps EventInputError to UsageError and enforces strict visibility', () => {
  const missingVis = sampleRepo()
  delete missingVis.visibility
  assert.throws(
    () => check({ path: repo.dir, tag: 'v1.0.0' }, { repo: missingVis, log: () => {} }),
    (err) => err instanceof UsageError && /visibility is required/.test(err.message),
  )

  const out = check({ path: repo.dir, tag: 'v1.0.0', packages: 'auto' }, { repo: sampleRepo(), log: () => {}, warn: () => {} })
  assert.equal(out.decision, 'pass')
  for (const p of FIXTURE_PACKAGES) assert.ok(out.entry.packages.includes(p), p)
  assert.equal(out.entry.scope, 'all')
})
