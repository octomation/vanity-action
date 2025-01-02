import { importPage } from 'nextra/pages'
import { docsNav, social } from '../../../kit/content.mjs'
import { Doc } from '../../../kit/docs.jsx'
import { DocLd } from '../../../kit/ld/index.jsx'
import { site } from '../../../site.config.mjs'

export const dynamicParams = false

const route = mdxPath => ['docs', ...(mdxPath || [])]
const address = mdxPath => `${route(mdxPath).join('/')}/`

export async function generateStaticParams() {
  const groups = await docsNav()
  return groups.flatMap(group => group.items).map(item => ({ mdxPath: item.href.split('/').filter(Boolean).slice(1) }))
}

export async function generateMetadata({ params }) {
  const { mdxPath } = await params
  const { metadata } = await importPage(route(mdxPath))
  const groups = await docsNav()
  const here = `/${address(mdxPath)}`
  const navItem = groups.flatMap(group => group.items).find(item => item.href === here)
  const title = metadata.title || navItem?.title || site.name
  const description = metadata.description || `${title} — documentation for ${site.name} (${site.repo}).`
  return { title, description, ...social({ path: address(mdxPath), title: `${title} · ${site.name}`, description }) }
}

export default async function Page({ params }) {
  const { mdxPath } = await params
  const { default: Content, toc, metadata } = await importPage(route(mdxPath))
  const groups = await docsNav()
  const here = `/${address(mdxPath)}`
  const navItem = groups.flatMap(group => group.items).find(item => item.href === here)
  const title = metadata.title || navItem?.title || site.name
  const description = metadata.description || `${title} — documentation for ${site.name} (${site.repo}).`
  const mergedMeta = { ...metadata, title, description }
  return (
    <>
      <Doc site={site} groups={groups} here={here} metadata={mergedMeta} toc={toc.filter(item => item.depth > 1)}>
        <Content />
      </Doc>
      <DocLd path={address(mdxPath)} title={title} description={description} />
    </>
  )
}
