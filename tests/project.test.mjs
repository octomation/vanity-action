import assert from 'node:assert/strict'
import { test } from 'node:test'
import { coreOf } from '../scripts/core.mjs'
import { remoteGuide } from '../scripts/project.mjs'

const fields = (repo, guideFile) => {
  const { core } = coreOf({ repo, guideFile, readme: null, icon: null, thumb: null, release: null })
  return Object.fromEntries(Object.entries(core.project).filter(([k]) => k === 'series' || k === 'guides'))
}

test('series needs a family and guides need a project website', () => {
  const topics = ['family--lab', 'theme--dev']
  const repo = { id: 1, full_name: 'example/starter', homepage: 'https://example.org/rust', is_template: true, topics }
  const guides = { human: 'docs/', agent: 'agents/' }
  const declaration = Buffer.from(JSON.stringify({ guides }))
  assert.deepEqual(fields(repo), {})
  assert.deepEqual(fields(repo, declaration), { guides })
  const series = 'starters'
  assert.deepEqual(fields({ ...repo, topics: [...topics, 'series--starters'] }, declaration), { guides, series })
  const service = { ...repo, is_template: false, topics: [...topics, 'kind--service'] }
  assert.deepEqual(fields(service, declaration), { guides })
  assert.throws(() => fields({ ...service, homepage: null }, declaration), /project.url/)
  for (const axes of [['series--x'], [...topics, 'series--x', 'series--y'], [...topics, 'series--bad--name']]) {
    assert.throws(() => fields({ ...repo, topics: axes }), /series/)
  }
  assert.throws(() => fields({ ...repo, homepage: null }, declaration), /project.url/)
})

test('describe distinguishes a missing declaration from an unreadable tree at the requested commit', async () => {
  const sha = 'a'.repeat(40)
  const tree = 'b'.repeat(40)
  const blob = 'c'.repeat(40)
  const bytes = Buffer.from('{"guides":{"human":"guide/"}}')
  const objects = {
    [`trees/${sha}`]: { truncated: false, tree: [{ path: '.github', type: 'tree', mode: '040000', sha: tree }] },
    [`trees/${tree}`]: { truncated: false, tree: [{ path: 'hugs.json', type: 'blob', mode: '100644', sha: blob, size: bytes.length }] },
    [`blobs/${blob}`]: { sha: blob, encoding: 'base64', content: bytes.toString('base64') },
  }
  const read = () => remoteGuide((method, url) => {
    assert.equal(method, 'GET')
    return objects[url.slice('/repos/example/starter/git/'.length)]
  }, 'example/starter', sha)
  assert.deepEqual(await read(), bytes)
  objects[`trees/${tree}`].tree[0].mode = '120000'
  await assert.rejects(read, /regular file/)
  objects[`trees/${tree}`] = { truncated: false, tree: [] }
  assert.equal(await read(), undefined)
  objects[`trees/${tree}`].truncated = true
  await assert.rejects(read, /cannot verify tree/)
  delete objects[`trees/${tree}`]
  await assert.rejects(read, /cannot verify tree/)
})
