// Renders index.md, index.json and /llms.txt for every page of the site.
import { copy } from '../../landing/copy.mjs'
import { site } from '../../site.config.mjs'
import { siteUrl } from '../../site.mjs'
import { classifyShell } from '../commands/classify.mjs'
import { latestRef, pinnedText, sitePages, urls } from './pages.mjs'
import { historicalText, plain, releaseNotice, repoFile } from './words.mjs'

export const SCHEMA = 'schema/page.v1.json'
export const schemaUrl = () => `${siteUrl}${SCHEMA}`
export const llmsUrl = () => `${siteUrl}llms.txt`

const flat = value => (value == null ? '' : String(value).replace(/\s+/g, ' ').trim())
const link = (title, url) => `[${title}](${url})`
const fence = (command, lang = 'sh') => [`\`\`\`${lang}`, command, '```'].join('\n')

function head(page) {
  const { url, record } = urls(page.path)
  const lines = [`- Page: ${url}`, `- Facts: ${record}`]
  if (page.kind === 'release') {
    lines.push(`- Version: \`${page.version}\`${page.latest ? ', the latest release' : ''}`)
    if (page.date) lines.push(`- Date: ${page.date}`)
    if (page.github) lines.push(`- GitHub release: ${page.github}`)
    else lines.push('- Tag: not in this repository yet, so this note is not a release here')
    if (page.compare) lines.push(`- Changes since ${page.since}: ${page.compare}`)
  }
  const latest = latestRef()
  if (latest && page.version !== latest.version) lines.push(`- Latest release: ${link(latest.title, latest.markdown)}`)
  lines.push(`- Paired showcase: ${link(site.showcase.name, site.showcase.url)}`)
  lines.push(`- Site: ${link(site.name, `${siteUrl}index.md`)}, every page in ${llmsUrl()}`)
  return [`# ${page.title}`, page.description && `> ${flat(page.description)}`, lines.join('\n'), page.kind === 'release' && noticeOf(page)].filter(Boolean).join('\n\n')
}

function noticeOf(page) {
  const notice = releaseNotice(page.version, page.start, Boolean(page.date))
  return `> **Note:** ${notice.before}${page.start ? link(notice.title, page.start.markdown) : ''}${notice.after}`
}

const NAMES = { previous: 'Previous', next: 'Next', older: 'Older', newer: 'Newer', up: 'Up' }

function beside(page) {
  const lines = Object.entries(page.neighbours || {})
    .filter(([, item]) => item)
    .map(([way, item]) => `- ${NAMES[way]}: ${link(item.title, item.markdown)}`)
  return lines.length ? `## Pages beside this one\n\n${lines.join('\n')}` : ''
}

