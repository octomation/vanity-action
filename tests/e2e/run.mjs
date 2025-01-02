#!/usr/bin/env node
// The offline end-to-end run, written to local directories:
//
//   node tests/e2e/run.mjs replay <dir>    describe, then publish into the same complete catalog
//   node tests/e2e/run.mjs dry-run <dir>   the catalog after describe over the
//                                          entries of as-is (<dir>/as-is) and
//                                          after publish of every published
//                                          card of target (<dir>/target)
//   node tests/e2e/run.mjs core-out <dir>  the core block of every snapshot of
//                                          the package, <block>.json, as the
//                                          vanity channel carries it
//   node tests/e2e/run.mjs again <hub dir> [as-is|target]
//                                          describe over the entries and cards
//                                          of a catalog checkout, with GitHub
//                                          answering from the snapshots of the
//                                          state: exit 0 when it writes nothing
//                                          (the initial fill is
//                                          idempotent), 1 with the changes
//
// No network: GitHub is the fake of offline.mjs.

import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

import { readCatalogDir } from '../../scripts/bytes.mjs'
import { canonical } from '../../scripts/card.mjs'
import { coreOf } from '../../scripts/core.mjs'
import { snapshotOf } from '../../scripts/snapshot.mjs'
import { hubFiles, runDescribe, runPublish, snapshots } from './offline.mjs'

// PUBLISHED: the published cards of target, with their release
export const PUBLISHED = [
  ['cli', 'octolab/cli', 'v0.6.4'],
  ['maintainer', 'octomation/maintainer', 'v0.6.2'],
  ['reminders', 'tact-app/reminders', 'v0.1.0'],
]

function writeTree(dir, files, { fresh = false } = {}) {
  if (fresh) mkdirSync(dir)
  else rmSync(dir, { recursive: true, force: true })
  for (const [path, bytes] of Object.entries(files)) {
    const f = join(dir, ...path.split('/'))
    mkdirSync(dirname(f), { recursive: true })
    writeFileSync(f, bytes)
  }
}

// asIs is describe over the entries of as-is with no card yet: the initial
// fill of the catalog.
export async function asIs() {
  return runDescribe({ files: hubFiles({ state: 'as-is', cards: false }) })
}

// target is publish of each published card of target in turn, from the
// stub with the module's entry taken away: the module's first release on
// the new action writes its entry and its card.
export async function target() {
  let files = hubFiles({ state: 'target' })
  const runs = []
  for (const [name, repository, tag] of PUBLISHED) {
    const card = JSON.parse(files[`catalog/${name}/index.json`])
    const rest = { ...files }
    delete rest[`modules/${card.module}.json`]
    const r = await runPublish({ files: rest, repository, tag })
    runs.push({ name, out: r.out, log: r.log })
    files = r.files
  }
  return { files, runs }
}

const [command, out, state = 'as-is'] = process.argv.slice(2)
if (command === 'replay' && out) {
  // The historical target deliberately lacks some history. Start with the
  // initial fill so the site can check every version that a card names.
  const initial = await asIs()
  if (initial.out.failed) throw new Error(initial.out.failed)
  let files = initial.files
  for (const [name, repository, tag] of PUBLISHED) {
    const result = await runPublish({ files, repository, tag })
    if (result.out.decision !== 'publish') throw new Error(name + ': ' + result.log.join('\n'))
    files = result.files
  }
  writeTree(out, files, { fresh: true })
} else if (command === 'dry-run' && out) {
  const a = await asIs()
  writeTree(join(out, 'as-is'), a.files)
  const t = await target()
  writeTree(join(out, 'target'), t.files)
  console.log(`as-is: described ${a.out.described.split(',').filter(Boolean).length}, skipped ${a.out.skipped.split('\n').filter(Boolean).length}`)
  for (const r of t.runs) console.log(`target: ${r.name} ${r.out.decision} ${r.out['catalog-tag']}`)
} else if (command === 'core-out' && out) {
  rmSync(out, { recursive: true, force: true })
  mkdirSync(out, { recursive: true })
  const all = snapshots()
  for (const { block, dir } of all) writeFileSync(join(out, `${block}.json`), canonical(coreOf(snapshotOf(dir)).core))
  console.log(`${all.length} blocks`)
} else if (command === 'again' && out) {
  const read = readCatalogDir(out)
  if (!read) {
    console.error(`${out}: no modules/ here: not the root of a catalog`)
    process.exit(1)
  }
  const files = Object.fromEntries([...read].map(([p, b]) => [p, p.endsWith('.png') ? b : b.toString('utf8')]))
  const r = await runDescribe({ files, state })
  const after = r.files
  const changed = [...new Set([...Object.keys(files), ...Object.keys(after)])]
    .filter((p) => !(p in after) || !(p in files) || !Buffer.from(after[p]).equals(Buffer.from(files[p])))
    .sort()
  // a skip for any reason but a card a module may not have leaves a card
  // unchecked: it is named and fails the run
  const unchecked = r.out.skipped.split('\n').filter((l) => l && !/: (private|internal): a card is public/.test(l))
  console.log(`${state}: ${Object.keys(files).length} files; ${r.log.findLast((l) => /^described \d+, unchanged \d+/.test(l))}; changed ${r.out.changed}`)
  for (const p of changed) console.log(`changed: ${p}`)
  for (const l of unchecked) console.log(`unchecked: ${l}`)
  for (const l of r.out.failed.split('\n').filter(Boolean)) console.log(`failed: ${l}`)
  if (changed.length || unchecked.length || r.out.failed) process.exit(1)
  console.log('nothing written')
} else if (command) {
  console.error('usage: node tests/e2e/run.mjs replay|dry-run|core-out <dir> | again <hub dir> [as-is|target]')
  process.exit(2)
}
