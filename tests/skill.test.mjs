// The connection skill, skills/vanity-action: the insertion of the blocks
// into AGENTS.md by the algorithm all hub skills share, the
// workflow it adds, and the frontmatter the skills channel requires. The
// blocks of the neighbour channels are data, copied from their contracts to
// tests/skill/neighbours/: four skills in any order give one file.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { block, checkArgs, connect, fill, insert, OURS } from '../skills/vanity-action/scripts/connect.mjs'
import { apply } from '../skills/vanity-action/scripts/pin.mjs'
import { mergeStep, readTemplates, region } from '../skills/vanity-action/scripts/workflows.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
// no network in the tests: connect resolves the action's tag at a remote
// that does not exist, so it pins by the tag; the pin tests set their own
const OFFLINE = join(tmpdir(), 'vanity-action-no-remote')
process.env.VANITY_ACTION_REMOTE = OFFLINE
const SKILL = join(ROOT, 'skills/vanity-action')
// the showcase connect is given: the skill knows none of its own
const SHOWCASE = 'example/vanity'
const [COMMON, VANITY] = OURS
// VANITY_NEIGHBOURS: another directory with the blocks of the neighbour channels, the same files as tests/skill/neighbours
const NEIGHBOURS = process.env.VANITY_NEIGHBOURS
const neighbour = (f) => block(readFileSync(join(NEIGHBOURS || join(ROOT, 'tests/skill/neighbours'), f), 'utf8'))
const SKILLS = { brew: neighbour('homebrew-tap.md'), install: neighbour('install.md'), skills: neighbour('skills.md'), vanity: VANITY }
const run = (text, channel) => insert(text, [COMMON, SKILLS[channel]]).text
const text = (b, level = 2) => b.lines.map((l) => l.replace(/^(#{3,}) /, (_, h) => `${'#'.repeat(level + h.length - 2)} `)).join('\n')

function permutations(list) {
  if (list.length <= 1) return [list]
  return list.flatMap((x, i) => permutations([...list.slice(0, i), ...list.slice(i + 1)]).map((p) => [x, ...p]))
}

const AGENTS = {
  empty: '',
  release: '# Agent guide\n\nRead this first.\n\n## Layout\n\n```text\n## Releasing in a code block is not a section\n```\n\n## Releasing\n\n1. `ci` is green.\n2. Tag.\n\n## Other\n\nText.\n',
  nested: '# Guide\n\n## Process\n\n### Before the release\nSteps without a blank line.\n',
  russian: '# Гид\n\n## Как выпускать релиз\n\nШаги.',
  // inline code of three backticks is no fence; blank lines open the section
  inline: '# Guide\n\nRun ```make``` first.\n\n## Releasing\n\n\n\nSteps.\n',
  trailing: '# Guide\n\nText.\n\n\n\n',
  tilde: '# Guide\n\n~~~text\n## Releasing inside a fence\n```\n~~~\n\n## Release\n\nSteps.\n',
  // a common block put by another channel's skill, with its own block
  neighbour: `# Guide\n\n## Releasing\n\n${text(COMMON)}\n\n${text(SKILLS.skills)}\n\nSteps.\n`,
  // an older common block and an edited vanity block
  outdated: `# Guide\n\n## Releasing\n\n${text(COMMON).replace('v1 -->', 'v0 -->')}\n\n${text(VANITY).replace('the vanity showcase', 'the showcase')}\n\nSteps with og.png.\n`,
}

test('the group goes right after the heading of the release section, the common block first', () => {
  const out = run(AGENTS.release, 'vanity')
  assert.ok(out.includes(`## Releasing\n\n${text(COMMON)}\n\n${text(VANITY)}\n\n1. \`ci\` is green.`), out)
  assert.ok(out.includes('```text\n## Releasing in a code block is not a section\n```\n\n## Releasing'))
  assert.equal(out.replace(`${text(COMMON)}\n\n${text(VANITY)}\n\n`, ''), AGENTS.release)
})

test('no release section: ## Before a release at the end, and the report says so', () => {
  const r = insert(AGENTS.empty)
  assert.equal(r.text, `## Before a release\n\n${text(COMMON)}\n\n${text(VANITY)}\n`)
  assert.ok(r.report.some((l) => /no section about releases/.test(l)))
  const tailless = insert('# Guide\n\nText.')
  assert.equal(tailless.text, `# Guide\n\nText.\n\n## Before a release\n\n${text(COMMON)}\n\n${text(VANITY)}`)
})

test('the empty lines that end the file stay before ## Before a release', () => {
  assert.equal(insert(AGENTS.trailing).text, `# Guide\n\nText.\n\n\n\n## Before a release\n\n${text(COMMON)}\n\n${text(VANITY)}\n`)
  assert.equal(insert('# Guide\n\nText.\n').text, `# Guide\n\nText.\n\n## Before a release\n\n${text(COMMON)}\n\n${text(VANITY)}\n`)
})

test('the headings of the blocks follow the level of the section; the final newline stays as it was', () => {
  const out = run(AGENTS.nested, 'vanity')
  assert.ok(out.includes('### Before the release\n\n<!-- hub:presentation v1 -->\n#### How the hubs present this project\n'), out)
  assert.ok(out.includes('<!-- hub:vanity v1 -->\n#### Go module showcase\n'))
  assert.ok(out.endsWith('<!-- /hub:vanity -->\n\nSteps without a blank line.\n'))
  const ru = run(AGENTS.russian, 'vanity')
  assert.ok(ru.startsWith('# Гид\n\n## Как выпускать релиз\n\n<!-- hub:presentation v1 -->\n### How'))
  assert.ok(ru.endsWith('<!-- /hub:vanity -->\n\nШаги.'))
})

test('a common block of another channel stays; ours goes after the previous channel by name', () => {
  const out = run(AGENTS.neighbour, 'vanity')
  assert.equal(out, `# Guide\n\n## Releasing\n\n${text(COMMON)}\n\n${text(SKILLS.skills)}\n\n${text(VANITY)}\n\nSteps.\n`)
})

test('inline code is no fence, and exactly one empty line follows the group', () => {
  const out = run(AGENTS.inline, 'vanity')
  assert.equal(out, `# Guide\n\nRun \`\`\`make\`\`\` first.\n\n## Releasing\n\n${text(COMMON)}\n\n${text(VANITY)}\n\nSteps.\n`)
  const tilde = run(AGENTS.tilde, 'vanity')
  assert.ok(tilde.includes(`## Release\n\n${text(COMMON)}`), tilde)
  assert.ok(tilde.includes('~~~text\n## Releasing inside a fence\n```\n~~~\n'))
})

test('an unclosed code fence refuses and changes nothing', () => {
  assert.throws(() => insert('# Guide\n\n```sh\necho hi\n'), /line 3: the code fence ``` is not closed/)
  assert.throws(() => insert('# T\n\n~~~\n## Releasing\n'), /line 3: the code fence ~~~ is not closed/)
  const dir = mkdtempSync(join(tmpdir(), 'vanity-connect-'))
  writeFileSync(join(dir, 'AGENTS.md'), '```\nopen\n')
  assert.throws(() => connect({ catalog: SHOWCASE, path: dir, workflow: false }), /not closed/)
  assert.equal(readFileSync(join(dir, 'AGENTS.md'), 'utf8'), '```\nopen\n')
})

test('a closing marker without its opening one, an opening one inside a block, or a block met twice, refuses and writes nothing', () => {
  const orphan = '# A\n\n## Releasing\n\ntext\n\n<!-- /hub:presentation -->\n'
  const brew = '<!-- hub:brew v1 -->\n### Homebrew\n\nx\n<!-- /hub:brew -->\n'
  const twice = `# A\n\n## Releasing\n\n${brew}\n${brew}`
  assert.throws(() => insert(orphan), /line 7: <!-- \/hub:presentation --> has no opening marker/)
  assert.throws(() => insert(twice), /<!-- hub:brew --> is met twice/)
  assert.throws(() => insert('# A\n\ntext\r\n'), /^Error: line 3: AGENTS\.md has a CR character/)
  const nested = '# A\n\n## Releasing\n\n<!-- hub:presentation v1 -->\n<!-- hub:vanity v1 -->\ntext\n<!-- /hub:presentation -->\n'
  assert.throws(() => insert(nested), /line 6: <!-- hub:vanity v1 --> opens inside <!-- hub:presentation v1 --> of line 5/)
  for (const source of [orphan, twice, nested]) {
    const dir = mkdtempSync(join(tmpdir(), 'vanity-connect-'))
    writeFileSync(join(dir, 'AGENTS.md'), source)
    assert.throws(() => connect({ catalog: SHOWCASE, path: dir }))
    assert.equal(readFileSync(join(dir, 'AGENTS.md'), 'utf8'), source)
    assert.ok(!existsSync(join(dir, '.github')))
  }
})

test('fences count inside blocks too', () => {
  const brew = (body) => `<!-- hub:brew v1 -->\n### Homebrew\n\n${body}<!-- /hub:brew -->\n`
  const code = '# A\n\n## Releasing\n\n' + brew('```md\n<!-- /hub:brew -->\n<!-- hub:x v1 -->\n```\n')
  const once = insert(code)
  assert.ok(once.text.includes('```md\n<!-- /hub:brew -->\n<!-- hub:x v1 -->\n```\n<!-- /hub:brew -->'))
  assert.equal(insert(once.text).changed, false)
  const open = '# A\n\n## Releasing\n\n' + brew('```sh\necho\n')
  assert.throws(() => insert(open), /line 8: the code fence ``` is not closed/)
})

test('a rerun changes nothing', () => {
  for (const [name, source] of Object.entries(AGENTS)) {
    const once = insert(source)
    const twice = insert(once.text)
    assert.equal(twice.text, once.text, name)
    assert.equal(twice.changed, false, name)
  }
})

test('a block of any other version is replaced, an edited one too with its diff; og.png becomes thumb.png outside the blocks', () => {
  const r = insert(AGENTS.outdated)
  assert.equal(r.text, `# Guide\n\n## Releasing\n\n${text(COMMON)}\n\n${text(VANITY)}\n\nSteps with thumb.png.\n`)
  assert.ok(r.report.includes('replaced hub:presentation v0 with hub:presentation v1'), r.report.join('\n'))
  assert.ok(r.report.some((l) => l.startsWith('hub:vanity v1 differs from this skill') && l.includes('+ `octomation/vanity-action` publishes this Go module to the vanity showcase')))
  // a block of a higher version is replaced too: the markers start again
  // at v1 with the contract
  for (const [common, vanity] of [['v2', 'v3'], ['v2', 'v2'], ['v9', 'v9']]) {
    const before = insert(`## Releasing\n\n${text(COMMON).replace('v1 -->', `${common} -->`)}\n\n${text(VANITY).replace('v1 -->', `${vanity} -->`)}\n`)
    assert.equal(before.text, `## Releasing\n\n${text(COMMON)}\n\n${text(VANITY)}\n`)
    assert.ok(before.report.includes(`replaced hub:presentation ${common} with hub:presentation v1`), before.report.join('\n'))
    assert.ok(before.report.includes(`replaced hub:vanity ${vanity} with hub:vanity v1`), before.report.join('\n'))
  }
  // the block names no command: the site of the showcase makes them
  assert.ok(!/go install|go get/.test(text(VANITY)))
  assert.ok(r.report.some((l) => /og\.png is thumb\.png now.*\n- Steps with og\.png\.\n\+ Steps with thumb\.png\./s.test(l)))
  // a block at another heading level is the same text
  const deep = run(AGENTS.nested, 'vanity')
  assert.equal(insert(deep.replaceAll('#### How the hubs', '### How the hubs')).changed, false)
})

test('four skills in any order give one file, from every starting AGENTS.md', () => {
  const orders = permutations(Object.keys(SKILLS))
  assert.equal(orders.length, 24)
  for (const [name, source] of Object.entries(AGENTS)) {
    const results = new Set(orders.map((order) => order.reduce((t, ch) => run(t, ch), source)))
    assert.equal(results.size, 1, name)
    const [out] = results
    // the group in the order of the channels, once each
    const markers = out.split('\n').filter((l) => /^<!-- hub:/.test(l)).map((l) => l.slice(9, l.indexOf(' v')))
    assert.deepEqual(markers, ['presentation', 'brew', 'install', 'skills', 'vanity'], name)
    // and again: idempotent for every skill
    for (const ch of Object.keys(SKILLS)) assert.equal(run(out, ch), out, `${name} ${ch}`)
  }
})

test('the common block is the canonical text, verbatim', () => {
  const canonical = new URL(import.meta.resolve('@octolab/hugs/presentation.md'))
  assert.deepEqual(readFileSync(join(SKILL, 'blocks/presentation.md')), readFileSync(canonical))
  assert.equal(COMMON.lines[0], '<!-- hub:presentation v1 -->')
  assert.equal(VANITY.lines[0], '<!-- hub:vanity v1 -->')
})

const TEMPLATES = readTemplates(join(SKILL, 'templates'))
// the templates as connect writes them without the network: the tag, marked
const WRITTEN = Object.fromEntries(Object.entries(TEMPLATES).map(([f, t]) => [f, fill(apply(t, { tag: 'v0.5.0', sha: null }), SHOWCASE)]))
const wf = (dir, f) => readFileSync(join(dir, '.github/workflows', f), 'utf8')
function repo(files = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'vanity-connect-'))
  for (const [f, t] of Object.entries(files)) {
    mkdirSync(join(dir, f, '..'), { recursive: true })
    writeFileSync(join(dir, f), t)
  }
  return dir
}

test('connect on a bare repository: AGENTS.md, cd.hub.yml from the frame, the minimal cd.yml, ci.hub.yml; a rerun changes nothing', () => {
  const dir = repo()
  const first = connect({ catalog: SHOWCASE, path: dir })
  assert.ok(first.lines.includes('AGENTS.md: written with hub:presentation and hub:vanity'))
  assert.ok(first.lines.some((l) => /PUB_VANITY/.test(l)))
  assert.ok(first.lines.some((l) => /check --repository-file - --tag vX\.Y\.Z/.test(l)))
  const hub = wf(dir, 'cd.hub.yml')
  assert.ok(hub.startsWith(WRITTEN['cd.hub.yml'].split('# hub:links begin')[0]))
  assert.ok(hub.includes(`      # hub:links begin\n${WRITTEN['link.vanity.yml']}      # hub:links end\n`))
  assert.ok(hub.includes(`  # hub:publish begin\n${WRITTEN['publish.vanity.yml']}  # hub:publish end\n`))
  assert.equal(wf(dir, 'cd.yml'), WRITTEN['cd.yml'])
  assert.equal(wf(dir, 'ci.hub.yml'), WRITTEN['ci.hub.yml'].replace('      # hub:check end\n', `${WRITTEN['check.vanity.yml']}      # hub:check end\n`))
  const again = connect({ catalog: SHOWCASE, path: dir })
  assert.equal(again.changed, false)
  assert.ok(again.lines.includes('AGENTS.md: up to date'))
  assert.ok(again.lines.includes('workflows: up to date'), again.lines.join('\n'))

  // a dry run writes nothing
  const dry = repo()
  connect({ catalog: SHOWCASE, path: dry, dryRun: true })
  assert.ok(!existsSync(join(dry, 'AGENTS.md')) && !existsSync(join(dry, '.github')))
})

const RELEASE = `name: CD
on:
  workflow_dispatch:
  push:
    tags: [ 'v*' ]
permissions:
  contents: read
jobs:
  release:
    runs-on: ubuntu-24.04
    steps:
      - uses: goreleaser/goreleaser-action@a4f02ab5355a589de60d917a659ce617ed19b3de # v7.3.0

  vanity:
    needs: [ release ]
    runs-on: ubuntu-24.04
    steps:
      - uses: octomation/vanity-action@v0.1.0
        with:
          gate: \${{ vars.PUB_VANITY }}
`
const CI = `name: CI
on:
  pull_request:
  push:
    branches: [ main ]
    tags: [ 'v*' ]
jobs:
  test:
    runs-on: ubuntu-24.04
    steps:
      - run: make test
`

test('connect on a project with its release and CI: the job hub after the release, hub-check at the end of CI, the old job named', () => {
  const dir = repo({ '.github/workflows/cd.yml': RELEASE, '.github/workflows/ci.yml': CI })
  const r = connect({ catalog: SHOWCASE, path: dir })
  assert.equal(wf(dir, 'cd.yml'), RELEASE + '\n' + WRITTEN['hub.job.yml'].replaceAll('<job>', 'release'))
  assert.ok(wf(dir, 'cd.yml').includes("if: ${{ !cancelled() && needs.release.result == 'success' && startsWith(github.ref, 'refs/tags/') }}"))
  assert.equal(wf(dir, 'ci.yml'), CI + '\n' + WRITTEN['hub-check.job.yml'].replace('      # hub:check end\n', `${WRITTEN['check.vanity.yml']}      # hub:check end\n`))
  assert.ok(r.lines.some((l) => /cd\.yml:14: the job vanity calls octomation\/vanity-action outside the regions/.test(l)), r.lines.join('\n'))
  assert.ok(r.lines.some((l) => /cd\.yml:\d+: vars\.PUB_VANITY reaches a step/.test(l)))
  assert.equal(connect({ catalog: SHOWCASE, path: dir }).lines.filter((l) => /added|inserted|written/.test(l)).length, 0)

  // the empty lines that end the file do not multiply; one newline ends it
  const tail = repo({ '.github/workflows/cd.yml': RELEASE + '\n\n', '.github/workflows/ci.yml': CI.replace(/\n$/, '') })
  connect({ catalog: SHOWCASE, path: tail })
  assert.equal(wf(tail, 'cd.yml'), RELEASE + '\n' + WRITTEN['hub.job.yml'].replaceAll('<job>', 'release'))
  assert.ok(wf(tail, 'ci.yml').startsWith(CI + '\n  hub-check:\n') && wf(tail, 'ci.yml').endsWith('      # hub:check end\n'))

  // another top-level key after jobs: one empty line before it
  const after = repo({ '.github/workflows/ci.yml': CI + 'concurrency:\n  group: ci\n' })
  connect({ catalog: SHOWCASE, path: after })
  assert.ok(wf(after, 'ci.yml').includes('      # hub:check end\n\nconcurrency:\n  group: ci\n'), wf(after, 'ci.yml'))
  assert.ok(wf(after, 'ci.yml').includes('make test\n\n  hub-check:\n'))

  // one workflow runs on tags and on pull requests: both jobs in one run
  const both = repo({ '.github/workflows/ci.yml': RELEASE.replace("  push:\n    tags: [ 'v*' ]", "  pull_request:\n  push:\n    tags: [ 'v*' ]") })
  connect({ catalog: SHOWCASE, path: both })
  const once = wf(both, 'ci.yml')
  assert.ok(once.includes('\n  hub:\n') && once.includes('\n  hub-check:\n'), once)
  assert.equal(connect({ catalog: SHOWCASE, path: both }).lines.filter((l) => /added|inserted|written/.test(l)).length, 0)
  assert.equal(wf(both, 'ci.yml'), once)

  // no release job to be found: named with the text to add, nothing written
  const unclear = repo({ '.github/workflows/cd.yml': RELEASE.replace('goreleaser/goreleaser-action@a4f02ab5355a589de60d917a659ce617ed19b3de # v7.3.0', 'actions/checkout@v7') })
  const u = connect({ catalog: SHOWCASE, path: unclear })
  assert.ok(u.lines.some((l) => /no job releases.*add after the release job/s.test(l)))
  assert.ok(!wf(unclear, 'cd.yml').includes('  hub:'))
})

// a CI whose push event carries the tags filter of the text in place of tags: [ 'v*' ]
const ciWith = (filter) => CI.replace("    tags: [ 'v*' ]\n", filter)
const CD_WRITTEN = '.github/workflows/cd.yml: written; the tag v* runs .github/workflows/cd.hub.yml'

test('connect reads the tags filter of a push: patterns that only exclude run on no tag', () => {
  const none = [
    "    tags: [ '!*' ]\n",
    '    tags: [ "!*", \'!v*\' ] # no tag\n',
    "    tags:\n      - '!*'\n",
    "    tags: # no tag\n      # not one\n      - '!*' # none\n      - \"!v*\"\n",
    "    tags: [\n      '!*',\n      '!v*',\n    ]\n",
    "    tags: '!*'\n",
    "    tags: [ '!v[0-9]*', '!a,b' ]\n",
    "    tags:\n      [ '!*', \"!v]*\" ]\n",
    "    tags:\n    - '!*'\n",
    '    "tags": [ "!*" ]\n',
    "    'tags':\n      - '!*'\n",
    '    tags: [ "!a\\"b]c" ] # escaped quote\n',
  ]
  for (const filter of none) {
    // the PoC of #11: one such CI, then two
    const one = repo({ '.github/workflows/ci.yml': ciWith(filter) })
    assert.ok(connect({ catalog: SHOWCASE, path: one }).lines.includes(CD_WRITTEN), filter)
    assert.equal(wf(one, 'cd.yml'), WRITTEN['cd.yml'])
    const two = repo({ '.github/workflows/ci.yml': ciWith(filter), '.github/workflows/tools.yml': ciWith(filter).replace('name: CI', 'name: Tools') })
    const r = connect({ catalog: SHOWCASE, path: two })
    assert.ok(r.lines.includes(CD_WRITTEN) && !r.lines.some((l) => /more than one workflow/.test(l)), `${filter}\n${r.lines.join('\n')}`)
  }

  const some = [
    "    tags: [ 'v*' ]\n",
    "    tags: [ 'v*', '!v*-rc*' ]\n",
    "    tags: [ '!v*-rc*', \"v*\" ] # releases\n",
    "    tags:\n      - '!v*-rc*'\n      - v*\n",
    "    tags: [\n      '!v*-rc*',\n      'v*'\n    ]\n",
    "    tags: [ '!v[0-9]*-rc', 'v[0-9]*' ]\n",
    "    tags: [ '!a,b', 'v*' ]\n",
    "    tags:\n      [ '!*',\n        'v*' ]\n",
    "    tags:\n    - '!v*-rc*'\n    - 'v*'\n",
    "    tags-ignore: [ 'v*-rc*' ]\n",
    '    "tags-ignore": [ \'v*-rc*\' ]\n',
    "    tags: []\n",
  ]
  for (const filter of some) {
    // it counts as running on tags: no cd.yml, the job hub goes into CI or is named
    const one = repo({ '.github/workflows/ci.yml': ciWith(filter) })
    const r = connect({ catalog: SHOWCASE, path: one })
    assert.ok(!existsSync(join(one, '.github/workflows/cd.yml')) && r.lines.some((l) => /ci\.yml: no job releases/.test(l)), `${filter}\n${r.lines.join('\n')}`)
  }

  // push is a key of on: itself: an input named push of workflow_dispatch is not the event
  const dispatch = (filter) => CI.replace('  pull_request:\n', `  workflow_dispatch:\n    inputs:\n      push:\n        type: boolean\n  pull_request:\n`).replace("    tags: [ 'v*' ]\n", filter)
  const released = repo({ '.github/workflows/ci.yml': dispatch("    tags: [ 'v*' ]\n") })
  assert.ok(!connect({ catalog: SHOWCASE, path: released }).lines.includes(CD_WRITTEN))
  const unreleased = repo({ '.github/workflows/ci.yml': dispatch("    tags: [ '!*' ]\n") })
  assert.ok(connect({ catalog: SHOWCASE, path: unreleased }).lines.includes(CD_WRITTEN))

  // a quoted key, the flow form of the event and CRLF line ends
  const quoted = repo({ '.github/workflows/ci.yml': ciWith("    tags: [ '!*' ]\n").replace('  push:\n', '  "push":\n') })
  assert.ok(connect({ catalog: SHOWCASE, path: quoted }).lines.includes(CD_WRITTEN))
  const flow = repo({ '.github/workflows/ci.yml': CI.replace("  push:\n    branches: [ main ]\n    tags: [ 'v*' ]\n", "  push: { branches: [ main ], tags: [ 'v*' ] }\n") })
  assert.ok(!connect({ catalog: SHOWCASE, path: flow }).lines.includes(CD_WRITTEN))
  const event = (text) => repo({ '.github/workflows/ci.yml': CI.replace("  push:\n    branches: [ main ]\n    tags: [ 'v*' ]\n", text) })
  for (const text of ["  push: {\n    tags: [ 'v*' ]\n  }\n", "  push: { tags: [ '!*', 'v*' ] }\n", "  push: { tags-ignore: [ 'v*-rc*' ] }\n", "  push: { tags: v* }\n", "  push:\n    { tags: [ 'v*' ] }\n", "  push:\n\n    {\n      tags: [ 'v*' ] }\n"]) {
    assert.ok(!connect({ catalog: SHOWCASE, path: event(text) }).lines.includes(CD_WRITTEN), text)
  }
  for (const text of ["  push: { tags: [ '!*' ] }\n", "  push: {\n    branches: [ main ],\n    tags: [ '!*', \"!v}*\" ]\n  }\n", "  push: { branches: [ main ] }\n", "  push: {}\n", "  push:\n    { tags: [ '!*' ] }\n"]) {
    assert.ok(connect({ catalog: SHOWCASE, path: event(text) }).lines.includes(CD_WRITTEN), text)
  }
  const crlf = repo({ '.github/workflows/ci.yml': ciWith("    tags:\n      - '!*'\n").replaceAll('\n', '\r\n') })
  assert.ok(connect({ catalog: SHOWCASE, path: crlf }).lines.includes(CD_WRITTEN))

  // tags: under another event than push does not count
  const other = repo({ '.github/workflows/ci.yml': CI.replace("    tags: [ 'v*' ]\n", '').replace('  pull_request:\n', "  pull_request:\n    branches: [ main ]\n  release:\n    tags: [ 'v*' ]\n") })
  assert.ok(connect({ catalog: SHOWCASE, path: other }).lines.includes(CD_WRITTEN))
  const after = repo({ '.github/workflows/ci.yml': CI.replace("    tags: [ 'v*' ]\n", "  workflow_call:\n    tags: [ 'v*' ]\n") })
  assert.ok(connect({ catalog: SHOWCASE, path: after }).lines.includes(CD_WRITTEN))

  // inline on: { ... } flow mappings and whitespace before the colon in block keys
  const inlineOn = (onText) => {
    const src = CI.replace("on:\n  pull_request:\n  push:\n    branches: [ main ]\n    tags: [ 'v*' ]\n", `${onText}\n`)
    assert.notEqual(src, CI, onText)
    return repo({ '.github/workflows/ci.yml': src })
  }
  for (const onText of [
    'on: { push: { tags: ["v*"] } }',
    'on: { push: { tags-ignore: ["v*-rc*"] } }',
    'on: { pull_request: {}, push: { tags: ["v*"] } }',
    'on: {\n  push: { tags: ["v*"] }\n}',
    'on:\n  { push: { tags: ["v*"] } }',
    'on: { "push": { tags: ["v*"] } }',
    'on: { push: { tags: ["v*"]',
  ]) {
    const dir = inlineOn(onText)
    const r = connect({ catalog: SHOWCASE, path: dir })
    assert.ok(!existsSync(join(dir, '.github/workflows/cd.yml')) && !r.lines.includes(CD_WRITTEN), `${onText}\n${r.lines.join('\n')}`)
  }
  // an existing release.yml with inline on: { push: { tags: ["v*"] } } gets hub added instead of a second cd.yml
  const inlineRel = repo({ '.github/workflows/release.yml': RELEASE.replace("on:\n  workflow_dispatch:\n  push:\n    tags: [ 'v*' ]\n", 'on: { push: { tags: ["v*"] } }\n') })
  connect({ catalog: SHOWCASE, path: inlineRel })
  assert.ok(!existsSync(join(inlineRel, '.github/workflows/cd.yml')) && wf(inlineRel, 'release.yml').includes('\n  hub:\n'))
  for (const onText of [
    'on: { push: { tags: ["!*"] } }',
    'on: {\n  push: { tags: ["!*"] }\n}',
    'on: {\n  push: { branches: ["main"] }\n}',
    'on:\n  {\n    push: { tags: ["!*"] }\n  }',
    'on: { push: { branches: ["main"] } }',
    'on: { pull_request: {} }',
    'on: { workflow_dispatch: { inputs: { push: { description: "x" } } }, push: { tags: ["!*"] } }',
  ]) {
    const dir = inlineOn(onText)
    assert.ok(connect({ catalog: SHOWCASE, path: dir }).lines.includes(CD_WRITTEN), onText)
  }
  for (const text of [
    "  push :\n    tags : [ 'v*' ]\n",
    "  push:\n    tags : [ 'v*' ]\n",
    "  push:\n    tags-ignore : [ 'v*-rc*' ]\n",
  ]) {
    assert.ok(!connect({ catalog: SHOWCASE, path: event(text) }).lines.includes(CD_WRITTEN), text)
  }
  assert.ok(connect({ catalog: SHOWCASE, path: event("  push :\n    tags : [ '!*' ]\n") }).lines.includes(CD_WRITTEN))
})

test('the regions set up the latest stable Go for the helper, not the Go of the module; a region of an earlier release is rewritten', () => {
  for (const f of ['check.vanity.yml', 'link.vanity.yml', 'publish.vanity.yml']) {
    const t = TEMPLATES[f]
    assert.equal(t.match(/actions\/setup-go@/g)?.length, 1, f)
    assert.match(t, /\n {10}go-version: stable\n {10}cache: false\n/, f)
    assert.doesNotMatch(t, /go-version-file/, f)
  }
  // a project connected by v0.4.0 or earlier: its regions set up the Go of go.mod
  const dir = repo()
  connect({ catalog: SHOWCASE, path: dir })
  const stable = { hub: wf(dir, 'cd.hub.yml'), ci: wf(dir, 'ci.hub.yml') }
  writeFileSync(join(dir, '.github/workflows/cd.hub.yml'), stable.hub.replaceAll('go-version: stable', 'go-version-file: go.mod'))
  writeFileSync(join(dir, '.github/workflows/ci.hub.yml'), stable.ci.replaceAll('go-version: stable', 'go-version-file: go.mod'))
  const r = connect({ catalog: SHOWCASE, path: dir })
  assert.equal(r.lines.filter((l) => /hub:(link|publish|check):vanity v1 differs .*; it is replaced/.test(l)).length, 3, r.lines.join('\n'))
  assert.equal(wf(dir, 'cd.hub.yml'), stable.hub)
  assert.equal(wf(dir, 'ci.hub.yml'), stable.ci)
})

test('the regions: an edited one is replaced with its diff, a newer one stays, an unclosed pair or a region met twice refuses', () => {
  const dir = repo()
  connect({ catalog: SHOWCASE, path: dir })
  const hub = wf(dir, 'cd.hub.yml')
  writeFileSync(join(dir, '.github/workflows/cd.hub.yml'), hub.replace('          catalog-repository: example/vanity\n          link-file', '          catalog-repository: example/other\n          link-file'))
  const edited = connect({ catalog: SHOWCASE, path: dir })
  assert.ok(edited.lines.some((l) => /hub:link:vanity v1 differs from this skill's text \(edited by hand, or another pin of the action\); it is replaced:\n- {11}catalog-repository: example\/other\n\+ {11}catalog-repository: example\/vanity/.test(l)), edited.lines.join('\n'))
  assert.equal(wf(dir, 'cd.hub.yml'), hub)

  const newer = hub.replace('# hub:publish:vanity v1', '# hub:publish:vanity v2')
  writeFileSync(join(dir, '.github/workflows/cd.hub.yml'), newer)
  assert.ok(connect({ catalog: SHOWCASE, path: dir }).lines.some((l) => /hub:publish:vanity v2 is newer/.test(l)))
  assert.equal(wf(dir, 'cd.hub.yml'), newer)

  for (const broken of [hub.replace('      # hub:links end\n', ''), hub.replace('  # /hub:publish:vanity\n', ''), hub.replace('  # hub:publish end\n', `${WRITTEN['publish.vanity.yml']}  # hub:publish end\n`)]) {
    writeFileSync(join(dir, '.github/workflows/cd.hub.yml'), broken)
    // the other files are not written either: AGENTS.md, the release workflow, CI
    const agents = readFileSync(join(dir, 'AGENTS.md'), 'utf8')
    writeFileSync(join(dir, 'AGENTS.md'), '# Fresh\n')
    rmSync(join(dir, '.github/workflows/ci.hub.yml'))
    assert.throws(() => connect({ catalog: SHOWCASE, path: dir }), /^Error: refused, nothing is written:\n- .*cd\.hub\.yml/)
    assert.equal(wf(dir, 'cd.hub.yml'), broken)
    assert.equal(readFileSync(join(dir, 'AGENTS.md'), 'utf8'), '# Fresh\n')
    assert.ok(!existsSync(join(dir, '.github/workflows/ci.hub.yml')))
    writeFileSync(join(dir, 'AGENTS.md'), agents)
    writeFileSync(join(dir, '.github/workflows/ci.hub.yml'), WRITTEN['ci.hub.yml'].replace('      # hub:check end\n', `${WRITTEN['check.vanity.yml']}      # hub:check end\n`))
  }
})

test('the action\'s own repository: its regions call the action by path, uses: ./; elsewhere the pin stays', () => {
  const CONFIG = (url) => `[core]\n\tbare = false\n[remote "origin"]\n\turl = ${url}\n\tfetch = +refs/heads/*:refs/remotes/origin/*\n`
  const own = repo({ 'action.yml': 'name: x\n', 'go.mod': 'module x\n', '.git/config': CONFIG('git@github.com:octomation/vanity-action.git') })
  const first = connect({ catalog: SHOWCASE, path: own })
  assert.ok(first.lines.some((l) => /octomation\/vanity-action itself/.test(l)), first.lines.join('\n'))
  assert.ok(!first.lines.some((l) => /go\.mod: none/.test(l)))
  const files = ['cd.hub.yml', 'ci.hub.yml'].map((f) => wf(own, f))
  for (const t of files) assert.ok(!/octomation\/vanity-action@/.test(t), t)
  assert.equal(files.join('').match(/uses: \.\/$/gm).length, 3)
  assert.ok(files[0].includes(`  # hub:publish begin\n${fill(TEMPLATES['publish.vanity.yml'], SHOWCASE).replace(/octomation\/vanity-action@\S+/, './')}  # hub:publish end\n`))
  assert.equal(connect({ catalog: SHOWCASE, path: own }).changed, false)
  assert.ok(connect({ catalog: SHOWCASE, path: own }).lines.includes('workflows: up to date'))

  // a worktree: .git is a file, the configuration is in the common directory
  const main = repo({ '.git/config': CONFIG('https://github.com/Octomation/vanity-action'), '.git/worktrees/w/commondir': '../..\n' })
  const tree = repo({ 'action.yml': 'name: x\n', '.git': `gitdir: ${join(main, '.git/worktrees/w')}\n` })
  connect({ catalog: SHOWCASE, path: tree })
  assert.ok(wf(tree, 'cd.hub.yml').includes('uses: ./\n'))

  // git reads the value: a quoted URL is the same URL
  const quoted = repo({ 'action.yml': 'name: x\n', '.git/config': CONFIG('"https://github.com/octomation/vanity-action.git"') })
  connect({ catalog: SHOWCASE, path: quoted })
  assert.ok(wf(quoted, 'cd.hub.yml').includes('uses: ./\n'))

  // another repository, another host, or no action.yml: the pin
  for (const files of [
    { 'action.yml': 'name: x\n', '.git/config': CONFIG('https://github.com/octomation/maintainer.git') },
    { 'action.yml': 'name: x\n', '.git/config': CONFIG('https://notgithub.com/octomation/vanity-action.git') },
    { 'action.yml': 'name: x\n', '.git/config': CONFIG('https://github.com.example/octomation/vanity-action.git') },
    { '.git/config': CONFIG('https://github.com/octomation/vanity-action.git') },
  ]) {
    const dir = repo(files)
    const r = connect({ catalog: SHOWCASE, path: dir })
    assert.ok(r.lines.some((l) => /go\.mod: none/.test(l)))
    assert.ok(wf(dir, 'cd.hub.yml').includes('uses: octomation/vanity-action@'))
    assert.ok(!/uses: \.\/$/m.test(wf(dir, 'cd.hub.yml')))
  }
})

// remote makes a repository of the action with the tag v0.5.0, lightweight
// or annotated; returns its path and the commit of the tag
function remote(annotated) {
  const dir = mkdtempSync(join(tmpdir(), 'vanity-remote-'))
  const git = (...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgSign=false', '-c', 'tag.gpgSign=false', ...a], { encoding: 'utf8', env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' } }).trim()
  git('init', '-q', '-b', 'main')
  git('commit', '-q', '--allow-empty', '-m', 'release')
  const commit = git('rev-parse', 'HEAD')
  if (annotated) git('tag', '-a', 'v0.5.0', '-m', 'v0.5.0')
  else git('tag', 'v0.5.0')
  const object = git('rev-parse', 'refs/tags/v0.5.0')
  assert.equal(object === commit, !annotated)
  return { dir, commit, object }
}

test('connect pins the action by the commit of its tag, an annotated tag dereferenced; offline the tag, then the SHA on a rerun', (t) => {
  t.after(() => { process.env.VANITY_ACTION_REMOTE = OFFLINE })
  const tagOnly = TEMPLATES['publish.vanity.yml']
  assert.ok(tagOnly.includes('uses: octomation/vanity-action@v0.5.0\n') && !/pin: sha/.test(Object.values(TEMPLATES).join('')))
  const outputs = []
  for (const annotated of [false, true]) {
    const r = remote(annotated)
    process.env.VANITY_ACTION_REMOTE = r.dir
    const dir = repo()
    const first = connect({ catalog: SHOWCASE, path: dir })
    const all = [wf(dir, 'cd.hub.yml'), wf(dir, 'ci.hub.yml')].join('')
    assert.equal(all.match(new RegExp(`uses: octomation/vanity-action@${r.commit} # v0\\.5\\.0$`, 'gm'))?.length, 3, all)
    assert.ok(!all.includes('vanity-action@v0.5.0'))
    if (annotated) assert.ok(!all.includes(r.object))
    const agents = readFileSync(join(dir, 'AGENTS.md'), 'utf8')
    assert.ok(agents.includes(`\`gh api repos/<owner>/<repo> | npx --yes github:octomation/vanity-action#${r.commit} check --repository-file - --tag vX.Y.Z --packages all # v0.5.0\``), agents)
    assert.ok(first.lines.includes(`  gh api repos/<owner>/<repo> | npx --yes github:octomation/vanity-action#${r.commit} check --repository-file - --tag vX.Y.Z --packages all --path ${dir} # v0.5.0`), first.lines.join('\n'))
    assert.ok(!first.lines.some((l) => /could not be resolved/.test(l)))
    // a second pass changes nothing; offline it keeps the SHA of this version
    assert.ok(connect({ catalog: SHOWCASE, path: dir }).lines.includes('workflows: up to date'))
    process.env.VANITY_ACTION_REMOTE = OFFLINE
    const offline = connect({ catalog: SHOWCASE, path: dir })
    assert.equal(offline.changed, false)
    assert.ok(offline.lines.includes('workflows: up to date'), offline.lines.join('\n'))
    assert.ok(offline.lines.some((l) => l.includes(`the SHA already pinned for it, ${r.commit}, is kept`)))
    outputs.push({ commit: r.commit, hub: wf(dir, 'cd.hub.yml'), ci: wf(dir, 'ci.hub.yml'), agents })

    // offline first: the tag and a note; connected again, the SHA
    const later = repo()
    const tagged = connect({ catalog: SHOWCASE, path: later })
    assert.ok(tagged.lines.some((l) => /pinned by the tag for now, marked # pin: sha after release; connect again with the network/.test(l)))
    assert.ok(wf(later, 'cd.hub.yml').includes('uses: octomation/vanity-action@v0.5.0 # pin: sha after release\n'))
    assert.ok(!/vanity-action@v0\.5\.0\n/.test(wf(later, 'cd.hub.yml') + wf(later, 'ci.hub.yml')), 'never a bare tag')
    assert.ok(readFileSync(join(later, 'AGENTS.md'), 'utf8').includes('github:octomation/vanity-action#v0.5.0 check'))
    process.env.VANITY_ACTION_REMOTE = r.dir
    const pinned = connect({ catalog: SHOWCASE, path: later })
    assert.ok(pinned.lines.some((l) => /hub:publish:vanity v1 differs from this skill's text/.test(l)), pinned.lines.join('\n'))
    for (const f of ['cd.hub.yml', 'ci.hub.yml']) assert.equal(wf(later, f), wf(dir, f))
    assert.equal(readFileSync(join(later, 'AGENTS.md'), 'utf8'), agents)
    assert.equal(connect({ catalog: SHOWCASE, path: later }).changed, false)

    // the action's own repository stays ./, whatever the remote says; its
    // block keeps the SHA offline, though no workflow holds it
    const own = repo({ 'action.yml': 'name: x\n', '.git/config': '[remote "origin"]\n\turl = https://github.com/octomation/vanity-action.git\n' })
    connect({ catalog: SHOWCASE, path: own })
    assert.ok(!/vanity-action@/.test(wf(own, 'cd.hub.yml') + wf(own, 'ci.hub.yml')))
    assert.ok(readFileSync(join(own, 'AGENTS.md'), 'utf8').includes(`vanity-action#${r.commit} check`))
    // without workflows (--no-workflow), the block alone keeps it too
    const bare = repo()
    connect({ catalog: SHOWCASE, path: bare, workflow: false })
    assert.ok(readFileSync(join(bare, 'AGENTS.md'), 'utf8').includes(`vanity-action#${r.commit} check`))
    process.env.VANITY_ACTION_REMOTE = OFFLINE
    for (const [dir, opts] of [[own, {}], [bare, { workflow: false }]]) {
      const again = connect({ catalog: SHOWCASE, path: dir, ...opts })
      assert.equal(again.changed, false, again.lines.join('\n'))
      assert.ok(again.lines.some((l) => l.includes(`${r.commit}, is kept`)))
      assert.ok(readFileSync(join(dir, 'AGENTS.md'), 'utf8').includes(`vanity-action#${r.commit} check`))
    }
    assert.ok(connect({ catalog: SHOWCASE, path: own }).lines.includes('workflows: up to date'))
  }
  // the same bytes for the same SHA: only the pin differs between the two remotes
  const [a, b] = outputs
  for (const k of ['hub', 'ci', 'agents']) assert.equal(a[k].replaceAll(a.commit, b.commit), b[k])
})

test('the regions of the channels stand in alphabetical order, whichever skill comes first', () => {
  const other = (kind, channel, indent) => `${indent}# hub:${kind}:${channel} v1\n${indent}- name: ${channel}\n${indent}# /hub:${kind}:${channel}\n`
  const lines = (t) => t.replace(/\n$/, '').split('\n')
  const put = (t, channel) => {
    if (channel === 'vanity') return region(lines(t), { file: 'x', pair: 'links', kind: 'link', channel, text: TEMPLATES['link.vanity.yml'] }, []).join('\n') + '\n'
    return region(lines(t), { file: 'x', pair: 'links', kind: 'link', channel, text: other('link', channel, '      ') }, []).join('\n') + '\n'
  }
  const results = new Set(permutations(['brew', 'install', 'skills', 'vanity']).map((order) => order.reduce(put, TEMPLATES['cd.hub.yml'])))
  assert.equal(results.size, 1)
  const [out] = results
  assert.deepEqual(out.split('\n').filter((l) => /# hub:link:/.test(l)).map((l) => l.trim().split(/[: ]/)[3]), ['brew', 'install', 'skills', 'vanity'])
})

test('the skill has the layout and frontmatter of the skills channel', () => {
  const md = readFileSync(join(SKILL, 'SKILL.md'), 'utf8')
  const front = /^---\n([\s\S]*?)\n---\n/.exec(md)[1]
  const get = (k) => new RegExp(`^\\s*${k}: (.*)$`, 'm').exec(front)?.[1]
  assert.equal(get('name'), 'vanity-action')
  assert.ok(get('description').length <= 1024)
  const version = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version
  assert.equal(get('version'), `"${version}"`)
  assert.equal(get('tool'), '"vanity-action"')
  const [maj, min] = version.split('.')
  assert.equal(get('tool-version-range'), `">=${version} <${maj}.${Number(min) + 1}.0"`)
  const summary = JSON.parse(get('summary'))
  assert.ok([...summary].length <= 160 && !/ {2}|[\u0000-\u001f]/.test(summary))
  assert.equal(get('platforms'), '"macos linux windows"')
  // links stay inside the folder; no dotfiles
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]))
  for (const f of walk(SKILL)) {
    assert.ok(!f.slice(SKILL.length).split('/').some((s) => s.startsWith('.')), f)
    if (!f.endsWith('.md')) continue
    for (const [, href] of readFileSync(f, 'utf8').matchAll(/\]\(([^)#\s]+)/g)) {
      if (/^https?:/.test(href)) continue
      assert.ok(existsSync(join(f, '..', href)) && join(f, '..', href).startsWith(SKILL), `${f}: ${href}`)
    }
  }
})

test('the check that connect prints carries the flags of the connection', () => {
  assert.equal(checkArgs('.'), 'check --repository-file - --tag vX.Y.Z --packages all')
  assert.equal(checkArgs(process.cwd()), 'check --repository-file - --tag vX.Y.Z --packages all')
  assert.equal(checkArgs('../mod'), 'check --repository-file - --tag vX.Y.Z --packages all --path ../mod')
  assert.equal(checkArgs("../my mod's"), "check --repository-file - --tag vX.Y.Z --packages all --path '../my mod'\\''s'")
  // the block of AGENTS.md runs at the root: the packages, no path
  assert.ok(OURS[1].lines.some((l) => l.includes('check --repository-file - --tag vX.Y.Z --packages all`')))
})

test('the minimal cd.yml releases the tag before the job hub', () => {
  const cd = TEMPLATES['cd.yml']
  // --notes-from-tag reads the local annotated tag: a full checkout, no --repo
  assert.match(cd, /gh release create "\$TAG" --verify-tag --notes-from-tag\n/)
  assert.ok(!cd.includes('--repo'))
  assert.match(cd, /fetch-depth: 0\n          persist-credentials: false/)
  assert.match(cd, /actions\/checkout@[0-9a-f]{40} # v\d+\.\d+\.\d+/)
  assert.match(cd, /  hub:\n    needs: \[ release \]\n/)
  assert.match(cd, /permissions:\n      contents: write/)
})

test('connect names the showcase: its repository in the regions and the block, the App token for it; none is built in', () => {
  assert.throws(() => connect({ path: repo() }), /--catalog-repository is required/)
  assert.throws(() => connect({ catalog: 'vanity', path: repo() }), /--catalog-repository is required/)
  for (const t of [...Object.values(TEMPLATES), ...OURS.map((b) => b.lines.join('\n'))]) assert.ok(!/octolab\/|go\.octolab\.org|owner: octolab/.test(t), t)
  const dir = repo()
  const r = connect({ catalog: 'acme/go-showcase', path: dir })
  const hub = wf(dir, 'cd.hub.yml')
  assert.match(hub, /owner: acme\n {10}repositories: go-showcase\n/)
  assert.equal(hub.match(/catalog-repository: acme\/go-showcase$/gm).length, 2)
  assert.match(wf(dir, 'ci.hub.yml'), /event-file: \$\{\{ github\.event_path \}\}$/m)
  assert.doesNotMatch(wf(dir, 'ci.hub.yml'), /catalog-repository:/)
  assert.ok(readFileSync(join(dir, 'AGENTS.md'), 'utf8').includes('to the vanity showcase `acme/go-showcase`'))
  assert.ok(r.lines.some((l) => l.includes('the GitHub App that writes to acme/go-showcase')))
  assert.ok(r.lines.some((l) => l.includes('by an owner of the acme organization')))
  assert.ok(!/<catalog-/.test(hub + readFileSync(join(dir, 'AGENTS.md'), 'utf8')))
})

// the step of the contract that merges the links, letter for letter
const MERGE = `      - name: Merge the links
        id: merge
        run: |
          shopt -s nullglob
          files=(.hub-links/*.json)
          links='[]'
          if ((\${#files[@]})); then links="$(jq -c -s '.' "\${files[@]}")"; fi
          echo "links=\${links}" >> "\${GITHUB_OUTPUT}"
`
// the step of the previous frame: an object by the name of the file
const MERGE_OBJECT = `      - id: merge
        name: Merge the links
        run: |
          mkdir -p .hub-links
          links=$(jq -cn 'reduce inputs as $l ({}; . + {(input_filename | split("/")[-1] | rtrimstr(".json")): $l})' .hub-links/*.json 2>/dev/null || echo '{}')
          echo "links=$links" >> "$GITHUB_OUTPUT"
`

test('the links merge into one array: the frame has the step of the contract, the previous step is brought to it, another refuses', () => {
  assert.ok(TEMPLATES['cd.hub.yml'].includes(MERGE), TEMPLATES['cd.hub.yml'])
  assert.ok(TEMPLATES['cd.hub.yml'].startsWith('# hub:cd.hub v1 '))
  assert.ok(TEMPLATES['link.vanity.yml'].startsWith('      # hub:link:vanity v1\n') && TEMPLATES['publish.vanity.yml'].startsWith('  # hub:publish:vanity v1\n'))
  assert.match(TEMPLATES['link.vanity.yml'], /link-file: \.hub-links\/vanity\.json\n/)
  assert.match(TEMPLATES['publish.vanity.yml'], /links: \$\{\{ needs\.links\.outputs\.links \}\}\n/)
  // a cd.hub.yml of the previous frame, connected before
  const dir = repo()
  connect({ catalog: SHOWCASE, path: dir })
  const now = wf(dir, 'cd.hub.yml')
  writeFileSync(join(dir, '.github/workflows/cd.hub.yml'), now.replace(MERGE, MERGE_OBJECT))
  const r = connect({ catalog: SHOWCASE, path: dir })
  assert.ok(r.lines.some((l) => /cd\.hub\.yml: the step Merge the links of the previous frame \(an object by channel\) is replaced: publish takes the links as one array:\n/.test(l)), r.lines.join('\n'))
  assert.equal(wf(dir, 'cd.hub.yml'), now)
  assert.ok(connect({ catalog: SHOWCASE, path: dir }).lines.includes('workflows: up to date'))
  // a step of another form, or none: refused, the line named, nothing written
  const lines = (t) => t.split('\n')
  const frame = TEMPLATES['cd.hub.yml']
  const other = now.replace(MERGE, MERGE.replace("links='[]'", "links='{}'"))
  assert.throws(() => mergeStep(lines(other), { file: 'cd.hub.yml', frame }, []), /^Error: cd\.hub\.yml:\d+: the step Merge the links is neither the frame's \(one array of \.hub-links\/\*\.json\) nor the previous one/)
  assert.throws(() => mergeStep(lines(now.replace(MERGE, '')), { file: 'cd.hub.yml', frame }, []), /no step Merge the links \(id: merge\)/)
  assert.throws(() => mergeStep(lines(now.replace(MERGE, MERGE + MERGE)), { file: 'cd.hub.yml', frame }, []), /a second step merges the links/)
  writeFileSync(join(dir, '.github/workflows/cd.hub.yml'), other)
  rmSync(join(dir, 'AGENTS.md'))
  assert.throws(() => connect({ catalog: SHOWCASE, path: dir }), /refused, nothing is written:\n- .*cd\.hub\.yml:\d+: the step Merge the links/)
  assert.ok(!existsSync(join(dir, 'AGENTS.md')))
})

test('the previous merge step at another indent is brought to the frame at its own indent', () => {
  const frame = TEMPLATES['cd.hub.yml']
  const shallow = MERGE_OBJECT.split('\n').map((l) => l.replace(/^ {2}/, ''))
  const lines = ['jobs:', '  links:', '    steps:', ...shallow.filter(Boolean), '    - run: echo']
  const out = mergeStep(lines, { file: 'cd.hub.yml', frame }, [])
  assert.deepEqual(out, ['jobs:', '  links:', '    steps:', ...MERGE.split('\n').filter(Boolean).map((l) => l.slice(2)), '    - run: echo'])
})
