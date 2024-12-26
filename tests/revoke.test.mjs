// The revocation script of the skill, on a local catalog: a bare
// repository as origin and a fake gh that knows the ids of repositories and
// refuses any access to the variables: revoke never touches PUB_VANITY.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { isCatalog, removal, revoke, UNMERGE } from '../skills/vanity-action/scripts/revoke.mjs'
import { gitEnv } from './fake.mjs'

// no network: the vet of the action is pinned by the tag, never resolved at GitHub
process.env.VANITY_ACTION_REMOTE = join(tmpdir(), 'vanity-action-no-remote')

const git = (cwd, ...args) => execFileSync('git', args, { cwd, env: gitEnv, encoding: 'utf8' }).trim()
const json = (v) => JSON.stringify(v, null, 2) + '\n'
// the showcase the owner names; the script knows none of its own
const SHOWCASE = 'example/vanity'
// the local bare repositories that stand for it on github.com
const ORIGINS = new Set()

function catalog() {
  const root = mkdtempSync(join(tmpdir(), 'vanity-revoke-'))
  // the plan of an unfinished run lives outside the checkout: here, per test
  process.env.VANITY_REVOKE_STATE = join(root, 'state')
  const origin = join(root, 'origin.git')
  const hub = join(root, 'hub')
  ORIGINS.add(origin)
  git(root, 'init', '--quiet', '--bare', '-b', 'main', origin)
  git(root, 'clone', '--quiet', origin, hub)
  git(hub, 'checkout', '--quiet', '-b', 'main')
  const files = {
    'modules/go.octolab.org/x.json': json({ name: 'x', module: 'go.octolab.org/x', repository: 'https://github.com/octolab/x' }),
    'modules/go.octolab.org/y.json': json({ name: 'y', module: 'go.octolab.org/y', repository: 'https://github.com/octolab/y' }),
    'catalog/x/index.json': json({ schema: 1, repository_id: 7, module: 'go.octolab.org/x' }),
    'catalog/x/thumb.png': 'png',
    'history/x/v1.0.0.json': json({ tag: 'v1.0.0' }),
    'catalog/y/index.json': json({ schema: 1, repository_id: 8, module: 'go.octolab.org/y' }),
  }
  for (const [p, t] of Object.entries(files)) {
    mkdirSync(join(hub, p, '..'), { recursive: true })
    writeFileSync(join(hub, p), t)
  }
  git(hub, 'add', '-A')
  git(hub, 'commit', '--quiet', '-m', 'seed')
  git(hub, 'push', '--quiet', 'origin', 'main')
  return { root, origin, hub }
}

// fakeGh answers a clone of origin and the id of a repository it knows
// (owner/name to id); anything else, the variables among them, throws.
function fakeGh(ids = {}, origin) {
  const calls = []
  const gh = (...args) => {
    calls.push(args)
    if (args[0] === 'repo' && args[1] === 'clone' && origin) {
      git(tmpdir(), 'clone', '--quiet', origin, args[3])
      return ''
    }
    const m = /^repos\/(.+)$/.exec(args[1] ?? '')
    if (args[0] === 'api' && m && args[2] === '--jq' && args[3] === '.id') {
      if (!Object.hasOwn(ids, m[1])) throw new Error('HTTP 404')
      return String(ids[m[1]])
    }
    throw new Error(`unexpected gh ${args.join(' ')}`)
  }
  return { gh, calls }
}

// the line revoke prints about the gate of a publisher, with the command it
// does not run
const note = (repository, id, names) =>
  `PUB_VANITY of example is not changed: it admits publishers, not modules, and ${repository} (repository ${id}) stays admitted; ` +
  `the mark revoked/<name>.json keeps ${names} out all the same: publish refuses a revoked name, and the check of the showcase refuses a card next to a mark. ` +
  `If it should publish no module to example/vanity any more, the owner of example removes its key; this also stops every other module of ${repository === 'the repository' ? 'that repository' : repository}, not only ${names}: ` +
  `v="$(gh variable get PUB_VANITY --org example)" && v="$(printf '%s' "$v" | jq -ce --arg id ${id} '${UNMERGE}')" && gh api -X PATCH orgs/example/actions/variables/PUB_VANITY -f value="$v" && gh variable get PUB_VANITY --org example | jq -e --arg id ${id} '.[$id] == null'`

