// Release notes of the action, read from content/changelog/v*.md, newest first.
// Tag dates come from git refs when present in the checkout.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const NOTES = join(process.cwd(), 'content', 'changelog')

function tagDate(version) {
  try {
    const out = execFileSync('git', ['for-each-ref', '--format=%(creatordate:short) %(creatordate:iso-strict)', `refs/tags/${version}`], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
    const [date, time] = out.split(' ')
    return /^\d{4}-\d{2}-\d{2}$/.test(date) ? { date, time } : { date: null, time: null }
  } catch {
    return { date: null, time: null }
  }
}

function read(file) {
  const version = file.replace(/\.mdx?$/, '')
  const text = readFileSync(join(NOTES, file), 'utf8')
  const front = /^---\n([\s\S]*?)\n---/.exec(text)?.[1] || ''
  const field = name => {
    const value = new RegExp(`^${name}:\\s*(.+)$`, 'm').exec(front)?.[1]?.trim()
    return value?.replace(/^(["'])(.*)\1$/, '$2')
  }
  const heading = /^#\s+(.+)$/m.exec(text)?.[1]?.trim() || version
  const title = field('title') || heading
  const body = text.replace(/^---\n[\s\S]*?\n---/, '').replace(/^#\s+.+$/m, '')
  const first = body
    .split(/\n\s*\n/)
    .map(part => part.trim())
    .find(part => part && !part.startsWith('#') && !part.startsWith('!') && !part.startsWith('```'))
  const cleanFirst = (first || '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
  return {
    version,
    title,
    slogan: title.replace(/^v[\d.]+(?:-[0-9A-Za-z.-]+)?\s+[—–-]\s+/, ''),
    description: field('description') || cleanFirst || `Release ${version}.`,
    sections: [...body.matchAll(/^##\s+(.+)$/gm)].map(match => match[1].replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/`([^`]+)`/g, '$1')),
    ...tagDate(version),
  }
}

let cache = null

export function releases() {
  if (cache) return cache
  const order = (a, b) => b.version.localeCompare(a.version, 'en', { numeric: true })
  cache = (existsSync(NOTES) ? readdirSync(NOTES) : [])
    .filter(file => /^v\d+\.\d+\.\d+.*\.mdx?$/.test(file))
    .map(read)
    .sort(order)
  return cache
}

export const stable = version => /^v\d+\.\d+\.\d+$/.test(version || '')

// Only git-tagged releases count as released versions; untagged draft notes stay unpinned.
export const latest = () => releases().find(release => release.date) || null
export const newest = list => list.find(release => release.date)?.version || null
export const latestStable = () => releases().find(release => stable(release.version) && release.date) || null

export const NO_RELEASE = '_none'
export const versionParams = () => (releases().length ? releases().map(release => ({ version: release.version })) : [{ version: NO_RELEASE }])
