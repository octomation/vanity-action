#!/usr/bin/env node
// Connects a Go module's repository to the vanity channel:
//
//   node connect.mjs --catalog-repository OWNER/NAME [--path DIR] [--dry-run] [--no-workflow]
//
// --catalog-repository names the vanity showcase the module publishes to:
// the skill knows none of its own. Its name goes into the regions of the
// workflows and the block hub:vanity; the App token of the job vanity is
// minted for that repository.
//
// 1. inserts the common block hub:presentation and the channel block
//    hub:vanity into AGENTS.md, by the exact algorithm of the OctoLab hubs
//    creating AGENTS.md if there is none; outside the blocks, og.png
//    becomes thumb.png,
//    with its diff;
// 2. puts the vanity regions into .github/workflows/cd.hub.yml (from the
//    frame when there is none), the job hub into the release workflow (or
//    writes the minimal cd.yml) and the job hub-check with the check region
//    into CI (or writes ci.hub.yml): scripts/workflows.mjs;
// 3. prints what remains for people and the command of check.
//
// No dependencies: Node.js 22 or later. Exit codes: 0 done, 1 refused, 2 usage.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { apply, resolve as resolvePin, version } from './pin.mjs'
import { plan, readTemplates, workflows } from './workflows.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
export const CHANNELS = ['brew', 'install', 'skills', 'vanity']
const REPOSITORY = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/

