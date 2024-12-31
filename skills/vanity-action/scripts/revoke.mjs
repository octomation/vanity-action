#!/usr/bin/env node
// Revokes modules from a vanity showcase, run by an owner of its
// organization through an agent, with the owner's gh:
//
//   node revoke.mjs <name>... --catalog <owner/name> --reason <text> [--hub <dir>] [--dry-run] [--no-push] [--check <cmd>]
//
// --catalog names the showcase: the script knows none of its own.
//
// 1. one commit to the catalog: the card catalog/<name>/index.json, its
//    picture and the version files history/<name>/ of each name are deleted; the entry modules/<module>.json stays, so the
//    import path keeps resolving for those who installed the module; the
//    mark revoked/<name>.json says it is revoked, so the site shows no page,
//    describe writes no derived card and publish refuses the name;
// 2. runs the check of the catalog (--check, by default the one the build
//    runs: vanity-action vet) and pushes main; the push passes the gates of
//    the catalog like any other. --no-push stops after the commit: main of
//    the checkout is ahead, and a later run pushes it.
//
// The gate PUB_VANITY is not touched: it admits publishers by their
// repository id, not modules. Whether the publisher of a revoked module stays
// admitted is the owner's separate decision: revoke prints the command that
// removes its key, and does not run it; it stops every module of that
// repository, not only the revoked ones.
//
// ownership.yml is not touched either: a revocation does not free a name,
// its line stays and the check requires it while the mark is there.
// Removing the line frees the name: a maintainer's commit of its own.
//
// The reason is one line: the commit and the mark carry it, the audit is the
// commit. A second run finishes an interrupted one: a name already marked
// has nothing to delete, a commit not yet pushed is pushed. The mark carries
// the repository_id of the module: its card's, else the id GitHub gives the
// repository its entry names (gh api; a private module has no card).
//
// The catalog is the checkout at --hub, else a clone into a temporary folder
// (kept with --no-push, so the commit is not lost). The checkout is on main
// and its origin fetches from and pushes to the catalog on github.com, or
// nothing is done. --dry-run changes nothing: it prints the plan (the files
// removed, the commit message) from the checkout as
// it is, with no fetch, no merge and no write; without --hub it reads a
// temporary clone, removed at the end.
// No dependencies: Node.js 22 or later, git and gh. Exit codes: 0 done,
// 1 refused, 2 usage.

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { resolve as resolvePin } from './pin.mjs'

export const VARIABLE = 'PUB_VANITY'
export const VERSION = 'v0.3.1'
const REPOSITORY = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/
const NAME = /^[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)*$/
const LINE = /^[^\u0000-\u001f\u007f]+$/

// canonical: two-space JSON, ASCII only, a final newline (the bytes of the catalog).
const canonical = (v) => JSON.stringify(v, null, 2).replace(/[\u007f-￿]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`) + '\n'

const defaults = {
  git: (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(),
  gh: (...args) => execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(),
  check: (dir, cmd) => execFileSync('sh', ['-c', cmd], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }),
  isCatalog: (url, catalog) => isCatalog(url, catalog),
  now: () => new Date(),
}

// isCatalog: a remote URL is the repository of the catalog on github.com,
// by https or ssh, case ignored, with or without .git.
export function isCatalog(url, catalog) {
  const u = url.toLowerCase().replace(/\/$/, '').replace(/\.git$/, '').replace(/^(https:\/\/github\.com):443\//, '$1/').replace(/^(ssh:\/\/git@github\.com):22\//, '$1/')
  const path = catalog.toLowerCase()
  return [`https://github.com/${path}`, `git@github.com:${path}`, `ssh://git@github.com/${path}`].includes(u)
}

