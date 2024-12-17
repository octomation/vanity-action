// The schema of the vanity channel, schema/vanity.cue, and its checks with
// the cue of cue.mjs: one card or file of history, and the catalog's working
// copy with every cross-file rule.

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { cueVet } from './cue.mjs'

export const SCHEMA = fileURLToPath(new URL('../schema/vanity.cue', import.meta.url))

// vet checks a card against a definition of the schema and returns the
// problems cue reports, empty when it passes.
export function vet(cue, card, definition = '#Card') {
  const dir = mkdtempSync(join(tmpdir(), 'vanity-card-'))
  try {
    const file = join(dir, 'index.json')
    writeFileSync(file, card)
    return cueVet(cue, ['-c', '-d', definition, SCHEMA, file]).map((line) => line.replaceAll(dir, '.'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

// vetCatalog runs the check of the catalog's working copy, the one command
// of the contract, over the entries and cards of files (a Map of path to
// bytes): every cross-file rule of schema/vanity.cue applies. Returns the
// problems, empty when it passes.
export function vetCatalog(cue, files) {
  const dir = mkdtempSync(join(tmpdir(), 'vanity-catalog-'))
  try {
    const listed = []
    for (const [path, bytes] of files) {
      if (!/^modules\/.+\.json$/.test(path) && !/^cards\/.+\/index\.json$/.test(path) && !/^history\/.+\/v[0-9]+\.[0-9]+\.[0-9]+\.json$/.test(path) && !/^revoked\/.+\.json$/.test(path)) continue
      const file = join(dir, ...path.split('/'))
      mkdirSync(join(file, '..'), { recursive: true })
      writeFileSync(file, bytes)
      listed.push(file)
    }
    if (!listed.length) return []
    return cueVet(cue, ['-c', SCHEMA, '--with-context', '-l', '"files"', '-l', 'filename', ...listed.sort()]).map((line) => line.replaceAll(`${dir}/`, ''))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
