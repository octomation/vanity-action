// What the contract cannot see in one record: the bytes of the records,
// the pictures next to the cards, how the entries, the cards, the files of
// the versions and the marks of a showcase agree with each other, and with
// ownership.yml, the names the showcase holds. cue vet
// checks each record against its definition (schema.mjs); this checks that every record is in canonical
// bytes (two-space JSON, keys in order, ASCII with \uXXXX escapes from U+007F
// on, a final newline), that thumb.png lies next to a card exactly when its
// thumb says so, and the rules across the files.

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

import { CARD_SCHEMA, canonical, packagesOf } from './card.mjs'
import { compareStable, format, isName, isStable } from './entry.mjs'
import { notesOf } from './history.mjs'
import { checkRecords, FILE as OWNERSHIP, MISSING, parseOwnership } from './ownership.mjs'

const ENTRY = /^modules\/.+\.json$/
const CARD = /^catalog\/(.+)\/index\.json$/
const PICTURE = /^catalog\/(.+)\/thumb\.png$/
const HISTORY = /^history\/(.+)\/(v[0-9]+\.[0-9]+\.[0-9]+)\.json$/
const REVOKED = /^revoked\/(.+)\.json$/

const parse = (raw) => {
  try {
    const v = JSON.parse(Buffer.from(raw).toString('utf8'))
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null
  } catch {
    return null
  }
}

// newer tells the bytes of a record of a contract newer than this action
// knows.
export function newer(raw) {
  const s = parse(raw)?.schema
  return Number.isInteger(s) && s > CARD_SCHEMA
}

// opaqueNames are the names whose card is of a newer contract: the card, its
// picture and its files of versions are kept as they are, not judged here.
export function opaqueNames(files) {
  const out = new Set()
  for (const [path, raw] of files) {
    const card = CARD.exec(path)
    if (card && newer(raw)) out.add(card[1])
  }
  return out
}

// checkBytes takes the files of a showcase, path to bytes, and returns the
// problems, one line each; [] when there is none.
export function checkBytes(files, opaque = opaqueNames(files)) {
  const problems = []
  const paths = new Set(files.keys())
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
    if (want !== bytes.toString('utf8')) problems.push(`${path}: not in canonical bytes: two-space JSON, keys in the order of the contract, a final newline`)
    const card = CARD.exec(path)
    if (card && value && typeof value === 'object') {
      const pic = `catalog/${card[1]}/thumb.png`
      if (value.thumb === 'thumb.png' && !paths.has(pic)) problems.push(`${path}: thumb is thumb.png, ${pic} is missing`)
      if (value.thumb === null && paths.has(pic)) problems.push(`${pic}: the card says thumb null`)
    }
  }
  for (const path of paths) {
    const pic = PICTURE.exec(path)
    if (pic && !paths.has(`catalog/${pic[1]}/index.json`)) problems.push(`${path}: no card next to it`)
  }
  return problems
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const older = (a, b) => isStable(a) && isStable(b) && compareStable(a, b) < 0

// agreement holds the records of a showcase to each other: a card lies at
// catalog/<its name>/ next to the public entry of its module, is of its
// entry's version or older, and at that version carries its commit and its
// packages; a file of a version lies next to the card of its name, of the
// same repository, of the entry's version or older, and at the card's
// version says what the card says; a mark keeps its entry and has no card;
// one card per module. The records are taken as they parse: their form is
// the contract's to judge. Whose a name is, ownership.yml says (owned).
export function agreement(files, opaque = opaqueNames(files)) {
  const out = []
  const entries = new Map()
  for (const [path, raw] of files) {
    if (!ENTRY.test(path)) continue
    const e = parse(raw)
    if (e && typeof e.module === 'string') entries.set(e.module, e)
  }
  const cards = new Map()
  const byModule = new Map()
  for (const [path, raw] of files) {
    const m = CARD.exec(path)
    if (!m || opaque.has(m[1])) continue
    const c = parse(raw)
    if (!c) continue
    const name = m[1]
    if (c.project?.name !== name) out.push(`${path}: the card of ${JSON.stringify(c.project?.name ?? null)} in the folder of ${name}`)
    cards.set(name, { path, card: c })
    if (byModule.has(c.module)) out.push(`${path}: a second card of ${c.module}, after ${byModule.get(c.module)}`)
    else byModule.set(c.module, path)
    const e = entries.get(c.module)
    if (!e) {
      out.push(`${path}: no entry modules/${c.module}.json of its module`)
      continue
    }
    if (e.name !== name) out.push(`${path}: its entry modules/${c.module}.json is named ${e.name}, not ${name}`)
    if (e.visibility !== 'public') out.push(`${path}: its module is ${e.visibility}; a card is public`)
    const tag = c.tag ?? null
    const version = e.version ?? null
    if (tag !== null && version === null) out.push(`${path}: the card is of ${tag}, its entry of no version`)
    if (tag !== null && version !== null && tag !== version && !older(tag, version)) out.push(`${path}: the card is of ${tag}, newer than its entry ${version}`)
    if (tag !== null && tag === version && c.sha !== e.commit) out.push(`${path}: sha ${c.sha} of ${tag}, its entry holds ${e.commit}`)
    if (tag === version) {
      let want = null
      try {
        want = packagesOf(e.module, e.packages)
      } catch {
        want = null
      }
      if (want && !same(c.packages, want)) out.push(`${path}: packages are not the ${want.length} of its entry modules/${e.module}.json; publish ${name} again`)
    }
  }
  for (const [path, raw] of files) {
    const m = HISTORY.exec(path)
    if (!m || opaque.has(m[1])) continue
    const h = parse(raw)
    if (!h) continue
    const [, name, tag] = m
    const held = cards.get(name)
    if (!held) {
      out.push(`${path}: no card catalog/${name}/index.json next to it`)
      continue
    }
    const c = held.card
    if (h.tag !== tag) out.push(`${path}: the file of ${h.tag} at the path of ${tag}`)
    if (c.tag === null || c.tag === undefined) out.push(`${path}: its card is of no version`)
    const e = entries.get(c.module)
    if (!e) continue
    const version = e.version ?? null
    if (version !== null && h.tag !== version && !older(h.tag, version)) out.push(`${path}: newer than its entry ${version}`)
    if (c.tag && h.tag === c.tag && c.tag === version) {
      const differ = ['profile', 'sha', 'published_at', 'slogan', 'links', 'written_by', 'module', 'main_packages'].filter((k) => !same(k === 'links' ? { release: h.links?.release } : h[k], k === 'links' ? { release: c.links?.release } : c[k]))
      if (differ.length) out.push(`${path}: differs from ${held.path} in ${differ.join(', ')}`)
    }
  }
  for (const [path, raw] of files) {
    const m = REVOKED.exec(path)
    if (!m) continue
    const r = parse(raw)
    if (!r) continue
    if (r.name !== m[1]) out.push(`${path}: the mark of ${JSON.stringify(r.name ?? null)} at the path of ${m[1]}`)
    const e = entries.get(r.module)
    if (!e) out.push(`${path}: no entry modules/${r.module}.json; a revoked module keeps its entry`)
    else if (e.name !== r.name) out.push(`${path}: its entry modules/${r.module}.json is named ${e.name}, not ${r.name}`)
    if (cards.has(r.name)) out.push(`${path}: ${r.name} is revoked and still has its card ${cards.get(r.name).path}`)
  }
  return out
}

