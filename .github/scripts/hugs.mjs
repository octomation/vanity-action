// Only the build step runs npm. Jobs with contents:write run this file from
// main, verify the same PR again, and treat the build output as data.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { pathToFileURL } from 'node:url'
import { client } from '../../scripts/github.mjs'

const reader = '.github/actions/hugs/action.yml'
const release = /^    - uses: octolab\/hugs@([a-f0-9]{40}) # (v(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))$/gm
const source = 'git+https://github.com/octolab/hugs.git#'
const dependency = '@octolab/hugs'
const moduleKey = 'node_modules/@octolab/hugs'
const packagePaths = ['package.json', 'LICENSE', 'record-core']
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' })
const read = path => JSON.parse(readFileSync(path, 'utf8'))
const output = (key, value) => appendFileSync(process.env.GITHUB_OUTPUT, `${key}=${value}\n`)

export function updateOf(before, after) {
  const [old] = before.matchAll(release)
  const pins = [...after.matchAll(release)]
  assert.ok(old && pins.length === 1, 'expected one released Hugs action')
  const [[line, sha, tag]] = pins
  assert.equal(before.replace(old[0], line), after, 'only the Hugs pin can change')
  assert.notEqual(sha, old[1])
  const version = name => name.slice(1).split('.').map(BigInt)
  const previous = version(old[2])
  const next = version(tag)
  const first = next.findIndex((part, index) => part !== previous[index])
  assert.ok(first >= 0 && next[first] > previous[first], 'expected a newer stable release')
  return { sha, tag }
}

export async function verifyRelease(get, { sha, tag }) {
  const repo = '/repos/octolab/hugs'
  const published = await get(`${repo}/releases/tags/${tag}`)
  assert.ok(published?.immutable && !published.draft && !published.prerelease && published.tag_name === tag,
    'expected a published immutable release')
  const ref = await get(`${repo}/git/ref/tags/${tag}`)
  assert.equal(ref.object.type, 'tag')
  const signed = await get(`${repo}/git/tags/${ref.object.sha}`)
  assert.ok(signed.verification.verified && signed.tag === tag &&
    signed.object.type === 'commit' && signed.object.sha === sha, 'unverified or mismatched Hugs tag')
}

export async function packageTree(get, sha) {
  const { tree, truncated } = await get(`/repos/octolab/hugs/git/trees/${sha}`)
  assert.equal(truncated, false)
  const schema = tree.find(entry => entry.path === 'schema')
  assert.ok(schema, 'missing Hugs schema')
  const files = await get(`/repos/octolab/hugs/git/trees/${schema.sha}`)
  assert.equal(files.truncated, false)
  const assets = files.tree.filter(entry => entry.path.endsWith('.cue'))
  assert.ok(assets.length, 'missing CUE files')
  const inputs = packagePaths.map(path => {
    const entry = tree.find(item => item.path === path)
    assert.ok(entry, `missing Hugs package path ${path}`)
    return entry.sha
  })
  return { inputs, assets: assets.map(({ path, sha, mode }) => ({ path, sha, mode })) }
}

export function checkPull(pr, commit, { repository, base, head, branch }) {
  assert.ok(pr?.state === 'open' && !pr.draft && pr.user.login === 'dependabot[bot]', 'expected an open Dependabot PR')
  assert.equal(pr.base.repo.full_name, repository)
  assert.equal(pr.base.ref, 'main')
  assert.equal(pr.base.sha, base, 'main moved')
  assert.equal(pr.head.repo.full_name, repository)
  assert.equal(pr.head.ref, branch)
  assert.equal(pr.head.sha, head, 'PR moved')
  assert.equal(pr.commits, 1)
  assert.equal(commit.author?.login, 'dependabot[bot]')
  assert.ok(commit.commit.verification.verified, 'unsigned Dependabot commit')
  assert.deepEqual(commit.parents.map(parent => parent.sha), [base], 'PR needs a rebase')
}