// UNMERGE is the jq filter that drops the key id from the gate, and fails,
// so that nothing is written, unless the gate is an object whose every key
// is a repository id and every value a string: the same guard as the
// command of the action that admits a repository.
export const UNMERGE =
  'if type == "object" and (keys | all(test("^[1-9][0-9]*$"))) and all(.[]; type == "string") then del(.[$id]) ' +
  'else error("PUB_VANITY is not of the form {\\"<repository id>\\": \\"owner/repo\\"}, the earlier form perhaps; rewrite it first") end'

// isId: a repository id, a positive safe integer.
const isId = (id) => Number.isSafeInteger(id) && id > 0

// removal is the command that takes a repository out of the gate, read
// back: the owner runs it, revoke never does. id is a repository id, never
// a text from a file: nothing else reaches the printed command.
export function removal(org, id) {
  if (!isId(id)) throw new TypeError('removal: the repository id is not a positive integer')
  return (
    `v="$(gh variable get ${VARIABLE} --org ${org})" ` +
    `&& v="$(printf '%s' "$v" | jq -ce --arg id ${id} '${UNMERGE}')" ` +
    `&& gh api -X PATCH orgs/${org}/actions/variables/${VARIABLE} -f value="$v" ` +
    `&& gh variable get ${VARIABLE} --org ${org} | jq -e --arg id ${id} '.[$id] == null'`
  )
}

// gateNotes say that the gate stays, and how its owner takes a publisher out
// if that is the decision: one line per repository of the revoked modules.
export function gateNotes(org, catalog, plan) {
  const by = new Map()
  for (const p of plan) {
    const q = by.get(p.id) ?? { id: p.id, repository: /^https:\/\/github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)$/.exec(p.found?.entry.repository ?? '')?.[1] ?? null, names: [] }
    q.names.push(p.name)
    by.set(p.id, q)
  }
  return [...by.values()].map((q) =>
    `${VARIABLE} of ${org} is not changed: it admits publishers, not modules, and ${q.repository ?? 'the repository'} (repository ${q.id}) stays admitted; ` +
      `the mark revoked/<name>.json keeps ${q.names.join(', ')} out all the same: publish refuses a revoked name, and the check of the showcase refuses a card next to a mark. ` +
      `If it should publish no module to ${catalog} any more, the owner of ${org} removes its key; this also stops every other module of ${q.repository ?? 'that repository'}, not only ${q.names.join(', ')}: ${removal(org, q.id)}`,
  )
}

// idOf asks GitHub for the id of the repository an entry names, with the
// owner's gh: a private module has no card to carry it.
function idOf(gh, entry) {
  const name = /^https:\/\/github\.com\/([^/]+\/[^/]+)$/.exec(entry?.repository ?? '')?.[1]
  if (!name) return null
  try {
    const id = Number(gh('api', `repos/${name}`, '--jq', '.id'))
    return Number.isSafeInteger(id) && id > 0 ? id : null
  } catch {
    return null
  }
}

// own lists the files of one entity, never those of a nested name (foo/bar
// under foo): the card and its picture, the version files.
function own(hub, name) {
  const out = []
  for (const f of ['index.json', 'thumb.png']) if (existsSync(join(hub, 'catalog', name, f))) out.push(`catalog/${name}/${f}`)
  const h = join(hub, 'history', name)
  if (existsSync(h)) for (const e of readdirSync(h, { withFileTypes: true })) if (e.isFile() && /^v[0-9]+\.[0-9]+\.[0-9]+\.json$/.test(e.name)) out.push(`history/${name}/${e.name}`)
  return out
}

// remove deletes a file and the directories it leaves empty, up to the top.
function remove(hub, path) {
  rmSync(join(hub, path), { force: true })
  let dir = dirname(path)
  while (dir && dir !== '.' && !['catalog', 'history'].includes(dir)) {
    const full = join(hub, dir)
    if (!existsSync(full) || readdirSync(full).length) break
    rmSync(full, { recursive: true, force: true })
    dir = dirname(dir)
  }
}

function walk(dir, base = dir) {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name), base) : [join(dir, e.name).slice(base.length + 1)]))
}

