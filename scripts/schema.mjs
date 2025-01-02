// The contract: a copy of the CUE package hugs of octolab/hugs in
// schema/hugs/, never edited here, and its checks with the cue of cue.mjs.
// A record is vetted with the definition of its place: the card
// catalog/<name>/index.json with #VanityRecord, the file of a version
// history/<name>/<tag>.json with #VanityVersion, the entry
// modules/<module path>.json with #VanityEntry, the mark revoked/<name>.json
// with #VanityRevoked, the link to a neighbour with #Neighbor and the link of
// this channel with #VanityRef.

import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { cueVet } from './cue.mjs'

export const SCHEMA_DIR = fileURLToPath(
  typeof HUGS_BUNDLED !== 'undefined' && HUGS_BUNDLED
    ? new URL('../schema/hugs/', import.meta.url)
    : new URL('.', import.meta.resolve('@octolab/hugs/schema/core.cue')),
)
// the number of the contract the package holds
export const CONTRACT = 1

const packageFiles = () =>
  readdirSync(SCHEMA_DIR)
    .filter((f) => f.endsWith('.cue'))
    .sort()
    .map((f) => join(SCHEMA_DIR, f))

// DEFINITIONS: the definition of each place of a showcase, by its path.
export const DEFINITIONS = [
  [/^catalog\/.+\/index\.json$/, '#VanityRecord'],
  [/^history\/.+\/v[0-9]+\.[0-9]+\.[0-9]+\.json$/, '#VanityVersion'],
  [/^modules\/.+\.json$/, '#VanityEntry'],
  [/^revoked\/.+\.json$/, '#VanityRevoked'],
]

export const definitionOf = (path) => DEFINITIONS.find(([re]) => re.test(path))?.[1] ?? null

// vet checks one value (bytes or a string of JSON) against a definition of
// the package and returns the problems cue reports, empty when it passes.
export function vet(cue, bytes, definition) {
  return vetMany(cue, [['value.json', bytes]], definition)
}

// vetMany checks several values against one definition in one run of cue:
// files is a list of [name, bytes]; a problem names the file.
export function vetMany(cue, files, definition) {
  if (!files.length) return []
  const dir = mkdtempSync(join(tmpdir(), 'vanity-vet-'))
  try {
    const listed = []
    for (const [name, bytes] of files) {
      const file = join(dir, ...name.split('/'))
      mkdirSync(join(file, '..'), { recursive: true })
      writeFileSync(file, bytes)
      listed.push(file)
    }
    // cue names a file relative to its working directory: the values as
    // ./<name>, the package as schema/hugs/<file>
    return cueVet(cue, ['-c', '-d', definition, ...packageFiles(), ...listed.map((f) => `./${f.slice(dir.length + 1)}`)], { cwd: dir }).map((line) =>
      line.replace(/(?:\.\.\/)+(?:[^\s:]*\/)?(?:schema\/hugs|@octolab\/hugs\/schema)\//g, 'schema/hugs/').replaceAll(SCHEMA_DIR, 'schema/hugs/'),
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

// vetCatalog checks every record of a showcase (a Map of path to bytes)
// with the definition of its place, one run of cue per definition. Files of
// no place are not its business. Returns the problems, empty when it passes.
export function vetCatalog(cue, files) {
  const out = []
  for (const [, definition] of DEFINITIONS) {
    const group = [...files].filter(([p]) => definitionOf(p) === definition).sort((a, b) => (a[0] < b[0] ? -1 : 1))
    out.push(...vetMany(cue, group, definition))
  }
  return out
}
