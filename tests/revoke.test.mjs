// The revocation script of the skill, on a local catalog: a bare
// repository as origin and a fake gh that holds PUB_VANITY.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { isCatalog, revoke } from '../skills/vanity-action/scripts/revoke.mjs'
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
    'modules/go.octolab.org/x.json': json({ name: 'x', module: 'go.octolab.org/x' }),
    'modules/go.octolab.org/y.json': json({ name: 'y', module: 'go.octolab.org/y' }),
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

function fakeGh(registry, origin) {
  const calls = []
  const gh = (...args) => {
    calls.push(args)
    if (args[0] === 'repo' && args[1] === 'clone' && origin) {
      git(tmpdir(), 'clone', '--quiet', origin, args[3])
      return ''
    }
    if (args[0] === 'api' && args[1] === 'orgs/example/actions/variables/PUB_VANITY') return JSON.stringify(registry.value)
    if (args[0] === 'api' && args[1] === '-X' && args[2] === 'PATCH') {
      registry.value = JSON.parse(args.find((a) => a.startsWith('value=')).slice(6))
      return ''
    }
    throw new Error(`unexpected gh ${args.join(' ')}`)
  }
  return { gh, calls }
}

const deps = (gh, check = () => '') => ({ gh, check, git: (cwd, ...a) => git(cwd, ...a), now: () => new Date('2026-12-06T12:00:00.5Z'), isCatalog: (u) => ORIGINS.has(u) })

test('revoke: out of PUB_VANITY, then one commit that deletes the card and history and marks the entry; a rerun does nothing', () => {
  const { hub, origin } = catalog()
  const registry = { value: { x: 7, y: 8 } }
  const { gh } = fakeGh(registry)
  const checked = []
  const out = revoke({ catalog: SHOWCASE, names: ['x'], reason: 'Abandoned upstream', hub }, deps(gh, (dir) => checked.push(dir)))
  assert.deepEqual(registry.value, { y: 8 })
  assert.deepEqual(checked, [hub])
  assert.ok(!existsSync(join(hub, 'catalog/x')) && !existsSync(join(hub, 'history/x')))
  assert.ok(existsSync(join(hub, 'modules/go.octolab.org/x.json')) && existsSync(join(hub, 'catalog/y/index.json')))
  assert.deepEqual(JSON.parse(readFileSync(join(hub, 'revoked/x.json'), 'utf8')), { schema: 1, name: 'x', module: 'go.octolab.org/x', repository_id: 7, reason: 'Abandoned upstream', revoked_at: '2026-12-06T12:00:00Z' })
  const msg = git(origin, 'log', '-1', '--format=%B', 'main')
  assert.match(msg, /^chore\(revoke\): revoke x\n\nReason: Abandoned upstream\n\n- x \(go\.octolab\.org\/x, repository 7\)/)
  assert.equal(git(origin, 'rev-list', '--count', 'main'), '2')
  assert.ok(out.includes('example/vanity: main pushed'))

  const again = revoke({ catalog: SHOWCASE, names: ['x'], reason: 'Abandoned upstream', hub }, deps(gh))
  assert.ok(again.includes('PUB_VANITY: none of the names is there') && again.includes('x: revoked already') && again.includes('example/vanity: nothing to push'), again.join('\n'))
  assert.equal(git(origin, 'rev-list', '--count', 'main'), '2')
})

test('revoke: a refused check commits nothing; an interrupted run is finished by the next one', () => {
  const { hub, origin } = catalog()
  const registry = { value: { x: 7, y: 8 } }
  const { gh } = fakeGh(registry)
  assert.throws(() => revoke({ catalog: SHOWCASE, names: ['y'], reason: 'Gone', hub }, deps(gh, () => { throw Object.assign(new Error('x'), { stdout: 'bad bytes' }) })), /the check of the catalog refuses; nothing is committed and the files are restored.*\nbad bytes/s)
  assert.equal(git(origin, 'rev-list', '--count', 'main'), '1')
  assert.deepEqual(registry.value, { x: 7 }) // the gate first
  assert.equal(git(hub, 'status', '--porcelain'), '') // restored
  // the next run: y is out of the gate already, its id comes from the card
  const out = revoke({ catalog: SHOWCASE, names: ['y'], reason: 'Gone', hub }, deps(gh))
  assert.ok(out.includes('PUB_VANITY: none of the names is there'))
  assert.equal(JSON.parse(readFileSync(join(hub, 'revoked/y.json'), 'utf8')).repository_id, 8)
  assert.equal(git(origin, 'rev-list', '--count', 'main'), '2')

  // committed but not pushed: the rerun pushes
  const second = catalog()
  const { gh: gh2 } = fakeGh({ value: { x: 7 } })
  const offline = { ...deps(gh2), git: (cwd, ...a) => { if (a[0] === 'push') throw new Error('network'); return git(cwd, ...a) } }
  assert.throws(() => revoke({ catalog: SHOWCASE, names: ['x'], reason: 'Gone', hub: second.hub }, offline), /network/)
  assert.equal(git(second.origin, 'rev-list', '--count', 'main'), '1')
  const pushed = revoke({ catalog: SHOWCASE, names: ['x'], reason: 'Gone', hub: second.hub }, deps(gh2))
  assert.ok(pushed.includes('x: revoked already') && pushed.includes('example/vanity: main pushed'), pushed.join('\n'))
  assert.equal(git(second.origin, 'rev-list', '--count', 'main'), '2')
})