// entryOf finds the entry of a name: modules/**/*.json whose name it is.
function entryOf(hub, name) {
  for (const p of walk(join(hub, 'modules'))) {
    if (!p.endsWith('.json')) continue
    const e = JSON.parse(readFileSync(join(hub, 'modules', p), 'utf8'))
    if (e.name === name) return { path: `modules/${p}`, entry: e }
  }
  return null
}

// stateFile is where an unfinished revocation keeps its plan: outside any
// checkout, so a run on a temporary clone finishes on the next clone too.
export function stateFile(catalog, env = process.env) {
  const base = env.VANITY_REVOKE_STATE || join(env.XDG_STATE_HOME || join(homedir(), '.local', 'state'), 'vanity-action')
  return join(base, `revoke.${catalog.replace(/\//g, '--')}.json`)
}

// messageOf is the commit message of a revocation.
export function messageOf(changed, reason) {
  const list = changed.map((p) => `- ${p.name} (${p.found?.entry.module ?? p.mark.module}, repository ${p.id})`).join('\n')
  return `chore(revoke): revoke ${changed.map((p) => p.name).join(', ')}\n\nReason: ${reason}\n\n${list}\n\nThe card, its picture and the version files are deleted; the entry stays\nfor the import path, revoked/<name>.json marks it.\n`
}