// fill puts the showcase into a text of the skill: <catalog-repository>,
// <catalog-owner> and <catalog-name>.
export function fill(text, catalog) {
  const [owner, name] = catalog.split('/')
  return text.replaceAll('<catalog-repository>', catalog).replaceAll('<catalog-owner>', owner).replaceAll('<catalog-name>', name)
}
const START = /^<!-- hub:([a-z]+) v(0|[1-9][0-9]*) -->$/
const END = /^<!-- \/hub:([a-z]+) -->$/
// an opening fence: three or more backticks with no backtick after them, or
// three or more tildes; a closing one is the same character, at least as
// long, and nothing but spaces after it (CommonMark 4.5)
const OPEN = /^ {0,3}(`{3,}(?=[^`]*$)|~{3,})/
const CLOSE = /^ {0,3}(`{3,}|~{3,})[ \t]*$/
const SECTION = /^(#{2,3}) (.*)$/

// block parses the canonical text of a block: its channel, version and lines.
export function block(text) {
  const lines = text.replace(/\n$/, '').split('\n')
  const m = START.exec(lines[0])
  if (!m || !END.test(lines.at(-1)) || END.exec(lines.at(-1))[1] !== m[1]) throw new Error('a block opens and closes with its markers')
  return { channel: m[1], version: Number(m[2]), lines }
}

export const OURS = [block(readFileSync(join(HERE, '../blocks/presentation.md'), 'utf8')), block(readFileSync(join(HERE, '../blocks/vanity.md'), 'utf8'))]

const asciiLower = (s) => s.replace(/[A-Z]/g, (c) => c.toLowerCase())

// scan finds the headings and the blocks outside code fences.
function scan(lines) {
  const headings = []
  const blocks = []
  let fence = null
  let fenceAt = -1
  let open = null
  lines.forEach((line, i) => {
    if (fence) {
      const m = CLOSE.exec(line)
      if (m && m[1][0] === fence[0] && m[1].length >= fence.length) fence = null
      return
    }
    // fences count in the whole file, inside blocks too: a
    // marker line inside a closed fence is text
    const f = OPEN.exec(line)
    if (f) {
      fence = f[1]
      fenceAt = i
      return
    }
    let m
    if (open && (m = START.exec(line))) throw new Error(`line ${i + 1}: <!-- hub:${m[1]} v${m[2]} --> opens inside <!-- hub:${open.channel} v${open.version} --> of line ${open.start + 1}`)
    if (!open && (m = START.exec(line))) open = { channel: m[1], version: Number(m[2]), start: i }
    else if (open && (m = END.exec(line))) {
      if (m[1] !== open.channel) throw new Error(`line ${i + 1}: <!-- /hub:${m[1]} --> closes <!-- hub:${open.channel} -->`)
      blocks.push({ ...open, end: i })
      open = null
    } else if (!open && (m = END.exec(line))) throw new Error(`line ${i + 1}: <!-- /hub:${m[1]} --> has no opening marker`)
    else if (!open && (m = SECTION.exec(line))) headings.push({ line: i, level: m[1].length, text: m[2] })
  })
  // an unclosed fence runs to the end of the file: a section added there would
  // land inside it, and a closing marker inside it is text; nothing is
  // changed until the fence is closed
  if (fence) throw new Error(`line ${fenceAt + 1}: the code fence ${fence} is not closed; close it first`)
  if (open) throw new Error(`line ${open.start + 1}: <!-- hub:${open.channel} v${open.version} --> has no closing marker`)
  // a block met twice is refused, never merged
  const seen = new Map()
  for (const b of blocks) {
    if (seen.has(b.channel)) throw new Error(`line ${b.start + 1}: <!-- hub:${b.channel} --> is met twice (first on line ${seen.get(b.channel) + 1}); keep one`)
    seen.set(b.channel, b.start)
  }
  return { headings, blocks }
}

// leveled sets the headings of a block to the level of its section: ###
// becomes level + 1, #### level + 2.
const leveled = (lines, level) => lines.map((l) => l.replace(/^(#{3,}) /, (_, h) => `${'#'.repeat(level + h.length - 2)} `))
const unleveled = (lines) => lines.map((l) => l.replace(/^#+ /, '# '))
const levelAt = (headings, line) => headings.filter((h) => h.line < line).at(-1)?.level ?? 2

// diff prints the lines of a and b that differ, as - and +.
function diff(a, b) {
  const out = []
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i] === b[i]) continue
    if (a[i] !== undefined) out.push(`- ${a[i]}`)
    if (b[i] !== undefined) out.push(`+ ${b[i]}`)
  }
  return out.join('\n')
}

// ensure puts one block into the lines; returns the new lines.
function ensure(lines, ours, report) {
  const { headings, blocks } = scan(lines)
  const mine = blocks.filter((b) => b.channel === ours.channel)
  const held = mine[0]
  if (held) {
    // a block of the same version and text stays; one of any other
    // version, lower or higher, is replaced: the markers start again at v1
    // with the contract of Hugs; an edited one is replaced and its diff
    // shown
    const level = levelAt(headings, held.start)
    const now = lines.slice(held.start, held.end + 1)
    const want = leveled(ours.lines, level)
    if (held.version === ours.version) {
      if (unleveled(now).join('\n') === unleveled(want).join('\n')) return lines
      report.push(`hub:${ours.channel} v${held.version} differs from this skill's text (edited by hand, or another pin of the action); it is replaced with the canonical text:\n${diff(now, want)}`)
    } else report.push(`replaced hub:${ours.channel} v${held.version} with hub:${ours.channel} v${ours.version}`)
    return [...lines.slice(0, held.start), ...want, ...lines.slice(held.end + 1)]
  }

  const channels = blocks.filter((b) => CHANNELS.includes(b.channel))
  const common = blocks.find((b) => b.channel === 'presentation')
  if (ours.channel === 'presentation' && channels.length) {
    // the common block goes right before the first channel block
    const first = channels[0]
    return [...lines.slice(0, first.start), ...leveled(ours.lines, levelAt(headings, first.start)), '', ...lines.slice(first.start)]
  }
  if (ours.channel !== 'presentation') {
    // after the previous channel block by name, else after the
    // common block
    const before = channels.filter((b) => b.channel < ours.channel).sort((a, b) => (a.channel < b.channel ? -1 : 1)).at(-1) ?? common
    if (before) return [...lines.slice(0, before.end + 1), '', ...leveled(ours.lines, levelAt(headings, before.start)), ...lines.slice(before.end + 1)]
    const after = channels.find((b) => b.channel > ours.channel)
    if (after) return [...lines.slice(0, after.start), ...leveled(ours.lines, levelAt(headings, after.start)), '', ...lines.slice(after.start)]
  }

  // right after the heading of the release section and one
  // empty line, before anything of the section
  let section = headings.find((h) => /releas/.test(asciiLower(h.text)) || h.text.includes('релиз') || h.text.includes('Релиз'))
  if (!section) {
    report.push('AGENTS.md has no section about releases: ## Before a release is added at its end')
    // at least one empty line before it; empty lines that end the
    // file stay as they are, else one is added; an empty file gets
    // the heading as its first line
    lines = !lines.length ? ['## Before a release'] : lines.at(-1) === '' ? [...lines, '## Before a release'] : [...lines, '', '## Before a release']
    section = { line: lines.length - 1, level: 2 }
  }
  // exactly one empty line after the group: the empty lines that opened the
  // section give way to it
  const at = section.line + 1
  const rest = lines.slice(at)
  let skip = 0
  while (skip < rest.length && rest[skip] === '') skip++
  const tail = rest.slice(skip)
  return [...lines.slice(0, at), '', ...leveled(ours.lines, section.level), ...(tail.length ? ['', ...tail] : [])]
}

