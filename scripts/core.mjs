// Hugs supplies the project fields. Vanity owns the release, thumbnail and step messages.
import {
  DICTIONARIES as AXES, axes, decodeReadme, describe, homepage, isLine,
  length as runes, licenseId, projectCard, readme, trim as trimEdges,
} from '@octolab/hugs'
export {
  AXIS_VALUE, DICTIONARIES as AXES, FAMILIES, KINDS, STATUSES, THEMES, asciiLower,
  clean, collapse, decodeReadme as decode, isEmoji, isLine, isWhiteSpace,
  length as runes, trim as trimEdges,
} from '@octolab/hugs'

export const REPOSITORY_RE = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/

// --- diagnostics ----------------------------------------------------------------

// Diagnostics collects the pairs "field + class"; one pair per field and
// class, whatever the number of reasons. code and detail are free.
export class Diagnostics {
  constructor() {
    this.list = []
  }
  add(field, klass, code, detail) {
    if (this.list.some((d) => d.field === field && d.class === klass)) return
    this.list.push(detail === undefined ? { field, class: klass, code } : { field, class: klass, code, detail })
  }
  warn(field, code, detail) {
    this.add(field, 'warning', code, detail)
  }
  error(field, code, detail) {
    this.add(field, 'form-error', code, detail)
  }
}

// --- the identity and the release -----------------------------------------------

const UNRESERVED = /[A-Za-z0-9._~\-/]/

// releaseLink percent-encodes every byte of the tag but A-Z a-z 0-9 . _ ~ - /.
export function releaseLink(repository, tag) {
  let out = ''
  for (const ch of tag) {
    if (UNRESERVED.test(ch)) out += ch
    else for (const b of Buffer.from(ch, 'utf8')) out += `%${b.toString(16).toUpperCase().padStart(2, '0')}`
  }
  return `https://github.com/${repository}/releases/tag/${out}`
}