// revoke runs the three steps; returns the lines of its report.
export function revoke(opts, deps = {}) {
  const d = { ...defaults, ...deps }
  const { names, reason, dryRun = false, noPush = false } = opts
  const catalog = opts.catalog
  if (!catalog || !REPOSITORY.test(catalog)) throw Object.assign(new Error('--catalog is required: owner/name of the vanity showcase'), { usage: true })
  const [org] = catalog.split('/')
  const out = []
  if (!names.length) throw Object.assign(new Error('name the modules to revoke'), { usage: true })
  for (const n of names) if (!NAME.test(n)) throw Object.assign(new Error(`${n}: not a name of the catalog (kebab-case segments joined by /)`), { usage: true })
  if (!reason || !LINE.test(reason) || reason !== reason.trim()) throw Object.assign(new Error('--reason is required: one line, why the modules are revoked'), { usage: true })

  // the catalog: the checkout given, else a clone
  let hub = opts.hub ? resolve(opts.hub) : null
  let temp = null
  let kept = false
  if (!hub) {
    temp = mkdtempSync(join(tmpdir(), 'vanity-revoke-'))
    hub = join(temp, 'vanity')
    d.gh('repo', 'clone', catalog, hub, '--', '--quiet')
    out.push(`${catalog}: cloned into ${hub}`)
  }
  try {
    // the checkout is the catalog's: on main, and its origin fetches from
    // and pushes to the catalog on github.com; checked before any change
    const branch = d.git(hub, 'rev-parse', '--abbrev-ref', 'HEAD')
    if (branch !== 'main') throw new Error(`${hub}: on ${branch}; revoke commits to main, nothing changed`)
    const remotes = [['fetches from', d.git(hub, 'remote', 'get-url', 'origin')], ['pushes to', d.git(hub, 'remote', 'get-url', '--push', '--all', 'origin')]]
    for (const [how, urls] of remotes) {
      for (const u of urls.split('\n').filter(Boolean)) if (!d.isCatalog(u, catalog)) throw new Error(`${hub}: origin ${how} ${u}, not ${catalog} on github.com; nothing changed`)
    }

    // the plan of an interrupted run: the ids of its names, saved before the
    // files change (a module without a card has no other source but GitHub)
    const planFile = opts.state || stateFile(catalog)
    const saved = existsSync(planFile) ? JSON.parse(readFileSync(planFile, 'utf8')) : null
    if (saved && saved.catalog !== catalog) throw new Error(`${planFile}: the plan of another catalog (${saved.catalog})`)
    const savedIds = saved?.ids ?? {}
    const ownOf = (n, p) => p === `revoked/${n}.json` || p === `catalog/${n}/index.json` || p === `catalog/${n}/thumb.png` || new RegExp(`^history/${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/v[0-9]+\\.[0-9]+\\.[0-9]+\\.json$`).test(p)
    // the changed paths, tracked (staged or not) and untracked: commands that
    // print paths only, whatever the trimming of their output
    const lines = (...a) => d.git(hub, ...a).split('\n').filter(Boolean)
    // and the index on its own: a staged change whose working copy is back
    // at HEAD shows in neither of the others, yet a commit takes it
    const changedPaths = () => [...new Set([...lines('diff', '--name-only', 'HEAD'), ...lines('diff', '--cached', '--name-only', 'HEAD'), ...lines('ls-files', '--others', '--exclude-standard')])]
    const dirty = changedPaths()
    // uncommitted changes refuse, unless they are exactly what an unfinished
    // run of the saved plan leaves: for a name of that plan and of this run,
    // a deleted file of its own, or its mark with the saved id
    if (dirty.length) {
      // deleted in the working copy, and in the index unless not yet staged
      const staged = new Map(lines('diff', '--cached', '--name-status', 'HEAD').map((l) => [l.slice(l.indexOf('\t') + 1), l[0]]))
      const deleted = new Set(lines('diff', '--name-only', '--diff-filter=D', 'HEAD').filter((f) => !staged.has(f) || staged.get(f) === 'D'))
      // a new mark: untracked, or staged by a run that stopped at its commit
      const untracked = new Set([...lines('ls-files', '--others', '--exclude-standard'), ...lines('diff', '--name-only', '--diff-filter=A', 'HEAD')])
      const resumable = names.filter((n) => Object.hasOwn(savedIds, n))
      const leftover = (f) => resumable.some((n) => {
        if (!ownOf(n, f)) return false
        if (deleted.has(f)) return !f.startsWith('revoked/')
        if (f !== `revoked/${n}.json` || !untracked.has(f)) return false
        if (staged.has(f) && d.git(hub, 'diff', '--name-only', '--', f)) return false
        try {
          const m = JSON.parse(readFileSync(join(hub, f), 'utf8'))
          return m.name === n && m.repository_id === savedIds[n]
        } catch {
          return false
        }
      })
      const foreign = dirty.filter((f) => !leftover(f))
      if (foreign.length) throw new Error(`${hub}: the checkout has uncommitted changes (${foreign.join(', ')}); commit or stash them first`)
    }
    const ownPath = (p) => names.some((n) => ownOf(n, p))
    // a dry run reads the checkout as it is: no fetch, no merge
    if (!dryRun) d.git(hub, 'fetch', '--quiet', 'origin', 'main')
    // commits ahead of origin are only those of a revocation of these names
    // whose push did not happen: anything else is someone's work
    const ahead = lines('rev-list', 'origin/main..HEAD')
    // a commit of a revocation: one parent, its subject names some of these
    // names, and it only deletes their card and version files and adds
    // their marks
    const revocation = (c) => {
      const [, ...parents] = d.git(hub, 'rev-list', '--parents', '-n', '1', c).split(' ')
      if (parents.length !== 1) return false
      const subject = d.git(hub, 'log', '-1', '--format=%s', c)
      const m = /^chore\(revoke\): revoke (.+)$/.exec(subject)
      const said = m ? m[1].split(', ') : []
      if (!said.length || !said.every((n) => names.includes(n))) return false
      const changes = lines('diff-tree', '--no-commit-id', '--name-status', '-r', c).map((l) => [l[0], l.slice(l.indexOf('\t') + 1)])
      return changes.length > 0 && changes.every(([st, f]) => said.some((n) => (st === 'A' ? f === `revoked/${n}.json` : st === 'D' && f !== `revoked/${n}.json` && ownOf(n, f))))
    }
    const foreignCommits = ahead.filter((c) => !revocation(c))
    if (foreignCommits.length) throw new Error(`${hub}: main has ${foreignCommits.length} commit(s) ahead of origin that are not a revocation of these names; push or drop them first, nothing changed`)
    const behind = Number(d.git(hub, 'rev-list', '--count', 'HEAD..origin/main'))
    if (behind && ahead.length) throw new Error(`${hub}: main and origin/main diverged; rebase it first, nothing changed`)
    if (behind && dirty.length) throw new Error(`${hub}: origin/main moved while a revocation was unfinished; drop its changes (git -C ${hub} checkout -- . && git -C ${hub} clean -fd) and run again`)
    if (behind && !dryRun) d.git(hub, 'merge', '--quiet', '--ff-only', 'origin/main')
    if (dryRun) out.push(`${hub}: read as it is, not fetched${behind ? `; ${behind} commit(s) of origin/main not merged` : ''}`)

    // what each name is: its entry, its card or its mark
    const plan = names.map((name) => {
      const found = entryOf(hub, name)
      const cardPath = join(hub, 'catalog', name, 'index.json')
      const markPath = join(hub, 'revoked', `${name}.json`)
      const card = existsSync(cardPath) ? JSON.parse(readFileSync(cardPath, 'utf8')) : null
      const mark = existsSync(markPath) ? JSON.parse(readFileSync(markPath, 'utf8')) : null
      if (!found && !mark) throw new Error(`${name}: no entry in ${catalog}`)
      return { name, found, card, mark }
    })

    // the repository of each name, by id: its card, its mark, the saved
    // plan, else GitHub for the repository its entry names
    for (const p of plan) {
      // an id from a file is taken only when it is a repository id
      const id = [p.card?.repository_id, p.mark?.repository_id, savedIds[p.name]].find(isId) ?? idOf(d.gh, p.found?.entry)
      if (!isId(id)) throw new Error(`${p.name}: no repository id: neither a card, a mark nor GitHub for the repository of its entry has it; nothing changed`)
      p.id = id
    }
    const notes = ['ownership.yml: not changed; a revocation does not free a name, its line stays. Removing the line frees the name: a maintainer\'s commit of its own', ...gateNotes(org, catalog, plan)]
    if (!dryRun) {
      mkdirSync(dirname(planFile), { recursive: true })
      writeFileSync(planFile, JSON.stringify({ catalog, ids: { ...savedIds, ...Object.fromEntries(plan.map((p) => [p.name, p.id])) } }, null, 2) + '\n')
    }

    // 1. one commit
    const changed = []
    for (const p of plan) {
      const gone = own(hub, p.name)
      if (!dryRun) for (const f of gone) remove(hub, f)
      const markPath = `revoked/${p.name}.json`
      if (!p.mark) {
        const mark = { schema: 1, name: p.name, module: p.found.entry.module, repository_id: p.id, reason, revoked_at: d.now().toISOString().replace(/\.\d{3}Z$/, 'Z') }
        if (!dryRun) {
          mkdirSync(dirname(join(hub, markPath)), { recursive: true })
          writeFileSync(join(hub, markPath), canonical(mark))
        }
        gone.push(`+${markPath}`)
      }
      const pending = dirty.some((f) => ownOf(p.name, f))
      if (gone.length || pending) changed.push({ ...p, gone })
      out.push(gone.length ? `${p.name}: ${gone.filter((g) => !g.startsWith('+')).length} file(s) deleted, ${p.mark ? 'marked before' : `${markPath} written`}; ${p.found ? `${p.found.path} stays` : 'no entry'}` : pending ? `${p.name}: the changes of an unfinished run are committed now` : `${p.name}: revoked already`)
      if (dryRun) for (const g of gone) out.push(g.startsWith('+') ? `  write ${g.slice(1)}` : `  delete ${g}`)
    }
    if (dryRun) {
      if (changed.length) out.push(`commit message:\n${messageOf(changed, reason).trimEnd().replace(/^/gm, '  ')}`)
      out.push('dry run: nothing written, nothing pushed', ...notes)
      return out
    }

    if (changed.length) {
      // 2. the check of the catalog before the commit
      try {
        // the vet of this version, pinned by the commit of its tag; the tag
        // when it cannot be resolved
        d.check(hub, opts.check || `npx --yes github:octomation/vanity-action#${resolvePin(VERSION).sha ?? VERSION} vet .`)
      } catch (err) {
        // the files go back as they were, and the saved plan lets the next
        // run finish
        d.git(hub, 'checkout', '--quiet', '--', '.')
        d.git(hub, 'clean', '--quiet', '-fd', '--', 'revoked')
        throw new Error(`the check of the catalog refuses; nothing is committed and the files are restored. Fix the catalog, then run again:\n${(err.stdout || '') + (err.stderr || '') || err.message}`)
      }
      const mine = changedPaths().filter(ownPath)
      // deletions and the new marks: a path staged by an earlier run is fine
      const gone = mine.filter((f) => !existsSync(join(hub, f)))
      const added = mine.filter((f) => existsSync(join(hub, f)))
      if (gone.length) d.git(hub, 'rm', '--cached', '--quiet', '--ignore-unmatch', '--', ...gone)
      if (added.length) d.git(hub, 'add', '--', ...added)
      d.git(hub, 'commit', '--quiet', '-m', messageOf(changed, reason))
      out.push(`commit ${d.git(hub, 'rev-parse', '--short', 'HEAD')}: revoke ${changed.map((p) => p.name).join(', ')}`)
    }
    const unpushed = Number(d.git(hub, 'rev-list', '--count', 'origin/main..HEAD'))
    if (noPush) {
      // the commit stays local, and so does the plan: a later run pushes it
      if (temp) kept = true
      out.push(unpushed ? `${catalog}: not pushed (--no-push); main of ${hub} is ${unpushed} commit(s) ahead, a run without --no-push pushes it` : `${catalog}: nothing to push`, ...notes)
      return out
    }
    if (unpushed) {
      d.git(hub, 'push', '--quiet', 'origin', 'HEAD:main')
      out.push(`${catalog}: main pushed`)
    } else out.push(`${catalog}: nothing to push`)
    // the plan is done for these names; others of an older run stay
    if (saved || existsSync(planFile)) {
      const rest = Object.fromEntries(Object.entries(JSON.parse(readFileSync(planFile, 'utf8')).ids).filter(([n]) => !names.includes(n)))
      if (Object.keys(rest).length) writeFileSync(planFile, JSON.stringify({ catalog, ids: rest }, null, 2) + '\n')
      else rmSync(planFile, { force: true })
    }
    out.push(...notes)
    return out
  } finally {
    if (temp && !opts.keep && !kept) rmSync(temp, { recursive: true, force: true })
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  const opts = { names: [], dryRun: false, noPush: false }
  const usage = 'usage: node revoke.mjs <name>... --catalog <owner/name> --reason <text> [--hub <dir>] [--dry-run] [--no-push] [--check <cmd>]'
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--reason') opts.reason = args[++i]
    else if (args[i] === '--catalog') opts.catalog = args[++i]
    else if (args[i] === '--hub') opts.hub = args[++i]
    else if (args[i] === '--check') opts.check = args[++i]
    else if (args[i] === '--dry-run') opts.dryRun = true
    else if (args[i] === '--no-push') opts.noPush = true
    else if (args[i].startsWith('-')) {
      console.error(usage)
      process.exit(2)
    } else opts.names.push(args[i])
  }
  try {
    console.log(revoke(opts).join('\n'))
  } catch (err) {
    console.error(err.message)
    if (err.usage) console.error(usage)
    process.exit(err.usage ? 2 : 1)
  }
}
