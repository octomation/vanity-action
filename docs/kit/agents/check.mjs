// Build-time verification of the AI-native surface for static exports:
// checks HTML <-> index.md <-> index.json parity, JSON Schema validity,
// shell block classification & /bin/sh -n syntax on runnable commands,
// legacy URL redirect bridges, BASE_PATH link containment, Atom feed + git tag
// alignment, stop_if tables, and every local link + llms.txt.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { site } from '../../site.config.mjs'
import { classifyShell, validateRunnableCommand } from '../commands/classify.mjs'
import { CHOOSE, plain, STOP_HEAD } from './words.mjs'

const dist = process.argv[2] || 'dist'
const siteUrl = (process.env.SITE_URL || 'http://localhost:3000').replace(/\/*$/, '/')
const base = (process.env.BASE_PATH || '').replace(/\/$/, '')
const origin = new URL(siteUrl).origin
const prefix = new URL(siteUrl).pathname
const SCHEMA = `${siteUrl}schema/page.v1.json`
const FEED = `${siteUrl}changelog/feed.xml`
const LEGACY_SLUGS = new Set([site.indexDoc, ...(site.legacyDocs || [])].filter(Boolean))

const errors = []
const fail = (where, message) => {
  errors.push(`${where}: ${message}`)
}

const read = file => readFileSync(join(dist, file), 'utf8')

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
const decode = text =>
  text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, code) => {
    if (code[0] !== '#') return ENTITIES[code.toLowerCase()] ?? all
    return String.fromCodePoint(code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10))
  })
const squash = text => text.replace(/\s+/g, ' ').trim()
const inline = text =>
  text
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(`+)(.*?)\1/g, (_, ticks, code) => code.trim())
    .replace(/(\*\*|__|\*|_|~~)(?=\S)(.+?)(?<=\S)\1/g, '$2')
    .replace(/\\([\\`*_{}\[\]()#+\-.!|<>~])/g, '$1')
const headingKey = text => squash(text).replace(/\u2014|\u2013|-{2,3}/g, '—').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"')
const textOf = html => squash(decode(html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '').replace(/<[^>]+>/g, '')))
const attrs = tag => Object.fromEntries([...tag.matchAll(/([a-zA-Z-:]+)(?:="([^"]*)")?/g)].slice(1).map(([, name, value = '']) => [name.toLowerCase(), decode(value)]))
const tags = (html, name) => [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, 'gi'))].map(match => attrs(match[0]))
const ids = html => new Set([...html.matchAll(/\sid="([^"]+)"/g)].map(match => decode(match[1])))

function pages(dir = '') {
  const out = []
  for (const name of readdirSync(join(dist, dir))) {
    const rel = dir ? `${dir}/${name}` : name
    if (statSync(join(dist, rel)).isDirectory()) {
      if (!dir && (['_next', '404', '_not-found', 'schema', 'art'].includes(name) || LEGACY_SLUGS.has(name))) continue
      out.push(...pages(rel))
    } else if (name === 'index.html') out.push(dir ? `${dir}/` : '')
  }
  return out
}

function target(href, from) {
  let url
  try {
    url = new URL(href, `${siteUrl}${from}`)
  } catch {
    return null
  }
  if (url.origin !== origin) return null
  const path = decodeURIComponent(url.pathname)
  if (!path.startsWith(prefix)) {
    return { escaped: true, pathname: path }
  }
  return { path: path.slice(prefix.length), hash: decodeURIComponent(url.hash.slice(1)) }
}

function file(path) {
  const candidates = path === '' || path.endsWith('/') ? [`${path}index.html`] : [path, `${path}.html`, `${path}/index.html`]
  return candidates.find(item => existsSync(join(dist, item)) && statSync(join(dist, item)).isFile()) || null
}

const htmlCache = new Map()
const htmlOf = path => {
  if (!htmlCache.has(path)) htmlCache.set(path, existsSync(join(dist, path)) ? read(path) : '')
  return htmlCache.get(path)
}

let checked = 0

function follow(href, from, where) {
  const to = target(href, from)
  if (!to) return
  checked++
  if (to.escaped) return fail(where, `${href} (${to.pathname}) escapes site base path ${prefix}`)
  const found = file(to.path)
  if (!found) return fail(where, `${href} leads to no file`)
  if (!to.hash) return
  const page = found.endsWith('index.md') ? found.replace(/index\.md$/, 'index.html') : found
  if (page.endsWith('.html') && !ids(htmlOf(page)).has(to.hash)) fail(where, `${href}: no #${to.hash} on the page`)
}

const fits = (value, schema, root, at) => {
  const sub = []
  validate(value, schema, root, at, sub)
  return !sub.length
}

function validate(value, schema, root, at, out) {
  if (schema.$ref) return validate(value, root.$defs[schema.$ref.replace('#/$defs/', '')], root, at, out)
  for (const part of schema.allOf || []) validate(value, part, root, at, out)
  if (schema.if && fits(value, schema.if, root, at) && schema.then) validate(value, schema.then, root, at, out)
  if (schema.oneOf) {
    const count = schema.oneOf.filter(option => fits(value, option, root, at)).length
    if (count !== 1) out.push(`${at}: fits ${count} of the options of oneOf`)
    return
  }
  const kind = value === null ? 'null' : Array.isArray(value) ? 'array' : Number.isInteger(value) ? 'integer' : typeof value
  if (schema.type) {
    const types = [].concat(schema.type)
    if (!types.includes(kind) && !(kind === 'integer' && types.includes('number'))) return out.push(`${at}: ${kind} is not ${types.join(' or ')}`)
  }
  if ('const' in schema && value !== schema.const) out.push(`${at}: ${JSON.stringify(value)} is not ${JSON.stringify(schema.const)}`)
  if (schema.enum && !schema.enum.includes(value)) out.push(`${at}: ${JSON.stringify(value)} is not one of ${schema.enum.join(', ')}`)
  if (kind === 'string') {
    if (schema.minLength && value.length < schema.minLength) out.push(`${at}: shorter than ${schema.minLength}`)
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) out.push(`${at}: does not match ${schema.pattern}`)
  }
  if (kind === 'object') {
    for (const name of schema.required || []) if (!(name in value)) out.push(`${at}: no ${name}`)
    for (const [name, item] of Object.entries(value)) {
      const sub = schema.properties?.[name] ?? schema.additionalProperties
      if (sub === false) out.push(`${at}: ${name} is not allowed`)
      else if (sub && sub !== true) validate(item, sub, root, `${at}.${name}`, out)
    }
  }
  if (kind === 'array' && schema.items) value.forEach((item, i) => validate(item, schema.items, root, `${at}[${i}]`, out))
}

const schemas = new Map()
function schemaAt(url, where) {
  if (url !== SCHEMA) return fail(where, `$schema is ${url || 'missing'}, not ${SCHEMA}`)
  const to = target(url, '')
  const found = to && !to.escaped && file(to.path)
  if (!found) return fail(where, `$schema ${url} is not published by the site`)
  if (!schemas.has(found)) schemas.set(found, JSON.parse(read(found)))
  return schemas.get(found)
}

const lines = text => text.split('\n').map(line => line.trim()).join('\n').trim()
const htmlShellByKind = (html, shellKind) =>
  [...html.matchAll(new RegExp(`<figure class="code" data-shell="${shellKind}"[\\s\\S]*?<pre[^>]*>([\\s\\S]*?)<\\/pre>`, 'g'))].map(match =>
    lines(decode(match[1].replace(/<[^>]+>/g, ''))),
  )

const fences = md =>
  [...md.split('\n').map(line => line.replace(/^\s*(?:>\s?)*\s*/, '')).join('\n').matchAll(/^```[^\n]*\n([\s\S]*?)\n```$/gm)].map(match => lines(match[1]))