function homeBody(page) {
  const parts = []
  const start = page.docs[0]
  const agents = page.docs.find(doc => doc.path === 'docs/agents/')
  const wireCmd = pinnedText(site.wire.command)
  const isWireTemplate = Boolean(site.wire.commandTemplate) || classifyShell(wireCmd, 'sh') !== 'command'
  const emitted = new Set(isWireTemplate ? [] : [wireCmd])
  if (page.facts.length) parts.push(page.facts.map(fact => `- **${fact.value}** — ${fact.label}`).join('\n'))
  parts.push(
    [
      '## Wire it once',
      `Template workflow step for \`.github/workflows/cd.hub.yml\` (replace \`<sha>\` with the release commit SHA and adapt any \`<...>\` placeholders)${isWireTemplate ? ' and preflight template:' : ' and read-only preflight check:'}`,
      fence(pinnedText(site.wire.uses), 'yaml'),
      ...(site.wire.usesNote ? [flat(site.wire.usesNote)] : []),
      fence(wireCmd, isWireTemplate ? 'sh template' : 'sh'),
      ...(site.wire.note ? [flat(site.wire.note)] : []),
      [
        start && `Follow ${link(start.title, urls(start.path).markdown)} for full setup.`,
        `A coding agent reads ${link('AGENTS.md', repoFile('AGENTS.md'))} first${agents ? `, then ${link(agents.title, urls(agents.path).markdown)}` : ''}.`,
      ]
        .filter(Boolean)
        .join(' '),
    ]
      .filter(Boolean)
      .join('\n\n'),
  )
  if (copy.sequence && page.modes.length) {
    parts.push(
      [
        `## ${flat(copy.sequence.title)}`,
        flat(copy.sequence.lead),
        ...page.modes.map(mode => {
          let cmdLine = ''
          if (mode.simulated) {
            cmdLine = `Simulated gate walkthrough (example trigger \`${mode.command}\` on sample project \`acme/rocket\`):`
          } else if (mode.template) {
            cmdLine = `**${mode.name}** (template — substitute placeholders before running: \`${mode.command}\`):`
          } else if (emitted.has(mode.command)) {
            cmdLine = `**${mode.name}** (uses preflight command \`${mode.command}\` above):`
          } else {
            emitted.add(mode.command)
            cmdLine = fence(mode.command, 'sh')
          }
          return [cmdLine, mode.steps.length && mode.steps.map(step => `- ${step}`).join('\n')].filter(Boolean).join('\n\n')
        }),
      ]
        .filter(Boolean)
        .join('\n\n'),
    )
  }
  if (copy.bridge && page.channels.length) {
    parts.push(
      [
        `## ${flat(copy.bridge.title)}`,
        flat(copy.bridge.lead),
        ...page.channels.map(channel => {
          let cmdFence = ''
          if (channel.command && !emitted.has(channel.command)) {
            emitted.add(channel.command)
            cmdFence = fence(channel.command, 'sh')
          }
          return [
            `- ${link(channel.name, channel.url)}${channel.what ? `: ${channel.what}.` : ''}${channel.exampleCommand ? ` Example consumer command for sample package \`acme/rocket\`: \`${channel.exampleCommand}\`.` : ''}`,
            cmdFence,
          ]
            .filter(Boolean)
            .join('\n\n')
        }),
        flat(copy.bridge.note),
      ]
        .filter(Boolean)
        .join('\n\n'),
    )
  }
  if (copy.agents?.lead) {
    parts.push(['## For agents', flat(copy.agents.lead), copy.agents.prompt && `A request a person can give an agent:\n\n> ${flat(copy.agents.prompt)}`].filter(Boolean).join('\n\n'))
  }
  parts.push(['## Documentation', page.docs.map(doc => `- ${link(doc.title, urls(doc.path).markdown)}: ${flat(doc.description)}`).join('\n')].join('\n\n'))
  const latest = latestRef()
  if (latest) parts.push(['## Releases', `The latest release is ${link(latest.title, latest.markdown)}. ${link('Every release', urls('changelog/').markdown)}.`].join('\n\n'))
  if (page.family.length) parts.push(['## Peer Hugs Actions channels', page.family.map(item => `- ${link(item.name, item.url)} → ${link('showcase', item.showcase)}: ${item.line}`).join('\n')].join('\n\n'))
  return parts.join('\n\n')
}

function releasesBody(page) {
  if (!page.releases.length) return 'No release is tagged yet.'
  return page.releases.map(release => `- ${link(release.title, release.markdown)}${release.date ? `, ${release.date}` : ' (not tagged yet)'}. ${flat(release.description)}`).join('\n')
}

export function markdownOf(page) {
  const body = page.kind === 'home' ? homeBody(page) : page.kind === 'releases' ? releasesBody(page) : page.body()
  return `${[head(page), body, beside(page)].filter(Boolean).join('\n\n')}\n`
}

const refOut = item => item && { title: item.title, url: item.url, markdown: item.markdown }

export function recordOf(page) {
  const { url, markdown } = urls(page.path)
  const latest = latestRef()
  const record = {
    $schema: schemaUrl(),
    kind: page.kind,
    title: page.title,
    description: flat(page.description),
    url,
    markdown,
    site: {
      name: site.name,
      url: siteUrl,
      repository: site.github,
      agents: repoFile('AGENTS.md'),
      showcase: site.showcase.url,
      llms: llmsUrl(),
    },
    latest_release: latest && { version: latest.version, url: latest.url, markdown: latest.markdown },
  }
  if (page.kind === 'release') {
    const isTagged = Boolean(page.date)
    const notice = releaseNotice(page.version, page.start, isTagged)
    Object.assign(record, {
      version: page.version,
      date: page.date || null,
      latest: page.latest,
      tagged: isTagged,
      ...(page.github && { github: page.github }),
      ...(page.compare && { since: page.since, compare: page.compare }),
      historical: isTagged,
      notice: historicalText(notice),
      ...(page.start && { current: page.start.url }),
    })
  }
  if (page.kind === 'home') {
    const wireCmd = pinnedText(site.wire.command)
    const isWireTemplate = Boolean(site.wire.commandTemplate) || classifyShell(wireCmd, 'sh') !== 'command'
    Object.assign(record, {
      wire: {
        uses: pinnedText(site.wire.uses),
        command: wireCmd,
        ...(isWireTemplate && { template: true }),
        ...(site.wire.usesNote && { uses_note: flat(site.wire.usesNote) }),
        ...(site.wire.note && { note: flat(site.wire.note) }),
      },
      facts: page.facts,
      channels: page.channels.map(({ exampleCommand, ...rest }) => rest),
      family: page.family,
      docs: page.docs.map(doc => ({ title: doc.title, group: doc.group, ...urls(doc.path) })),
    })
  }
  if (page.kind === 'doc') record.group = page.group
  if (page.kind === 'releases') record.releases = page.releases.map(release => ({ version: release.version, title: release.title, date: release.date || null, url: release.url, markdown: release.markdown }))
  record.commands = page.commands
  if (page.sections) record.sections = page.sections
  if (page.stop_if) record.stop_if = page.stop_if.map(rule => ({ condition: plain(rule.condition), action: plain(rule.action) }))
  record.neighbours = Object.fromEntries(Object.entries(page.neighbours || {}).map(([way, item]) => [way, refOut(item) || null]))
  return record
}

export async function llmsTxt() {
  const pages = await sitePages()
  const home = pages.find(page => page.kind === 'home')
  const item = page => `- ${link(page.title, urls(page.path).markdown)}${page.description ? `: ${flat(page.description)}` : ''}`
  const docs = pages.filter(page => page.kind === 'doc')
  const groups = [...new Set(docs.map(page => page.group))]
  const parts = [
    `# ${site.name}`,
    `> ${flat(site.description)}`,
    [
      `Every page of this site has a Markdown twin, \`index.md\`, and a record of its facts, \`index.json\`, next to it. The records follow the JSON Schema ${schemaUrl()}.`,
      `The repository is ${site.github} (paired showcase: ${site.showcase.url}); a coding agent reads its ${link('AGENTS.md', repoFile('AGENTS.md'))} first.`,
    ].join(' '),
    ['## Start', item(home)].join('\n\n'),
    ...groups.map(group => [`## Documentation: ${group}`, docs.filter(page => page.group === group).map(item).join('\n')].join('\n\n')),
    ['## Releases', pages.filter(page => page.kind === 'releases' || page.kind === 'release').map(item).join('\n')].join('\n\n'),
    [
      '## Ecosystem',
      [
        `- ${link('Repository', site.github)}: source of ${site.name} and its bundled agent skill`,
        `- ${link('AGENTS.md', repoFile('AGENTS.md'))}: repository rules and release workflow`,
        `- ${link(site.showcase.name, site.showcase.url)}: the live showcase this action publishes into`,
        `- ${link('Hugs', 'https://hugs.octolab.net/')}: the family front door across all five showcases`,
      ].join('\n'),
    ].join('\n\n'),
  ]
  return `${parts.join('\n\n')}\n`
}
