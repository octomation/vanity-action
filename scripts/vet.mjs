// vet: the check of a vanity showcase that its own CI runs, the command of
// this channel the showcase pins. In order:
//
//   1. hugs.json: a vanity showcase of a contract this action writes, and
//      its site, whose host every module path is of;
//   2. no data of the previous contract: no cards/;
//   3. every record passes the definition of its place in schema/hugs/;
//   4. the bytes of every record and the pictures next to the cards;
//   5. the entries: the invariants of the catalog (entry.mjs);
//   6. the records agree with each other (bytes.mjs);
//   7. with PUB_VANITY given, the cards and the files of the versions are of
//      the repositories it admits.
//
// It knows no page and no command: Hugs makes them. Exit 1 on any problem.

import { existsSync } from 'node:fs'
import { join } from 'node:path'

import { admission, agreement, catalogWarnings, checkBytes, opaqueNames, readCatalogDir } from './bytes.mjs'
import { checkCatalog } from './entry.mjs'
import { registryOf, VARIABLE } from './gate.mjs'
import { CONTRACT, vetCatalog } from './schema.mjs'
import { readShowcaseDir } from './showcase.mjs'

// vetFiles checks the records of a showcase (a Map of path to bytes) of
// host: the contract, the bytes, the entries and the agreement. registry:
// PUB_VANITY parsed, or null when not given. Returns the problems.
// newer: 'keep' leaves a card of a newer contract and its files of versions
// as they are (describe and publish keep what they cannot judge); 'problem'
// names each, as the check of a showcase does: a number above the contract
// this action reads is an error there. The admission holds them either way.
export function vetFiles(cue, files, { host, registry = null, newer = 'keep', vetCatalog: shape = vetCatalog } = {}) {
  const opaque = opaqueNames(files)
  // a card of a newer contract and its files of versions are kept as they
  // are: not this action's to judge
  const known = new Map([...files].filter(([p]) => {
    const m = /^catalog\/(.+)\/index\.json$/.exec(p) || /^history\/(.+)\/v[0-9]+\.[0-9]+\.[0-9]+\.json$/.exec(p)
    return !(m && opaque.has(m[1]))
  }))
  const entries = new Map([...files].filter(([p]) => p.startsWith('modules/')))
  return [
    ...shape(cue, known),
    ...checkBytes(files, opaque),
    ...checkCatalog(entries, host),
    ...agreement(files, opaque),
    ...(registry ? admission(files, registry, new Set()) : []),
    ...(newer === 'problem' ? newerProblems(files) : []),
    ...strays(files),
  ]
}

// newerProblems names the cards of a contract newer than the package.
function newerProblems(files) {
  const out = []
  for (const [path, raw] of files) {
    if (!/^catalog\/.+\/index\.json$/.test(path)) continue
    let schema
    try {
      schema = JSON.parse(raw.toString('utf8')).schema
    } catch {
      continue
    }
    if (Number.isInteger(schema) && schema > CONTRACT) out.push(`${path}: schema ${schema}, not the contract ${CONTRACT} this vet reads; move the showcase's check to a version of the action that writes it`)
  }
  return out.sort()
}

// strays names a file under catalog/ or history/ that is no record of the
// contract: a card, its picture, a file of a version.
function strays(files) {
  return [...files.keys()]
    .filter((p) => (p.startsWith('catalog/') && !/^catalog\/.+\/(index\.json|thumb\.png)$/.test(p)) || (p.startsWith('history/') && !/^history\/.+\/v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.json$/.test(p)))
    .sort()
    .map((p) => `${p}: no record of the contract (a card catalog/<name>/index.json, its thumb.png, a file history/<name>/vX.Y.Z.json)`)
}

// vetDir checks the showcase checkout at root: { problems, warnings, files,
// admission }. env.PUB_VANITY, when set, is the registry of the admission.
export function vetDir(cue, root, env = process.env) {
  const showcase = readShowcaseDir(root)
  if (showcase.problem) return { problems: [showcase.problem], warnings: [], files: null }
  if (existsSync(join(root, 'cards'))) return { problems: ['cards/: the cards of the previous contract; the showcase holds them in catalog/<name>/index.json now, and a publication of this action writes them there'], warnings: [], files: null }
  const files = readCatalogDir(root)
  if (!files) return { problems: [`${root}: no modules/ here: not the root of a vanity showcase`], warnings: [], files: null }
  let registry = null
  let note = `admission: not checked: ${VARIABLE} is not set`
  if (env[VARIABLE]) {
    const parsed = registryOf(env[VARIABLE])
    if (parsed.error) return { problems: [parsed.error], warnings: [], files }
    registry = parsed.registry
    note = `admission: checked against ${VARIABLE}`
  }
  return { problems: vetFiles(cue, files, { host: showcase.host, registry, newer: 'problem' }), warnings: catalogWarnings(files), files, admission: note }
}
