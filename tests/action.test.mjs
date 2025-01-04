// End to end: the action's entry point as the runner starts it, with real git
// and go, against the fake GitHub served over HTTP.

import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { escape, VERSION } from '../scripts/action.mjs'
import { annotation, attention } from '../scripts/log.mjs'
import { compareStable, format } from '../scripts/entry.mjs'
import { CATALOG, FIXTURE_PACKAGES, FakeGitHub, MODULE, SOURCE, SOURCE_ID, entry, makeRepo } from './fake.mjs'

const ACTION = fileURLToPath(new URL('../dist/scripts/action.mjs', import.meta.url))
const repo = makeRepo()
let gh
let api

before(async () => {
  gh = new FakeGitHub()
  api = await gh.listen()
})
after(() => gh.close())

// action runs dist/scripts/action.mjs with the inputs and the runner's variables.
// spawn, not spawnSync: the fake server runs in this process.
function action(inputs, { workspace = repo.dir, env = {} } = {}) {
  const tmp = mkdtempSync(join(tmpdir(), 'vanity-action-run-'))
  const files = { GITHUB_OUTPUT: join(tmp, 'output'), GITHUB_STEP_SUMMARY: join(tmp, 'summary') }
  for (const f of Object.values(files)) writeFileSync(f, '')
  const vars = {
    ...process.env,
    ...files,
    GITHUB_API_URL: api,
    GITHUB_GRAPHQL_URL: `${api}/graphql`,
    GITHUB_REPOSITORY: SOURCE,
    GITHUB_REPOSITORY_ID: String(SOURCE_ID),
    GITHUB_WORKSPACE: workspace,
    GITHUB_ACTION_REPOSITORY: 'octomation/vanity-action',
    // a pin by commit: the version comes from the action's package.json
    GITHUB_ACTION_REF: 'a'.repeat(40),
    RUNNER_TEMP: tmp,
    INPUT_TAG: 'v1.0.0',
    'INPUT_CATALOG-REPOSITORY': CATALOG,
    'INPUT_GITHUB-TOKEN': 'source-token',
    INPUT_PACKAGES: 'auto',
    'INPUT_DRY-RUN': 'false',
    ...Object.fromEntries(Object.entries(inputs).map(([k, v]) => [`INPUT_${k.toUpperCase()}`, v])),
    ...env,
  }
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [ACTION], { cwd: workspace, env: vars })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (d) => (stdout += d))
    child.stderr.on('data', (d) => (stderr += d))
    child.on('close', (status) => {
      const outputs = Object.fromEntries(
        readFileSync(files.GITHUB_OUTPUT, 'utf8')
          .split('\n')
          .filter(Boolean)
          .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]),
      )
      resolve({ status, stdout, stderr, outputs, summary: readFileSync(files.GITHUB_STEP_SUMMARY, 'utf8') })
    })
  })
}

