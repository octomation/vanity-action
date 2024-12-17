// readBlob reads a regular file of a commit from git objects, and nothing
// else: no symbolic link, no directory, no pattern.

import assert from 'node:assert/strict'
import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

import { readBlob } from '../scripts/go.mjs'
import { git, makeRepo } from './fake.mjs'

test('readBlob reads regular files only, by a literal path', () => {
  const { dir, sha } = makeRepo({
    edit: (d) => {
      mkdirSync(join(d, 'docs/public'), { recursive: true })
      writeFileSync(join(d, 'docs/public/thumb.png'), Buffer.from([0, 1, 2, 255]))
      writeFileSync(join(d, 'docs/public/[a].png'), 'literal')
      symlinkSync('thumb.png', join(d, 'docs/public/link.png'))
    },
  })
  assert.deepEqual([...readBlob(dir, sha, 'docs/public/thumb.png')], [0, 1, 2, 255])
  assert.equal(readBlob(dir, sha, 'docs/public/[a].png').toString(), 'literal')
  assert.equal(readBlob(dir, sha, 'docs/public/a.png'), null)
  assert.equal(readBlob(dir, sha, 'docs/public/*.png'), null)
  assert.equal(readBlob(dir, sha, 'docs/public/link.png'), null)
  assert.equal(readBlob(dir, sha, 'docs/public'), null)
  assert.equal(readBlob(dir, sha, 'docs/public/missing.png'), null)
  // read at the commit, not from the working tree
  writeFileSync(join(dir, 'docs/public/thumb.png'), 'changed')
  assert.deepEqual([...readBlob(dir, sha, 'docs/public/thumb.png')], [0, 1, 2, 255])
  assert.equal(git(dir, 'rev-parse', 'HEAD'), sha)
})
