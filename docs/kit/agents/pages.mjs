// Builds the unified page model from site.config.mjs, landing/copy.mjs,
// content/docs/ and content/changelog/ for both twins and build-time parity checks.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { copy } from '../../landing/copy.mjs'
import { site } from '../../site.config.mjs'
import { siteUrl } from '../../site.mjs'
import { docsNav } from '../content.mjs'
import { family } from '../family.mjs'
import { classifyShell } from '../commands/classify.mjs'
import { pin } from '../commands/text.mjs'
import { latestStable, newest, releases } from '../releases.mjs'
import { sectionsOf, shellBlocksOf, split, toMarkdown } from './markdown.mjs'

const flat = value => String(value).replace(/\s+/g, ' ').trim()

export const urls = path => ({ url: `${siteUrl}${path}`, markdown: `${siteUrl}${path}index.md`, record: `${siteUrl}${path}index.json` })

const ref = (path, title) => path !== undefined && { title, ...urls(path) }

export function latestRef() {
  const release = latestStable()
  return release ? { version: release.version, title: release.title, ...urls(`changelog/${release.version}/`) } : null
}

function docSource(name) {
  for (const ext of ['.mdx', '.md']) {
    const file = join(process.cwd(), 'content', 'docs', `${name}${ext}`)
    if (existsSync(file)) return { file, mdx: ext === '.mdx', text: readFileSync(file, 'utf8') }
  }
  return null
}

async function docPages() {
  const groups = await docsNav()
  const items = groups.flatMap(group => group.items.map(item => ({ ...item, group: group.title })))
  return items.map((item, at) => {
    const path = item.href.replace(/^\//, '')
    const source = docSource(item.name)
    const { front, body } = split(source?.text || '')
    const heading = /^#\s+(.+)$/m.exec(body)?.[1]?.trim()
    const prev = items[at - 1]
    const next = items[at + 1]
    const shells = shellBlocksOf(body, { mdx: source?.mdx, front, source: `content/docs/${item.name}` })
    return {
      kind: 'doc',
      path,
      title: front.title || heading || item.title,
      description: front.description || `${item.title} — documentation for ${site.name} (${site.repo}).`,
      group: item.group,
      commands: shells.commands,
      templates: shells.templates,
      sessions: shells.sessions,
      sections: sectionsOf(body, { mdx: source?.mdx }),
      ...(Array.isArray(front.stop_if) && { stop_if: front.stop_if }),
      body: () => toMarkdown(body, { mdx: source?.mdx, front, dropHeading: Boolean(front.title || heading), source: `content/docs/${item.name}` }),
      neighbours: {
        previous: prev ? ref(prev.href.replace(/^\//, ''), prev.title) : null,
        next: next ? ref(next.href.replace(/^\//, ''), next.title) : null,
      },
    }
  })
}

function noteSource(version) {
  const file = ['.md', '.mdx'].map(ext => join(process.cwd(), 'content', 'changelog', `${version}${ext}`)).find(existsSync)
  return { text: file ? readFileSync(file, 'utf8') : '', mdx: Boolean(file?.endsWith('.mdx')) }
}

function releasePages(start) {
  const list = releases()
  const latestVersion = newest(list)
  return list.map((release, at) => {
    const note = noteSource(release.version)
    const { body } = split(note.text)
    const olderAdjacent = list[at + 1]
    const newerAdjacent = list[at - 1]
    const olderTagged = list.slice(at + 1).find(item => item.date)
    const shells = shellBlocksOf(body, { mdx: note.mdx, source: `content/changelog/${release.version}` })
    return {
      kind: 'release',
      path: `changelog/${release.version}/`,
      title: release.title,
      description: release.description,
      version: release.version,
      date: release.date,
      latest: Boolean(release.date) && release.version === latestVersion,
      ...(release.date && { github: `${site.github}/releases/tag/${release.version}` }),
      ...(release.date && olderTagged?.date && { since: olderTagged.version, compare: `${site.github}/compare/${olderTagged.version}...${release.version}` }),
      start: start ? { title: start.title, ...urls(start.path) } : null,
      commands: shells.commands,
      templates: shells.templates,
      sessions: shells.sessions,
      sections: release.sections,
      body: () => toMarkdown(body, { mdx: note.mdx, dropHeading: true, source: `content/changelog/${release.version}` }),
      neighbours: {
        older: olderAdjacent ? ref(`changelog/${olderAdjacent.version}/`, olderAdjacent.title) : null,
        newer: newerAdjacent ? ref(`changelog/${newerAdjacent.version}/`, newerAdjacent.title) : null,
        up: ref('changelog/', 'Releases'),
      },
    }
  })
}

function releasesPage() {
  return {
    kind: 'releases',
    path: 'changelog/',
    title: 'Releases',
    description: `Every release of ${site.name} (${site.repo}), newest first: contract changes, workflow inputs and showcase rules.`,
    commands: [],
    releases: releases().map(release => ({ version: release.version, title: release.title, date: release.date, description: release.description, ...urls(`changelog/${release.version}/`) })),
    neighbours: { up: ref('', site.name) },
  }
}

export const pinnedText = text => text && pin(text, latestStable()?.version)

// Only include genuine runnable CLI commands of the action in record.commands
// (exclude simulated `git push v1.2.0` triggers, templates with `<placeholder>`, and `acme/rocket` sample consumer commands).
function homeCommands() {
  const seen = new Set()
  const out = []
  const add = (title, run) => {
    const pinned = pinnedText(run)
    if (!pinned || seen.has(pinned) || classifyShell(pinned, 'sh') !== 'command') return
    seen.add(pinned)
    out.push({ run: pinned, section: flat(title) })
  }
  if (!site.wire.commandTemplate) add('Wire it once', site.wire.command)
  for (const mode of copy.sequence?.modes || []) {
    if (!mode.simulated && !mode.template && mode.command) add(copy.sequence.title, mode.command)
  }
  for (const channel of copy.bridge?.channels || []) {
    if (!channel.demo && !channel.template && channel.command) add(copy.bridge.title, channel.command)
  }
  return out
}

function homePage(docs) {
  return {
    kind: 'home',
    path: '',
    title: `${site.name} — ${flat(copy.hero.title)}`,
    description: copy.hero.lead,
    commands: homeCommands(),
    facts: (copy.pillars || []).map(p => ({ value: String(p.title), label: String(p.text ?? '') })),
    modes: (copy.sequence?.modes || []).filter(m => m.command).map(m => ({
      name: m.name,
      simulated: Boolean(m.simulated),
      template: Boolean(m.template),
      command: pinnedText(m.command),
      steps: (m.steps || []).map(step => `${step.gate}: ${step.note}`),
    })),
    channels: (copy.bridge?.channels || []).map(channel => ({
      name: channel.name,
      ...(channel.what && { what: channel.what }),
      url: channel.href,
      ...(channel.command && !channel.demo && { command: pinnedText(channel.command) }),
      ...(channel.command && channel.demo && { exampleCommand: pinnedText(channel.command) }),
    })),
    family: family.filter(item => item.slug !== site.slug).map(item => ({
      name: item.name,
      line: item.line || '',
      showcase: item.showcase.url,
      url: item.url,
    })),
    docs,
    neighbours: { next: docs[0] ? ref(docs[0].path, docs[0].title) : null },
  }
}

let cache = null

export async function sitePages() {
  if (cache) return cache
  const docs = await docPages()
  cache = [homePage(docs), ...docs, releasesPage(), ...releasePages(docs[0])]
  return cache
}

export async function pageAt(path) {
  return (await sitePages()).find(page => page.path === path) || null
}