// insert puts the blocks into the text of AGENTS.md and returns
// the new text with the report: what was done and what people should know.
export function insert(text, blocks = OURS) {
  const report = []
  // \n only; the final newline stays as it was (an empty file gets one)
  if (text.includes('\r')) throw new Error(`line ${text.slice(0, text.indexOf('\r')).split('\n').length}: AGENTS.md has a CR character; convert it to LF first`)
  const trailing = text === '' || text.endsWith('\n')
  let lines = text === '' ? [] : (trailing ? text.slice(0, -1) : text).split('\n')
  for (const b of blocks) lines = ensure(lines, b, report)
  // outside the blocks, fenced code included, og.png
  // becomes thumb.png and the diff is shown; what else contradicts
  // thumb.png (a size, a check of the geometry) is only named
  const { blocks: held, headings } = scan(lines)
  const inside = (i) => held.some((b) => i >= b.start && i <= b.end)
  const OG = /\bog\.png\b/g
  const touched = []
  lines = lines.map((l, i) => {
    if (inside(i) || !OG.test(l)) return l
    const now = l.replace(OG, 'thumb.png')
    report.push(`AGENTS.md:${i + 1}: og.png is thumb.png now, the picture the hubs read:\n- ${l}\n+ ${now}`)
    touched.push(i)
    return now
  })
  // in the section of a replaced line: a size, a ratio, an assert of the
  // picture's geometry
  const SIZE = /\b[0-9]{3,4} ?[x×] ?[0-9]{3,4}\b|\b(1\.91|aspect|geometry|width|height)\b|^\s*assert\b.*[0-9]{2,}/i
  const near = new Set()
  for (const i of touched) {
    const from = headings.filter((h) => h.line < i).at(-1)?.line ?? 0
    const to = headings.find((h) => h.line > i)?.line ?? lines.length
    for (let k = from; k < to; k++) near.add(k)
  }
  const named = [...near].sort((a, b) => a - b).filter((i) => !inside(i) && SIZE.test(lines[i]))
  if (named.length) report.push(`AGENTS.md: these lines may contradict docs/public/thumb.png (a 2400×1260 PNG); the skill does not edit them, the owner does:\n${named.map((i) => `  ${i + 1}: ${lines[i].trim()}`).join('\n')}`)
  const out = lines.join('\n') + (trailing ? '\n' : '')
  return { text: out, changed: out !== text, report }
}

