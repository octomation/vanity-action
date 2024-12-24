// The workflows of the hub layout: the channel's regions in
// .github/workflows/cd.hub.yml, the job hub in the release workflow and the
// job hub-check with the check region in CI. The same rules for the four
// hub skills, so any order of them gives the same bytes:
//
// - a region is the lines `# hub:<kind>:<channel> vN` … `# /hub:<kind>:<channel>`
//   between `# hub:<pair> begin` and `# hub:<pair> end`; regions stand in the
//   alphabetical order of their channel, a new one after the previous one,
//   else right after `begin`;
// - a region of the same version and text stays; an edited or older one is
//   replaced whole and its diff shown; a newer one stays and is named;
// - an unclosed pair of markers or a region met twice refuses, and nothing
//   of that file is written;
// - a job missing from `jobs:` goes to its end, after exactly one empty
//   line; the empty lines that end the file do not multiply, and the file
//   ends with one newline;
// - text outside the markers is never changed, but for the step that
//   merges the links in cd.hub.yml: the previous frame merged them into an
//   object by channel, publish takes an array now; that step is brought to
//   the step of the frame, and any other form of it refuses.
//
// No dependencies; the YAML is read by lines, as the hub skills write it.

import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'

export const CHANNEL = 'vanity'
// the action's own repository: there its regions call the action by
// path, ./, the code of the release commit itself; a commit cannot pin its
// own SHA
export const SELF = 'octomation/vanity-action'
const PINNED = /octomation\/vanity-action@[^\s]+(?: # [^\n]*)?/g

// origin reads the GitHub repository of the remote origin from the git
// configuration of root, a worktree too: owner/name in lower case, or null.
// git itself reads the value (quotes, escapes, includes); the URL must name
// the host github.com exactly, in the https, ssh or scp form.
export function origin(root) {
  try {
    let git = join(root, '.git')
    if (statSync(git).isFile()) {
      const m = /^gitdir: (.+)$/m.exec(readFileSync(git, 'utf8'))
      if (!m) return null
      git = resolve(root, m[1].trim())
      const common = join(git, 'commondir')
      if (existsSync(common)) git = resolve(git, readFileSync(common, 'utf8').trim())
    }
    const url = execFileSync('git', ['config', '--file', join(git, 'config'), '--includes', '--get', 'remote.origin.url'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1' },
    }).trim()
    return githubRepository(url)
  } catch {
    return null
  }
}

// githubRepository: owner/name of a GitHub URL, or null.
export function githubRepository(url) {
  const m = /^(?:(?:https?|ssh|git):\/\/(?:[^@/\s]+@)?github\.com(?::[0-9]+)?\/|[^@/:\s]+@github\.com:)([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?)(?:\.git)?\/?$/i.exec(url)
  return m ? m[1].toLowerCase() : null
}

// own tells the action's own repository: action.yml at its root and origin
// octomation/vanity-action.
export const own = (root) => existsSync(join(root, 'action.yml')) && origin(root) === SELF

// diff prints the lines of a and b that differ, as - and +.
export function diff(a, b) {
  const out = []
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i] === b[i]) continue
    if (a[i] !== undefined) out.push(`- ${a[i]}`)
    if (b[i] !== undefined) out.push(`+ ${b[i]}`)
  }
  return out.join('\n')
}

