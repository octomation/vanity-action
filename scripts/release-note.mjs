#!/usr/bin/env node
// cd's check of this repository's own release before the release exists and
// locks the tag: the note and the picture must pass what
// octomation/changelog-action asks of every project, since the changelog job
// announces the release with them. Prints the release title and writes the
// release body, both read with the same parser.
//
//   node scripts/release-note.mjs v0.2.0 "$RUNNER_TEMP/notes.md"

import { readFileSync, writeFileSync } from 'node:fs'

import { checkPicture, readNote } from './note.mjs'

const [tag, out] = process.argv.slice(2)
const fail = (message) => {
  // stderr: cd captures stdout as the title
  console.error(`::error::${message.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')}`)
  process.exit(1)
}
if (!tag || !out) fail('usage: release-note.mjs <tag> <body file>')

const path = `docs/content/changelog/${tag}.md`
let note
try {
  note = readNote(readFileSync(path, 'utf8'), { tag, at: path })
} catch (err) {
  fail(err.code === 'ENOENT' ? `${path}: no release note at the tag` : err.message)
}
let picture
try {
  picture = readFileSync('docs/public/thumb.png')
} catch {
  fail('docs/public/thumb.png: no picture at the tag')
}
const problems = checkPicture(picture)
if (problems.length) fail(`docs/public/thumb.png: ${problems.join('; ')}`)

writeFileSync(out, note.body)
console.log(note.title)
