// history: one small file per version of a module in the catalog,
// history/<name>/<tag>.json. The common part of the four
// channels and the fields of vanity, module, main_packages and install: the
// commands that install exactly that version, go install <package>@<tag> or
// go get <module>@<tag>, by installOf of scripts/address.mjs, the code of
// the card's link. schema/vanity.cue (#History) is the contract; this file
// only builds and merges it.

import { installOf } from './address.mjs'

export const HISTORY = 'history'
export const HISTORY_SCHEMA = 1

export const historyPath = (name, tag) => `${HISTORY}/${name}/${tag}.json`
export const historyDir = (name) => `${HISTORY}/${name}`

// notesOf is the release note of a publication: the changelog link it was
// given, { url, slogan }, or undefined.
export const notesOf = (neighbors) => (neighbors?.changelog ? { ...neighbors.changelog } : undefined)

// historyOf builds the version file of a card's tag, in the order of the
// schema. listedAt: when the version appeared in the catalog, or undefined
// when unknown (no field). held: the file already there, whose tag, sha and
// listed_at stay: repository_id, tag, sha and listed_at do not change on a
// republication.
export function historyOf(card, { listedAt, held } = {}) {
  const listed = held ? held.listed_at : listedAt
  const notes = notesOf(card.neighbors)
  const h = {
    schema: HISTORY_SCHEMA,
    profile: card.profile,
    repository_id: card.repository_id,
    tag: card.tag,
    sha: card.sha,
    published_at: card.published_at,
  }
  if (listed) h.listed_at = listed
  h.slogan = card.slogan
  h.links = { release: card.links.release }
  if (notes) h.notes = notes
  h.publisher = card.publisher
  h.module = card.module
  h.main_packages = card.main_packages
  h.install = installOf(card.module, card.main_packages, card.tag)
  return h
}

// withInstall is a file of a version with its install, every other key as
// it was: what rewrite makes of a file of vanity-action v0.2.1 or earlier.
export function withInstall(h) {
  const out = {}
  for (const [k, v] of Object.entries(h)) if (k !== 'install') out[k] = v
  out.install = installOf(h.module, h.main_packages, h.tag)
  return out
}

// utcSecond formats a time in UTC to whole seconds, without fractions.
export const utcSecond = (iso) => new Date(iso).toISOString().replace(/\.\d{3}Z$/, 'Z')
