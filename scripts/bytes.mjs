// What the schema cannot see: the bytes of the records and the
// pictures next to the cards. cue vet checks the values; this checks that
// every entry and every card is in canonical bytes (two-space JSON, keys in
// order, ASCII with \uXXXX escapes from U+007F on, a final newline) and that
// thumb.png lies next to a card exactly when its thumb says so. It also
// holds the link and the packages of every card, and the install of every
// file of version, to what the rule of addresses and the entry give, with
// the fix in the message: the schema refuses them too, this says why.

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

import { installOf, linkOf, packagesOf } from './address.mjs'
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
  return [...problems, ...addressProblems(files, opaque)]
}

const REWRITE = 'vanity-action rewrite --hub . writes it'
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

// addressProblems holds each card's link and packages, and each file of
// version's install, to the rule of addresses and the entry, naming the
// fix. A card behind its entry is held to its link only: the catalog holds
// no packages of its tag.
export function addressProblems(files, opaque = new Set()) {
  const out = []
  const parse = (raw) => {
    try {
      const v = JSON.parse(Buffer.from(raw).toString('utf8'))
      return v && typeof v === 'object' && !Array.isArray(v) ? v : null
    } catch {
      return null
    }
  }
  const entries = new Map()
  for (const [path, raw] of files) {
    if (!ENTRY.test(path)) continue
    const e = parse(raw)
    if (e && typeof e.module === 'string') entries.set(e.module, e)
  }
  for (const [path, raw] of files) {
    const m = CARD.exec(path)
    if (!m || opaque.has(m[1])) continue
    const c = parse(raw)
    if (!c || c.schema !== CARD_SCHEMA) continue
    const tag = c.tag ?? null
    try {
      const want = linkOf({ module: c.module, mainPackages: c.main_packages, tag })
      if (c.link === undefined) out.push(`${path}: no link; ${REWRITE}, or publish ${m[1]} again`)
      else if (!same(c.link, want)) out.push(`${path}: link is not the one the rule of addresses gives for ${c.module} at ${tag ?? 'latest'}, ${JSON.stringify(want)}; ${REWRITE}`)
    } catch (err) {
      out.push(`${path}: no link can be made: ${err.message}`)
    }
    const e = entries.get(c.module)
    if (!e) continue
    const version = e.version ?? null
    if (tag !== version) {
      if (c.packages === undefined) out.push(`${path}: no packages, and the card is behind its entry ${version ?? '(no version)'}; publish ${m[1]}${version ? ` ${version}` : ''} again`)
      continue
    }
    try {
      const want = packagesOf(e.module, e.packages)
      if (c.packages === undefined) out.push(`${path}: no packages; ${REWRITE}, or publish ${m[1]} again`)
      else if (!same(c.packages, want)) out.push(`${path}: packages are not the ${want.length} of its entry modules/${e.module}.json; ${REWRITE}`)
    } catch (err) {
      out.push(`${path}: no packages can be listed: ${err.message}`)
    }
  }
  for (const [path, raw] of files) {
    const m = HISTORY.exec(path)
    if (!m || opaque.has(m[1])) continue
    const h = parse(raw)
    if (!h || h.schema !== 1) continue
    try {
      const want = installOf(h.module, h.main_packages, h.tag)
      if (h.install === undefined) out.push(`${path}: no install; ${REWRITE}`)
      else if (!same(h.install, want)) out.push(`${path}: install is not the commands of ${h.module} at ${h.tag}, ${JSON.stringify(want)}; ${REWRITE}`)
    } catch (err) {
      out.push(`${path}: no install can be made: ${err.message}`)
    }
  }
  return out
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
