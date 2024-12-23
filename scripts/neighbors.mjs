// neighbors: the links of the other hubs that publish lays into the card.
// The four hub actions accept a link by the same rules:
//
//   - the input is empty, not JSON or not an object: no neighbors, one warning;
//   - only the neighbours the catalog declares are kept; its own channel, an
//     undeclared channel and an unknown field of a link go without a word;
//   - url is required: an https URL, one line, at most 2048 characters; a
//     link without a good one is dropped whole, with a warning;
//   - install is a list of { id, command }: an element without a string id
//     is dropped with a warning, one of an id outside the open list is
//     skipped without a word, one of a known id with a bad command (not one
//     line of at most 512 characters) is dropped with a warning; not a list,
//     install is dropped with a warning;
//   - life, the commands of an installed package that brew gives (upgrade,
//     remove, and start and stop of a service), is a list of { role,
//     command } read the same way: an element without a string role is
//     dropped with a warning, one of another role skipped without a word, a
//     bad command dropped with a warning;
//   - each fact is optional, and a bad one is dropped alone, with a warning;
//   - then the link is cut to the fields the catalog declares for that
//     neighbour.
//
// The order of the keys is fixed, so two runs write the same bytes.

import { isLine, isURL, runes } from './core.mjs'

// The neighbours of the vanity catalog and the fields it takes.
export const DECLARED = {
  brew: ['url', 'install', 'life', 'service'],
  changelog: ['url', 'slogan'],
  install: ['url', 'install', 'since'],
  skills: ['url', 'skills'],
}
export const CHANNELS = ['brew', 'changelog', 'install', 'skills', 'vanity']
// The command ids of the open list; an unknown one is skipped.
export const COMMAND_IDS = ['brew', 'curl', 'wget', 'go-install', 'go-get', 'claude', 'codex', 'skills', 'binary']
// The roles of the commands of the life of an installed package; another
// one is skipped.
export const LIFE_ROLES = ['upgrade', 'remove', 'start', 'stop']

const URL_MAX = 2048
const COMMAND_MAX = 512
const SERVICE_URL_MAX = 512
// since is a stable tag; the leading zeros the catalog's #Tag refuses are
// refused here too, so an accepted fact never fails the card
const STABLE = /^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/
const PLATFORM = /^[a-z0-9]+\/[a-z0-9_]+$/
const SKILL = /^[a-z0-9]+(-[a-z0-9]+)*$/
const SKILL_MAX = 64
const PACKAGE = /^[a-z0-9]+([.@+-][a-z0-9]+)*$/
const isSlogan = (s) => isLine(s) && runes(s) <= 48 && !/(^|[^.])\.$/.test(s)
const isList = (v, re) => Array.isArray(v) && v.length > 0 && v.every((s) => typeof s === 'string' && re.test(s)) && new Set(v).size === v.length

// The facts a link may carry, each a check of its value; any channel's link
// is checked by the same table before it is cut to the declared fields.
export const FACTS = {
  since: (v) => typeof v === 'string' && STABLE.test(v),
  platforms: (v) => isList(v, PLATFORM),
  skills: (v) => isList(v, SKILL) && v.every((s) => s.length <= SKILL_MAX),
  name: (v) => typeof v === 'string' && PACKAGE.test(v),
  service: (v) => typeof v === 'boolean',
  service_url: (v) => isLine(v) && runes(v) <= SERVICE_URL_MAX,
  slogan: isSlogan,
}

const isLinkURL = (v) => isURL(v) && v.length <= URL_MAX

// commands keeps the well-formed commands of known ids, in their order;
// null when none is left or the value is not a list.
function commands(list, warn, at) {
  if (!Array.isArray(list)) {
    warn(`${at}.install is not a list; dropped`)
    return null
  }
  const kept = []
  for (const c of list) {
    if (!c || typeof c !== 'object' || Array.isArray(c) || typeof c.id !== 'string') {
      warn(`${at}.install: an element without an id; dropped`)
      continue
    }
    // an element of an id outside the open list is skipped without a word
    if (!COMMAND_IDS.includes(c.id)) continue
    if (!isLine(c.command) || runes(c.command) > COMMAND_MAX) {
      warn(`${at}.install: the ${c.id} command is not one line of at most ${COMMAND_MAX} characters; dropped`)
      continue
    }
    kept.push({ id: c.id, command: c.command })
  }
  return kept.length ? kept : null
}

// life keeps the well-formed commands of known roles, in their order; null
// when none is left or the value is not a list.
function life(list, warn, at) {
  if (!Array.isArray(list)) {
    warn(`${at}.life is not a list; dropped`)
    return null
  }
  const kept = []
  for (const c of list) {
    if (!c || typeof c !== 'object' || Array.isArray(c) || typeof c.role !== 'string') {
      warn(`${at}.life: an element without a role; dropped`)
      continue
    }
    if (!LIFE_ROLES.includes(c.role)) continue
    if (!isLine(c.command) || runes(c.command) > COMMAND_MAX) {
      warn(`${at}.life: the ${c.role} command is not one line of at most ${COMMAND_MAX} characters; dropped`)
      continue
    }
    kept.push({ role: c.role, command: c.command })
  }
  return kept.length ? kept : null
}

// accept checks one link by the rules every hub shares: the url, the
// install and life commands and every fact; null when the url is bad.
function accept(l, warn, at) {
  if (!isLinkURL(l.url)) {
    warn(`${at} has no https url of one line and at most ${URL_MAX} characters; the link is dropped`)
    return null
  }
  const n = { url: l.url }
  if (l.install !== undefined) {
    const c = commands(l.install, warn, at)
    if (c) n.install = c
  }
  if (l.life !== undefined) {
    const c = life(l.life, warn, at)
    if (c) n.life = c
  }
  for (const [fact, ok] of Object.entries(FACTS)) {
    if (l[fact] === undefined) continue
    if (ok(l[fact])) n[fact] = l[fact]
    else warn(`${at}.${fact} is not valid; dropped`)
  }
  return n
}

// neighborsOf turns the links input (a JSON text or an object) into the
// neighbors of the card, or null when nothing is left. Nothing left is no
// warning of its own: the own channel and undeclared ones go without a word,
// and a link that was dropped has warned already.
export function neighborsOf(links, warn = () => {}) {
  if (links === undefined || links === null || (typeof links === 'string' && links.trim() === '')) {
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
    const accepted = accept(l, warn, at)
    if (!accepted) continue
    // cut to the declared fields, in the order of the schema
    const n = {}
    for (const field of DECLARED[channel]) if (accepted[field] !== undefined) n[field] = accepted[field]
    out[channel] = n
  }
  return Object.keys(out).length ? out : null
}