test('end to end: dry run, publish, retry, frozen conflict', async () => {
  gh.tagRelease('v1.0.0', repo.sha)

  const dry = await action({ token: 'catalog-token', 'dry-run': 'true' })
  assert.equal(dry.status, 0, dry.stdout + dry.stderr)
  assert.equal(dry.outputs.decision, 'publish')
  assert.equal(dry.outputs.changed, 'false')
  assert.equal(gh.calls.graphql, 0)
  assert.match(dry.summary, /\| publish \(dry run\) \| all \| 12 \|/)
  assert.match(dry.summary, /^Self-published: 1 of 2 modules; on seeds: 1 \(pkg\) \(with this release\)$/m)
  assert.match(dry.summary, /^Card: `catalog\/fixture\/index\.json` \(with this release\)$/m)
  assert.match(dry.stdout, /octolab\/vanity admits octopot\/fixture \(repository 1000001\)/)
  assert.match(dry.stdout, /::warning title=Vanity::fixture: thumb: warning no-file/)
  assert.match(dry.stdout, /::warning title=Vanity::fixture: published_at: warning no-release/)

  const first = await action({ token: 'catalog-token' })
  assert.equal(first.status, 0, first.stdout + first.stderr)
  assert.deepEqual(first.outputs, {
    decision: 'publish',
    changed: 'true',
    'catalog-commit': gh.head().oid,
    'catalog-tag': 'fixture--v1.0.0',
    'card-path': 'catalog/fixture/index.json',
    'history-path': 'history/fixture/v1.0.0.json',
    module: MODULE,
    name: 'fixture',
    'entry-path': `modules/${MODULE}.json`,
  })
  assert.equal(gh.head().files[`modules/${MODULE}.json`], format(entry({ version: 'v1.0.0', commit: repo.sha })))
  assert.match(gh.head().message, new RegExp(`^Written-by: octomation/vanity-action@v${VERSION.replaceAll('.', '\\.')}$`, 'm'))
  assert.equal(JSON.parse(gh.head().files['catalog/fixture/index.json']).written_by, `octomation/vanity-action@v${VERSION}`)
  assert.match(first.summary, /^Card: `catalog\/fixture\/index\.json`$/m)
  assert.deepEqual(JSON.parse(gh.head().files[`modules/${MODULE}.json`]).packages, FIXTURE_PACKAGES)

  const again = await action({ token: 'catalog-token' })
  assert.equal(again.status, 0, again.stdout)
  assert.equal(again.outputs.decision, 'unchanged')
  assert.equal(again.outputs.changed, 'false')
  assert.equal(gh.calls.graphql, 1)

  const moved = makeRepo({ edit: (dir) => writeFileSync(join(dir, 'moved.go'), 'package fixture\n') })
  gh.tagRelease('v1.0.0', moved.sha)
  const frozen = await action({ token: 'catalog-token' }, { workspace: moved.dir })
  assert.equal(frozen.status, 1)
  assert.match(frozen.stdout, /::error::fixture--v1\.0\.0 already exists/)
  gh.tagRelease('v1.0.0', repo.sha)

  // an empty tag is the latest stable release, never the ref the run is on
  gh.releases['v1.0.0'] = { name: 'v1.0.0', published_at: null }
  gh.releases['v1.1.0'] = { name: 'v1.1.0', published_at: null, prerelease: true }
  try {
    const latest = await action({ token: 'catalog-token', tag: '' }, { env: { GITHUB_REF_TYPE: 'tag', GITHUB_REF_NAME: 'v9.9.9' } })
    assert.equal(latest.status, 0, latest.stdout)
    assert.match(latest.stdout, /tag: v1\.0\.0, the latest stable release/)
    assert.ok(['publish', 'unchanged'].includes(latest.outputs.decision), latest.outputs.decision)
    const linked = await action({ command: 'link', tag: '' }, { env: { GITHUB_REF_TYPE: 'tag', GITHUB_REF_NAME: 'v9.9.9' } })
    assert.equal(linked.status, 0, linked.stdout)
    assert.match(linked.stdout, /tag: v1\.0\.0, the latest stable release/)
    assert.equal(linked.outputs.decision, 'link')
    assert.equal(linked.outputs.changed, 'false')
    // the facts of the module for the showcase it names, as #VanityRef
    assert.deepEqual(JSON.parse(linked.outputs.link), { type: 'vanity', showcase: CATALOG, name: 'fixture', tag: 'v1.0.0', module: MODULE, main_packages: [`${MODULE}/cmd/tool`] })
    // the action reads only tag: an old source-tag input is not read
    const old = await action({ command: 'link', tag: '', 'source-tag': 'v9.9.9' })
    assert.match(old.stdout, /tag: v1\.0\.0, the latest stable release/)
  } finally {
    delete gh.releases['v1.0.0']
    delete gh.releases['v1.1.0']
  }
})

// oldGo is a directory with a go that reports the version given and passes
// every other command to the go of the tests: a runner set up with an old Go.
function oldGo(version) {
  const real = execFileSync('go', ['env', 'GOROOT'], { encoding: 'utf8' }).trim() + '/bin/go'
  const dir = mkdtempSync(join(tmpdir(), 'vanity-action-go-'))
  writeFileSync(join(dir, 'go'), `#!/bin/sh\nif [ "$1" = version ]; then echo "go version ${version} linux/amd64"; exit 0; fi\nexec "${real}" "$@"\n`, { mode: 0o755 })
  return { PATH: `${dir}${delimiter}${process.env.PATH}` }
}

