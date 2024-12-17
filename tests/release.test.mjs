// The release of this repository: the version and the newest release note
// with its picture pass what octomation/changelog-action asks of every
// project, so ci on main catches a bad note before the tag. cd checks the
// same with scripts/release-note.mjs before the release exists.

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { compareStable } from '../scripts/entry.mjs'
import { checkPicture, readNote } from '../scripts/note.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const newest = () =>
  readdirSync(join(ROOT, 'docs/content/changelog')).map((f) => /^(v\d+\.\d+\.\d+)\.md$/.exec(f)?.[1]).filter(Boolean).sort(compareStable).at(-1)

test('the newest release note and the picture pass what changelog-action asks', () => {
  const tag = newest()
  const note = readNote(readFileSync(join(ROOT, `docs/content/changelog/${tag}.md`), 'utf8'), { tag, at: tag })
  assert.ok(note.slogan)
  assert.deepEqual(checkPicture(readFileSync(join(ROOT, 'docs/public/thumb.png'))), [])
})

test('release-note.mjs prints the title and writes the body; a bad tag fails', () => {
  const tag = newest()
  const out = join(mkdtempSync(join(tmpdir(), 'vanity-note-')), 'notes.md')
  const ok = spawnSync(process.execPath, ['scripts/release-note.mjs', tag, out], { cwd: ROOT, encoding: 'utf8' })
  assert.equal(ok.status, 0, ok.stderr)
  assert.match(ok.stdout, new RegExp(`^${tag.replaceAll('.', '\\.')} — .+\\n$`))
  assert.doesNotMatch(readFileSync(out, 'utf8'), /^# /)
  const bad = spawnSync(process.execPath, ['scripts/release-note.mjs', 'v9.9.9', out], { cwd: ROOT, encoding: 'utf8' })
  assert.equal(bad.status, 1)
  assert.match(bad.stderr, /::error::docs\/content\/changelog\/v9\.9\.9\.md: no release note at the tag/)
})

test('readNote reads the heading, the slogan and the description the way changelog-action does', () => {
  const note = readNote('---\ndescription: "One  line."\n---\n\n# v1.2.3 — Short and sweet.\n\nBody.\n', { tag: 'v1.2.3', at: 'n' })
  assert.deepEqual(note, { title: 'v1.2.3 — Short and sweet.', slogan: 'Short and sweet', description: 'One line.', body: 'Body.\n' })
  assert.throws(() => readNote(`# v1.2.3 — ${'x'.repeat(49)}\n`, { tag: 'v1.2.3', at: 'n' }), /49 characters, the limit is 48/)
  assert.throws(() => readNote('# v1.2.4 — Wrong tag.\n', { tag: 'v1.2.3', at: 'n' }), /is not "v1\.2\.3 — Slogan\."/)
})
