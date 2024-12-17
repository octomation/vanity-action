// What the schema cannot see: the bytes of the records and the
// pictures next to the cards. cue vet checks the values; this checks that
// every entry and every card is in canonical bytes (two-space JSON, keys in
// order, ASCII with \uXXXX escapes from U+007F on, a final newline) and that
// thumb.png lies next to a card exactly when its thumb says so.

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

import { CARD_SCHEMA, canonical } from './card.mjs'
import { format } from './entry.mjs'

const ENTRY = /^modules\/.+\.json$/
const CARD = /^cards\/(.+)\/index\.json$/
const PICTURE = /^cards\/(.+)\/thumb\.png$/
const HISTORY = /^history\/(.+)\/v[0-9]+\.[0-9]+\.[0-9]+\.json$/
const REVOKED = /^revoked\/.+\.json$/

// checkBytes takes the files of a catalog, path to bytes, and returns the
// problems, one line each; [] when there is none.
export function checkBytes(files) {
  const problems = []
  const paths = new Set(files.keys())
  // a card of a newer schema, with its picture, is kept as it is: its form
  // is not this action's to judge
  const opaque = new Set()
  for (const [path, raw] of files) {
    const card = CARD.exec(path)
    if (!card) continue
    try {
      const s = JSON.parse(Buffer.from(raw).toString('utf8')).schema
      if (Number.isInteger(s) && s > CARD_SCHEMA) opaque.add(card[1])
    } catch {
      // judged below
    }
  }
  for (const [path, raw] of files) {
    const bytes = Buffer.from(raw)
    if (!ENTRY.test(path) && !CARD.test(path) && !HISTORY.test(path) && !REVOKED.test(path)) continue
    if (CARD.test(path) && opaque.has(CARD.exec(path)[1])) continue
    if (HISTORY.test(path) && opaque.has(HISTORY.exec(path)[1])) continue
    if (bytes.some((b) => b >= 0x7f)) {
      problems.push(`${path}: not ASCII: characters from U+007F on are written as \\uXXXX`)
      continue
    }
    let value
    try {
      value = JSON.parse(bytes.toString('utf8'))
    } catch (err) {
      problems.push(`${path}: not JSON: ${err.message}`)
      continue
    }
    const want = ENTRY.test(path) ? format(value) : canonical(value)
    if (want !== bytes.toString('utf8')) problems.push(`${path}: not in canonical bytes: two-space JSON, keys in the order of the schema, a final newline`)
    const card = CARD.exec(path)
    if (card && value && typeof value === 'object') {
      const pic = `cards/${card[1]}/thumb.png`
      if (value.thumb === 'thumb.png' && !paths.has(pic)) problems.push(`${path}: thumb is thumb.png, ${pic} is missing`)
      if (value.thumb === null && paths.has(pic)) problems.push(`${pic}: the card says thumb null`)
    }
  }
  for (const path of paths) {
    const pic = PICTURE.exec(path)
    if (pic && !paths.has(`cards/${pic[1]}/index.json`)) problems.push(`${path}: no card next to it`)
  }
  return problems
}

// catalogWarnings names what the check lets pass but a maintainer should
// see: a card whose version has no file of history (a
// publisher on an old pin; the next publication on the new pin writes it),
// and a file of the card's version whose notes are not the card's
// neighbors.changelog.
export function catalogWarnings(files) {
  const out = []
  for (const [path, raw] of files) {
    const m = CARD.exec(path)
    if (!m) continue
    let c
    try {
      c = JSON.parse(Buffer.from(raw).toString('utf8'))
    } catch {
      continue
    }
    if (c?.schema !== CARD_SCHEMA || !c.tag) continue
    const h = files.get(`history/${m[1]}/${c.tag}.json`)
    if (!h) {
      out.push(`${path}: the version ${c.tag} has no file of history; publish again on the new pin`)
      continue
    }
    let v
    try {
      v = JSON.parse(Buffer.from(h).toString('utf8'))
    } catch {
      continue
    }
    if (JSON.stringify(v.notes ?? null) !== JSON.stringify(c.neighbors?.changelog ?? null)) out.push(`history/${m[1]}/${c.tag}.json: notes differ from neighbors.changelog of the card`)
  }
  return out.sort()
}

// readCatalogDir reads modules/, cards/ and history/ of a catalog checkout; it refuses
// a directory without modules/, never answering "OK" for nothing.
export function readCatalogDir(root) {
  const files = new Map()
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name)
      if (e.isDirectory()) walk(p)
      else if (e.isFile()) files.set(relative(root, p).split(sep).join('/'), readFileSync(p))
    }
  }
  try {
    if (!statSync(join(root, 'modules')).isDirectory()) throw new Error()
  } catch {
    return null
  }
  walk(join(root, 'modules'))
  for (const d of ['cards', 'history', 'revoked']) {
    try {
      walk(join(root, d))
    } catch {
      // none yet
    }
  }
  return files
}