test('end to end: a tag whose go.mod names go 1.11 lists its packages; a go older than the helper refuses by name', async () => {
  const old = makeRepo({ edit: (dir) => writeFileSync(join(dir, 'go.mod'), `module ${MODULE}\n\ngo 1.11\n`) })
  gh.tagRelease('v1.2.0', old.sha)
  try {
    const linked = await action({ command: 'link', tag: 'v1.2.0' }, { workspace: old.dir })
    assert.equal(linked.status, 0, linked.stdout)
    assert.deepEqual(JSON.parse(linked.outputs.link).main_packages, [`${MODULE}/cmd/tool`])
    const dry = await action({ token: 'catalog-token', tag: 'v1.2.0', 'dry-run': 'true', packages: 'all' }, { workspace: old.dir })
    assert.equal(dry.status, 0, dry.stdout)
    assert.match(dry.summary, new RegExp(`\\| all \\| ${FIXTURE_PACKAGES.length} \\|`), dry.summary)

    // the helper needs Go 1.17: an older go refuses before it runs, with the version it needs
    for (const command of [{ command: 'link', tag: 'v1.2.0' }, { token: 'catalog-token', tag: 'v1.2.0', 'dry-run': 'true', packages: 'all' }, { command: 'check', tag: 'v1.2.0' }]) {
      const refused = await action(command, { workspace: old.dir, env: oldGo('go1.16.15') })
      assert.equal(refused.status, 2, refused.stdout)
      assert.match(refused.stdout, /::error::go1\.16\.15 is older than Go 1\.17, which the packages helper needs: set up a newer Go before the action, such as actions\/setup-go with go-version: stable/)
      assert.doesNotMatch(refused.stdout, /GOROOT|io\/fs/)
    }
    // where the helper does not run, an old go changes nothing: the prerelease skip
    const pre = await action({ token: 'catalog-token', tag: 'v2.0.0-rc.1' }, { env: oldGo('go1.11.13') })
    assert.equal(pre.status, 0, pre.stdout)
    assert.equal(pre.outputs.decision, 'skip')
    // Go 1.17 and a development build pass the check
    for (const version of ['go1.17.13', 'devel go1.28-abcdef']) {
      const ok = await action({ command: 'link', tag: 'v1.2.0' }, { workspace: old.dir, env: oldGo(version) })
      assert.equal(ok.status, 0, `${version}\n${ok.stdout}`)
    }
  } finally {
    delete gh.sourceTags['v1.2.0']
  }
})

