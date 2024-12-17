// The card of a module and its place in the catalog: cards/<name>/index.json,
// with thumb.png next to it. schema/vanity.cue is the contract; this file
// only writes it. A card is the common core of the hubs' records (without
// icon: vanity carries none) and the fields of the channel, module and
// main_packages.

import { byteSort } from './entry.mjs'

export const CARDS = 'cards'
export const CARD_FILE = 'index.json'
export const PICTURE_FILE = 'thumb.png'
export const CARD_SCHEMA = 1

export const cardDir = (name) => `${CARDS}/${name}`
export const cardPath = (name) => `${cardDir(name)}/${CARD_FILE}`
export const picturePath = (name) => `${cardDir(name)}/${PICTURE_FILE}`

// mainPackagesOf turns the directories of the packages named main into the
// packages a user installs: the module root and cmd/<name>, full paths,
// sorted. A main package elsewhere is a tool of the module's development.
export function mainPackagesOf(module, dirs) {
  const kept = dirs.filter((d) => d === '' || /^\/cmd\/[A-Za-z0-9~+-][A-Za-z0-9._~+-]*$/.test(d)).filter((d) => !/^\/cmd\/(testdata|vendor)$/.test(d))
  return byteSort(new Set(kept.map((d) => `${module}${d}`)))
}

// card assembles a card in the order of the schema from a core block (as
// core.mjs builds it) and the fields the record adds.
export function card({ core, profile, publisher, name, module, mainPackages, neighbors }) {
  const c = {
    schema: CARD_SCHEMA,
    profile,
    repository_id: core.repository_id,
    repository: core.repository,
    tag: core.tag,
    sha: core.sha,
    published_at: core.published_at,
    slogan: core.slogan,
    links: { release: core.links.release },
    publisher,
    project: { name, ...core.project },
    thumb: core.thumb,
    module,
    main_packages: mainPackages,
  }
  // what the neighbours told at the publication, when anything
  if (neighbors) c.neighbors = neighbors
  return c
}

// preview is what check prints before the release: no
// profile, publisher, tag, sha, published_at, slogan or links.release, and
// the schema of the card does not apply to it.
export function preview({ core, name, module, mainPackages }) {
  return {
    repository_id: core.repository_id,
    repository: core.repository,
    project: { name, ...core.project },
    thumb: core.thumb,
    module,
    main_packages: mainPackages,
  }
}

// canonical is the one byte form of a card: two-space JSON in the key order
// it was built with, every character from U+007F on escaped as \uXXXX (a
// character outside the BMP as its surrogate pair), a final newline. Two runs
// on one snapshot write the same bytes.
export const canonical = (value) =>
  JSON.stringify(value, null, 2).replace(/[\u007f-￿]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`) + '\n'

// The fields describe rewrites in place on a published card of the current
// version: the repository, the release and
// the fields of REFRESHED_PROJECT. Everything else stays.
export const REFRESHED_PROJECT = ['about', 'emoji', 'url', 'kind', 'theme', 'family', 'status', 'archived', 'fork', 'upstream', 'license']

export function refreshed(held, core) {
  const project = { ...held.project }
  for (const k of REFRESHED_PROJECT) project[k] = core.project[k]
  return {
    ...held,
    repository: core.repository,
    published_at: core.published_at,
    slogan: core.slogan,
    links: { ...held.links, release: core.links.release },
    project,
  }
}
