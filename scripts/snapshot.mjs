// The snapshot of a record: the answer about the
// repository, the release of the tag and the files at the ref, read through
// the GitHub API, from a working copy, or from a git commit. core.mjs turns a
// snapshot into the core block; nothing here decides a value.

import { committedGuide } from '@octolab/hugs/project'
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { encodePath } from './github.mjs'
import { git, readBlob, RefusedError } from './go.mjs'
import { localModule } from './entry.mjs'

export const README = 'README.md'
export const THUMB_PATH = 'docs/public/thumb.png'

// repoOf keeps what the core reads from GET /repos/{owner}/{repo}.
export function repoOf(r) {
  return {
    id: r.id,
    full_name: r.full_name,
    description: r.description ?? null,
    homepage: r.homepage ?? null,
    topics: r.topics ?? [],
    is_template: Boolean(r.is_template),
    archived: Boolean(r.archived),
    fork: Boolean(r.fork),
    parent: r.parent?.full_name ? { full_name: r.parent.full_name } : null,
    license: r.license ? { spdx_id: r.license.spdx_id ?? null } : null,
    default_branch: r.default_branch,
    private: Boolean(r.private),
    visibility: r.visibility || (r.private ? 'private' : 'public'),
    template: r.template_repository?.full_name ?? null,
  }
}

// repositoryById finds a repository by its id, never by name: a name may
// pass to another repository after a rename.
export async function repositoryById(rest, id) {
  const r = await rest('GET', `/repositories/${id}`)
  return r ? repoOf(r) : null
}

export async function repositoryByName(rest, repository) {
  const r = await rest('GET', `/repos/${encodePath(repository)}`)
  return r ? repoOf(r) : null
}

// tagCommit follows a tag to its commit, through annotated tag objects; null
// when the repository has no such tag.
export async function tagCommit(rest, repository, tag) {
  const ref = await rest('GET', `/repos/${encodePath(repository)}/git/ref/tags/${encodePath(tag)}`)
  if (!ref) return null
  let obj = ref.object
  for (let depth = 0; obj && obj.type === 'tag' && depth < 8; depth++) {
    const t = await rest('GET', `/repos/${encodePath(repository)}/git/tags/${obj.sha}`)
    obj = t?.object
  }
  return obj?.type === 'commit' ? obj.sha : null
}

// releaseOf reads the release of a tag the way a snapshot holds it: with
// published_at and name null when the tag has no GitHub release. null when
// the tag does not exist.
export async function releaseOf(rest, repository, tag, { sha } = {}) {
  const commit = sha ?? (await tagCommit(rest, repository, tag))
  if (!commit) return null
  const rel = await rest('GET', `/repos/${encodePath(repository)}/releases/tags/${encodePath(tag)}`)
  if (!rel || rel.draft) return { tag_name: tag, sha: commit, published_at: null, name: null }
  return { tag_name: tag, sha: commit, published_at: rel.published_at ?? null, name: rel.name ?? null }
}

// releaseMark tells whether the GitHub release of a tag is marked a draft
// or a prerelease: 'draft', 'prerelease', or null when it is neither or the
// tag has no release (then the form of the tag decides alone).
// GET /releases/tags/{tag} finds published releases only: a draft is looked
// up in the list of releases, which shows drafts to a token that can push.
export async function releaseMark(rest, repository, tag) {
  const rel = await rest('GET', `/repos/${encodePath(repository)}/releases/tags/${encodePath(tag)}`)
  if (rel) return rel.draft ? 'draft' : rel.prerelease ? 'prerelease' : null
  for (let page = 1; ; page++) {
    const list = await rest('GET', `/repos/${encodePath(repository)}/releases?per_page=100&page=${page}`)
    const found = (list || []).find((r) => r.tag_name === tag)
    if (found) return found.draft ? 'draft' : found.prerelease ? 'prerelease' : null
    if (!list || list.length < 100) return null
  }
}

// fileAt reads a regular file of the repository at a ref, or null. Above
// 1 MB the contents API returns no content: the blob API reads it.
export async function fileAt(rest, repository, path, ref) {
  const res = await rest('GET', `/repos/${encodePath(repository)}/contents/${encodePath(path)}?ref=${encodeURIComponent(ref)}`)
  if (!res || Array.isArray(res) || res.type !== 'file') return null
  if (res.encoding === 'base64' && res.content) return Buffer.from(res.content, 'base64')
  const blob = await rest('GET', `/repos/${encodePath(repository)}/git/blobs/${res.sha}`)
  if (!blob) return null
  return Buffer.from(blob.content, blob.encoding === 'utf-8' ? 'utf8' : 'base64')
}

// apiSnapshot reads a snapshot through the API: the release of tag, or with
// tag null the default branch and no release.
export async function apiSnapshot(rest, repo, tag, release) {
  const ref = tag ?? repo.default_branch
  return {
    repo,
    release: tag ? release : null,
    readme: await fileAt(rest, repo.full_name, README, ref),
    thumb: await fileAt(rest, repo.full_name, THUMB_PATH, ref),
  }
}

// commitFiles reads the files of a snapshot from a commit of a local clone.
export const commitFiles = (root, commit) => ({ readme: readBlob(root, commit, README), thumb: readBlob(root, commit, THUMB_PATH), guideFile: committedGuide(root, commit) })

// workingFiles reads them from a working copy as it is (check, before the
// tag).
export function workingFiles(root) {
  const read = (p) => {
    try {
      return statSync(join(root, p)).isFile() ? readFileSync(join(root, p)) : null
    } catch {
      return null
    }
  }
  return { readme: read(README), thumb: read(THUMB_PATH) }
}

// cloneArtifact checks out one ref of a public repository, shallow, and lists
// its module, packages and packages named main with the lister publish uses
// (one lister, one result for publish and describe on one tag).
export function cloneArtifact(repository, ref, { scope = 'all' } = {}) {
  const dir = mkdtempSync(join(process.env.RUNNER_TEMP || tmpdir(), 'vanity-describe-'))
  try {
    git(dir, ['-c', 'credential.helper=', 'clone', '--quiet', '--depth', '1', '--single-branch', '--branch', ref, `https://github.com/${repository}.git`, 'repo'])
    const root = join(dir, 'repo')
    return localModule(root, { scope, main: true })
  } catch (err) {
    throw new RefusedError(`${repository}@${ref}: ${err.message}`)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

// snapshotOf reads a snapshot directory in the layout of the conformance
// package: repo.json, release.json, README.md, thumb.png.
export function snapshotOf(dir) {
  const read = (f) => (existsSync(join(dir, f)) ? readFileSync(join(dir, f)) : null)
  return { repo: JSON.parse(read('repo.json')), release: JSON.parse(read('release.json') ?? 'null'), readme: read('README.md'), thumb: read('thumb.png') }
}