const deps = (gh, check = () => '') => ({ gh, check, git: (cwd, ...a) => git(cwd, ...a), now: () => new Date('2026-12-06T12:00:00.5Z'), isCatalog: (u) => ORIGINS.has(u) })

test('revoke: one commit that deletes the card and history and marks the entry, the gate untouched; a rerun does nothing', () => {
  const { hub, origin } = catalog()
  const { gh, calls } = fakeGh()
  const checked = []
  const out = revoke({ catalog: SHOWCASE, names: ['x'], reason: 'Abandoned upstream', hub }, deps(gh, (dir) => checked.push(dir)))
  assert.deepEqual(calls, [])
  assert.deepEqual(checked, [hub])
  // the publisher stays admitted: the command that removes its key is printed, not run
  assert.equal(out.at(-1), note('octolab/x', 7, 'x'))
  assert.ok(!existsSync(join(hub, 'catalog/x')) && !existsSync(join(hub, 'history/x')))
  assert.ok(existsSync(join(hub, 'modules/go.octolab.org/x.json')) && existsSync(join(hub, 'catalog/y/index.json')))
  assert.deepEqual(JSON.parse(readFileSync(join(hub, 'revoked/x.json'), 'utf8')), { schema: 1, name: 'x', module: 'go.octolab.org/x', repository_id: 7, reason: 'Abandoned upstream', revoked_at: '2026-12-06T12:00:00Z' })
  const msg = git(origin, 'log', '-1', '--format=%B', 'main')
  assert.match(msg, /^chore\(revoke\): revoke x\n\nReason: Abandoned upstream\n\n- x \(go\.octolab\.org\/x, repository 7\)/)
  assert.equal(git(origin, 'rev-list', '--count', 'main'), '2')
  assert.ok(out.includes('example/vanity: main pushed'))

  const again = revoke({ catalog: SHOWCASE, names: ['x'], reason: 'Abandoned upstream', hub }, deps(gh))
  assert.ok(again.includes('x: revoked already') && again.includes('example/vanity: nothing to push'), again.join('\n'))
  assert.equal(git(origin, 'rev-list', '--count', 'main'), '2')
})

test('revoke: a refused check commits nothing; an interrupted run is finished by the next one', () => {
  const { hub, origin } = catalog()
  const { gh } = fakeGh()
  assert.throws(() => revoke({ catalog: SHOWCASE, names: ['y'], reason: 'Gone', hub }, deps(gh, () => { throw Object.assign(new Error('x'), { stdout: 'bad bytes' }) })), /the check of the catalog refuses; nothing is committed and the files are restored.*\nbad bytes/s)
  assert.equal(git(origin, 'rev-list', '--count', 'main'), '1')
  assert.equal(git(hub, 'status', '--porcelain'), '') // restored
  // the next run: its id comes from the card
  const out = revoke({ catalog: SHOWCASE, names: ['y'], reason: 'Gone', hub }, deps(gh))
  assert.ok(out.some((l) => l.startsWith('commit ')), out.join('\n'))
  assert.equal(JSON.parse(readFileSync(join(hub, 'revoked/y.json'), 'utf8')).repository_id, 8)
  assert.equal(git(origin, 'rev-list', '--count', 'main'), '2')

  // committed but not pushed: the rerun pushes
  const second = catalog()
  const { gh: gh2 } = fakeGh()
  const offline = { ...deps(gh2), git: (cwd, ...a) => { if (a[0] === 'push') throw new Error('network'); return git(cwd, ...a) } }
  assert.throws(() => revoke({ catalog: SHOWCASE, names: ['x'], reason: 'Gone', hub: second.hub }, offline), /network/)
  assert.equal(git(second.origin, 'rev-list', '--count', 'main'), '1')
  const pushed = revoke({ catalog: SHOWCASE, names: ['x'], reason: 'Gone', hub: second.hub }, deps(gh2))
  assert.ok(pushed.includes('x: revoked already') && pushed.includes('example/vanity: main pushed'), pushed.join('\n'))
  assert.equal(git(second.origin, 'rev-list', '--count', 'main'), '2')
})

