import nextra from 'nextra'
import { codeTheme } from './kit/code-theme.mjs'

const withNextra = nextra({
  readingTime: true,
  mdxOptions: { rehypePrettyCodeOptions: { theme: codeTheme } },
})
const staticExport = process.env.TARGET === 'static'

export default withNextra({
  turbopack: { root: import.meta.dirname },
  agentRules: false,
  experimental: { agentUpgrade: false },
  devIndicators: false,
  basePath: process.env.BASE_PATH || '',
  trailingSlash: true,
  skipTrailingSlashRedirect: true,
  env: {
    BASE_PATH: process.env.BASE_PATH || '',
    FAMILY_ORIGINS: process.env.FAMILY_ORIGINS || '',
  },
  ...(staticExport && {
    output: 'export',
    distDir: 'dist',
    images: { unoptimized: true },
  }),
})
