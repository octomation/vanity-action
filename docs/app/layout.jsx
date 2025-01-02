import '@fontsource-variable/space-grotesk/wght.css'
import '@fontsource-variable/inter/wght.css'
import '@fontsource-variable/jetbrains-mono/wght.css'
import '../kit/styles/index.css'
import { Chrome } from '../kit/chrome.jsx'
import { paletteIndex } from '../kit/content.mjs'
import { withBase } from '../kit/urls.mjs'
import { site } from '../site.config.mjs'
import { siteUrl } from '../site.mjs'

export const metadata = {
  title: { default: site.name, template: `%s · ${site.name}` },
  description: site.description,
  metadataBase: new URL(siteUrl),
  icons: { icon: withBase('/icon.svg') },
}

export const viewport = { themeColor: '#07090d', colorScheme: 'dark' }

const boot = `(function(){var d=document.documentElement;d.classList.add('js');try{var m=/[#&]from=([a-z-]+)/.exec(location.hash);if(m){d.dataset.from=m[1];d.dataset.handoff='arrive';history.replaceState(null,'',location.pathname+location.search)}}catch(e){}setTimeout(function(){if(!('live' in d.dataset)){d.classList.remove('js');delete d.dataset.handoff}},6000)})()`

export default async function RootLayout({ children }) {
  return (
    <html
      lang="en"
      dir="ltr"
      data-site={site.kind}
      style={{ '--accent': site.accent, '--hue': site.hue }}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: boot }} />
        <link rel="describedby" type="text/plain" href={`${siteUrl}llms.txt`} />
      </head>
      <body>
        <Chrome site={site} index={await paletteIndex()}>
          {children}
        </Chrome>
      </body>
    </html>
  )
}