// checkArgs is the command of check with the flags of the connection: the
// packages the regions publish (packages: all), and the checkout when
// connect ran on another directory than the current one.
export function checkArgs(path = '.') {
  const args = ['check', '--repository-file', '-', '--tag', 'vX.Y.Z', '--packages', 'all']
  if (resolve(path) !== process.cwd()) args.push('--path', /^[A-Za-z0-9_./@%+=:,-]+$/.test(path) ? path : `'${path.replaceAll("'", `'\\''`)}'`)
  return args.join(' ')
}

export function connect({ path = '.', catalog, dryRun = false, workflow = true } = {}) {
  if (!catalog || !REPOSITORY.test(catalog)) throw Object.assign(new Error('--catalog-repository is required: owner/name of the vanity showcase the module publishes to'), { usage: true })
  const root = resolve(path)
  const lines = []
  const agents = join(root, 'AGENTS.md')
  const existed = existsSync(agents)
  const before = existed ? readFileSync(agents, 'utf8') : ''
  // the version of the skill, resolved to the commit of its tag
  const pin = resolvePin(version(join(HERE, '..')), { texts: workflows(root).map((w) => w.text), agents: before })
  const ours = OURS.map((b) => ({ ...b, lines: b.lines.map((l) => fill(apply(l, pin), catalog)) }))
  const templates = Object.fromEntries(Object.entries(readTemplates(join(HERE, '../templates'))).map(([f, t]) => [f, fill(apply(t, pin), catalog)]))
  // everything is planned first: a refusal anywhere writes nothing at all
  const r = insert(before, ours)
  const p = workflow ? plan(root, templates) : null
  if (p?.refusals.length) throw new Error(`refused, nothing is written:\n${p.refusals.map((m) => `- ${m}`).join('\n')}`)
  if (r.changed && !dryRun) writeFileSync(agents, r.text)
  // the channel publishes Go modules: without go.mod check and publish refuse
  if (!existsSync(join(root, 'go.mod'))) lines.push('go.mod: none at the root; the vanity channel publishes Go modules, so check and publish refuse here until there is one')
  lines.push(r.changed ? `AGENTS.md: ${existed ? 'updated' : 'written'} with hub:presentation and hub:vanity${dryRun ? ' (dry run: not written)' : ''}` : 'AGENTS.md: up to date')
  lines.push(...r.report)
  if (pin.note) lines.push(pin.note)

  if (p) {
    if (!dryRun) {
      for (const [file, text] of p.writes) {
        mkdirSync(dirname(join(root, file)), { recursive: true })
        writeFileSync(join(root, file), text)
      }
    }
    lines.push(...p.report)
    lines.push(p.writes.size ? `workflows: ${[...p.writes.keys()].join(', ')}${dryRun ? ' (dry run: not written)' : ''}` : 'workflows: up to date')
  }

  lines.push(
    'For people:',
    `- the secrets OCTOLAB_RELEASER_CLIENT_ID and OCTOLAB_RELEASER_KEY, for the organization or the repository: the GitHub App that writes to ${catalog};`,
    `- the admission of the repository in PUB_VANITY, by an owner of the ${catalog.split('/')[0]} organization: one key per repository, by its id, whatever modules it publishes; the refusal of the first publish prints the command;`,
    '- the repository description, topics and README of hub:presentation, and the picture docs/public/thumb.png;',
    '- to update the card without a release: run the workflow Hubs by hand.',
    'Check now, and before every tag, with the tag the release will get:',
    `  gh api repos/<owner>/<repo> | npx --yes github:octomation/vanity-action#${pin.sha ?? pin.tag} ${checkArgs(path)}${pin.sha ? ` # ${pin.tag}` : ''}`,
  )
  return { changed: r.changed, lines }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  const opts = { path: '.', dryRun: false, workflow: true }
  const usage = 'usage: node connect.mjs --catalog-repository OWNER/NAME [--path DIR] [--dry-run] [--no-workflow]'
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--path') opts.path = args[++i]
    else if (args[i] === '--catalog-repository') opts.catalog = args[++i]
    else if (args[i] === '--dry-run') opts.dryRun = true
    else if (args[i] === '--no-workflow') opts.workflow = false
    else {
      console.error(usage)
      process.exit(2)
    }
  }
  try {
    console.log(connect(opts).lines.join('\n'))
  } catch (err) {
    console.error(err.message)
    if (err.usage) console.error(usage)
    process.exit(err.usage ? 2 : 1)
  }
}