test('revoke: a dry run prints the plan with the commit message; --no-push commits locally and a later run pushes', () => {
  const { hub, origin } = catalog()
  const registry = { value: { x: 7, y: 8 } }
  const { gh } = fakeGh(registry)
  const plan = revoke({ catalog: SHOWCASE, names: ['x'], reason: 'Gone', hub, dryRun: true }, deps(gh))
  assert.ok(plan.includes('PUB_VANITY: x removed (dry run)'), plan.join('\n'))
  assert.ok(plan.includes('  delete catalog/x/index.json') && plan.includes('  delete history/x/v1.0.0.json') && plan.includes('  write revoked/x.json'), plan.join('\n'))
  assert.ok(plan.some((l) => /^commit message:\n  chore\(revoke\): revoke x\n  \n  Reason: Gone\n/.test(l)), plan.join('\n'))
  assert.deepEqual(registry.value, { x: 7, y: 8 })
  assert.equal(git(hub, 'status', '--porcelain'), '')

  const out = revoke({ catalog: SHOWCASE, names: ['x'], reason: 'Gone', hub, noPush: true }, deps(gh))
  assert.deepEqual(registry.value, { y: 8 })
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
    'modules/go.octolab.org/p.json': json({ name: 'p', module: 'go.octolab.org/p' }),
  }
  for (const [p, t] of Object.entries(files)) {
    mkdirSync(join(hub, p, '..'), { recursive: true })
    writeFileSync(join(hub, p), t)
  }
  git(hub, 'add', '-A')
  git(hub, 'commit', '--quiet', '-m', 'nested and private')
  git(hub, 'push', '--quiet', 'origin', 'main')
  const registry = { value: { x: 7, 'x/sub': 9, p: 11 } }
  const { gh } = fakeGh(registry)
  revoke({ catalog: SHOWCASE, names: ['x'], reason: 'r', hub }, deps(gh))
  assert.ok(existsSync(join(hub, 'catalog/x/sub/index.json')) && existsSync(join(hub, 'history/x/sub/v1.0.0.json')))
  assert.ok(!existsSync(join(hub, 'catalog/x/index.json')) && !existsSync(join(hub, 'history/x/v1.0.0.json')))
  assert.deepEqual(registry.value, { 'x/sub': 9, p: 11 })

  // p has no card: its id lives in PUB_VANITY only. The run stops after the
  // gate and the files, before the commit: the next run finishes it
  const crash = { ...deps(gh), git: (cwd, ...a) => { if (a[0] === 'commit') throw new Error('power cut'); return git(cwd, ...a) } }
  assert.throws(() => revoke({ catalog: SHOWCASE, names: ['p'], reason: 'Private', hub }, crash), /power cut/)
  assert.ok(!('p' in registry.value))
  assert.ok(git(hub, 'status', '--porcelain').includes('revoked/p.json'))
  const done = revoke({ catalog: SHOWCASE, names: ['p'], reason: 'Private', hub }, deps(gh))
  assert.ok(done.includes('p: the changes of an unfinished run are committed now'), done.join('\n'))
  assert.equal(JSON.parse(git(origin, 'show', 'main:revoked/p.json')).repository_id, 11)
  assert.equal(git(hub, 'status', '--porcelain'), '')
})

test('revoke without --hub: a run on a temporary clone that stopped is finished by the next clone, the id from the saved plan', () => {
  const { hub, origin } = catalog()
  mkdirSync(join(hub, 'modules/go.octolab.org'), { recursive: true })
  writeFileSync(join(hub, 'modules/go.octolab.org/p.json'), json({ name: 'p', module: 'go.octolab.org/p' }))
  git(hub, 'add', '-A')
  git(hub, 'commit', '--quiet', '-m', 'private p')
  git(hub, 'push', '--quiet', 'origin', 'main')
  const registry = { value: { x: 7, y: 8, p: 11 } }
  const { gh } = fakeGh(registry, origin)
  // the check refuses: the clone is gone, PUB_VANITY is without p
  assert.throws(() => revoke({ catalog: SHOWCASE, names: ['p'], reason: 'Private', check: 'false' }, { ...deps(gh, () => { throw new Error('refused') }) }), /the check of the catalog refuses/)
  assert.deepEqual(registry.value, { x: 7, y: 8 })
  assert.equal(git(origin, 'rev-list', '--count', 'main'), '2')
  // the next run clones anew: p's id comes from the saved plan
  const out = revoke({ catalog: SHOWCASE, names: ['p'], reason: 'Private' }, deps(gh))
  assert.ok(out.includes('p: 0 file(s) deleted, revoked/p.json written; modules/go.octolab.org/p.json stays'), out.join('\n'))
  assert.equal(JSON.parse(git(origin, 'show', 'main:revoked/p.json')).repository_id, 11)
  assert.ok(!existsSync(join(process.env.VANITY_REVOKE_STATE, 'revoke.octolab--vanity.json')))
})