test('revoke: a dry run prints the plan with the commit message; --no-push commits locally and a later run pushes', () => {
  const { hub, origin } = catalog()
  const { gh } = fakeGh()
  const plan = revoke({ catalog: SHOWCASE, names: ['x'], reason: 'Gone', hub, dryRun: true }, deps(gh))
  assert.equal(plan.at(-1), note('octolab/x', 7, 'x'))
  assert.ok(plan.includes('  delete catalog/x/index.json') && plan.includes('  delete history/x/v1.0.0.json') && plan.includes('  write revoked/x.json'), plan.join('\n'))
  assert.ok(plan.some((l) => /^commit message:\n  chore\(revoke\): revoke x\n  \n  Reason: Gone\n/.test(l)), plan.join('\n'))
  assert.equal(git(hub, 'status', '--porcelain'), '')

  const out = revoke({ catalog: SHOWCASE, names: ['x'], reason: 'Gone', hub, noPush: true }, deps(gh))
  assert.equal(out.at(-1), note('octolab/x', 7, 'x'))
  assert.equal(git(origin, 'rev-list', '--count', 'main'), '1')
  assert.equal(git(hub, 'rev-list', '--count', 'origin/main..HEAD'), '1')
  assert.ok(out.some((l) => /^example\/vanity: not pushed \(--no-push\)/.test(l)), out.join('\n'))
  const pushed = revoke({ catalog: SHOWCASE, names: ['x'], reason: 'Gone', hub }, deps(gh))
  assert.ok(pushed.includes('x: revoked already') && pushed.includes('example/vanity: main pushed'), pushed.join('\n'))
  assert.equal(git(origin, 'rev-list', '--count', 'main'), '2')
})

test('revoke of foo leaves foo/bar alone; a run that stopped before its commit is finished, the id kept from the saved plan', () => {
  const { hub, origin } = catalog()
  const files = {
    'modules/go.octolab.org/x/sub.json': json({ name: 'x/sub', module: 'go.octolab.org/x/sub' }),
    'catalog/x/sub/index.json': json({ schema: 1, repository_id: 9, module: 'go.octolab.org/x/sub' }),
    'history/x/sub/v1.0.0.json': json({ tag: 'v1.0.0' }),
    'modules/go.octolab.org/p.json': json({ name: 'p', module: 'go.octolab.org/p', repository: 'https://github.com/octolab/p' }),
  }
  for (const [p, t] of Object.entries(files)) {
    mkdirSync(join(hub, p, '..'), { recursive: true })
    writeFileSync(join(hub, p), t)
  }
  git(hub, 'add', '-A')
  git(hub, 'commit', '--quiet', '-m', 'nested and private')
  git(hub, 'push', '--quiet', 'origin', 'main')
  const { gh } = fakeGh({ 'octolab/p': 11 })
  revoke({ catalog: SHOWCASE, names: ['x'], reason: 'r', hub }, deps(gh))
  assert.ok(existsSync(join(hub, 'catalog/x/sub/index.json')) && existsSync(join(hub, 'history/x/sub/v1.0.0.json')))
  assert.ok(!existsSync(join(hub, 'catalog/x/index.json')) && !existsSync(join(hub, 'history/x/v1.0.0.json')))

  // p has no card: GitHub gives the id of the repository its entry names.
  // The run stops after the files, before the commit: the next run finishes
  // it with the id of the saved plan, GitHub not asked again
  const crash = { ...deps(gh), git: (cwd, ...a) => { if (a[0] === 'commit') throw new Error('power cut'); return git(cwd, ...a) } }
  assert.throws(() => revoke({ catalog: SHOWCASE, names: ['p'], reason: 'Private', hub }, crash), /power cut/)
  assert.ok(git(hub, 'status', '--porcelain').includes('revoked/p.json'))
  const done = revoke({ catalog: SHOWCASE, names: ['p'], reason: 'Private', hub }, deps(fakeGh().gh))
  assert.equal(done.at(-1), note('octolab/p', 11, 'p'))
  assert.ok(done.includes('p: the changes of an unfinished run are committed now'), done.join('\n'))
  assert.equal(JSON.parse(git(origin, 'show', 'main:revoked/p.json')).repository_id, 11)
  assert.equal(git(hub, 'status', '--porcelain'), '')
})

