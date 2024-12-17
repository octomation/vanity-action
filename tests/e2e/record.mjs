#!/usr/bin/env node
// Records the artifacts of the offline mode once, with the network: for
// every public entry of a catalog's modules/, a shallow clone of its version
// tag (or of the default branch of a seed) listed with the action's own
// lister. The offline mode serves these instead of a checkout.
//
//   node tests/e2e/record.mjs <modules dir> <snapshots dir> > tests/e2e/artifacts.json

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

import { cloneArtifact } from '../../scripts/snapshot.mjs'

const [modules, snapshots] = process.argv.slice(2)
const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]))
const out = {}
for (const f of walk(modules).filter((f) => f.endsWith('.json')).sort()) {
  const e = JSON.parse(readFileSync(f, 'utf8'))
  if (e.visibility !== 'public') continue
  const repository = e.repository.replace('https://github.com/', '')
  const repo = JSON.parse(readFileSync(join(snapshots, repository.replace('/', '__'), 'repo.json'), 'utf8'))
  const ref = e.version ?? repo.default_branch
  const a = cloneArtifact(repo.full_name, ref)
  out[`${repo.full_name}@${ref}`] = { module: a.module, commit: a.commit, packages: a.packages, mains: a.mains }
  process.stderr.write(`${repo.full_name}@${ref}: ${a.mains.length} main\n`)
}
process.stdout.write(`${JSON.stringify(out, null, 2)}\n`)