const CMD_LANGS = new Set(['sh', 'shell', 'bash', 'zsh'])
function mdShellFences(md) {
  const commands = []
  const templates = []
  const sessions = []
  const clean = md.split('\n').map(line => line.replace(/^\s*(?:>\s?)*\s*/, '')).join('\n')
  for (const match of clean.matchAll(/^```([^\n]*)\n([\s\S]*?)\n```$/gm)) {
    const info = match[1].trim().split(/\s+/).filter(Boolean)
    const lang = info[0] || ''
    const meta = info.slice(1).join(' ')
    const body = lines(match[2])
    if (lang === 'console') sessions.push(body)
    else if (CMD_LANGS.has(lang) && meta === 'template') templates.push(body)
    else if (CMD_LANGS.has(lang)) commands.push(body)
  }
  return { commands, templates, sessions }
}

const stopRows = html => {
  const table = [...html.matchAll(/<table\b[\s\S]*?<\/table>/g)].map(match => match[0]).find(item => textOf(/<th\b[^>]*>([\s\S]*?)<\/th>/i.exec(item)?.[1] || '') === STOP_HEAD[0])
  if (!table) return null
  return [...table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(row => [...row[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(cell => textOf(cell[1]))).filter(row => row.length)
}
const mdStopRows = md => {
  const all = md.split('\n')
  const at = all.findIndex(line => /^\|/.test(line) && line.split('|').map(cell => cell.trim()).filter(Boolean)[0] === STOP_HEAD[0])
  if (at === -1) return null
  const rows = []
  for (const line of all.slice(at + 2)) {
    if (!line.startsWith('|')) break
    rows.push(line.replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(cell => squash(plain(cell.replace(/\\([|\\`*_[\]<>#])/g, '$1')))))
  }
  return rows
}
const ruleRows = rules => (rules || []).map(rule => [squash(plain(rule.condition)), squash(plain(rule.action))])
const KIND = path => (path === '' ? 'home' : path === 'changelog/' ? 'releases' : path.startsWith('changelog/') ? 'release' : 'doc')
const mdLinks = md => {
  const prose = md.replace(/^```[\s\S]*?^```$/gm, '').replace(/`[^`\n]*`/g, '')
  const bare = [...prose.matchAll(/(?<!\]\()\bhttps?:\/\/[^\s)>\]]+/g)].map(match => match[0].replace(/[.,;:]+$/, ''))
  return [...[...prose.matchAll(/\]\((\S+?)\)/g)].map(match => match[1]), ...bare]
}
const sameList = (a, b) => a.length === b.length && a.every((item, i) => item === b[i])

function checkShellSyntax(command, where) {
  try {
    execFileSync('/bin/sh', ['-n'], { input: command, stdio: ['pipe', 'pipe', 'pipe'] })
  } catch (err) {
    const detail = (err.stderr ? err.stderr.toString('utf8') : err.message).trim().split('\n')[0]
    fail(where, `command in commands[].run fails /bin/sh -n (${detail}): ${JSON.stringify(command.split('\n')[0])}`)
  }
}

function checkRunnableSafety(command, where) {
  const reason = validateRunnableCommand(command)
  if (reason) fail(where, `${reason}: ${JSON.stringify(command.split('\n')[0])}`)
}

function checkPage(path) {
  const where = `/${path}`
  const html = htmlOf(`${path}index.html`)
  const url = `${siteUrl}${path}`
  const expectedMdHref = `${prefix}${path}index.md`
  const expectedJsonHref = `${prefix}${path}index.json`

  const links = tags(html.slice(0, html.indexOf('</head>')), 'link')
  const alternate = type => links.find(link => link.rel === 'alternate' && link.type === type)?.href
  if (links.find(link => link.rel === 'canonical')?.href !== url) fail(where, `canonical is not ${url}`)
  if (alternate('text/markdown') !== `${url}index.md`) fail(where, 'no rel=alternate text/markdown to its index.md')
  if (alternate('application/json') !== `${url}index.json`) fail(where, 'no rel=alternate application/json to its index.json')
  if (links.find(link => link.rel === 'describedby')?.href !== `${siteUrl}llms.txt`) fail(where, 'no rel=describedby to llms.txt')
  if ((path === '' || path === 'changelog/') && alternate('application/atom+xml') !== FEED) fail(where, `no rel=alternate application/atom+xml to ${FEED}`)
  for (const link of links.filter(item => ['alternate', 'describedby', 'canonical'].includes(item.rel))) follow(link.href, path, `${where} <link rel=${link.rel}>`)

  if (!file(`${path}index.md`) || !file(`${path}index.json`)) return fail(where, 'no index.md or index.json next to the page')
  const md = read(`${path}index.md`)
  let record
  try {
    record = JSON.parse(read(`${path}index.json`))
  } catch (error) {
    return fail(`${where}index.json`, `not JSON: ${error.message}`)
  }

  const schema = schemaAt(record.$schema || '', `${where}index.json`)
  if (schema) {
    const problems = []
    validate(record, schema, schema, 'record', problems)
    problems.forEach(problem => fail(`${where}index.json`, problem))
  }
  if (record.url !== url || record.markdown !== `${url}index.md`) fail(`${where}index.json`, 'url or markdown is not the address of the page')
  if (record.kind !== KIND(path)) fail(`${where}index.json`, `kind is ${record.kind}, the page is a ${KIND(path)}`)

  const title = decode(/<title>([\s\S]*?)<\/title>/.exec(html)?.[1] || '')
  if (title !== record.title && title !== `${record.title} · ${record.site?.name}`) fail(where, `<title> "${title}" is not "${record.title}"`)
  const description = squash(tags(html, 'meta').find(meta => meta.name === 'description')?.content || '')
  if (description !== squash(record.description)) fail(where, 'meta description differs from record.description')
  if (md.split('\n')[0] !== `# ${record.title}`) fail(`${where}index.md`, `first line is not "# ${record.title}"`)
  if (record.description && !squash(md).includes(`> ${squash(record.description)}`)) fail(`${where}index.md`, 'twin does not quote description')
  const bodyHtml = html.slice(html.indexOf('<body'))
  const text = textOf(bodyHtml)
  if (record.kind === 'doc' || record.kind === 'home') {
    const h1 = textOf(/<h1\b[^>]*>([\s\S]*?)<\/h1>/.exec(html)?.[1] || '')
    if (h1 !== squash(record.title)) fail(where, `H1 "${h1}" is not "${squash(record.title)}"`)
  }

  // Verify every aria-controls attribute points to an existing element id on the page
  const pageIds = ids(html)
  for (const [, targetId] of bodyHtml.matchAll(/\saria-controls="([^"]+)"/g)) {
    for (const id of decode(targetId).split(/\s+/).filter(Boolean)) {
      if (!pageIds.has(id)) fail(where, `aria-controls="${id}" points to missing id on page`)
    }
  }

  // Verify every same-origin anchor link targeting index.md / index.json carries the exact base path
  for (const anchor of tags(bodyHtml, 'a')) {
    if (!anchor.href) continue
    let resolved
    try {
      resolved = new URL(anchor.href, `${siteUrl}${path}`)
    } catch {
      continue
    }
    if (resolved.origin !== origin) continue
    if (resolved.pathname.endsWith('/index.md')) {
      if (resolved.pathname !== expectedMdHref) fail(where, `twin link "${anchor.href}" resolves to ${resolved.pathname}, expected ${expectedMdHref}`)
    }
    if (resolved.pathname.endsWith('/index.json')) {
      if (resolved.pathname !== expectedJsonHref) fail(where, `record link "${anchor.href}" resolves to ${resolved.pathname}, expected ${expectedJsonHref}`)
    }
  }

  const shownCommands = htmlShellByKind(html, 'command')
  const shownTemplates = htmlShellByKind(html, 'template')
  const shownSessions = htmlShellByKind(html, 'session')
  const written = fences(md)
  const mdShell = mdShellFences(md)

  record.commands = (record.commands || []).map(command => (typeof command === 'object' && command ? command : { run: String(command) }))
  const runs = record.commands.map(command => command.run)
  const runLines = runs.map(lines)

  for (const command of runs) {
    if (classifyShell(command, 'sh') !== 'command') {
      fail(`${where}index.json`, `non-runnable template or transcript in commands[].run: ${JSON.stringify(command.split('\n')[0])}`)
    }
    checkRunnableSafety(command, `${where}index.json`)
    checkShellSyntax(command, `${where}index.json`)
  }

  if (record.kind === 'home') {
    const props = decode(html).replace(/\\"/g, '"')
    for (const command of runs) if (!text.includes(squash(command)) && !props.includes(command)) fail(where, `command "${command}" of record is not on the page`)
  } else {
    if (!sameList(shownCommands, runLines)) {
      fail(where, `runnable commands of page and record differ: ${JSON.stringify(shownCommands.filter(item => !runLines.includes(item)).concat(runLines.filter(item => !shownCommands.includes(item))))}`)
    }
    if (!sameList(shownTemplates, mdShell.templates)) {
      fail(where, `template blocks of page and twin differ`)
    }
    if (!sameList(shownSessions, mdShell.sessions)) {
      fail(where, `session blocks of page and twin differ`)
    }
  }
  if (!sameList(mdShell.commands, runLines)) {
    fail(`${where}index.md`, `runnable shell blocks of twin differ from record commands: ${JSON.stringify(mdShell.commands.filter(item => !runLines.includes(item)).concat(runLines.filter(item => !mdShell.commands.includes(item))))}`)
  }
  if (record.wire) {
    if (record.wire.template) {
      if (runs.includes(record.wire.command)) fail(`${where}index.json`, 'template wire.command must not be in runnable commands')
    } else if (!runs.includes(record.wire.command)) {
      fail(`${where}index.json`, 'wire.command is not among commands')
    }
  }
  for (const channel of record.channels || []) if (channel.command && !runs.includes(channel.command)) fail(`${where}index.json`, `command of ${channel.name} is not among commands`)

  const headings = new Set([...html.matchAll(/<h[1-4]\b[^>]*>([\s\S]*?)<\/h[1-4]>/g)].map(match => headingKey(textOf(match[1].replace(/<a [^>]*class="hash"[\s\S]*?<\/a>/g, '')))))
  const mdHeadings = new Set([...md.matchAll(/^#{1,4} (.+)$/gm)].map(match => headingKey(inline(match[1]))))
  for (const command of record.commands) {
    const name = `"${command.run.split('\n')[0]}"`
    if (command.section && ((record.kind !== 'home' && !headings.has(headingKey(command.section))) || !mdHeadings.has(headingKey(command.section)))) fail(`${where}index.json`, `section "${command.section}" of ${name} is not a heading of the page and twin`)
    if (command.tab) {
      if (!command.tabs?.includes(command.tab)) fail(`${where}index.json`, `tab of ${name} is not among tabs`)
      if (!text.includes(command.tab)) fail(where, `tab "${command.tab}" of ${name} is not on the page`)
      if (!md.includes(`**${command.tab}**`) || !md.includes(`${CHOOSE} ${command.tabs.join(', ')}.`)) fail(`${where}index.md`, `twin does not offer tab "${command.tab}"`)
    }
  }
  for (const command of runs) if (!written.includes(lines(command))) fail(`${where}index.md`, `command "${command.split('\n')[0]}" is not in a code block of twin`)

  if (record.kind === 'release') {
    const version = path.split('/')[1]
    const h1 = textOf(/<h1\b[^>]*>([\s\S]*?)<\/h1>/.exec(html)?.[1] || '')
    if (record.version !== version) fail(`${where}index.json`, `version is ${record.version}, page is ${version}`)
    if (!h1.startsWith(version)) fail(where, `H1 "${h1}" does not name ${version}`)
    if (!md.includes(`- Version: \`${version}\``)) fail(`${where}index.md`, `version ${version} is not in twin`)
    if (record.date && !md.includes(`- Date: ${record.date}`)) fail(`${where}index.md`, `date ${record.date} is not in twin`)
    if (record.compare && !md.includes(record.compare)) fail(`${where}index.md`, 'twin does not link changes since previous version')
    if (record.since && !text.includes(`Changes since ${record.since}`)) fail(where, `page does not link changes since ${record.since}`)
    if (record.tagged !== Boolean(record.date)) fail(`${where}index.json`, 'tagged disagrees with date')
    if (record.historical !== record.tagged) fail(`${where}index.json`, `historical=${record.historical} disagrees with tagged=${record.tagged}`)
    if (!record.notice) fail(`${where}index.json`, 'no release notice')
    else {
      if (record.tagged && !record.notice.includes('as it was released')) fail(`${where}index.json`, 'tagged release notice does not state historical release status')
      if (!record.tagged && record.notice.includes('as it was released')) fail(`${where}index.json`, 'untagged draft notice claims it was already released')
      if (!text.includes(squash(record.notice))) fail(where, 'release notice of record is not on page')
      const leadSentence = record.notice.split(' To wire a repository now')[0]
      if (!squash(md).includes(squash(leadSentence))) fail(`${where}index.md`, 'release notice of record is not in twin')
    }
  }
  if (record.kind === 'home' && record.latest_release && !text.includes(record.latest_release.version)) fail(where, `latest release ${record.latest_release.version} is not on page`)

  const rules = ruleRows(record.stop_if)
  const shownRules = stopRows(html)
  const writtenRules = mdStopRows(md)
  if (record.stop_if || shownRules || writtenRules) {
    const differ = rows => {
      if (!rows) return 'no table of stop rules'
      const at = [...Array(Math.max(rows.length, rules.length)).keys()].find(i => rows[i]?.[0] !== rules[i]?.[0] || rows[i]?.[1] !== rules[i]?.[1])
      return at === undefined ? null : `row ${at + 1}: ${JSON.stringify(rows[at] || null)} ≠ ${JSON.stringify(rules[at] || null)}`
    }
    const pageDiff = differ(shownRules)
    const twinDiff = differ(writtenRules)
    if (pageDiff) fail(where, `stop rules of page differ from stop_if of record, ${pageDiff}`)
    if (twinDiff) fail(`${where}index.md`, `stop rules of twin differ from stop_if of record, ${twinDiff}`)
  }

  for (const anchor of tags(html, 'a')) if (anchor.href) follow(anchor.href, path, where)
  for (const href of mdLinks(md)) follow(href, path, `${where}index.md`)
  const addresses = [
    record.url,
    record.markdown,
    record.site?.url,
    record.site?.llms,
    record.latest_release?.url,
    record.latest_release?.markdown,
    record.current,
    ...Object.values(record.neighbours || {}).flatMap(item => (item ? [item.url, item.markdown] : [])),
    ...(record.docs || []).flatMap(item => [item.url, item.markdown, item.record]),
    ...(record.releases || []).flatMap(item => [item.url, item.markdown]),
  ]
  for (const href of addresses.filter(Boolean)) follow(href, path, `${where}index.json`)
  return record
}

function checkLegacyRedirects() {
  for (const slug of LEGACY_SLUGS) {
    const rel = `${slug}/index.html`
    const where = `/${slug}/`
    if (!existsSync(join(dist, rel))) {
      fail(where, `missing legacy redirect page ${rel}`)
      continue
    }
    const dest = slug === site.indexDoc ? 'docs/' : `docs/${slug}/`
    const expectedCanonical = `${siteUrl}${dest}`
    const html = htmlOf(rel)
    const links = tags(html.slice(0, html.indexOf('</head>')), 'link')
    const canonical = links.find(link => link.rel === 'canonical')?.href
    if (canonical !== expectedCanonical) fail(where, `legacy redirect canonical "${canonical}" is not "${expectedCanonical}"`)
    if (!html.includes('window.location.search + window.location.hash')) fail(where, 'legacy redirect does not preserve query and hash')
    for (const anchor of tags(html, 'a')) if (anchor.href) follow(anchor.href, `${slug}/`, where)
  }
}

function checkReleaseTagsAndFeed(records) {
  const versionOrder = (a, b) => b.version.localeCompare(a.version, 'en', { numeric: true })
  const releaseRecords = records.filter(r => r && r.kind === 'release').sort(versionOrder)
  if (!existsSync(join(dist, 'changelog/feed.xml'))) {
    fail('/changelog/feed.xml', 'not built')
    return
  }
  const feedXml = read('changelog/feed.xml')

  const gitTags = new Map()
  try {
    const out = execFileSync('git', ['for-each-ref', '--format=%(refname:short) %(creatordate:short) %(creatordate:iso-strict)', 'refs/tags/v*'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
    for (const line of out.split('\n').filter(Boolean)) {
      const [ver, date, time] = line.split(' ')
      if (ver && /^\d{4}-\d{2}-\d{2}$/.test(date || '')) gitTags.set(ver, { date, time: time || null })
    }
  } catch {}

  if (releaseRecords.length > 0 && gitTags.size === 0 && !process.env.ALLOW_UNTAGGED_BUILD) {
    fail('/changelog/feed.xml', `${releaseRecords.length} release notes exist but 0 git v* tags were fetched; pass fetch-depth: 0 in checkout`)
    return
  }

  for (const rec of releaseRecords) {
    const tagInfo = gitTags.get(rec.version)
    const wantDate = tagInfo?.date || null
    if (gitTags.size > 0 && (rec.date !== wantDate || rec.tagged !== Boolean(wantDate))) {
      fail(`/changelog/${rec.version}/index.json`, `date=${rec.date} tagged=${rec.tagged} disagrees with git tag (${wantDate})`)
    }
  }

  // Sort tagged releases newest-first using the exact same numeric comparator as releases.mjs
  const taggedReleases = releaseRecords.filter(r => r.tagged).sort(versionOrder)
  const expectedLatestVersion = taggedReleases[0]?.version || null
  for (const rec of releaseRecords) {
    const wantLatest = rec.version === expectedLatestVersion
    if (rec.latest !== wantLatest) {
      fail(`/changelog/${rec.version}/index.json`, `latest=${rec.latest} disagrees with newest tagged release (${expectedLatestVersion})`)
    }
  }

  // Parse every <entry> in Atom feed: verify no duplicates, exact set parity with all tagged releases, and valid dates
  const entriesById = new Map()
  for (const [entryXml] of feedXml.matchAll(/<entry>[\s\S]*?<\/entry>/g)) {
    const id = decode(/<id>([\s\S]*?)<\/id>/.exec(entryXml)?.[1]?.trim() || '')
    const updated = /<updated>([\s\S]*?)<\/updated>/.exec(entryXml)?.[1]?.trim() || ''
    const published = /<published>([\s\S]*?)<\/published>/.exec(entryXml)?.[1]?.trim() || ''
    if (!id) {
      fail('/changelog/feed.xml', 'Atom entry without <id>')
      continue
    }
    if (entriesById.has(id)) {
      fail('/changelog/feed.xml', `duplicate Atom entry id ${id}`)
      continue
    }
    entriesById.set(id, { updated, published })
  }

  const expectedIds = new Set()
  for (const rel of taggedReleases) {
    const expectedId = `${siteUrl}changelog/${rel.version}/`
    expectedIds.add(expectedId)
    const entry = entriesById.get(expectedId)
    if (!entry) {
      fail('/changelog/feed.xml', `feed is missing tagged release ${rel.version} (${expectedId})`)
      continue
    }
    if (!entry.updated || Number.isNaN(Date.parse(entry.updated)) || !entry.published || Number.isNaN(Date.parse(entry.published))) {
      fail('/changelog/feed.xml', `entry for ${rel.version} has invalid timestamp (updated="${entry.updated}", published="${entry.published}")`)
      continue
    }
    if (entry.updated !== entry.published) {
      fail('/changelog/feed.xml', `entry for ${rel.version} disagrees between updated (${entry.updated}) and published (${entry.published})`)
    }
    const wantTagTime = gitTags.get(rel.version)?.time
    if (wantTagTime && entry.published !== wantTagTime) {
      fail('/changelog/feed.xml', `entry for ${rel.version} published=${entry.published} disagrees with git tag time ${wantTagTime}`)
    } else if (rel.date && !entry.published.startsWith(rel.date)) {
      fail('/changelog/feed.xml', `entry for ${rel.version} published=${entry.published} does not match release date ${rel.date}`)
    }
  }

  for (const id of entriesById.keys()) {
    if (!expectedIds.has(id)) {
      fail('/changelog/feed.xml', `feed contains unexpected or untagged entry ${id}`)
    }
  }

  const nonFound = htmlOf('404.html')
  if (nonFound && nonFound.includes('/_not-found/index.')) {
    fail('/404.html', '404 page links to non-existent /_not-found/index.* twin')
  }
}

function checkLlms(all) {
  if (!file('llms.txt')) return fail('/llms.txt', 'not built')
  const text = read('llms.txt')
  const lines = text.split('\n')
  if (!/^# \S/.test(lines[0])) fail('/llms.txt', 'first line is not an H1')
  if (!lines.some(line => line.startsWith('> '))) fail('/llms.txt', 'no summary quote')
  if (!lines.some(line => line.startsWith('## '))) fail('/llms.txt', 'no section of links')
  for (const href of mdLinks(text)) follow(href, '', '/llms.txt')
  for (const path of all) if (!text.includes(`](${siteUrl}${path}index.md)`)) fail('/llms.txt', `no link to twin of /${path}`)
}

if (!existsSync(join(dist, 'index.html'))) {
  console.error(`agent surface: no static export in ${dist}; build with TARGET=static first`)
  process.exit(1)
}
const all = pages().sort()
const records = all.map(path => checkPage(path))
checkLegacyRedirects()
checkReleaseTagsAndFeed(records)
checkLlms(all)

if (errors.length) {
  for (const error of errors) console.error(`agent surface: ${error}`)
  console.error(`agent surface: ${errors.length} problem(s) in ${all.length} pages`)
  process.exit(1)
}
console.log(`agent surface: ${all.length} pages (+ ${LEGACY_SLUGS.size} legacy redirects), their twins and records agree; ${checked} local links lead somewhere`)