test('revoke without --hub: a run on a temporary clone that stopped is finished by the next clone, the id from the saved plan', () => {
  const { hub, origin } = catalog()
  mkdirSync(join(hub, 'modules/go.octolab.org'), { recursive: true })
  writeFileSync(join(hub, 'modules/go.octolab.org/p.json'), json({ name: 'p', module: 'go.octolab.org/p', repository: 'https://github.com/octolab/p' }))
  git(hub, 'add', '-A')
  git(hub, 'commit', '--quiet', '-m', 'private p')
  git(hub, 'push', '--quiet', 'origin', 'main')
  const { gh } = fakeGh({ 'octolab/p': 11 }, origin)
  // the check refuses: the clone is gone
  assert.throws(() => revoke({ catalog: SHOWCASE, names: ['p'], reason: 'Private', check: 'false' }, { ...deps(gh, () => { throw new Error('refused') }) }), /the check of the catalog refuses/)
  assert.equal(git(origin, 'rev-list', '--count', 'main'), '2')
  // the next run clones anew: p's id comes from the saved plan, GitHub not asked
  const out = revoke({ catalog: SHOWCASE, names: ['p'], reason: 'Private' }, deps(fakeGh({}, origin).gh))
  assert.ok(out.includes('p: 0 file(s) deleted, revoked/p.json written; modules/go.octolab.org/p.json stays'), out.join('\n'))
  assert.equal(JSON.parse(git(origin, 'show', 'main:revoked/p.json')).repository_id, 11)
  assert.ok(!existsSync(join(process.env.VANITY_REVOKE_STATE, 'revoke.octolab--vanity.json')))
})

