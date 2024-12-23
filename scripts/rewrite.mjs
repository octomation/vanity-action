// vanity-action rewrite: the cards and the files of the history of a
// catalog checkout in the form of this version, in place, without the
// network. Each card of schema 1 gets packages, the packages of its entry
// when both are of one version, and its link, by the rule of addresses of
// scripts/address.mjs; each history/<name>/<tag>.json gets install, the
// commands that install its version. Every other field and every other file
// stay as they are: the entries byte for byte, the publisher and the profile
// of a card too.
//
//   vanity-action rewrite --hub DIR
//
// A card behind its entry is left as it is, named in the problems: the
// catalog does not hold the packages of its tag; publish that module again.
// So is a card of a newer schema, a card in the folder of another name or
// of a module without its entry, a folder that is not a catalog name, and
// anything that is not a regular file or a directory: rewrite follows no
// symbolic link, so it writes nothing outside DIR. Run vanity-action vet and
// cue vet after it: rewrite writes the form, the checks judge the catalog.

import { lstatSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { linkOf, packagesOf } from './address.mjs'
import { canonical, CARD_FILE, CARD_SCHEMA, CARDS } from './card.mjs'
import { MAX_NAME } from './entry.mjs'
import { UsageError } from './go.mjs'
import { HISTORY, HISTORY_SCHEMA, withInstall } from './history.mjs'

const NAME = /^[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)*$/
const VERSION_FILE = /^(v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*))\.json$/

const isName = (name) => NAME.test(name) && name.length <= MAX_NAME

// what a path is, never following a link: 'file', 'dir', 'none', or
// 'other' (a symbolic link, a device…)
function kindOf(path) {
  let st
  try {
    st = lstatSync(path)
  } catch {
    return 'none'
  }
  return st.isFile() ? 'file' : st.isDirectory() ? 'dir' : 'other'
}

const readObject = (path) => {
  try {
    const v = JSON.parse(readFileSync(path, 'utf8'))
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null
  } catch {
    return null
  }
}

// withLink is a card with packages and link after main_packages, in the
// order of the schema, every other key where it was.
export function withLink(card, packages, link) {
  const out = {}
  for (const [k, v] of Object.entries(card)) {
    if (k === 'packages' || k === 'link') continue
    out[k] = v
    if (k === 'main_packages') {
      out.packages = packages
      out.link = link
    }
  }
  return out
}

// rewriteCatalog rewrites the catalog checkout at root: { rewritten,
// problems }, the paths it wrote from the root, and one line for each file
// it left.
export function rewriteCatalog({ root }) {
  const top = kindOf(root)
  if (top === 'other') throw new UsageError(`--hub ${root}: not a directory (a symbolic link is not followed); give the catalog checkout itself`)
  if (top !== 'dir' || kindOf(join(root, 'modules')) !== 'dir') throw new UsageError(`--hub ${root}: no modules/ here: not the root of a catalog`)
  const rewritten = []
  const problems = []
  const write = (rel, value) => {
    const file = join(root, ...rel.split('/'))
    const bytes = canonical(value)
    if (readFileSync(file, 'utf8') === bytes) return
    writeFileSync(file, bytes)
    rewritten.push(rel)
  }
  // walk lists the regular files under base, relative to the root, in
  // order; anything that is neither a file nor a directory is named and
  // left, and never entered
  const walk = (base, out = []) => {
    const k = kindOf(join(root, ...base.split('/')))
    if (k === 'none') return out
    if (k !== 'dir') {
      problems.push(`${base}: not a directory; left as it is`)
      return out
    }
    for (const e of readdirSync(join(root, ...base.split('/'))).sort()) {
      const rel = `${base}/${e}`
      const ek = kindOf(join(root, ...rel.split('/')))
      if (ek === 'dir') walk(rel, out)
      else if (ek === 'file') out.push(rel)
      else problems.push(`${rel}: not a regular file or a directory; left as it is`)
    }
    return out
  }

  // the entries by module path: what a card's packages come from
  const entries = new Map()
  for (const rel of walk('modules')) {
    if (!rel.endsWith('.json')) continue
    const e = readObject(join(root, ...rel.split('/')))
    if (e && typeof e.module === 'string') entries.set(e.module, e)
  }

  for (const rel of walk(CARDS)) {
    if (!rel.endsWith(`/${CARD_FILE}`)) continue
    const name = rel.slice(CARDS.length + 1, -(CARD_FILE.length + 1))
    if (!isName(name)) {
      problems.push(`${rel}: ${name} is not a catalog name; left as it is`)
      continue
    }
    const card = readObject(join(root, ...rel.split('/')))
    if (!card) {
      problems.push(`${rel}: not a JSON object; left as it is`)
      continue
    }
    if (card.schema !== CARD_SCHEMA) {
      problems.push(`${rel}: schema ${JSON.stringify(card.schema ?? null)}, not ${CARD_SCHEMA}; left as it is`)
      continue
    }
    if (card.project?.name !== name) {
      problems.push(`${rel}: the card of ${JSON.stringify(card.project?.name ?? null)} in the folder of ${name}; left as it is`)
      continue
    }
    const entry = entries.get(card.module)
    if (!entry || entry.name !== name) {
      problems.push(`${rel}: no entry of ${JSON.stringify(card.module ?? null)} named ${name} under modules/; left as it is`)
      continue
    }
    if ((card.tag ?? null) !== (entry.version ?? null)) {
      problems.push(`${rel}: the card is of ${card.tag ?? '(no version)'}, its entry of ${entry.version ?? '(no version)'}, and the catalog holds no packages of the card's version; left as it is: publish ${entry.version ? `${name} ${entry.version}` : name} again`)
      continue
    }
    if (!Object.hasOwn(card, 'main_packages')) {
      problems.push(`${rel}: no main_packages; left as it is`)
      continue
    }
    try {
      write(rel, withLink(card, packagesOf(card.module, entry.packages), linkOf({ module: card.module, mainPackages: card.main_packages, tag: card.tag ?? null })))
    } catch (err) {
      problems.push(`${rel}: ${err.message}; left as it is`)
    }
  }

  for (const rel of walk(HISTORY)) {
    const slash = rel.lastIndexOf('/')
    const m = VERSION_FILE.exec(rel.slice(slash + 1))
    if (!m) continue
    const name = rel.slice(HISTORY.length + 1, slash)
    if (!isName(name)) {
      problems.push(`${rel}: ${name} is not a catalog name; left as it is`)
      continue
    }
    const h = readObject(join(root, ...rel.split('/')))
    if (!h || h.schema !== HISTORY_SCHEMA || h.tag !== m[1]) {
      problems.push(`${rel}: not a file of version ${m[1]} of schema ${HISTORY_SCHEMA}; left as it is`)
      continue
    }
    try {
      write(rel, withInstall(h))
    } catch (err) {
      problems.push(`${rel}: ${err.message}; left as it is`)
    }
  }
  return { rewritten, problems }
}
