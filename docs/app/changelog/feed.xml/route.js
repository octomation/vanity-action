import { feed } from '../../../kit/ld/feed.mjs'

export const dynamic = 'force-static'

export const GET = () => new Response(feed(), { headers: { 'Content-Type': 'application/atom+xml; charset=utf-8' } })
