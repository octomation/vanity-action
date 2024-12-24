// The card of a module and its place in the showcase:
// catalog/<name>/index.json, with thumb.png next to it. #VanityRecord of the
// contract (schema/hugs/) is the form; this file only writes it. A card is
// the common core of a record (without icon: vanity carries none), the
// neighbours the publisher passed and the facts of the channel: module,
// main_packages and packages. It holds facts only: the pages and the
// commands of a module are made by Hugs from them.

import { byteSort } from './entry.mjs'
import { UsageError } from './go.mjs'
import { CONTRACT } from './schema.mjs'

export const CARDS = 'catalog'
export const CARD_FILE = 'index.json'
export const PICTURE_FILE = 'thumb.png'
export const CARD_SCHEMA = CONTRACT
export const TYPE = 'vanity'

export const cardDir = (name) => `${CARDS}/${name}`
export const cardPath = (name) => `${cardDir(name)}/${CARD_FILE}`
export const picturePath = (name) => `${cardDir(name)}/${PICTURE_FILE}`

// a path inside a module: "" for the root, else /<segment>...
const INSIDE = /^(\/[A-Za-z0-9._~+-]+)*$/

// mainPackagesOf turns the directories of the packages named main into the
// packages a user installs: the module root and cmd/<name>, full paths,
// sorted. A main package elsewhere is a tool of the module's development.
export function mainPackagesOf(module, dirs) {
  const kept = dirs.filter((d) => d === '' || /^\/cmd\/[A-Za-z0-9~+-][A-Za-z0-9._~+-]*$/.test(d)).filter((d) => !/^\/cmd\/(testdata|vendor)$/.test(d))
  return byteSort(new Set(kept.map((d) => `${module}${d}`)))
}

// packagesOf turns the paths of an entry's packages ("" the module root, then
// /<dir>...) into the full import paths a card lists, in the entry's order,
// which is sorted.
export function packagesOf(module, paths) {
  if (typeof module !== 'string' || !module) throw new UsageError(`module ${JSON.stringify(module ?? null)}: not a module path`)
  if (!Array.isArray(paths) || paths[0] !== '') throw new UsageError(`packages of ${module}: a list that starts with "", the module root`)
  return paths.map((p) => {
    if (typeof p !== 'string' || !INSIDE.test(p) || p.split('/').some((s) => s === '.' || s === '..')) {
      throw new UsageError(`package ${JSON.stringify(p ?? null)} of ${module}: not a path inside the module`)
    }
    return `${module}${p}`
  })
}

// card assembles a card in the order of the contract from a core block (as
// core.mjs builds it) and the fields the record adds. packages: the paths of
// the packages of the entry the card stands next to ("" first), at the
// card's tag. neighbors: the links to the neighbours, [] when none.
export function card({ core, profile, writtenBy, name, module, mainPackages, packages, neighbors = [] }) {
  return {
    schema: CARD_SCHEMA,
    type: TYPE,
    profile,
    repository_id: core.repository_id,
    repository: core.repository,
    tag: core.tag,
    sha: core.sha,
    published_at: core.published_at,
    slogan: core.slogan,
    links: { release: core.links.release },
    written_by: writtenBy,
    project: { name, ...core.project },
    neighbors,
    thumb: core.thumb,
    module,
    main_packages: mainPackages,
    packages: packagesOf(module, packages),
  }
}

// preview is what check prints before the release: no profile, written_by,
// tag, sha, published_at, slogan, links.release or neighbors, and the
// contract does not apply to it. packages are the card's, of the tag the
// release will get, by the same code as publish.
export function preview({ core, name, module, mainPackages, packages }) {
  return {
    repository_id: core.repository_id,
    repository: core.repository,
    project: { name, ...core.project },
    thumb: core.thumb,
    module,
    main_packages: mainPackages,
    packages: packagesOf(module, packages),
  }
}

// canonical is the one byte form of a record: two-space JSON in the key order
// it was built with, every character from U+007F on escaped as \uXXXX (a
// character outside the BMP as its surrogate pair), a final newline. Two runs
// on one snapshot write the same bytes.
export const canonical = (value) =>
  JSON.stringify(value, null, 2).replace(/[\u007f-￿]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`) + '\n'
