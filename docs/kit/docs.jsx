// Onboarding shell for documentation (/docs/...) and release notes (/changelog/...).
import Link from 'next/link'
import { ViewTransition } from 'react'
import { releaseNotice } from './agents/words.mjs'
import { Callout } from './mdx.jsx'
import { Progress, SideNav, Toc } from './mdx.client.jsx'
import { Reveal } from './motion.jsx'
import { newest } from './releases.mjs'
import { withBase } from './urls.mjs'

const pad = value => String(value).padStart(2, '0')
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

function day(date) {
  const [year, month, number] = (date || '').split('-').map(Number)
  return year ? `${number} ${MONTHS[month - 1]} ${year}` : null
}

export function Shell({ groups, label, numbered = false, children }) {
  return (
    <main id="content" className="shell">
      <Progress />
      <aside className="side">
        <SideNav groups={groups} label={label} numbered={numbered} />
      </aside>
      <ViewTransition default="page">{children}</ViewTransition>
    </main>
  )
}

function Pager({ prev, next, back = 'Previous', forth = 'Next' }) {
  if (!prev && !next) return null
  return (
    <nav className="pager" aria-label="Pages beside this one">
      {prev ? (
        <Link href={prev.href} className="pager-link" data-way="back">
          <span>
            <span className="arrow">←</span> {back}
          </span>
          <b>{prev.title}</b>
        </Link>
      ) : (
        <span />
      )}
      {next ? (
        <Link href={next.href} className="pager-link" data-way="forth">
          <span>
            {forth} <span className="arrow">→</span>
          </span>
          <b>{next.title}</b>
        </Link>
      ) : (
        <span />
      )}
    </nav>
  )
}

// Fast-start orientation summary placed right beneath H1 on /docs/ with direct jump links
function FastStart({ site, toc, pages }) {
  const fs = site.fastStart || {}
  const firstAnchor = toc?.[0]?.id ? `#${toc[0].id}` : '#doc-prose'
  const refPage = pages.find(p => p.name === 'reference' || p.name === 'check') || pages[1]
  const admissionHref = fs.admission || firstAnchor
  const connectHref = fs.connect || '/docs/agents/'
  const preflightHref = fs.preflight || (refPage ? refPage.href : '/docs/')
  const releaseHref = fs.release || firstAnchor
  const StepLink = ({ href, children }) =>
    href.startsWith('#') ? <a href={href}>{children}</a> : <Link href={href}>{children}</Link>

  return (
    <aside className="fast-start" aria-label="Quick setup summary">
      <div className="fast-head">
        <span>FAST ORIENTATION · WIRE ONCE</span>
        <Link href="/docs/agents/">Agent setup &amp; stop_if rules →</Link>
      </div>
      <ol className="fast-steps">
        <li>
          <StepLink href={admissionHref}>
            <b>Admission →</b>
            <span>Showcase owner registers your repository ID in <code>{site.gate}</code> once.</span>
          </StepLink>
        </li>
        <li>
          <StepLink href={connectHref}>
            <b>Connect →</b>
            <span>Pin <code>{site.repo}</code> in <code>cd.hub.yml</code> or run the bundled skill.</span>
          </StepLink>
        </li>
        <li>
          <StepLink href={preflightHref}>
            <b>Preflight →</b>
            <span>Run read-only <code>check</code> / <code>preview</code> in CI before tagging.</span>
          </StepLink>
        </li>
        <li>
          <StepLink href={releaseHref}>
            <b>Release →</b>
            <span>Push signed tag <code>vX.Y.Z</code> — delivery to <code>{site.showcase.name}</code> is automatic.</span>
          </StepLink>
        </li>
      </ol>
    </aside>
  )
}

export function Doc({ site, groups, here, metadata, toc, children }) {
  const pages = groups.flatMap(group => group.items.map(item => ({ ...item, group: group.title })))
  const at = pages.findIndex(page => page.href === here)
  const page = pages[at]
  const minutes = Math.max(1, Math.round(metadata.readingTime?.minutes || 1))
  const titleText = metadata.title || page?.title || site.name
  return (
    <div className="doc">
      <article className="doc-main">
        <header className="doc-head">
          {page && <p className="eyebrow">{page.group}</p>}
          <h1 className="title">{titleText}</h1>
          <p className="doc-meta">
            <span>{minutes} min reference</span>
            <a href={withBase(`${here}index.md`)}>Markdown twin</a>
            <a href={withBase(`${here}index.json`)}>JSON facts</a>
            {metadata.filePath && (
              <a href={`${site.github}/blob/HEAD/docs/${metadata.filePath}`} target="_blank" rel="noreferrer">
                Source <span className="arrow">↗</span>
              </a>
            )}
          </p>
          {here === '/docs/' && <FastStart site={site} toc={toc} pages={pages} />}
          {metadata.description && <p className="lead">{metadata.description}</p>}
        </header>
        <div className="prose" id="doc-prose">{children}</div>
        <Pager prev={pages[at - 1]} next={pages[at + 1]} />
      </article>
      <aside className="doc-toc">
        <Toc items={toc} />
      </aside>
    </div>
  )
}