const split = (text) => {
  const trailing = text.endsWith('\n')
  return { lines: (trailing ? text.slice(0, -1) : text).split('\n'), trailing }
}
const join_ = ({ lines, trailing }) => lines.join('\n') + (trailing ? '\n' : '')
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// region puts the region text (its lines, markers included) between the
// pair markers of the file; returns the new lines. file: the name for the
// messages.
export function region(lines, { file, pair, kind, channel, text }, report) {
  const ours = text.replace(/\n$/, '').split('\n')
  const version = Number(/ v([0-9]+)$/.exec(ours[0])[1])
  const begins = lines.flatMap((l, i) => (l.trim() === `# hub:${pair} begin` ? [i] : []))
  const ends = lines.flatMap((l, i) => (l.trim() === `# hub:${pair} end` ? [i] : []))
  if (!begins.length && !ends.length) throw new Error(`${file}: no # hub:${pair} begin … # hub:${pair} end`)
  if (begins.length !== 1 || ends.length !== 1 || ends[0] < begins[0]) throw new Error(`${file}: the markers # hub:${pair} begin and end are not one pair`)
  const [b, e] = [begins[0], ends[0]]
  const START = new RegExp(`^\\s*# hub:${esc(kind)}:([a-z]+) v([0-9]+)$`)
  const END = new RegExp(`^\\s*# /hub:${esc(kind)}:([a-z]+)$`)
  const found = []
  let open = null
  for (let i = b + 1; i < e; i++) {
    let m
    if ((m = START.exec(lines[i]))) {
      if (open) throw new Error(`${file}:${i + 1}: # hub:${kind}:${m[1]} opens inside # hub:${kind}:${open.channel}`)
      open = { channel: m[1], version: Number(m[2]), start: i }
    } else if ((m = END.exec(lines[i]))) {
      if (!open || open.channel !== m[1]) throw new Error(`${file}:${i + 1}: # /hub:${kind}:${m[1]} closes no region`)
      found.push({ ...open, end: i })
      open = null
    }
  }
  if (open) throw new Error(`${file}:${open.start + 1}: # hub:${kind}:${open.channel} is not closed`)
  const seen = new Set()
  for (const r of found) {
    if (seen.has(r.channel)) throw new Error(`${file}:${r.start + 1}: # hub:${kind}:${r.channel} is met twice; keep one`)
    seen.add(r.channel)
  }
  const held = found.find((r) => r.channel === channel)
  if (held) {
    const now = lines.slice(held.start, held.end + 1)
    if (held.version > version) {
      report.push(`${file}: hub:${kind}:${channel} v${held.version} is newer than this skill's v${version}: left as it is`)
      return lines
    }
    if (held.version === version && now.join('\n') === ours.join('\n')) return lines
    report.push(`${file}: hub:${kind}:${channel} v${held.version} ${held.version === version ? 'differs from this skill\'s text (edited by hand, or another pin of the action)' : `is older than v${version}`}; it is replaced:\n${diff(now, ours)}`)
    return [...lines.slice(0, held.start), ...ours, ...lines.slice(held.end + 1)]
  }
  const before = found.filter((r) => r.channel < channel).at(-1)
  const at = before ? before.end + 1 : b + 1
  report.push(`${file}: hub:${kind}:${channel} v${version} inserted`)
  return [...lines.slice(0, at), ...ours, ...lines.slice(at)]
}

