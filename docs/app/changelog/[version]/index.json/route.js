import { twin } from '../../../../kit/agents/routes.mjs'
import { versionParams } from '../../../../kit/releases.mjs'

export const dynamic = 'force-static'
export const dynamicParams = false
export const generateStaticParams = versionParams

export async function GET(request, { params }) {
  const { version } = await params
  return twin(`changelog/${version}/`, 'json')
}
