// MDX component mapping for documentation and release notes.
import Link from 'next/link'
import { cache } from 'react'
import { withGitHubAlert } from 'nextra/components'
import { classifyShell, SHELL_LANGS } from './commands/classify.mjs'
import { Pinned, Release } from './commands/pinned.jsx'
import { copyName, markContinued, textOf } from './commands/text.mjs'
import { CodeBlock, TabsBox } from './mdx.client.jsx'
import { basePath, withBase } from './urls.mjs'
import { site } from '../site.config.mjs'

const external = href => /^(https?:)?\/\//.test(href) || href.startsWith('mailto:')

export function normalizeHref(href = '') {
  if (!href.startsWith('/') || href.startsWith('//') || href.startsWith('/docs/') || href.startsWith('/changelog/')) return href
  const [path, hash = ''] = href.split('#')
  const seg = path.split('/').filter(Boolean)[0]
  if (!seg) return href
  const suffix = hash ? `#${hash}` : ''
  if (seg === site.indexDoc) return `/docs/${suffix}`
  if (site.legacyDocs?.includes(seg)) return `/docs/${seg}/${suffix}`
  return href
}

function Anchor({ href = '', children, ...props }) {
  const resolved = normalizeHref(href)
  if (resolved.startsWith('#')) return <a href={resolved} {...props}>{children}</a>
  if (external(resolved)) {
    return (
      <a href={resolved} target="_blank" rel="noreferrer" {...props}>
        {children}
      </a>
    )
  }
  return (
    <Link href={resolved} {...props}>
      {children}
    </Link>
  )
}

const heading = Tag =>
  function Heading({ id, children, ...props }) {
    return (
      <Tag id={id} {...props}>
        {children}
        {id && (
          <a href={`#${id}`} className="hash" aria-label="Link to this section">
            #
          </a>
        )}
      </Tag>
    )
  }

const LABELS = { info: 'Note', tip: 'Tip', warning: 'Careful', agent: 'For an agent' }

export function Callout({ type = 'info', children }) {
  const kind = type in LABELS ? type : 'info'
  return (
    <aside className="callout" data-type={kind}>
      <span className="callout-label">{LABELS[kind]}</span>
      <div>{children}</div>
    </aside>
  )
}

const ALERTS = { note: 'info', tip: 'tip', important: 'info', warning: 'warning', caution: 'warning' }
const Blockquote = withGitHubAlert(
  ({ type, children }) => <Callout type={ALERTS[type]}>{children.slice(1)}</Callout>,
  props => <blockquote {...props} />,
)

export function Steps({ children }) {
  return <div className="steps">{children}</div>
}

export function Tabs({ items = [], children }) {
  return <TabsBox items={items}>{children}</TabsBox>
}

export function Tab({ children }) {
  return <div className="tab">{children}</div>
}

export function Cards({ children }) {
  return <div className="cards">{children}</div>
}

export function Card({ title, href = '', children }) {
  return (
    <Anchor href={href} className="card glow">
      <b>
        {title}
        <span className="arrow">{external(href) ? '↗' : '→'}</span>
      </b>
      {children && <span>{children}</span>}
    </Anchor>
  )
}

const named = cache(() => new Map())

function uniqueName(text) {
  const names = named()
  const name = copyName(text)
  const count = (names.get(name) || 0) + 1
  names.set(name, count)
  return count > 1 ? `${name}, block ${count}` : name
}

function Pre({
  children,
  'data-language': language,
  'data-filename': filename,
  'data-copy': _copy,
  'data-word-wrap': _wrap,
  'data-pagefind-ignore': _ignore,
  icon: _icon,
  ...props
}) {
  const raw = textOf(children)
  const baseLang = language?.replace(/-template$/, '')
  const shellKind = classifyShell(raw, language, filename === 'template' ? 'template' : '')
  const displayFilename = filename === 'template' ? undefined : filename
  return (
    <CodeBlock language={baseLang} shellKind={shellKind} filename={displayFilename} name={uniqueName(raw)}>
      <pre {...props}>{SHELL_LANGS.has(baseLang) ? markContinued(children) : children}</pre>
    </CodeBlock>
  )
}

function Image({ src, alt = '', ...props }) {
  const path = typeof src === 'string' ? src : src?.src
  const file = path?.startsWith('/') && (!basePath || !path.startsWith(`${basePath}/`)) ? withBase(path) : path
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={file} alt={alt} loading="lazy" {...props} />
}

export const components = {
  a: Anchor,
  h1: () => null,
  h2: heading('h2'),
  h3: heading('h3'),
  h4: heading('h4'),
  pre: Pre,
  img: Image,
  blockquote: Blockquote,
  table: props => (
    <div className="table">
      <table {...props} />
    </div>
  ),
  Callout,
  Steps,
  Tabs,
  Tab,
  Cards,
  Card,
  Pinned,
  Release,
}