// stepAt is the step that starts on line i: the line and the lines after it
// indented deeper, without the empty lines that end it.
function stepAt(lines, i) {
  const indent = /^\s*/.exec(lines[i])[0].length
  let end = i + 1
  while (end < lines.length && (lines[end].trim() === '' || /^\s*/.exec(lines[end])[0].length > indent)) end++
  while (end > i + 1 && lines[end - 1].trim() === '') end--
  return { start: i, end, indent }
}
const MERGE_STEP = /^\s*- (?:id: merge|name: Merge the links)\s*$/
// the previous frame: an object of the links by the name of their file
const MERGE_OBJECT = /reduce inputs as \$l \(\{\}/

// mergeStep brings the step that merges the links to the step of the frame;
// returns the new lines. A step of the previous frame is replaced and its
// diff shown; a step of another form refuses: publish would refuse what it
// gives.
export function mergeStep(lines, { file, frame }, report) {
  const f = frame.split('\n')
  const want = f.slice(...(({ start, end }) => [start, end])(stepAt(f, f.findIndex((l) => MERGE_STEP.test(l)))))
  const found = lines.flatMap((l, i) => (MERGE_STEP.test(l) ? [i] : []))
  if (!found.length) throw new Error(`${file}: no step Merge the links (id: merge) in the job links; take it from the frame of the hubs`)
  if (found.length > 1) throw new Error(`${file}:${found[1] + 1}: a second step merges the links; keep one`)
  const step = stepAt(lines, found[0])
  // the frame's step at the indent of the file's step
  const base = /^\s*/.exec(want[0])[0].length
  const ours = want.map((l) => (l ? ' '.repeat(step.indent) + l.slice(base) : l))
  const now = lines.slice(step.start, step.end)
  if (now.join('\n') === ours.join('\n')) return lines
  if (!MERGE_OBJECT.test(now.join('\n'))) throw new Error(`${file}:${step.start + 1}: the step Merge the links is neither the frame's (one array of .hub-links/*.json) nor the previous one; replace it with the frame's`)
  report.push(`${file}: the step Merge the links of the previous frame (an object by channel) is replaced: publish takes the links as one array:\n${diff(now, ours)}`)
  report.push(`${file}: every link step of the job links must now be of an action that writes the contract of Hugs: a link of the previous form makes publish of this channel refuse; move the pins of the other channels too`)
  return [...lines.slice(0, step.start), ...ours, ...lines.slice(step.end)]
}

// jobsBlock finds `jobs:` and the end of its block: the line after its last
// non-empty line before the next top-level key (or the end of the file).
function jobsBlock(lines) {
  const start = lines.findIndex((l) => /^jobs:\s*$/.test(l))
  if (start < 0) return null
  let next = lines.findIndex((l, i) => i > start && /^[^\s#]/.test(l))
  if (next < 0) next = lines.length
  let last = next - 1
  while (last > start && lines[last].trim() === '') last--
  return { start, end: last + 1 }
}

// jobsOf lists the jobs: name, first and last line (the line before the
// next job, comments and empty lines between them go to the next one).
export function jobsOf(lines) {
  const block = jobsBlock(lines)
  if (!block) return []
  const heads = []
  for (let i = block.start + 1; i < block.end; i++) {
    const m = /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(lines[i])
    if (m) heads.push({ name: m[1], start: i })
  }
  return heads.map((h, k) => ({ ...h, end: (heads[k + 1]?.start ?? block.end) - 1, body: lines.slice(h.start, (heads[k + 1]?.start ?? block.end)).join('\n') }))
}

// addJob puts a job's text at the end of jobs:, after exactly one empty
// line. When jobs: ends the file, the empty lines after it go: the file
// ends with the job and one newline (the caller keeps trailing = true).
export function addJob(lines, text) {
  const block = jobsBlock(lines)
  const job = text.replace(/\n$/, '').split('\n')
  const rest = lines.slice(block.end)
  if (rest.every((l) => l.trim() === '')) return [...lines.slice(0, block.end), '', ...job]
  // another top-level key follows: one empty line between the job and it
  let k = 0
  while (rest[k].trim() === '') k++
  return [...lines.slice(0, block.end), '', ...job, '', ...rest.slice(k)]
}

// onBlock is the text of the top-level `on:` of a workflow.
function onBlock(lines) {
  const start = lines.findIndex((l) => /^(on|"on"|'on'):/.test(l))
  if (start < 0) return ''
  let next = lines.findIndex((l, i) => i > start && /^[^\s#]/.test(l))
  if (next < 0) next = lines.length
  return lines.slice(start, next).join('\n')
}
const onTags = (lines) => /^\s+push:[\s\S]*?^\s+tags:/m.test(onBlock(lines))
const onPulls = (lines) => /^\s+pull_request:/m.test(onBlock(lines)) || /^on:.*\bpull_request\b(?!_)/m.test(onBlock(lines))

// A step that releases: GoReleaser or a GitHub release made by a step.
const RELEASES = /goreleaser\/goreleaser-action@|\bgh release create\b|softprops\/action-gh-release@|ncipollo\/release-action@|actions\/create-release@/

export function workflows(root) {
  const dir = join(root, '.github/workflows')
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((f) => /\.ya?ml$/.test(f))
    .sort()
    .map((f) => ({ file: `.github/workflows/${f}`, text: readFileSync(join(dir, f), 'utf8') }))
}

// plan computes the changes of the workflows of the repository at root:
// { writes: Map(path → text), report: [lines] }. templates: the texts of
// templates/ by file name.
export function plan(root, templates) {
  const writes = new Map()
  const report = []
  // a structural refusal (an unclosed pair of markers, a region met twice)
  // stops the whole run: the caller writes nothing
  const refusals = []
  const all = workflows(root)
  const byFile = new Map(all.map((w) => [w.file, w.text]))
  if (own(root)) {
    // the regions of this channel call the action by path; the regions of
    // other channels keep their pins
    templates = Object.fromEntries(Object.entries(templates).map(([f, t]) => [f, /\.vanity\.yml$/.test(f) ? t.replace(PINNED, './') : t]))
    report.push(`${SELF} itself: its regions call the action by path, uses: ./, the code of the release commit`)
  }

  // 1. cd.hub.yml: the frame and the regions link and publish
  const HUB = '.github/workflows/cd.hub.yml'
  let hub = byFile.get(HUB)
  if (hub === undefined) {
    hub = templates['cd.hub.yml']
    report.push(`${HUB}: written from the frame of the hubs`)
  }
  const frame = /^# hub:cd\.hub v([0-9]+)\b/.exec(hub)
  if (!frame) report.push(`${HUB} does not start with # hub:cd.hub v1: not the frame of the hubs; left as it is`)
  else if (Number(frame[1]) > 1) report.push(`${HUB}: the frame v${frame[1]} is newer than this skill's v1: left as it is`)
  else {
    try {
      const f = split(hub)
      f.lines = mergeStep(f.lines, { file: HUB, frame: templates['cd.hub.yml'] }, report)
      f.lines = region(f.lines, { file: HUB, pair: 'links', kind: 'link', channel: CHANNEL, text: templates['link.vanity.yml'] }, report)
      f.lines = region(f.lines, { file: HUB, pair: 'publish', kind: 'publish', channel: CHANNEL, text: templates['publish.vanity.yml'] }, report)
      const out = join_(f)
      if (out !== byFile.get(HUB)) writes.set(HUB, out)
    } catch (err) {
      refusals.push(err.message)
    }
  }

  // 2. the release workflow: the job hub after the release
  let tagged = all.filter((w) => w.file !== HUB && onTags(split(w.text).lines))
  // several run on tags (CI often does too): the one with a job that releases
  if (tagged.length > 1) {
    const releasing = tagged.filter((w) => jobsOf(split(w.text).lines).some((j) => RELEASES.test(j.body)))
    if (releasing.length === 1) tagged = releasing
  }
  if (!tagged.length) {
    const CD = '.github/workflows/cd.yml'
    if (byFile.has(CD)) report.push(`${CD} exists and runs on no tag: no job hub added; add it by hand (see templates/hub.job.yml)`)
    else {
      writes.set(CD, templates['cd.yml'])
      report.push(`${CD}: written; the tag v* runs .github/workflows/cd.hub.yml`)
    }
  } else if (tagged.length > 1) {
    report.push(`more than one workflow runs on tags (${tagged.map((w) => w.file).join(', ')}): no job hub added; add it by hand to the one that releases (see templates/hub.job.yml)`)
  } else {
    const w = tagged[0]
    const f = split(w.text)
    const jobs = jobsOf(f.lines)
    if (jobs.some((j) => j.name === 'hub')) {
      if (!/uses:\s*\.\/\.github\/workflows\/cd\.hub\.yml/.test(jobs.find((j) => j.name === 'hub').body)) report.push(`${w.file}: the job hub does not call ./.github/workflows/cd.hub.yml; left as it is, check it`)
    } else {
      const releasing = jobs.filter((j) => RELEASES.test(j.body))
      if (releasing.length !== 1) {
        report.push(`${w.file}: ${releasing.length ? `jobs ${releasing.map((j) => j.name).join(', ')} release` : 'no job releases (GoReleaser or a GitHub release)'}: no job hub added; add after the release job:\n${templates['hub.job.yml'].replace(/\n$/, '')}`)
      } else {
        const job = templates['hub.job.yml'].replaceAll('<job>', releasing[0].name)
        f.lines = addJob(f.lines, job)
        f.trailing = true
        writes.set(w.file, join_(f))
        report.push(`${w.file}: job hub added after ${releasing[0].name}`)
      }
    }
  }

  // 3. CI: the job hub-check and the region check
  const pulls = all.filter((w) => w.file !== HUB && onPulls(split(w.text).lines))
  const marked = pulls.filter((w) => /^\s*# hub:check begin$/m.test(w.text))
  const named = pulls.filter((w) => /\/ci\.ya?ml$/.test(w.file))
  const ci = marked.length === 1 ? marked[0] : marked.length ? null : named.length === 1 ? named[0] : pulls.length === 1 ? pulls[0] : null
  let target = null
  if (marked.length > 1) report.push(`# hub:check begin is in ${marked.map((w) => w.file).join(', ')}: keep one; CI is not changed`)
  else if (!pulls.length) {
    target = { file: '.github/workflows/ci.hub.yml', text: templates['ci.hub.yml'] }
    report.push(`${target.file}: written; it runs the hub checks on pull requests and pushes to main`)
  } else if (!ci) report.push(`more than one workflow runs on pull requests (${pulls.map((w) => w.file).join(', ')}): CI is not changed; add the job hub-check by hand (see templates/hub-check.job.yml)`)
  else {
    // the release workflow may be CI too: go on from what step 2 planned
    target = { file: ci.file, text: writes.get(ci.file) ?? ci.text }
    const f = split(target.text)
    const jobs = jobsOf(f.lines)
    if (!jobs.some((j) => j.name === 'hub-check')) {
      f.lines = addJob(f.lines, templates['hub-check.job.yml'])
      f.trailing = true
      target.text = join_(f)
      report.push(`${ci.file}: job hub-check added`)
    }
  }
  if (target) {
    try {
      const f = split(target.text)
      f.lines = region(f.lines, { file: target.file, pair: 'check', kind: 'check', channel: CHANNEL, text: templates['check.vanity.yml'] }, report)
      const out = join_(f)
      if (out !== byFile.get(target.file)) writes.set(target.file, out)
    } catch (err) {
      refusals.push(err.message)
    }
  }

  // 4. what is left of the old layout: named, never edited
  for (const w of all) {
    const text = writes.get(w.file) ?? w.text
    const lines = split(text).lines
    lines.forEach((l, i) => {
      if (/\bvars\.PUB_VANITY\b/.test(l)) report.push(`${w.file}:${i + 1}: vars.PUB_VANITY reaches a step: remove it; publish reads the variable with the catalog token`)
    })
    if (w.file === HUB) continue
    for (const j of jobsOf(lines)) {
      if (/uses:\s*octomation\/vanity-action@/.test(j.body) && !/^\s*# hub:/m.test(j.body)) report.push(`${w.file}:${j.start + 1}: the job ${j.name} calls octomation/vanity-action outside the regions of the hubs: remove it, ${HUB} publishes now`)
    }
  }
  return { writes, report, refusals }
}

export function readTemplates(dir) {
  return Object.fromEntries(readdirSync(dir).filter((f) => f.endsWith('.yml')).map((f) => [f, readFileSync(join(dir, f), 'utf8')]))
}
