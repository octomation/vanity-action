// history: one small file per version of a module in the showcase,
// history/<name>/<tag>.json. #VanityVersion of the contract (schema/hugs/)
// is the form; this file only builds it: the release of the version, the
// note of the release the changelog neighbour passed, who wrote it, the
// module and its packages main at that tag. No command: Hugs makes them.

import { TYPE } from './card.mjs'
import { CONTRACT } from './schema.mjs'

export const HISTORY = 'history'
export const HISTORY_SCHEMA = CONTRACT

export const historyPath = (name, tag) => `${HISTORY}/${name}/${tag}.json`
export const historyDir = (name) => `${HISTORY}/${name}`

// notesOf is the release note of a publication: the first changelog
// neighbour that names a note, { url, slogan }, or null.
export function notesOf(neighbors) {
  const n = (neighbors || []).find((x) => x?.type === 'changelog' && typeof x.notes === 'string')
  return n ? { url: n.notes, slogan: n.slogan ?? null } : null
}

// historyOf builds the version file of a card's tag, in the order of the
// contract. listedAt: when the version appeared in the showcase, null when
// unknown.
export function historyOf(card, { listedAt = null } = {}) {
  return {
    schema: HISTORY_SCHEMA,
    type: TYPE,
    profile: card.profile,
    repository_id: card.repository_id,
    tag: card.tag,
    sha: card.sha,
    published_at: card.published_at,
    listed_at: listedAt ?? null,
    slogan: card.slogan,
    links: { release: card.links.release },
    notes: notesOf(card.neighbors),
    written_by: card.written_by,
    module: card.module,
    main_packages: card.main_packages,
  }
}

// utcSecond formats a time in UTC to whole seconds, without fractions.
export const utcSecond = (iso) => new Date(iso).toISOString().replace(/\.\d{3}Z$/, 'Z')