// Compare git objects as well as the PR metadata. No checkout of the PR.
async function inspect(get, context) {
  const { repository, base, head, branch } = context
  const repo = `/repos/${repository}`
  const owner = repository.split('/')[0]
  const pulls = await get(`${repo}/pulls?base=main&head=${encodeURIComponent(owner + ':' + branch)}`)
  const pr = pulls.find(item => item.head.sha === head)
  assert.ok(pr, 'the triggering PR is no longer current')
  checkPull(await get(`${repo}/pulls/${pr.number}`), await get(`${repo}/commits/${head}`), context)
  assert.equal(git('rev-parse', 'HEAD').trim(), base)
  git('fetch', '--quiet', '--no-tags', 'origin', `refs/pull/${pr.number}/head`)
  assert.equal(git('rev-parse', 'FETCH_HEAD').trim(), head)
  assert.equal(git('diff', '--name-only', base, head), reader + '\n')
  assert.equal(git('diff', '--summary', base, head), '', 'unexpected file mode change')
  const target = updateOf(git('show', `${base}:${reader}`), git('show', `${head}:${reader}`))
  await verifyRelease(get, target)
  return target
}

const json = data => JSON.stringify(data, null, 2) + '\n'

// Only the Hugs lock entry may change. npm normalizes GitHub URLs to ssh.
export function manifests(pkg, lock, sha, entry) {
  assert.match(sha, /^[a-f0-9]{40}$/)
  assert.equal(entry.resolved, source + sha)
  assert.equal(entry.dev, true)
  assert.match(entry.integrity ?? '', /^sha512-[A-Za-z0-9+/]{86}==$/)
  assert.deepEqual(Object.keys(entry).sort(), Object.keys(lock.packages[moduleKey]).sort())
  const next = structuredClone(pkg)
  const locked = structuredClone(lock)
  next.devDependencies[dependency] = source + sha
  locked.packages[''].devDependencies[dependency] = source + sha
  locked.packages[moduleKey] = entry
  return { 'package.json': json(next), 'package-lock.json': json(locked) }
}

function build(sha, file) {
  const pkg = read('package.json')
  const lock = read('package-lock.json')
  const npm = (...args) => execFileSync('npm', args, { stdio: 'inherit' })
  const next = structuredClone(pkg)
  next.devDependencies[dependency] = source + sha
  writeFileSync('package.json', json(next))
  npm('install', '--package-lock-only', '--ignore-scripts', '--no-audit', '--no-fund')
  const updated = read('package-lock.json')
  const entry = updated.packages[moduleKey]
  entry.resolved = entry.resolved.replace('git+ssh://git@github.com/', 'git+https://github.com/')
  const expected = manifests(pkg, lock, sha, entry)
  assert.deepEqual(updated, JSON.parse(expected['package-lock.json']), 'unexpected dependency change')
  writeFileSync('package-lock.json', expected['package-lock.json'])
  npm('ci', '--ignore-scripts', '--no-audit', '--no-fund')
  npm('run', 'build')
  npm('run', 'check:dist')
  npm('test')
  git('add', '--', 'package.json', 'package-lock.json', 'dist')
  const paths = filter => git('diff', '--cached', '--no-renames', '--diff-filter=' + filter, '--name-only', '-z').split('\0').filter(Boolean)
  const additions = paths('AM').map(path => ({ path, contents: readFileSync(path, 'base64') }))
  const deletions = paths('D').map(path => ({ path }))
  writeFileSync(file, json({ additions, deletions }))
}