// owned holds the records of a showcase to ownership.yml: the file is there,
// an empty one when the showcase holds no names, and keeps its grammar, every name with records (an entry, a card, a file
// of a version, a mark) has its line, and every record that carries a
// repository_id carries the line's. A line without records is a
// reservation. An entry carries no id: its line is required all the same,
// and so is the line of a card of a newer contract, whose id is not judged.
// A record that does not parse, or names no id, is its own check's to name.
export function owned(files, opaque = opaqueNames(files)) {
  const names = new Map()
  const add = (name, path, id) => {
    if (typeof name !== 'string' || !name) return
    if (!names.has(name)) names.set(name, [])
    names.get(name).push({ path, id: Number.isSafeInteger(id) && id > 0 ? id : undefined })
  }
  for (const [path, raw] of files) {
    if (ENTRY.test(path)) {
      const e = parse(raw)
      if (e) add(e.name, path, undefined)
      continue
    }
    const m = CARD.exec(path) || HISTORY.exec(path) || REVOKED.exec(path)
    if (m) add(m[1], path, REVOKED.test(path) || !opaque.has(m[1]) ? parse(raw)?.repository_id : undefined)
  }
  const raw = files.get(OWNERSHIP)
  // the file is always there: an empty one holds no names
  if (raw === undefined) return [MISSING]
  const { entries, problems } = parseOwnership(Buffer.from(raw).toString('utf8'), { isName })
  if (problems.length) return problems
  return checkRecords(entries, names)
}

// catalogWarnings names what the check lets pass but a maintainer should
// see: a card whose version has no file (a publication that did not write
// it), and a file of the card's version whose notes are not the note of the
// card's changelog neighbour.
export function catalogWarnings(files, opaque = opaqueNames(files)) {
  const out = []
  for (const [path, raw] of files) {
    const m = CARD.exec(path)
    if (!m || opaque.has(m[1])) continue
    const c = parse(raw)
    if (!c?.tag) continue
    const h = files.get(`history/${m[1]}/${c.tag}.json`)
    if (!h) {
      out.push(`${path}: the version ${c.tag} has no file history/${m[1]}/${c.tag}.json; publish it again`)
      continue
    }
    const v = parse(h)
    if (v && !same(v.notes ?? null, notesOf(c.neighbors))) out.push(`history/${m[1]}/${c.tag}.json: notes differ from the note of the changelog neighbour of the card`)
  }
  return out.sort()
}

// readCatalogDir reads modules/, catalog/, history/, revoked/ and
// ownership.yml of a showcase checkout; it refuses a directory without
// modules/, never answering "OK" for nothing. An ownership.yml that is not
// a regular file is read as a broken one.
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
  try {
    const st = statSync(join(root, OWNERSHIP))
    files.set(OWNERSHIP, st.isFile() ? readFileSync(join(root, OWNERSHIP)) : Buffer.from('not a regular file'))
  } catch {
    // none: the check of the showcase says so
  }
  for (const d of ['catalog', 'history', 'revoked']) {
    try {
      walk(join(root, d))
    } catch {
      // none yet
    }
  }
  return files
}
