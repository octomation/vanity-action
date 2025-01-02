// Shared base-path helper for static assets and twin links (index.md, index.json,
// llms.txt, feed.xml, schema). Next.js <Link> already prepends basePath on its own;
// plain <a>, <img> and fetch() use withBase().
export const basePath = (process.env.BASE_PATH || '').replace(/\/$/, '')

export function withBase(path = '/') {
  const clean = path.startsWith('/') ? path : `/${path}`
  return `${basePath}${clean}`
}
