// Static route helpers for index.md, index.json and /llms.txt.
import { llmsTxt, markdownOf, recordOf } from './render.mjs'
import { pageAt, sitePages } from './pages.mjs'

const reply = (body, type) => new Response(body, { headers: { 'Content-Type': `${type}; charset=utf-8` } })

export async function twin(path, format) {
  const page = await pageAt(path)
  if (!page) return new Response('Not found', { status: 404 })
  return format === 'md' ? reply(markdownOf(page), 'text/markdown') : reply(`${JSON.stringify(recordOf(page), null, 2)}\n`, 'application/json')
}

export const llms = async () => reply(await llmsTxt(), 'text/plain')

export const NO_PAGE = '_none'

export async function docParams() {
  const pages = await sitePages()
  const params = pages.filter(page => page.kind === 'doc' && page.path !== 'docs/').map(page => ({ page: page.path.split('/')[1] }))
  return params.length ? params : [{ page: NO_PAGE }]
}