test('end to end: prerelease skip, usage and refusals', async () => {
  const pre = await action({ token: 'catalog-token', tag: 'v2.0.0-rc.1' })
  assert.equal(pre.status, 0)
  assert.match(pre.stdout, /::notice::v2\.0\.0-rc\.1 is a prerelease/)
  assert.equal(pre.outputs.decision, 'skip')
  // information stays out of the block of the summary
  assert.match(pre.summary, /^### Vanity\n/)
  assert.doesNotMatch(pre.summary, /Needs attention|prerelease/)

  assert.equal((await action({})).status, 2) // no token
  const hubless = await action({ token: 't', 'catalog-repository': '' })
  assert.equal(hubless.status, 2)
  assert.match(hubless.stdout, /::error::publish needs the input\(s\): catalog-repository/)
  // check without a tag takes the patch after the latest stable one (CI)
  const next = await action({ command: 'check', tag: '' })
  assert.equal(next.status, 0, next.stdout)
  assert.match(next.stdout, /tag: v1\.0\.1, the patch after v1\.0\.0/)
  // a branch name is no tag
  assert.equal((await action({ command: 'check', tag: 'main' }, { env: { GITHUB_REF_TYPE: 'branch', GITHUB_REF_NAME: 'main' } })).status, 1)
  assert.equal((await action({ token: 't', 'dry-run': 'yes' })).status, 2)
  assert.equal((await action({ token: 't', packages: 'some' })).status, 2)

  const nested = makeRepo({
    edit: (dir) => {
      mkdirSync(join(dir, 'sub'))
      renameSync(join(dir, 'go.mod'), join(dir, 'sub', 'go.mod'))
    },
  })
  gh.tagRelease('v1.0.1', nested.sha)
  const nonRoot = await action({ token: 't', tag: 'v1.0.1' }, { workspace: nested.dir })
  assert.equal(nonRoot.status, 1)
  assert.match(nonRoot.stdout, /::error::no go\.mod at the repository root/)

  const major = await action({ token: 't', tag: 'v2.0.0' })
  assert.equal(major.status, 1)

  const noGo = await action({ token: 't' }, { env: { PATH: '/nonexistent' } })
  assert.equal(noGo.status, 2)
  assert.match(noGo.stdout, /not on PATH/)

  // a repository with no hugs.json is no showcase: nothing is written
  const unknown = await action({ token: 't', 'catalog-repository': 'octolab/other' })
  assert.equal(unknown.status, 1)
  assert.match(unknown.stdout, /::error::octolab\/other has no hugs\.json on main: it is not a showcase of the Hugs contract/)
  // link names the showcase its facts go to
  const unnamed = await action({ command: 'link', 'catalog-repository': '' })
  assert.equal(unnamed.status, 2)
  assert.match(unnamed.stdout, /::error::.*catalog-repository/)
  const outside = await action({ token: 't' }, { env: { GITHUB_REPOSITORY_ID: '' } })
  assert.equal(outside.status, 2)
  assert.match(outside.stdout, /::error::GITHUB_REPOSITORY_ID is not set/)
  const moved = await action({ token: 't' }, { env: { GITHUB_REPOSITORY_ID: '42' } })
  assert.equal(moved.status, 1)
  assert.match(moved.stdout, /::error::octopot\/fixture has id 1000001, but the workflow runs in repository 42/)
  // a message with newlines stays on one workflow command line
  assert.equal(escape('a\n::warning::b%\r'), 'a%0A::warning::b%25%0D')
})

test('annotations escape the title and the message; the summary sets the command in a code span', () => {
  assert.equal(annotation('warning', 'a%b\r\nc: d, e', 'T:1,2%\n'), '::warning title=T%3A1%2C2%25%0A::a%25b%0D%0Ac: d, e')
  assert.equal(annotation('notice', 'x: y'), '::notice::x: y')
  assert.equal(attention([]), '', 'no warning, no block')
  assert.equal(
    attention([
      { message: 'run it: gh x | jq `y`; then again', title: 'PUB_VANITY', command: 'gh x | jq `y`' },
      { message: '<b>*bold*</b> [a]\nnext' },
    ]),
    '### Needs attention\n\n- **PUB_VANITY**: run it: `` gh x | jq `y` ``; then again\n- **Vanity**: \\<b\\>\\*bold\\*\\</b\\> \\[a\\] next\n\n',
  )
})

test('end to end: check prints the entry and the preview of the working copy, and writes nothing', async () => {
  const commits = gh.commits.length
  const res = await action({ command: 'check', tag: 'v1.2.0', name: 'fixture' })
  assert.equal(res.status, 0, res.stdout + res.stderr)
  assert.equal(res.outputs.decision, 'pass')
  assert.equal(res.outputs.changed, 'false')
  assert.equal(res.outputs['entry-path'], `modules/${MODULE}.json`)
  assert.equal(res.outputs['card-path'], 'catalog/fixture/index.json')
  assert.match(res.stdout, /"version": "v1\.2\.0"/)
  const view = JSON.parse(res.stdout.slice(res.stdout.indexOf('{', res.stdout.indexOf("the card's preview")), res.stdout.indexOf('\n}\n', res.stdout.indexOf("the card's preview")) + 2))
  assert.deepEqual(Object.keys(view), ['repository_id', 'repository', 'project', 'thumb', 'module', 'main_packages', 'packages'])
  assert.equal(view.project.name, 'fixture')
  assert.deepEqual(view.main_packages, [`${MODULE}/cmd/tool`])
  assert.equal(view.packages[0], MODULE)
  assert.match(res.stdout, /^::warning title=Vanity::fixture: project\.title: warning no-file$/m)
  // each warning is one bullet of the summary's first block, before the table
  assert.ok(res.summary.startsWith('### Needs attention\n\n'), res.summary)
  const block = res.summary.slice(0, res.summary.indexOf('### Vanity'))
  assert.equal(block.match(/^- \*\*Vanity\*\*: /gm).length, res.stdout.match(/^::warning title=Vanity::/gm).length)
  assert.match(block, /^- \*\*Vanity\*\*: fixture: project\.title: warning no-file$/m)
  assert.match(res.stdout, /admission: not checked: no token of the catalog/)
  // whose the name is: ownership.yml of the showcase, through the API here
  // (an earlier test of this file may have published fixture)
  assert.match(res.stdout, /^ownership: fixture: (yours|free, claimed by the first publication; a maintainer can reserve it now)$/m)
  assert.equal(gh.commits.length, commits)

  // a name the showcase gives to another repository refuses; one of this
  // repository is yours; a file that cannot be read is said, not passed
  const ownership = gh.head().files['ownership.yml']
  try {
    const others = ownership.replace(/^fixture: .*\n/m, '')
    gh.push({ ...gh.head().files, 'ownership.yml': others }, 'free')
    assert.match((await action({ command: 'check', tag: 'v1.2.0', name: 'fixture' })).stdout, /^ownership: fixture: free, claimed by the first publication; a maintainer can reserve it now$/m)
    gh.push({ ...gh.head().files, 'ownership.yml': `fixture: {"7": "other/fixture"}\n${others}` }, 'held')
    const held = await action({ command: 'check', tag: 'v1.2.0', name: 'fixture' })
    assert.equal(held.status, 1, held.stdout)
    assert.match(held.stdout, /::error::check refuses v1\.2\.0:%0A(- [^%]*%0A)*- fixture: held by other\/fixture \(repository 7\)/)
    gh.push({ ...gh.head().files, 'ownership.yml': `fixture: {"${SOURCE_ID}": "${SOURCE}"}\n${others}` }, 'yours')
    assert.match((await action({ command: 'check', tag: 'v1.2.0', name: 'fixture' })).stdout, /^ownership: fixture: yours$/m)
    const { 'ownership.yml': _, ...rest } = gh.head().files
    gh.push(rest, 'none')
    const unread = await action({ command: 'check', tag: 'v1.2.0', name: 'fixture' })
    assert.equal(unread.status, 0, unread.stdout)
    assert.match(unread.stdout, /^::warning title=Vanity::not checked: ownership\.yml of octolab\/vanity is not readable$/m)
  } finally {
    gh.push({ ...gh.head().files, 'ownership.yml': ownership }, 'restore')
  }

  // with the catalog token the admission is checked
  const admitted = await action({ command: 'check', tag: 'v1.2.0', token: 'catalog-token' })
  assert.equal(admitted.status, 0, admitted.stdout)
  assert.match(admitted.stdout, /admission: octolab\/vanity admits octopot\/fixture \(repository 1000001\)/)
  assert.doesNotMatch(admitted.stdout, /PUB_VANITY/)

  // a value that no longer names the repository is the owner's to fix: a
  // warning under the variable's name, in the log and in the summary, also
  // when the step then fails
  const variables = gh.variables
  gh.variables = [{ name: 'PUB_VANITY', value: JSON.stringify({ [SOURCE_ID]: 'octopot/old-name' }) }]
  gh.metadata.topics = ['go', 'kind--cli', 'kind--app']
  try {
    const stale = await action({ command: 'check', tag: 'v1.2.0', token: 'catalog-token' })
    assert.equal(stale.status, 1, stale.stdout)
    assert.match(stale.stdout, /^::warning title=PUB_VANITY::octolab\/vanity admits octopot\/fixture by its id, but the value of its key in PUB_VANITY does not name octopot\/fixture; the owner may bring it up to date: id=/m)
    assert.match(stale.summary, /^### Needs attention\n\n(- \*\*Vanity\*\*: [^\n]*\n)*- \*\*PUB_VANITY\*\*: octolab\/vanity admits octopot\/fixture by its id, [^\n]*; the owner may bring it up to date: `id=[^`]+`\n/)
    assert.ok(stale.summary.endsWith('\n\n'), 'a refusal leaves no table: the block is the whole summary')
    assert.doesNotMatch(stale.summary, /### Vanity/)
  } finally {
    gh.variables = variables
    gh.metadata.topics = ['go']
  }

  // a form error refuses, after the topics are counted
  gh.metadata.topics = ['go', 'kind--cli', 'kind--app']
  try {
    const refused = await action({ command: 'check', tag: 'v1.2.0' })
    assert.equal(refused.status, 1)
    assert.equal(refused.outputs.decision, 'refuse')
    assert.match(refused.stdout, /topics: 3 of 20 taken; the declarations need 1 more/)
    assert.match(refused.stdout, /::error::check refuses v1\.2\.0:%0A- project\.kind: multiple-values \(cli, app\)/)
  } finally {
    gh.metadata.topics = ['go']
  }
  // the major version rule, before the tag exists
  assert.equal((await action({ command: 'check', tag: 'v2.0.0' })).status, 1)
  assert.equal((await action({ command: 'check', tag: 'v1.2.0-rc.1' })).status, 1)
})

test('the version of the action is its newest release, or the next one', () => {
  assert.match(VERSION, /^\d+\.\d+\.\d+$/)
  const notes = readdirSync(new URL('../docs/content/changelog/', import.meta.url)).map((f) => /^(v\d+\.\d+\.\d+)\.md$/.exec(f)?.[1]).filter(Boolean)
  const newest = notes.sort(compareStable).at(-1)
  assert.ok(compareStable(`v${VERSION}`, newest) >= 0, `package.json says ${VERSION}, behind the release note ${newest}: bump it`)
})

