// The common core of a record, by the rules the OctoLab hubs share (their
// cases are in tests/spec/): pure functions
// of a snapshot. A snapshot is what one build of a record reads: the answer
// of GET /repos/{owner}/{repo}, the release of the tag, and files at the ref.
// Two actions on one snapshot give the same values; this file is the
// vanity side of that rule, written from the text of the specification, not
// a port of anyone's code.
//
// Every length counts code points, every class is spelled out: JavaScript's
// \s, \S, ., length, trim() and the i flag read wider than the specification.

import { cardFields } from './project.mjs'

// --- definitions ------------------------------------------------------------------

// WHITE_SPACE is the Unicode White_Space property.
const WHITE_SPACE = new Set([
  0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x20, 0x85, 0xa0, 0x1680, 0x2000, 0x2001, 0x2002, 0x2003, 0x2004, 0x2005, 0x2006, 0x2007, 0x2008,
  0x2009, 0x200a, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000,
])
const WS_CLASS = '\\t\\n\\v\\f\\r \\u0085\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000'
const WS_EDGES = new RegExp(`^[${WS_CLASS}]+|[${WS_CLASS}]+$`, 'g')
const WS_RUNS = new RegExp(`[${WS_CLASS}]+`, 'g')

export const isWhiteSpace = (ch) => ch !== undefined && WHITE_SPACE.has(ch.codePointAt(0))
export const trimEdges = (s) => s.replace(WS_EDGES, '')
export const collapse = (s) => trimEdges(s.replace(WS_RUNS, ' '))
export const runes = (s) => [...s].length

const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u
const CONTROL = /\p{Cc}/u

// asciiLower folds A-Z only: U+017F and U+212A are not s and k.
export const asciiLower = (s) => s.replace(/[A-Z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 32))