test('revoke: a saved plan of another name does not admit changes of this one', () => {
  const { hub } = catalog()
  const registry = { value: { x: 7, y: 8 } }
  const { gh } = fakeGh(registry)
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
  const registry = { value: { x: 7 } }
  const { gh } = fakeGh(registry)
  assert.throws(() => revoke({ catalog: SHOWCASE, names: ['z'], reason: 'r', hub }, deps(gh)), /z: no entry in example\/vanity/)
  assert.throws(() => revoke({ catalog: SHOWCASE, names: ['x'], reason: '', hub }, deps(gh)), /--reason is required/)
  assert.throws(() => revoke({ catalog: SHOWCASE, names: ['X'], reason: 'r', hub }, deps(gh)), /not a name of the catalog/)
  const dry = revoke({ catalog: SHOWCASE, names: ['x'], reason: 'r', hub, dryRun: true }, deps(gh))
  assert.ok(dry.includes('dry run: nothing written, nothing pushed'))
  assert.deepEqual(registry.value, { x: 7 })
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
  const registry = { value: { x: 7 } }
  const { gh, calls } = fakeGh(registry)
  const head = git(hub, 'rev-parse', 'HEAD')
  git(hub, 'remote', 'set-url', '--push', 'origin', 'https://github.com/someone/vanity.git')
  assert.throws(() => revoke({ catalog: SHOWCASE, names: ['x'], reason: 'r', hub }, deps(gh)), /origin pushes to https:\/\/github\.com\/someone\/vanity\.git, not example\/vanity on github\.com; nothing changed/)
  const other = catalog()
  git(hub, 'remote', 'set-url', 'origin', other.origin)
  git(hub, 'remote', 'set-url', '--push', 'origin', other.origin)
  ORIGINS.delete(other.origin)
  assert.throws(() => revoke({ catalog: SHOWCASE, names: ['x'], reason: 'r', hub, dryRun: true }, deps(gh)), /origin fetches from .*, not example\/vanity/)
  assert.deepEqual(calls, [])
  assert.deepEqual(registry.value, { x: 7 })
  assert.equal(git(hub, 'rev-parse', 'HEAD'), head)
})

test('revoke refuses commits ahead of origin that are not a revocation of these names', () => {
  const { hub } = catalog()
  const registry = { value: { x: 7, y: 8 } }
  const { gh } = fakeGh(registry)
  writeFileSync(join(hub, 'catalog/y/index.json'), json({ schema: 1, repository_id: 8, module: 'go.octolab.org/y', note: 'local' }))
  git(hub, 'commit', '--quiet', '-am', 'chore(revoke): revoke y')
  assert.throws(() => revoke({ catalog: SHOWCASE, names: ['x'], reason: 'r', hub }, deps(gh)), /1 commit\(s\) ahead of origin that are not a revocation of these names/)
  // the subject of a revocation of y, but an edit of its card, not a deletion
  assert.throws(() => revoke({ catalog: SHOWCASE, names: ['y'], reason: 'r', hub }, deps(gh)), /1 commit\(s\) ahead of origin that are not a revocation of these names/)
  assert.deepEqual(registry.value, { x: 7, y: 8 })
})

test('a dry run neither fetches nor merges: the checkout stays where it was', () => {
  const { hub, origin, root } = catalog()
  const other = join(root, 'other')
  git(root, 'clone', '--quiet', origin, other)
  writeFileSync(join(other, 'catalog/y/thumb.png'), 'png')
  git(other, 'add', '-A')
  git(other, 'commit', '--quiet', '-m', 'thumb of y')
  git(other, 'push', '--quiet', 'origin', 'main')
  const registry = { value: { x: 7 } }
  const { gh } = fakeGh(registry)
  const head = git(hub, 'rev-parse', 'HEAD')
  const tracked = git(hub, 'rev-parse', 'origin/main')
  const dry = revoke({ catalog: SHOWCASE, names: ['x'], reason: 'r', hub, dryRun: true }, deps(gh))
  assert.ok(dry.some((l) => l.endsWith('read as it is, not fetched')), dry.join('\n'))
  assert.equal(git(hub, 'rev-parse', 'HEAD'), head)
  assert.equal(git(hub, 'rev-parse', 'origin/main'), tracked)
  assert.equal(git(hub, 'status', '--porcelain'), '')
  assert.ok(!existsSync(process.env.VANITY_REVOKE_STATE))
})
