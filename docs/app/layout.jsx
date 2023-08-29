import { Footer, Layout, Navbar } from 'nextra-theme-docs'
import { Head } from 'nextra/components'
import { getPageMap } from 'nextra/page-map'
import 'nextra-theme-docs/style.css'
import './globals.css'
import './brand.css'
import './landing.css'
import { siteUrl } from '../site.mjs'
import { groupReleases } from '../navigation.mjs'

export const metadata = {
  title: { default: 'vanity-action — Tag the release. go.octolab.org follows.', template: '%s · vanity-action' },
  description: 'A GitHub Action that publishes a Go module’s stable release to go.octolab.org: on a signed tag, one job lists the packages and writes one entry into the octolab/vanity catalog.',
  metadataBase: new URL(siteUrl),
  icons: { icon: `${process.env.BASE_PATH || ''}/icon.svg` },
}

function withExportLinks(items) {
  return items.map(item => ({
    ...item,
    ...('frontMatter' in item && { href: item.href || `${item.route.replace(/\/$/, '')}/` }),
    ...(item.children && { children: withExportLinks(item.children) }),
  }))
}

export default async function RootLayout({ children }) {
  return (
    <html lang="en" dir="ltr" suppressHydrationWarning>
      <Head color={{ hue: 263, saturation: 50, lightness: { light: 47, dark: 78 } }} backgroundColor={{ light: 'rgb(250, 248, 245)', dark: 'rgb(19, 17, 24)' }}>
        {/* The site has its own dark theme, and the illustrations their own palette. */}
        <meta name="darkreader-lock" />
      </Head>
      <body>
        <Layout
          navbar={<Navbar logo={<span className="wordmark"><span className="brand-emoji" aria-hidden="true">🤴</span>vanity-action</span>} projectLink="https://github.com/octomation/vanity-action" />}
          pageMap={withExportLinks(groupReleases(await getPageMap()))}
          docsRepositoryBase="https://github.com/octomation/vanity-action/tree/main/docs"
          footer={<Footer><div className="site-footer"><span><b>vanity-action</b> <span>Tag the release. go.octolab.org follows.</span></span><span>MIT © {new Date().getFullYear()} <a href="https://github.com/octolab">OctoLab</a></span></div></Footer>}
          search={null}
          copyPageButton={false}
          feedback={{ content: 'Something unclear?', link: 'https://github.com/octomation/vanity-action/issues/new' }}
          nextThemes={{ defaultTheme: 'system' }}
        >
          {children}
        </Layout>
      </body>
    </html>
  )
}