// utcSeconds is RFC 3339 in UTC to the second, the fraction dropped.
export function utcSeconds(value) {
  const t = Date.parse(value)
  if (Number.isNaN(t)) return null
  return new Date(Math.floor(t / 1000) * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z')
}

export const MAX_SLOGAN = 48

// slogan reads the name of a release: "<tag> — <text>", the closing period
// dropped unless another period stands before it.
export function sloganOf(name, tag) {
  if (typeof name !== 'string') return null
  const prefix = `${tag} — `
  const trimmed = trimEdges(name)
  if (!trimmed.startsWith(prefix)) return null
  let text = trimmed.slice(prefix.length)
  if (text.endsWith('.') && !text.endsWith('..')) text = text.slice(0, -1)
  return isLine(text) && runes(text) <= MAX_SLOGAN ? text : null
}

// release returns the fields of the release: tag, sha, published_at, slogan
// and links.release, for a release object of a snapshot or null.
export function releaseFields(repository, release, diag) {
  if (!release || !release.tag_name) return { tag: null, sha: null, published_at: null, slogan: null, links: { release: null } }
  const tag = release.tag_name
  const sha = release.sha ?? null
  if (!release.published_at) {
    diag.warn('published_at', 'no-release')
    return { tag, sha, published_at: null, slogan: null, links: { release: null } }
  }
  const slogan = sloganOf(release.name, tag)
  if (slogan === null) diag.warn('slogan', 'no-slogan')
  return { tag, sha, published_at: utcSeconds(release.published_at), slogan, links: { release: releaseLink(repository, tag) } }
}


// Preserve the codes printed in annotations and step summaries.
const messages = {
  'project.about': { 'no-description': 'empty-description', 'not-a-line': 'invalid-about' },
  'project.kind': { 'kind-against-template-flag': 'kind-with-template-flag' },
  'project.title': { 'no-readme': 'no-file', 'empty-heading': 'empty-title', 'not-a-line': 'invalid-title' },
  'project.description': { 'no-readme': 'no-file', 'not-a-line': 'invalid-description' },
}

function collect({ diagnostics, ...fields }, diag) {
  for (const { field, class: level, code, detail } of diagnostics) {
    const value = code === 'template-without-flag' ? 'template'
      : code === 'too-long' ? detail?.replace(/ characters$/, '') : detail
    diag.add(field, level, messages[field]?.[code] ?? code, value)
  }
  return fields
}

export function descriptionFields(description, diag) {
  return collect(describe(typeof description === 'string' ? description : ''), diag)
}

export function homepageField(value, diag) {
  return collect(homepage(typeof value === 'string' ? value : ''), diag).url
}

export function licenseField(license) {
  return typeof license?.spdx_id === 'string' ? licenseId(license) || null : null
}

export function axesFields(topics, isTemplate, diag) {
  return collect(axes(topics, isTemplate), diag)
}

export function readmeFields(bytes, diag) {
  return collect(readme(bytes == null ? null : decodeReadme(bytes)), diag)
}

// outsideDictionary names the axes whose value lies outside the dictionary
// in use: information for check, neither a warning nor an error.
export const outsideDictionary = (axes) => Object.entries(AXES).filter(([a, dict]) => axes[a] !== null && axes[a] !== undefined && !dict.includes(axes[a])).map(([a]) => [a, axes[a]])


// --- the picture ----------------------------------------------------------------

export const THUMB = 'thumb.png'
export const MAX_THUMB = 2_097_152
export const THUMB_SIZES = [
  [2400, 1260],
  [1200, 630],
]
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

// thumbProblem returns why a picture is unfit, or null.
export function thumbProblem(bytes) {
  const b = Buffer.from(bytes)
  if (b.length < 24 || !b.subarray(0, 8).equals(PNG)) return 'not-png'
  if (b.toString('latin1', 12, 16) !== 'IHDR') return 'first-chunk-not-ihdr'
  const w = b.readUInt32BE(16)
  const h = b.readUInt32BE(20)
  if (!THUMB_SIZES.some(([x, y]) => x === w && y === h)) return `wrong-size ${w}x${h}`
  if (b.length > MAX_THUMB) return `too-large ${b.length}`
  return null
}

export function thumbField(bytes, diag) {
  if (bytes === null || bytes === undefined) {
    diag.warn('thumb', 'no-file')
    return null
  }
  const problem = thumbProblem(bytes)
  if (problem) {
    const [code, detail] = problem.split(' ')
    diag.error('thumb', code, detail)
    return null
  }
  return THUMB
}

// --- the block of a snapshot --------------------------------------------------------

// coreOf builds the core block of the vanity channel from a snapshot:
// { repo, release, readme, thumb } with readme and thumb as bytes or null.
// vanity carries thumb and no icon, so the block has no icon and no pair
// about it. Returns { core, diagnostics }.
export function coreOf(snapshot) {
  const diag = new Diagnostics()
  const repo = snapshot.repo
  const repository = repo.full_name
  const rel = releaseFields(repository, snapshot.release, diag)
  const { project, diagnostics } = projectCard(repo, {
    readme: snapshot.readme == null ? null : decodeReadme(snapshot.readme),
    guideFile: snapshot.guideFile,
    previewGuide: snapshot.previewGuide,
  })
  const { title, about, description, emoji, url, kind, theme, family, status, series, guides } = project
  // The action has always reported description and homepage before topics.
  const metadata = new Set(['project.emoji', 'project.about', 'project.url'])
  collect({ diagnostics: diagnostics.filter(({ field }) => metadata.has(field)) }, diag)
  collect({ diagnostics: diagnostics.filter(({ field, code }) => !metadata.has(field) && code !== 'invalid-declaration') }, diag)
  const thumb = thumbField(snapshot.thumb, diag)
  const fork = Boolean(repo.fork)
  const core = {
    repository_id: repo.id,
    repository,
    tag: rel.tag,
    sha: rel.sha,
    published_at: rel.published_at,
    slogan: rel.slogan,
    links: rel.links,
    project: {
      title, about, description, emoji, url, kind, theme, family, status,
      archived: Boolean(repo.archived),
      fork,
      upstream: fork ? (repo.parent?.full_name ?? null) : null,
      license: typeof repo.license?.spdx_id === 'string' ? project.license || null : null,
      ...(series !== undefined && { series }),
      ...(guides !== undefined && { guides }),
    },
    thumb,
  }
  diag.list.push(...diagnostics.filter((d) => d.code === 'invalid-declaration'))
  return { core, diagnostics: diag.list }
}