export function releaseNav(releases) {
  const latestVersion = newest(releases)
  return [
    {
      title: 'Releases',
      items: [
        { title: 'All releases', href: '/changelog/' },
        ...releases.map(release => ({
          title: release.version,
          href: `/changelog/${release.version}/`,
          badge: release.version === latestVersion ? 'latest' : !release.date ? 'untagged' : undefined,
        })),
      ],
    },
  ]
}

export function Note({ site, release, releases, start, toc, children }) {
  const at = releases.findIndex(item => item.version === release.version)
  const olderTagged = releases.slice(at + 1).find(item => item.date)
  const latestVersion = newest(releases)
  const tagged = Boolean(release.date)
  const notice = releaseNotice(release.version, start, tagged)
  const link = item => item && { href: `/changelog/${item.version}/`, title: `${item.version} — ${item.slogan}` }
  const date = day(release.date)
  return (
    <div className="doc">
      <article className="doc-main">
        <header className="doc-head note-head">
          <p className="eyebrow">
            Release
            {date ? (
              <span>
                <time dateTime={release.date}>{date}</time>
              </span>
            ) : (
              <span>not tagged yet</span>
            )}
            {release.version === latestVersion && <b>latest</b>}
          </p>
          <h1>
            <span className="note-version">{release.version}</span>{' '}
            <span className="title">{release.slogan}</span>
          </h1>
          <p className="doc-meta">
            {release.date && (
              <a href={`${site.github}/releases/tag/${release.version}`} target="_blank" rel="noreferrer">
                GitHub release <span className="arrow">↗</span>
              </a>
            )}
            {release.date && olderTagged?.date && (
              <a href={`${site.github}/compare/${olderTagged.version}...${release.version}`} target="_blank" rel="noreferrer">
                Changes since {olderTagged.version} <span className="arrow">↗</span>
              </a>
            )}
            <a href={withBase(`/changelog/${release.version}/index.md`)}>Markdown twin</a>
            <a href={withBase(`/changelog/${release.version}/index.json`)}>JSON facts</a>
          </p>
        </header>
        <div className="prose">
          <Callout type={tagged ? 'info' : 'warning'}>
            {notice.before}
            {start && <Link href={start.href}>{notice.title}</Link>}
            {notice.after}
          </Callout>
          {children}
        </div>
        <Pager prev={link(releases[at + 1])} next={link(releases[at - 1])} back="Older" forth="Newer" />
      </article>
      <aside className="doc-toc">
        <Toc items={toc} />
      </aside>
    </div>
  )
}

export function Releases({ site, releases }) {
  const latestVersion = newest(releases)
  const taggedCount = releases.filter(release => release.date).length
  return (
    <main id="content" className="releases">
      <header className="releases-head">
        <p className="eyebrow">
          RELEASE LEDGER · {site.name} · <b>{pad(taggedCount)}</b> TAGGED
        </p>
        <h1 className="display">Signed tags. Frozen contracts.</h1>
        <p className="lead">
          Every release of {site.name} ({site.repo}) is an immutable signed tag with contract notes for workflows that publish into {site.showcase.name}. Consumers pin the commit SHA of a tag in workflow steps, and Dependabot proposes upgrades in order.
        </p>
      </header>
      <ol className="releases-list" reversed>
        {releases.map((release, i) => (
          <Reveal as="li" key={release.version} className="release" i={i} data-latest={release.version === latestVersion ? '' : undefined}>
            <div className="release-mark" aria-hidden="true">
              <i />
            </div>
            <Link href={`/changelog/${release.version}/`} className="release-card">
              <p className="release-meta">
                <span className="release-version">{release.version}</span>
                {release.version === latestVersion && <span className="chip chip-accent">latest</span>}
                {!release.date && <span className="chip">untagged</span>}
                {day(release.date) && <time dateTime={release.date}>{day(release.date)}</time>}
              </p>
              <h2 className="heading">{release.slogan}</h2>
              {release.description && <p className="release-text">{release.description}</p>}
              {release.sections.length > 0 && (
                <ul className="release-sections">
                  {release.sections.map(section => (
                    <li key={section}>{section}</li>
                  ))}
                </ul>
              )}
              <span className="release-go">
                Read release note <span className="arrow">→</span>
              </span>
            </Link>
          </Reveal>
        ))}
      </ol>
    </main>
  )
}