export function checkedFiles(plan, pkg, lock, sha) {
  const additions = []
  const deletions = []
  const seen = new Set()
  const files = new Map()
  const schema = /^dist\/schema\/hugs\/[a-zA-Z0-9_-]+\.cue$/
  const allowed = ['package.json', 'package-lock.json', 'dist/HUGS-LICENSE', 'dist/scripts/action.mjs', 'dist/bin/vanity-action.mjs']
  for (const { path, contents } of plan.additions) {
    assert.equal(typeof path, 'string')
    assert.equal(typeof contents, 'string')
    assert.ok(allowed.includes(path) || schema.test(path), 'unexpected addition')
    assert.ok(!seen.has(path))
    seen.add(path)
    const bytes = Buffer.from(contents, 'base64')
    assert.equal(bytes.toString('base64'), contents)
    files.set(path, bytes.toString())
    additions.push({ path, contents })
  }
  for (const { path } of plan.deletions) {
    assert.equal(typeof path, 'string')
    assert.ok(schema.test(path) && !seen.has(path), 'unexpected deletion')
    seen.add(path)
    deletions.push({ path })
  }
  const entry = JSON.parse(files.get('package-lock.json')).packages[moduleKey]
  for (const [path, text] of Object.entries(manifests(pkg, lock, sha, entry))) {
    assert.equal(files.get(path), text, `unexpected changes in ${path}`)
  }
  return { additions, deletions }
}

const mutation = `mutation($input: CreateCommitOnBranchInput!) {
  createCommitOnBranch(input: $input) { commit { oid } }
}`

export async function sign(api, { repository, branch, head }, target, fileChanges) {
  const input = {
    branch: { repositoryNameWithOwner: repository, branchName: branch },
    expectedHeadOid: head,
    message: { headline: `build(hugs): synchronize the shared package and rebuild dist for ${target.tag}` },
    fileChanges,
  }
  const result = await api.graphql(mutation, { input })
  return result.createCommitOnBranch.commit.oid
}

async function main([command, file], env) {
  if (command === 'build') return build(env.TARGET, file)
  const api = client(env.GITHUB_TOKEN)
  const get = path => api.rest('GET', path)
  const repository = env.GITHUB_REPOSITORY
  const repo = '/repos/' + repository
  const branch = `hugs-update/${env.GITHUB_RUN_ID}-${env.GITHUB_RUN_ATTEMPT}`
  if (command === 'clean') {
    const ref = env.CREATED_BRANCH
    assert.match(ref, new RegExp(`^hugs-update/${env.GITHUB_RUN_ID}-[0-9]+$`))
    if (await get(`${repo}/git/ref/heads/${ref}`)) {
      await api.rest('DELETE', `${repo}/git/refs/heads/${ref}`)
    }
    return
  }
  const run = read(env.GITHUB_EVENT_PATH).workflow_run
  assert.equal(run.head_repository.full_name, repository)
  assert.equal(run.path, '.github/workflows/ci.yml')
  const head = run.head_sha
  const context = { repository, base: env.GITHUB_SHA, head, branch: run.head_branch }
  const target = await inspect(get, context)
  if (command === 'inspect') {
    const pinned = read('package.json').devDependencies[dependency]
    assert.ok(pinned.startsWith(source))
    const current = pinned.slice(source.length)
    assert.match(current, /^[a-f0-9]{40}$/)
    const [previous, proposed] = await Promise.all([packageTree(get, current), packageTree(get, target.sha)])
    output('target', target.sha)
    output('changed', !isDeepStrictEqual(previous, proposed))
    return
  }
  if (command === 'sign') {
    const files = checkedFiles(read(file), read('package.json'), read('package-lock.json'), target.sha)
    await api.rest('POST', repo + '/git/refs', { ref: 'refs/heads/' + branch, sha: head })
    output('created', branch)
    output('candidate', await sign(api, { repository, branch, head }, target, files))
    return
  }
  assert.equal(command, 'advance')
  const candidate = env.CANDIDATE || head
  if (candidate !== head) {
    const commit = await get(`${repo}/commits/${candidate}`)
    assert.deepEqual(commit.parents.map(parent => parent.sha), [head])
    assert.ok(commit.commit.verification.verified, 'unsigned bundle commit')
  }
  // The PR has one parent, the main SHA checked above. A concurrent push
  // makes this update a non-fast-forward and GitHub rejects it.
  await api.rest('PATCH', repo + '/git/refs/heads/main', { sha: candidate, force: false })
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main(process.argv.slice(2), process.env)
}