// ci spells an ASCII word case-insensitively without the i flag.
const ci = (word) => [...word].map((c) => (/[a-z]/i.test(c) ? `[${c.toLowerCase()}${c.toUpperCase()}]` : c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('')

// isLine: not empty, no white space at the edges, no two spaces in a row, no
// white space but U+0020, no controls.
export function isLine(s) {
  if (typeof s !== 'string' || s === '') return false
  const cps = [...s]
  if (isWhiteSpace(cps[0]) || isWhiteSpace(cps[cps.length - 1])) return false
  for (let i = 0; i < cps.length; i++) {
    const c = cps[i]
    if (CONTROL.test(c)) return false
    if (isWhiteSpace(c) && c !== ' ') return false
    if (c === ' ' && cps[i + 1] === ' ') return false
  }
  return true
}

// URL is #URL of the reference schema: https, a host, an optional port, a path
// of plain characters; no quotes, angle brackets, backslash, spaces or user.
export const URL_RE = /^https:\/\/[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?(:[0-9]+)?([/?#][A-Za-z0-9._~:/?#@!$&()*+,;=%-]*)?$/
export const isURL = (s) => typeof s === 'string' && URL_RE.test(s)

export const REPOSITORY_RE = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/

// isEmoji: 1 to 8 code points, none ASCII, none of the categories L, N, Z, Cc.
export function isEmoji(token) {
  const cps = [...token]
  if (cps.length < 1 || cps.length > 8) return false
  return cps.every((c) => c.codePointAt(0) > 0x7f && !/[\p{L}\p{N}\p{Z}\p{Cc}]/u.test(c))
}

// firstToken splits off the characters before the first white space.
function firstToken(s) {
  const cps = [...s]
  const i = cps.findIndex(isWhiteSpace)
  return i < 0 ? [s, ''] : [cps.slice(0, i).join(''), cps.slice(i).join('')]
}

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

// --- the description of the repository ------------------------------------------

export function descriptionFields(description, diag) {
  const text = trimEdges(typeof description === 'string' ? description : '')
  if (!text) {
    diag.warn('project.emoji', 'no-emoji')
    diag.warn('project.about', 'empty-description')
    return { emoji: null, about: null }
  }
  const [token, rest] = firstToken(text)
  let emoji = null
  let remainder = text
  if (isEmoji(token) && trimEdges(rest) !== '') {
    emoji = token
    remainder = rest
  }
  let about = collapse(remainder)
  if (!isLine(about)) {
    diag.warn('project.about', 'invalid-about')
    about = null
  }
  if (emoji === null) diag.warn('project.emoji', 'no-emoji')
  return { emoji, about }
}

// --- website, license, flags ----------------------------------------------------

export function homepageField(homepage, diag) {
  const text = trimEdges(typeof homepage === 'string' ? homepage : '')
  if (!text) return null
  if (isURL(text)) return text
  diag.warn('project.url', 'invalid-homepage')
  return null
}

export function licenseField(license) {
  const id = license?.spdx_id
  return typeof id === 'string' && id !== '' && id !== 'NOASSERTION' ? id : null
}

// --- the axes from topics -------------------------------------------------------

// The dictionaries in use: information, not a rule. A value
// outside them is carried as it is; check names it in a line of its own.
export const KINDS = ['cli', 'app', 'action', 'service', 'library', 'research', 'catalog', 'template', 'site']
export const THEMES = ['agents', 'dev-workflow', 'knowledge', 'productivity', 'go-toolkit', 'platform']
export const FAMILIES = ['octolab', 'tact', 'sparkle', 'hugs', 'lifeos']
export const STATUSES = ['active', 'experimental', 'legacy']
export const AXES = { kind: KINDS, theme: THEMES, family: FAMILIES, status: STATUSES }
// The value of an axis: lowercase words joined by single hyphens.
export const AXIS_VALUE = /^[a-z0-9]+(-[a-z0-9]+)*$/

// declarations returns the values of an axis: every topic <axis>--<value>.
// The prefix is reserved; kind-cli is a plain topic.
export const declarations = (topics, axis) => (topics || []).filter((t) => t.startsWith(`${axis}--`)).map((t) => t.slice(axis.length + 2))

export function axesFields(topics, isTemplate, diag) {
  // one reads an axis: [value or null, how many were declared]
  const one = (axis) => {
    const field = `project.${axis}`
    const values = declarations(topics, axis)
    if (values.length > 1) {
      diag.error(field, 'multiple-values', values.join(', '))
      return [null, values.length]
    }
    if (!values.length) return [null, 0]
    const v = values[0]
    if (!v) {
      diag.error(field, 'empty-value')
      return [null, 1]
    }
    if (!AXIS_VALUE.test(v)) {
      diag.error(field, 'invalid-value', v)
      return [null, 1]
    }
    return [v, 1]
  }
  let [kind, count] = one('kind')
  if (count === 0) {
    if (isTemplate) kind = 'template'
    else diag.warn('project.kind', 'no-declaration')
  } else if (kind === 'template' && !isTemplate) {
    diag.error('project.kind', 'template-without-flag', kind)
    kind = null
  } else if (kind !== null && kind !== 'template' && isTemplate) {
    diag.error('project.kind', 'kind-with-template-flag', kind)
    kind = null
  }
  const [theme, themes] = one('theme')
  if (themes === 0) diag.warn('project.theme', 'no-declaration')
  const [family] = one('family')
  let [status, statuses] = one('status')
  if (statuses === 0) status = 'active'
  else if (status === 'archived') {
    // the archive is the Archived flag, not an axis
    diag.error('project.status', 'archived-is-a-flag')
    status = null
  }
  return { kind, theme, family, status }
}

// outsideDictionary names the axes whose value lies outside the dictionary
// in use: information for check, neither a warning nor an error.
export const outsideDictionary = (axes) => Object.entries(AXES).filter(([a, dict]) => axes[a] !== null && axes[a] !== undefined && !dict.includes(axes[a])).map(([a]) => [a, axes[a]])

// --- README ---------------------------------------------------------------------

// decode reads bytes as UTF-8 the way TextDecoder does, drops one leading
// U+FEFF and normalizes line ends.
export function decode(bytes) {
  let text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes)
  if (text.startsWith('﻿')) text = text.slice(1)
  return text.replace(/\r\n?/g, '\n')
}

const s3 = (x) => x.replace(/^ {0,3}/, '')

function expanded(line) {
  let t = s3(line)
  if (!t.startsWith('>')) return { quote: false, form: t }
  while (t.startsWith('>')) {
    t = t.slice(1)
    if (t.startsWith(' ')) t = t.slice(1)
  }
  return { quote: true, form: s3(t) }
}

const isBlank = (line) => [...line].every(isWhiteSpace)

// classify walks the lines once with one state: out, in code, in comment.
// Code and comments do not nest: what opened first rules.
function classify(lines) {
  const out = []
  let state = null // null | { code: char, len } | 'comment'
  for (const line of lines) {
    const { quote, form } = expanded(line)
    const info = { line, quote, form, kind: 'text' }
    if (state === 'comment') {
      info.kind = 'comment'
      if (line.includes('-->')) state = null
    } else if (state) {
      info.kind = 'code'
      const run = /^(`+|~+)/.exec(form)
      if (run && run[1][0] === state.code && run[1].length >= state.len && [...form.slice(run[1].length)].every(isWhiteSpace)) state = null
    } else if (s3(line).startsWith('<!--')) {
      info.kind = 'comment'
      if (!line.includes('-->')) state = 'comment'
    } else {
      const fence = /^(`{3,})[^`]*$/.exec(form) || /^(~{3,})/.exec(form)
      if (fence) {
        info.kind = 'code'
        state = { code: fence[1][0], len: fence[1].length }
      }
    }
    out.push(info)
  }
  return out
}

// spaces of RE2 \s, exactly [\t\n\f\r ]
const S = '[\\t\\n\\f\\r ]'
const NS = '[^\\t\\n\\f\\r ]'

const BLOCK_NAMES = ['address', 'article', 'aside', 'blockquote', 'center', 'details', 'dialog', 'div', 'dl', 'fieldset', 'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'main', 'nav', 'ol', 'p', 'pre', 'section', 'summary', 'table', 'ul']
const INLINE_NAMES = ['a', 'abbr', 'b', 'bdi', 'bdo', 'br', 'cite', 'code', 'del', 'dfn', 'em', 'font', 'i', 'img', 'ins', 'kbd', 'mark', 'q', 's', 'samp', 'small', 'span', 'strike', 'strong', 'tt', 'u', 'var', 'wbr']
// a name of one letter matches lower case only: Option<S> is not a tag
const nameAlternation = (names) =>
  names
    .slice()
    .sort((a, b) => b.length - a.length)
    .map((n) => (n.length === 1 ? n : ci(n)))
    .join('|')

const IMAGE = /!\[[^\]]*\](\([^()]*(\([^()]*\)[^()]*)*\)|\[[^\]]*\])?/g
const FOOTNOTE = /\[\^[^\]]*\]/g
const LINK = /\[([^[\]]*)\](\([^()]*(\([^()]*\)[^()]*)*\)|\[[^\]]*\])/g
const AUTOLINK = /<(https?:\/\/[^\t\n\f\r <>]*)>/g
const COMMENT = /<!--[\s\S]*?-->/g
const DROPPED = ['sup', 'sub', 'picture', 'svg', 'style', 'script'].map(ci).join('|')
const ELEMENT = new RegExp(`<(${DROPPED})(${S}[^>]*)?>[\\s\\S]*?</(${DROPPED})${S}*>`, 'g')
const TAG = new RegExp(`</?(${nameAlternation([...BLOCK_NAMES, ...INLINE_NAMES])})(${S}[^<>]*)?/?>`, 'g')
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', hellip: '…', copy: '©', reg: '®', trade: '™' }
const ENTITY = /&(amp|lt|gt|quot|apos|nbsp|mdash|ndash|hellip|copy|reg|trade);|&#([0-9]+);|&#[xX]([0-9A-Fa-f]+);/g

function scalar(digits, radix) {
  const n = BigInt(radix === 16 ? `0x${digits}` : digits)
  if (n > 0x10ffffn || (n >= 0xd800n && n <= 0xdfffn)) return null
  return String.fromCodePoint(Number(n))
}

// clean turns the Markdown and HTML of a README paragraph into plain text.
export function clean(x) {
  let s = x.replace(IMAGE, '').replace(FOOTNOTE, '')
  for (let prev = null; prev !== s; ) {
    prev = s
    s = s.replace(LINK, '$1')
  }
  s = s.replace(AUTOLINK, '$1')
  s = s.replace(COMMENT, '').replace(ELEMENT, '').replace(TAG, '')
  s = s.replace(ENTITY, (m, name, dec, hex) => {
    if (name) return ENTITIES[name]
    return scalar(dec ?? hex, dec ? 10 : 16) ?? m
  })
  s = s.replace(/`/g, '').replace(/~~/g, '')
  // emphasis: neighbors are code points, an edge counts as white space
  const cps = [...s]
  const keep = cps.filter((c, i) => {
    const before = cps[i - 1]
    const after = cps[i + 1]
    if (c === '*') return isWhiteSpace(before ?? ' ') && isWhiteSpace(after ?? ' ')
    if (c === '_') return LETTER_OR_DIGIT.test(before ?? ' ') && LETTER_OR_DIGIT.test(after ?? ' ')
    return true
  })
  return collapse(keep.join(''))
}

const GENERIC = ['tool', 'service', 'module', 'library', 'template', 'project']
export const MAX_DESCRIPTION = 400

const BLOCK_HTML = new RegExp(`^</?(${BLOCK_NAMES.map(ci).join('|')})(${S}|/|>|$)`)
const LIST = /^([-*+]|[0-9]{1,9}[.)])([ \t]|$)/
const DELIMITER_ROW = /^[-|: \t]+$/
const DEFINITION = new RegExp(`^\\[[^\\]]+\\]:[ \\t]*${NS}`)
const UNDERLINE = /^(=+|-+)[ \t]*$/
const SUBHEADING = /^#{1,6}([ \t]|$)/
const HEADING = /^#[ \t]+([^]*)$/

// wholly emphasized: the joint starts and ends with one marker, is longer
// than two markers, and holds no other one between them
function emphasized(joint) {
  for (const m of ['**', '__', '*', '_']) {
    if (joint.startsWith(m) && joint.endsWith(m)) {
      if (joint.length <= 2 * m.length) return false
      return !joint.slice(m.length, joint.length - m.length).includes(m)
    }
  }
  return false
}

function headingText(form) {
  const m = HEADING.exec(form)
  let t = trimEdges(m[1])
  if (/^#+$/.test(t)) t = ''
  else {
    const close = /[ \t]#+$/.exec(t)
    if (close) t = t.slice(0, close.index + 1)
  }
  return trimEdges(t)
}

// readmeFields reads title and description from README.md bytes, or null.
export function readmeFields(bytes, diag) {
  const none = (code) => {
    diag.warn('project.title', code)
    diag.warn('project.description', code)
    return { title: null, description: null }
  }
  if (bytes === null || bytes === undefined) return none('no-file')
  const lines = classify(decode(bytes).split('\n'))
  const at = lines.findIndex((l) => l.kind === 'text' && HEADING.test(l.form))
  if (at < 0) return none('no-heading')

  // the title
  let title = clean(headingText(lines[at].form))
  const [token] = firstToken(title)
  if (token && isEmoji(token)) title = trimEdges([...title].slice([...token].length).join(''))
  if (!title) {
    diag.warn('project.title', 'empty-title')
    title = null
  } else if (GENERIC.includes(asciiLower(title))) {
    diag.warn('project.title', 'generic-title')
    title = null
  } else if (!isLine(title)) {
    diag.warn('project.title', 'invalid-title')
    title = null
  }

  // the scope and its blocks
  const scope = []
  for (let i = at + 1; i < lines.length; i++) {
    if (lines[i].kind === 'text' && SUBHEADING.test(lines[i].form)) break
    scope.push(lines[i])
  }
  const separator = (l) => l.kind !== 'text' || l.quote || isBlank(l.line)
  const blocks = []
  let block = null
  for (const l of scope) {
    if (separator(l)) block = null
    else {
      if (!block) blocks.push((block = []))
      block.push(l)
    }
  }

  let description = null
  let found = false
  for (const b of blocks) {
    if (b.slice(1).some((l) => UNDERLINE.test(s3(l.line)))) break
    const first = s3(b[0].line)
    const joint = trimEdges(b.map((l) => l.line).join(' '))
    if (/^( {4}|\t)/.test(b[0].line)) continue
    if (BLOCK_HTML.test(first)) continue
    if (LIST.test(first)) continue
    if (first.startsWith('|') || (b.length > 1 && DELIMITER_ROW.test(s3(b[1].line)))) continue
    if (b.every((l) => DEFINITION.test(s3(l.line)))) continue
    if (emphasized(joint)) continue
    const text = clean(joint)
    if (!LETTER_OR_DIGIT.test(text)) continue
    found = true
    if (runes(text) > MAX_DESCRIPTION) diag.warn('project.description', 'too-long', String(runes(text)))
    else if (!isLine(text)) diag.warn('project.description', 'invalid-description')
    else description = text
    break
  }
  if (!found) diag.warn('project.description', 'no-paragraph')
  return { title, description }
}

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
  const about = descriptionFields(repo.description, diag)
  const url = homepageField(repo.homepage, diag)
  const axes = axesFields(repo.topics, Boolean(repo.is_template), diag)
  const readme = readmeFields(snapshot.readme, diag)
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
      title: readme.title,
      about: about.about,
      description: readme.description,
      emoji: about.emoji,
      url,
      kind: axes.kind,
      theme: axes.theme,
      family: axes.family,
      status: axes.status,
      archived: Boolean(repo.archived),
      fork,
      upstream: fork ? (repo.parent?.full_name ?? null) : null,
      license: licenseField(repo.license),
    },
    thumb,
  }
  Object.assign(core.project, cardFields(core.project, repo.topics, snapshot.guideFile, snapshot.previewGuide, diag.list))
  return { core, diagnostics: diag.list }
}
