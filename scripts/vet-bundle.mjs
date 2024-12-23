#!/usr/bin/env node
// Builds vet.mjs: the byte check of a catalog (scripts/bytes.mjs) as one
// file with no imports but node:, for a catalog to run before the action's
// release can be pinned:
//
//   node scripts/vet-bundle.mjs > vet.mjs
//   node vet.mjs [<catalog dir>]
//
// tests/e2e.test.mjs runs the bundle.

import { readFileSync } from 'node:fs'

const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8')
const pick = (src, re, what) => {
  const m = re.exec(src)
  if (!m) throw new Error(`vet-bundle: ${what} not found`)
  return m[0]
}

export function bundle() {
  const card = read('./card.mjs')
  const entry = read('./entry.mjs')
  const go = read('./go.mjs')
  const bytes = read('./bytes.mjs')
  const address = read('./address.mjs')
    .replace(/^import [^\n]*\n/gm, '')
    .replace(/^\/\/ The rule of addresses[\s\S]*?\n\n/, '')
  const version = JSON.parse(read('../package.json')).version
  const body = bytes
    .replace(/^import [^\n]*\n/gm, '')
    .replace(/^\/\/ What the schema cannot see[\s\S]*?\n\n/, '')
  return `#!/usr/bin/env node
// vet.mjs of octomation/vanity-action v${version}, built by scripts/vet-bundle.mjs:
// what cue cannot see in a catalog checkout. Every entry and
// card in canonical ASCII bytes, thumb.png next to a card exactly when it
// says so, the link and the packages of every card and the install of every
// file of version by the rule of addresses; a card of a newer schema is left
// as it is.
//
//   node vet.mjs [<catalog dir>]
//
// Exit codes: 0 OK, 1 problems or not the root of a catalog, 2 usage.

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'

${pick(go, /export class UsageError extends Error \{\}/, 'UsageError')}

${address}
${pick(card, /export const CARD_SCHEMA = \d+/, 'CARD_SCHEMA')}

${pick(card, /export const canonical = \(value\) =>\n[^\n]*\n/, 'canonical')}
${pick(entry, /export const KEYS = \[[^\]]*\]/, 'KEYS')}

${pick(entry, /export function format\(entry\) \{[\s\S]*?\n\}\n/, 'format')}
${body}
const args = process.argv.slice(2)
if (args.length > 1 || args.some((a) => a.startsWith('-'))) {
  console.error('usage: node vet.mjs [<catalog dir>]')
  process.exit(2)
}
const root = resolve(args[0] || '.')
const files = readCatalogDir(root)
if (!files) {
  console.error(\`\${root}: no modules/ here: not the root of a catalog\`)
  process.exit(1)
}
const problems = checkBytes(files)
for (const p of problems) console.log(p)
for (const w of catalogWarnings(files)) console.log(\`warning: \${w}\`)
if (problems.length) process.exit(1)
console.log(\`OK \${[...files.keys()].filter((p) => p.endsWith('.json')).length} records\`)
`
}

if (process.argv[1] && new URL(import.meta.url).pathname === process.argv[1]) process.stdout.write(bundle())