test('revoke: a saved plan of another name does not admit changes of this one', () => {
  const { hub } = catalog()
  const { gh } = fakeGh()
  // x is unfinished: its plan saved, its files deleted, no commit
  const crash = { ...deps(gh), git: (cwd, ...a) => { if (a[0] === 'commit') throw new Error('power cut'); return git(cwd, ...a) } }
  assert.throws(() => revoke({ catalog: SHOWCASE, names: ['x'], reason: 'r', hub }, crash), /power cut/)
  // a maintainer edits y's card; revoking y must not take it for a leftover
  writeFileSync(join(hub, 'catalog/y/index.json'), json({ schema: 1, repository_id: 8, module: 'go.octolab.org/y', edited: true }))
  assert.throws(() => revoke({ catalog: SHOWCASE, names: ['y'], reason: 'r', hub }, deps(gh)), /uncommitted changes \(.*catalog\/y\/index\.json/)
  // nor does x's plan admit an edited file of x instead of its deletion
  git(hub, 'checkout', '--quiet', 'HEAD', '--', 'catalog/y/index.json')
  git(hub, 'checkout', '--quiet', 'HEAD', '--', 'catalog/x/index.json')
  writeFileSync(join(hub, 'catalog/x/index.json'), json({ schema: 1, repository_id: 7, edited: true }))
  assert.throws(() => revoke({ catalog: SHOWCASE, names: ['x'], reason: 'r', hub }, deps(gh)), /uncommitted changes \(catalog\/x\/index\.json\)/)
  // a change staged in another file, its working copy back at HEAD: refused too
  git(hub, 'rm', '--quiet', '-f', 'catalog/x/index.json')
  writeFileSync(join(hub, 'catalog/y/index.json'), json({ schema: 1, repository_id: 8, module: 'go.octolab.org/y', staged: true }))
  git(hub, 'add', 'catalog/y/index.json')
  writeFileSync(join(hub, 'catalog/y/index.json'), git(hub, 'show', 'HEAD:catalog/y/index.json') + '\n')
  assert.equal(git(hub, 'diff', '--name-only', 'HEAD', '--', 'catalog/y/index.json'), '')
  assert.throws(() => revoke({ catalog: SHOWCASE, names: ['x'], reason: 'r', hub }, deps(gh)), /uncommitted changes \(catalog\/y\/index\.json\)/)
  git(hub, 'reset', '--quiet', '--', 'catalog/y/index.json')
  git(hub, 'checkout', '--quiet', 'HEAD', '--', 'catalog/x/index.json')
  // deleted again, the leftovers of x are finished
  git(hub, 'rm', '--quiet', '-f', 'catalog/x/index.json')
  const out = revoke({ catalog: SHOWCASE, names: ['x'], reason: 'r', hub }, deps(gh))
  assert.ok(out.some((l) => l.startsWith('commit ')), out.join('\n'))
})

test('revoke refuses an unknown name, a bad reason, a dirty checkout; a dry run writes nothing', () => {
  const { hub } = catalog()
  const { gh } = fakeGh()
  assert.throws(() => revoke({ catalog: SHOWCASE, names: ['z'], reason: 'r', hub }, deps(gh)), /z: no entry in example\/vanity/)
  // a module with no card whose repository GitHub does not answer: no id, nothing changed
  writeFileSync(join(hub, 'modules/go.octolab.org/p.json'), json({ name: 'p', module: 'go.octolab.org/p', repository: 'https://github.com/octolab/p' }))
  git(hub, 'add', '-A')
  git(hub, 'commit', '--quiet', '-m', 'private p')
  git(hub, 'push', '--quiet', 'origin', 'main')
  assert.throws(() => revoke({ catalog: SHOWCASE, names: ['p'], reason: 'r', hub, dryRun: true }, deps(gh)), /^Error: p: no repository id: neither a card, a mark nor GitHub for the repository of its entry has it; nothing changed$/)
  assert.throws(() => revoke({ catalog: SHOWCASE, names: ['x'], reason: '', hub }, deps(gh)), /--reason is required/)
  assert.throws(() => revoke({ catalog: SHOWCASE, names: ['X'], reason: 'r', hub }, deps(gh)), /not a name of the catalog/)
  const dry = revoke({ catalog: SHOWCASE, names: ['x'], reason: 'r', hub, dryRun: true }, deps(gh))
  assert.ok(dry.includes('dry run: nothing written, nothing pushed'))
  assert.ok(existsSync(join(hub, 'catalog/x/index.json')) && !existsSync(join(hub, 'revoked')))
  writeFileSync(join(hub, 'catalog/x/index.json'), '{}\n')
  assert.throws(() => revoke({ catalog: SHOWCASE, names: ['x'], reason: 'r', hub }, deps(gh)), /uncommitted changes/)
})

test('revoke names no showcase of its own: --catalog is required', () => {
  for (const catalog of [undefined, '', 'vanity', 'a/b/c']) {
    assert.throws(() => revoke({ catalog, names: ['x'], reason: 'r' }, {}), /--catalog is required: owner\/name of the vanity showcase/, String(catalog))
  }
})

test('isCatalog admits the catalog on github.com by https or ssh, nothing else', () => {
  for (const u of ['https://github.com/octolab/vanity', 'https://github.com:443/octolab/vanity.git', 'ssh://git@github.com:22/octolab/vanity.git', 'https://github.com/OctoLab/vanity.git', 'git@github.com:octolab/vanity.git', 'ssh://git@github.com/octolab/vanity/']) assert.ok(isCatalog(u, 'octolab/vanity'), u)
  for (const u of ['https://github.com/octolab/vanity-fork', 'https://github.com:8443/octolab/vanity', 'https://github.com:443.evil/octolab/vanity', 'https://github.com.evil/octolab/vanity', 'git@gitlab.com:octolab/vanity.git', '/tmp/octolab/vanity.git']) assert.ok(!isCatalog(u, 'octolab/vanity'), u)
})

test('revoke refuses a checkout whose origin fetches from or pushes to another repository, before any change', () => {
  const { hub } = catalog()
  const { gh, calls } = fakeGh()
  const head = git(hub, 'rev-parse', 'HEAD')
  git(hub, 'remote', 'set-url', '--push', 'origin', 'https://github.com/someone/vanity.git')
  assert.throws(() => revoke({ catalog: SHOWCASE, names: ['x'], reason: 'r', hub }, deps(gh)), /origin pushes to https:\/\/github\.com\/someone\/vanity\.git, not example\/vanity on github\.com; nothing changed/)
  const other = catalog()
  git(hub, 'remote', 'set-url', 'origin', other.origin)
  git(hub, 'remote', 'set-url', '--push', 'origin', other.origin)
  ORIGINS.delete(other.origin)
  assert.throws(() => revoke({ catalog: SHOWCASE, names: ['x'], reason: 'r', hub, dryRun: true }, deps(gh)), /origin fetches from .*, not example\/vanity/)
  assert.deepEqual(calls, [])
  assert.equal(git(hub, 'rev-parse', 'HEAD'), head)
})

test('revoke refuses commits ahead of origin that are not a revocation of these names', () => {
  const { hub } = catalog()
  const { gh } = fakeGh()
  writeFileSync(join(hub, 'catalog/y/index.json'), json({ schema: 1, repository_id: 8, module: 'go.octolab.org/y', note: 'local' }))
  git(hub, 'commit', '--quiet', '-am', 'chore(revoke): revoke y')
  assert.throws(() => revoke({ catalog: SHOWCASE, names: ['x'], reason: 'r', hub }, deps(gh)), /1 commit\(s\) ahead of origin that are not a revocation of these names/)
  // the subject of a revocation of y, but an edit of its card, not a deletion
  assert.throws(() => revoke({ catalog: SHOWCASE, names: ['y'], reason: 'r', hub }, deps(gh)), /1 commit\(s\) ahead of origin that are not a revocation of these names/)
})

test('a dry run neither fetches nor merges: the checkout stays where it was', () => {
  const { hub, origin, root } = catalog()
  const other = join(root, 'other')
  git(root, 'clone', '--quiet', origin, other)
  writeFileSync(join(other, 'catalog/y/thumb.png'), 'png')
  git(other, 'add', '-A')
  git(other, 'commit', '--quiet', '-m', 'thumb of y')
  git(other, 'push', '--quiet', 'origin', 'main')
  const { gh } = fakeGh()
  const head = git(hub, 'rev-parse', 'HEAD')
  const tracked = git(hub, 'rev-parse', 'origin/main')
  const dry = revoke({ catalog: SHOWCASE, names: ['x'], reason: 'r', hub, dryRun: true }, deps(gh))
  assert.ok(dry.some((l) => l.endsWith('read as it is, not fetched')), dry.join('\n'))
  assert.equal(git(hub, 'rev-parse', 'HEAD'), head)
  assert.equal(git(hub, 'rev-parse', 'origin/main'), tracked)
  assert.equal(git(hub, 'status', '--porcelain'), '')
  assert.ok(!existsSync(process.env.VANITY_REVOKE_STATE))
})

test('revoke takes an id from a file only when it is a repository id; nothing else reaches the printed command', () => {
  const { hub, origin } = catalog()
  // a card whose repository_id is a text: GitHub gives the id of the entry's repository
  writeFileSync(join(hub, 'catalog/x/index.json'), json({ schema: 1, repository_id: '7; rm -rf ~', module: 'go.octolab.org/x' }))
  git(hub, 'commit', '--quiet', '-am', 'a broken card')
  git(hub, 'push', '--quiet', 'origin', 'main')
  const out = revoke({ catalog: SHOWCASE, names: ['x'], reason: 'r', hub, dryRun: true }, deps(fakeGh({ 'octolab/x': 7 }).gh))
  assert.equal(out.at(-1), note('octolab/x', 7, 'x'))
  assert.ok(!out.join('\n').includes('rm -rf'))
  // and without GitHub it refuses, before anything changes
  for (const bad of ['7; rm -rf ~', 0, -1, 1.5, 2 ** 53, null]) {
    writeFileSync(join(hub, 'catalog/x/index.json'), json({ schema: 1, repository_id: bad, module: 'go.octolab.org/x' }))
    git(hub, 'commit', '--quiet', '--allow-empty', '-am', 'another broken card')
    git(hub, 'push', '--quiet', 'origin', 'main')
    assert.throws(() => revoke({ catalog: SHOWCASE, names: ['x'], reason: 'r', hub, dryRun: true }, deps(fakeGh().gh)), /x: no repository id: /, String(bad))
  }
  assert.equal(git(origin, 'show', 'main:catalog/x/thumb.png'), 'png')
  assert.throws(() => removal('example', '7; rm -rf ~'), /not a positive integer/)
})
