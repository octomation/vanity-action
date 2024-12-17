// neighbors: the links of the other hubs that publish lays into the card
//. The vanity catalog declares four neighbours and
// the fields it takes from each; every other channel, its own link, an
// unknown field and an unknown command id are dropped without a word; a bad
// fact drops alone, a link without a good url drops whole, each with a
// warning. The order of the keys is fixed, so two runs write the same bytes.

import { isLine, isURL, runes } from './core.mjs'

// The neighbours of the vanity catalog and the fields it takes.
export const DECLARED = {
  brew: ['url', 'install', 'service'],
  changelog: ['url', 'slogan'],
  install: ['url', 'install', 'since'],
  skills: ['url', 'skills'],
}
export const CHANNELS = ['brew', 'changelog', 'install', 'skills', 'vanity']
// The command ids of the open list; an unknown one is skipped.
export const COMMAND_IDS = ['brew', 'curl', 'go-install', 'go-get', 'claude', 'codex', 'skills', 'binary']

const STABLE = /^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/
const SKILL = /^[a-z0-9]+(-[a-z0-9]+)*$/
const isSlogan = (s) => isLine(s) && runes(s) <= 48 && !/(^|[^.])\.$/.test(s)

// The facts: each a check of its value.
const FACTS = {
  service: (v) => typeof v === 'boolean',
  since: (v) => typeof v === 'string' && STABLE.test(v),
  skills: (v) => Array.isArray(v) && v.length > 0 && v.every((s) => typeof s === 'string' && SKILL.test(s)) && new Set(v).size === v.length,
  slogan: isSlogan,
}

// commands keeps the well-formed commands of known ids, in their order;
// null when none is left or the value is not a list.
function commands(list, warn, at) {
  if (!Array.isArray(list)) {
    warn(`${at}.install is not a list; dropped`)
    return null
  }
  const kept = []
  for (const c of list) {
    if (!c || typeof c !== 'object' || typeof c.id !== 'string') {
      warn(`${at}.install: a command without an id; dropped`)
      continue
    }
    if (!COMMAND_IDS.includes(c.id)) continue
    if (!isLine(c.command)) {
      warn(`${at}.install: the ${c.id} command is not one line; dropped`)
      continue
    }
    kept.push({ id: c.id, command: c.command })
  }
  return kept.length ? kept : null
}

// neighborsOf turns the links input (a JSON text or an object) into the
// neighbors of the card, or null with a warning when nothing is left.
export function neighborsOf(links, warn = () => {}) {
  if (links === undefined || links === null || links === '') {
    warn('links: none given; the card has no neighbors')
    return null
  }
  let value = links
  if (typeof links === 'string') {
    try {
      value = JSON.parse(links)
    } catch {
      warn('links: not JSON; the card has no neighbors')
      return null
    }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    warn('links: not a JSON object; the card has no neighbors')
    return null
  }
  const out = {}
  for (const channel of Object.keys(DECLARED).sort()) {
    const l = value[channel]
    if (l === undefined || l === null) continue
    const at = `links.${channel}`
    if (typeof l !== 'object' || Array.isArray(l)) {
      warn(`${at} is not an object; dropped`)
      continue
    }
    if (!isURL(l.url)) {
      warn(`${at} has no https url; the link is dropped`)
      continue
    }
    const n = { url: l.url }
    for (const field of DECLARED[channel]) {
      if (field === 'url' || l[field] === undefined) continue
      if (field === 'install') {
        const c = commands(l.install, warn, at)
        if (c) n.install = c
        continue
      }
      if (FACTS[field](l[field])) n[field] = l[field]
      else warn(`${at}.${field} is not valid; dropped`)
    }
    out[channel] = n
  }
  if (!Object.keys(out).length) {
    warn('links: no link of a declared neighbour (brew, changelog, install, skills); the card has no neighbors')
    return null
  }
  return out
}
