import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

import { checkPull, checkedFiles, manifests, packageTree, sign, updateOf, verifyRelease } from '../.github/scripts/hugs.mjs'

const sha = '1'.repeat(40)
const tag = 'v0.2.10'
const target = { sha, tag }
const context = { repository: 'owner/action', base: '2'.repeat(40), head: '3'.repeat(40), branch: 'dependabot/github_actions/octolab/hugs-0.2.9' }
const file = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('a Dependabot bump changes only the Hugs SHA and advances its release tag', () => {
  const before = file('.github/actions/hugs/action.yml').replace(/@[a-f0-9]{40} # v[\d.]+/, '@' + '0'.repeat(40) + ' # v0.2.9')
  const after = before.replace('0'.repeat(40), sha).replace('v0.2.9', tag)
  assert.deepEqual(updateOf(before, after), target)
  for (const bad of [after + 'extra', after.replace(tag, 'v0.2.8'), after.replace(tag, 'v0.3.0-rc1'), after.replace(sha, 'main')]) {
    assert.throws(() => updateOf(before, bad))
  }
})

test('the exact verified Dependabot commit must still be the whole open PR on current main', () => {
  const { head, base, branch, repository } = context
  const repo = { full_name: repository }
  const user = { login: 'dependabot[bot]' }
  const pr = {
    state: 'open', user, commits: 1, base: { ref: 'main', repo, sha: base },
    head: { repo, ref: branch, sha: head },
  }
  const commit = { author: user, commit: { verification: { verified: true } }, parents: [{ sha: base }] }
  checkPull(pr, commit, context)
  for (const change of [
    { user: { login: 'someone' } }, { state: 'closed' }, { draft: true }, { commits: 2 },
    { head: { ...pr.head, sha } }, { head: { ...pr.head, repo: { full_name: 'fork/action' } } },
    { base: { ...pr.base, sha } },
  ]) assert.throws(() => checkPull({ ...pr, ...change }, commit, context))
  assert.throws(() => checkPull(pr, { ...commit, parents: [{ sha }] }, context))
  assert.throws(() => checkPull(pr, { ...commit, commit: { verification: { verified: false } } }, context))
})

test('release checks peel the signed tag and reject drafts, mutable releases and mismatched commits', async () => {
  const published = { immutable: true, draft: false, prerelease: false, tag_name: tag }
  const signed = { verification: { verified: true }, tag, object: { sha, type: 'commit' } }
  const get = async path => {
    if (path.endsWith('/releases/tags/' + tag)) return published
    if (path.endsWith('/git/ref/tags/' + tag)) return { object: { type: 'tag', sha: 'tag-oid' } }
    assert.ok(path.endsWith('/git/tags/tag-oid'))
    return signed
  }
  await verifyRelease(get, target)
  for (const key of ['immutable', 'draft', 'prerelease']) {
    published[key] = !published[key]
    await assert.rejects(verifyRelease(get, target))
    published[key] = !published[key]
  }
  await assert.rejects(verifyRelease(get, { sha: context.head, tag }))
  signed.verification.verified = false
  await assert.rejects(verifyRelease(get, target))
})

test('changes limited to the Hugs site leave the package alone', async () => {
  const tree = ['schema', 'hub', 'record-core', 'LICENSE', 'package.json'].map(path => ({ path, sha }))
  const schema = [{ path: 'core.cue', sha }, { path: 'README.md', sha }]
  const snapshot = () => packageTree(async path => ({
    tree: path.endsWith('/root') ? tree : schema, truncated: false,
  }), 'root')
  const old = await snapshot()
  tree[1].sha = context.head
  assert.deepEqual(await snapshot(), old)
  tree[0].sha = context.head
  schema[1].sha = context.head
  assert.deepEqual(await snapshot(), old)
  schema[0].sha = context.head
  assert.notDeepEqual(await snapshot(), old)
  tree.pop()
  await assert.rejects(snapshot())
})

test('only Hugs, its lock entry and generated files can reach the signed child commit', async () => {
  const pkg = JSON.parse(file('package.json'))
  const lock = JSON.parse(file('package-lock.json'))
  const entry = { ...lock.packages['node_modules/@octolab/hugs'], resolved: 'git+https://github.com/octolab/hugs.git#' + sha }
  const files = manifests(pkg, lock, sha, entry)
  const addition = (path, data) => ({ path, contents: Buffer.from(data).toString('base64') })
  const additions = Object.entries(files).map(([path, data]) => addition(path, data))
  const plan = { additions, deletions: [{ path: 'dist/schema/hugs/old.cue' }] }
  const check = changes => checkedFiles({ ...plan, ...changes }, pkg, lock, sha)
  for (const path of ['.github/workflows/ci.yml', 'dist/../package.json', 'dist/bin/other', 'dist/schema/hugs/../core.cue']) {
    assert.throws(() => check({ additions: [...additions, addition(path, 'bad')] }))
  }
  assert.throws(() => check({ deletions: [{ path: 'package.json' }] }))
  for (const path of Object.keys(files)) {
    const changed = files[path].replace('"esbuild"', '"other"')
    assert.throws(() => check({ additions: additions.map(item => item.path === path ? addition(path, changed) : item) }))
  }
  assert.throws(() => checkedFiles(plan, pkg, lock, context.head))
  const api = {
    async graphql(query, { input }) {
      assert.equal(input.expectedHeadOid, context.head)
      assert.deepEqual(input.branch, { repositoryNameWithOwner: context.repository, branchName: 'hugs-update/1-1' })
      assert.deepEqual(input.fileChanges, plan)
      return { createCommitOnBranch: { commit: { oid: 'child' } } }
    },
  }
  assert.equal(await sign(api, { ...context, branch: 'hugs-update/1-1' }, target, check({})), 'child')
})
