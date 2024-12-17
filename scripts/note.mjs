// What a project provides, read the way octomation/changelog-action reads
// it: the release note (its heading and the description in its front
// matter), the picture, and the card in the repository's description on
// GitHub. A port of changelog-action's scripts/note.mjs (v0.1.0): the card of
// a module takes the same picture and description as its announcement, and
// cd checks this repository's own note and picture with the same rules
// before a release (scripts/release-note.mjs). Keep them in step.

import { RefusedError } from './go.mjs'

export const MAX_SLOGAN = 48
export const MAX_DESCRIPTION = 400
export const MAX_PICTURE = 2 * 1024 * 1024
// the sizes of the picture: 2× the og:image standard for HiDPI, or the
// standard itself; both are 40:21
export const PICTURE_SIZES = [
  [2400, 1260],
  [1200, 630],
]

const refuse = (message) => {
  throw new RefusedError(message)
}

// oneLine collapses every run of whitespace to one space: the schema keeps
// one-line texts with single spaces.
export const oneLine = (s) => s.replace(/\s+/g, ' ').trim()

// frontMatter reads the flat `key: value` lines between the leading `---`
// fences, as release.mjs of the projects does: values may be quoted, nothing
// nests. title and description, the keys the announcement takes, must be
// plain one-line values: a block scalar, a null or a broken quote is refused
// rather than read as text. Other keys, and lines that are not a flat
// `key: value` (lists, continuations), are not the action's business and are
// skipped. Returns { fields, body }; at names the note in messages.
export const KEYS = ['title', 'description']

export function frontMatter(text, at = 'the release note') {
  const src = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const m = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(src)
  if (!m) return { fields: {}, body: src }
  const fields = {}
  for (const line of m[1].split('\n')) {
    const kv = /^([A-Za-z_][\w.-]*):(?:\s+(.*))?$/.exec(line)
    if (!kv || !KEYS.includes(kv[1])) continue
    let value = (kv[2] ?? '').trim()
    if (/^[>|[{&*!]/.test(value) || /^(null|~)$/i.test(value) || (value.startsWith("'") && !/^'.*'$/.test(value))) {
      refuse(`${at}: ${kv[1]} must be a plain one-line value, not ${value}`)
    }
    if (value.startsWith('"')) {
      try {
        value = JSON.parse(value)
      } catch {
        refuse(`${at}: ${kv[1]} is not a valid double-quoted string; use single quotes or escape it`)
      }
      if (typeof value !== 'string') refuse(`${at}: ${kv[1]} is not a string`)
    } else if (/^'.*'$/.test(value)) value = value.slice(1, -1).replace(/''/g, "'")
    if (/[\p{Cc}\u2028\u2029]/u.test(value.replace(/[\t\n]/g, ' '))) refuse(`${at}: ${kv[1]} holds a control character`)
    fields[kv[1]] = value
  }
  return { fields, body: src.slice(m[0].length) }
}

// headingLine finds the first level-one heading of a Markdown body outside
// fenced code: { title, index } with the index of its line, or null.
export function headingLine(body) {
  const lines = body.split('\n')
  // the fence open: its character and length; a closing fence is the same
  // character, at least as long, with nothing after it
  let fence = null
  for (let i = 0; i < lines.length; i++) {
    const f = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(lines[i])
    if (fence) {
      if (f && f[1][0] === fence[0] && f[1].length >= fence.length && !f[2].trim()) fence = null
      continue
    }
    if (f) {
      fence = f[1]
      continue
    }
    const m = /^#\s+(.+?)(?:\s+#+)?\s*$/.exec(lines[i])
    if (m) return { title: m[1], index: i }
  }
  return null
}

export const heading = (body) => headingLine(body)?.title ?? null

const DASH = /\s+[—–-]\s+/

// sloganOf splits a title "vX.Y.Z — Slogan." at its first dash into the tag
// and the slogan; the record keeps the slogan without its closing period, an
// ellipsis stays.
export function sloganOf(title, tag) {
  const m = DASH.exec(title)
  if (!m || title.slice(0, m.index) !== tag) return null
  return oneLine(title.slice(m.index + m[0].length)).replace(/([^.])\.$/, '$1')
}

// readNote checks the release note of a tag and returns { title, slogan,
// description, body }: body is what follows the heading. at names the note
// in messages: "owner/repo vX.Y.Z docs/…/vX.Y.Z.md".
export function readNote(text, { tag, at }) {
  const { fields, body } = frontMatter(text, at)
  const h = headingLine(body)
  if (!h) refuse(`${at}: no heading; the note starts with "# ${tag} — Slogan."`)
  const slogan = sloganOf(h.title, tag)
  if (slogan === null) refuse(`${at}: the heading "${h.title}" is not "${tag} — Slogan."`)
  if (!slogan) refuse(`${at}: the heading has no slogan after "${tag} —"`)
  if ([...slogan].length > MAX_SLOGAN) refuse(`${at}: the slogan "${slogan}" is ${[...slogan].length} characters, the limit is ${MAX_SLOGAN}`)
  if (fields.title !== undefined && fields.title !== h.title) refuse(`${at}: the title "${fields.title}" of the front matter differs from the heading "${h.title}"`)
  let description = fields.description === undefined ? null : oneLine(fields.description)
  if (description === '') description = null
  if (description !== null && [...description].length > MAX_DESCRIPTION) {
    refuse(`${at}: the description is ${[...description].length} characters, the limit is ${MAX_DESCRIPTION}`)
  }
  const rest = body.split('\n').slice(h.index + 1).join('\n').replace(/^\n+/, '')
  return { title: h.title, slogan, description, body: rest }
}

// checkPicture returns the problems of a picture: a PNG of one of
// PICTURE_SIZES and at most MAX_PICTURE.
export function checkPicture(bytes) {
  const b = Buffer.from(bytes)
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  if (b.length < 24 || !b.subarray(0, 8).equals(sig) || b.toString('ascii', 12, 16) !== 'IHDR') return ['not a PNG']
  const errors = []
  if (b.length > MAX_PICTURE) errors.push(`larger than ${MAX_PICTURE / 1024 / 1024} MiB`)
  const width = b.readUInt32BE(16)
  const height = b.readUInt32BE(20)
  if (width > 0x7fffffff || height > 0x7fffffff) return ['not a PNG (IHDR size out of range)']
  if (!PICTURE_SIZES.some(([w, h]) => w === width && h === height)) {
    errors.push(`${width}x${height} is not ${PICTURE_SIZES.map(([w, h]) => `${w}x${h}`).join(' or ')}`)
  }
  return errors
}

// emojiFits tells whether the schema takes an emoji: at most 8 code points,
// no letters, digits, spaces or controls (ℹ️ is a letter to Unicode).
export const emojiFits = (e) => [...e].length <= 8 && !/[\p{L}\p{N}\p{Z}\p{Cc}]/u.test(e)

// cardOf reads the card of a project from the description of its repository,
// "<emoji> <text>": the emoji is the first grapheme when it is a pictograph.
// dropped is an emoji the schema would refuse, left out of the card.
export function cardOf(description) {
  const text = oneLine(description ?? '')
  if (!text) return { emoji: null, about: null }
  const [first] = new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(text)
  const grapheme = first.segment
  if (/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(grapheme)) {
    const about = text.slice(grapheme.length).trim() || null
    return emojiFits(grapheme) ? { emoji: grapheme, about } : { emoji: null, about, dropped: grapheme }
  }
  return { emoji: null, about: text }
}
