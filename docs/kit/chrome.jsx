'use client'

// Whisper-quiet Linear × Stripe Optical Gallery Chrome:
// Unnumbered peer channel spectrum (`● Install  ● Brew  ● Vanity  ● Skills  ● Changelog`),
// <180ms optical hand-off with cancel recovery, Agent Twin drawer, command palette
// and calm ecosystem footer.
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { ecosystems, family, sibling } from './family.mjs'
import { CopyIcon, Live } from './motion.jsx'
import { StageProvider, useStage } from './stage.jsx'
import { onTabKeyDown } from './tabs.jsx'
import { withBase } from './urls.mjs'

export function Mark({ kind, size = 18, className = '' }) {
  const common = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true, className: `mark ${className}` }
  if (kind === 'install') {
    return (
      <svg {...common}>
        <rect x="3.5" y="3.5" width="17" height="17" rx="4" stroke="currentColor" strokeWidth="1.4" strokeOpacity="0.65" />
        <path d="M8.5 9.5L11.5 12L8.5 14.5" stroke="var(--accent)" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        <line x1="13" y1="14.5" x2="16" y2="14.5" stroke="var(--accent)" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
    )
  }
  if (kind === 'brew') {
    return (
      <svg {...common}>
        <path d="M9.5 4H14.5M10.5 4V8.5L5.5 17.5C4.9 18.6 5.7 20 7 20H17C18.3 20 19.1 18.6 18.5 17.5L13.5 8.5V4" stroke="currentColor" strokeWidth="1.4" strokeOpacity="0.7" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M7.3 15.2H16.7" stroke="var(--accent)" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    )
  }
  if (kind === 'vanity') {
    return (
      <svg {...common}>
        <polygon points="12,4 20,19 4,19" stroke="var(--accent)" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M3 13h6.5m4.5-1 7-3m-7 3 7 3" stroke="currentColor" strokeWidth="1.3" strokeOpacity="0.7" strokeLinecap="round" />
      </svg>
    )
  }
  if (kind === 'skills') {
    return (
      <svg {...common}>
        <rect x="4" y="6" width="8.5" height="12.5" rx="1.6" transform="rotate(-12 4 6)" stroke="currentColor" strokeWidth="1.3" strokeOpacity="0.55" />
        <rect x="8" y="4.5" width="8.5" height="13" rx="1.6" stroke="var(--accent)" strokeWidth="1.5" />
        <rect x="12" y="6" width="8.5" height="12.5" rx="1.6" transform="rotate(12 12 6)" stroke="currentColor" strokeWidth="1.3" strokeOpacity="0.55" />
      </svg>
    )
  }
  return (
    <svg {...common}>
      <path d="M4 10.2H7.5L14 6V18L7.5 13.8H4V10.2Z" stroke="currentColor" strokeWidth="1.4" strokeOpacity="0.7" strokeLinejoin="round" />
      <path d="M16.8 9.2C18 10.6 18 13.4 16.8 14.8M19.5 7.2C21.5 9.8 21.5 14.2 19.5 16.8" stroke="var(--accent)" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

const HandoffContext = createContext(() => {})
export const useHandoff = () => useContext(HandoffContext)

function Handoff({ site, children }) {
  const pathname = usePathname()
  const [target, setTarget] = useState(site)
  const leavingRef = useRef(false)
  const timersRef = useRef([])

  const restoreSiteState = useCallback(() => {
    leavingRef.current = false
    timersRef.current.forEach(clearTimeout)
    timersRef.current = []
    const root = document.documentElement
    delete root.dataset.handoff
    root.style.setProperty('--accent', site.accent)
    root.style.setProperty('--hue', String(site.hue))
    setTarget(site)
  }, [site])

  useEffect(() => {
    const root = document.documentElement
    if (root.dataset.handoff !== 'arrive') return
    let t2 = null
    const t1 = setTimeout(() => {
      root.dataset.handoff = 'lift'
      t2 = setTimeout(() => delete root.dataset.handoff, 380)
    }, 60)
    return () => {
      clearTimeout(t1)
      clearTimeout(t2)
    }
  }, [])

  useEffect(() => {
    const onPageShow = () => {
      if (leavingRef.current || document.documentElement.dataset.handoff === 'leave') {
        restoreSiteState()
      } else {
        document.documentElement.style.setProperty('--accent', site.accent)
        document.documentElement.style.setProperty('--hue', String(site.hue))
      }
    }
    const onKey = event => {
      if (event.key === 'Escape' && leavingRef.current) restoreSiteState()
    }
    window.addEventListener('pageshow', onPageShow)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pageshow', onPageShow)
      window.removeEventListener('keydown', onKey)
      if (leavingRef.current) restoreSiteState()
    }
  }, [restoreSiteState, site])

  const leave = useCallback(
    (event, other) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button) return
      event.preventDefault()
      if (leavingRef.current) return
      leavingRef.current = true
      const root = document.documentElement
      const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
      setTarget(other)
      root.style.setProperty('--accent', other.accent)
      root.style.setProperty('--hue', String(other.hue))
      root.dataset.handoff = 'leave'
      const href = `${sibling(other, pathname)}#from=${site.slug}`
      const delay = calm ? 0 : 160
      const navTimer = setTimeout(() => {
        try {
          window.location.assign(href)
        } catch {
          restoreSiteState()
        }
      }, delay)
      // Bounded recovery if navigation is aborted, blocked, or stays on this document
      const guardTimer = setTimeout(() => {
        if (leavingRef.current) restoreSiteState()
      }, delay + 850)
      timersRef.current = [navTimer, guardTimer]
    },
    [pathname, restoreSiteState, site],
  )

  return (
    <HandoffContext value={leave}>
      {children}
      <div className="plate" aria-hidden="true" style={{ '--accent': target.accent }}>
        <div className="plate-in">
          <span className="plate-dot" />
          <span className="plate-name">{target.name}</span>
          <span className="plate-line">{target.showcase.name}</span>
        </div>
      </div>
    </HandoffContext>
  )
}

// Unnumbered independent peer channels (`● Install  ● Brew  ● Vanity  ● Skills  ● Changelog`)
export function ChannelNav({ site, className = '' }) {
  const leave = useHandoff()
  const pathname = usePathname()
  const stage = useStage()
  return (
    <nav className={`chan-nav ${className}`} aria-label="Hugs Actions channels">
      {family.map(item => {
        const current = item.slug === site.slug
        return (
          <a
            key={item.slug}
            href={current ? undefined : sibling(item, pathname)}
            aria-current={current ? 'true' : undefined}
            className="chan-item"
            style={{ '--dot': item.accent }}
            onClick={current ? undefined : event => leave(event, item)}
            onPointerEnter={current ? undefined : () => stage?.preview(item)}
            onPointerLeave={current ? undefined : () => stage?.preview(null)}
            onFocus={current ? undefined : () => stage?.preview(item)}
            onBlur={current ? undefined : () => stage?.preview(null)}
            title={`${item.name} → ${item.showcase.name}`}
          >
            <i className="chan-dot" aria-hidden="true" />
            <span>{item.short}</span>
          </a>
        )
      })}
    </nav>
  )
}

function TopBar({ site, onTwin }) {
  const pathname = usePathname()
  const menuBtnRef = useRef(null)
  const [open, setOpen] = useState(false)

  useEffect(() => setOpen(false), [pathname])
  useEffect(() => {
    document.documentElement.toggleAttribute('data-menu', open)
    return () => document.documentElement.removeAttribute('data-menu')
  }, [open])

  useEffect(() => {
    const mql = window.matchMedia('(min-width: 961px)')
    const onChange = event => {
      if (event.matches) setOpen(false)
    }
    mql.addEventListener('change', onChange)
    return () => mql.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    if (!open) return
    const onKey = event => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setOpen(false)
        menuBtnRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const section = pathname.startsWith('/docs') ? 'docs' : pathname.startsWith('/changelog') ? 'changelog' : 'home'

  return (
    <>
      <header className="bar">
        <div className="bar-in">
          <Link href="/" className="brand" aria-label={`${site.name}, home`}>
            <Mark kind={site.kind} size={18} />
            <span className="brand-name">
              <span className="brand-family">hugs</span>
              <b>{site.name}</b>
            </span>
          </Link>

          <ChannelNav site={site} className="bar-channels" />

          <div className="bar-right">
            <div className="bar-links">
              <Link href="/docs/" aria-current={section === 'docs' ? 'page' : undefined}>
                Docs
              </Link>
              <Link href="/changelog/" aria-current={section === 'changelog' ? 'page' : undefined}>
                Releases
              </Link>
            </div>
            <button type="button" className="twin-btn" onClick={onTwin} aria-label="Inspect machine-readable agent twin">
              <span className="twin-gem" aria-hidden="true">◇</span>
              <span>Twin</span>
            </button>
            <button type="button" className="bar-key" onClick={() => window.dispatchEvent(new Event('palette:open'))} aria-label="Open command palette">
              <kbd>⌘K</kbd>
            </button>
            <button
              ref={menuBtnRef}
              type="button"
              className="bar-menu"
              aria-expanded={open}
              aria-controls="menu"
              onClick={() => setOpen(v => !v)}
            >
              <span className="sr">Menu</span>
              <i />
              <i />
            </button>
          </div>
        </div>
      </header>

      <div
        className="menu"
        id="menu"
        hidden={!open}
        onClick={event => {
          if (event.target.closest('a')) setOpen(false)
        }}
      >
        <div className="menu-links">
          <Link href="/" aria-current={section === 'home' ? 'page' : undefined}>
            Overview
          </Link>
          <Link href="/docs/" aria-current={section === 'docs' ? 'page' : undefined}>
            Docs &amp; Setup
          </Link>
          <Link href="/docs/agents/">
            For coding agents
          </Link>
          <Link href="/changelog/" aria-current={section === 'changelog' ? 'page' : undefined}>
            Releases
          </Link>
          <a href={site.showcase.url} target="_blank" rel="noreferrer" className="menu-showcase">
            Showcase · {site.showcase.name} ↗
          </a>
        </div>

        <div className="menu-group">
          <p className="eyebrow">Independent Channels</p>
          <ChannelNav site={site} className="menu-channels" />
        </div>

        <div className="menu-group">
          <p className="eyebrow">OctoLab Ecosystems</p>
          <div className="menu-eco">
            <a href={ecosystems.hugs.url} target="_blank" rel="noreferrer">
              Hugs Showcases · hugs.octolab.net ↗
            </a>
            {ecosystems.templates.map(tpl => (
              <a key={tpl.name} href={tpl.url} target="_blank" rel="noreferrer">
                Typical Go · {tpl.name} ({tpl.role}) ↗
              </a>
            ))}
          </div>
        </div>

        <div className="menu-actions">
          <Link className="btn btn-primary" href="/docs/">
            Connect {site.name} <span className="arrow">→</span>
          </Link>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setOpen(false)
              onTwin()
            }}
          >
            Inspect Agent Twin (index.md / index.json)
          </button>
        </div>
      </div>
    </>
  )
}

function TwinDrawer({ open, onClose, cleanPath, hasTwin }) {
  const dialog = useRef(null)
  const copyTimer = useRef(null)
  const copyEpoch = useRef(0)
  const [tab, setTab] = useState('md')
  const [entry, setEntry] = useState({ url: '', status: 'idle', text: '' })
  const [copyState, setCopyState] = useState('idle') // 'idle' | 'saved' | 'failed'

  const availableTabs = useMemo(
    () =>
      hasTwin
        ? [
            ['md', 'index.md'],
            ['json', 'index.json'],
            ['llms', '/llms.txt'],
          ]
        : [['llms', '/llms.txt']],
    [hasTwin],
  )
  const activeTab = hasTwin ? tab : 'llms'
  const targetUrl = activeTab === 'llms' ? withBase('/llms.txt') : withBase(`${cleanPath}index.${activeTab}`)

  useEffect(() => {
    if (open) {
      if (!dialog.current?.open) dialog.current?.showModal()
    } else if (dialog.current?.open) {
      dialog.current.close()
    }
  }, [open])

  useEffect(() => {
    copyEpoch.current += 1
    clearTimeout(copyTimer.current)
    setCopyState('idle')
  }, [open, targetUrl])

  useEffect(
    () => () => {
      copyEpoch.current += 1
      clearTimeout(copyTimer.current)
    },
    [],
  )

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    let active = true
    setEntry({ url: targetUrl, status: 'loading', text: '' })
    fetch(targetUrl, { signal: controller.signal })
      .then(async res => {
        if (!res.ok) return { ok: false, text: `HTTP ${res.status} at ${targetUrl}` }
        return { ok: true, text: await res.text() }
      })
      .then(({ ok, text }) => {
        if (active) setEntry({ url: targetUrl, status: ok ? 'ready' : 'error', text })
      })
      .catch(err => {
        if (active && err?.name !== 'AbortError') {
          setEntry({ url: targetUrl, status: 'error', text: `Unable to load ${targetUrl}` })
        }
      })
    return () => {
      active = false
      controller.abort()
    }
  }, [open, targetUrl])

  const isCurrent = entry.url === targetUrl
  const isReady = isCurrent && entry.status === 'ready'
  const isLoading = !isCurrent || entry.status === 'loading'

  const copyPayload = async () => {
    if (!isReady) return
    const op = ++copyEpoch.current
    const textToCopy = entry.text
    clearTimeout(copyTimer.current)
    try {
      await navigator.clipboard.writeText(textToCopy)
      if (copyEpoch.current !== op) return
      setCopyState('saved')
      copyTimer.current = setTimeout(() => {
        if (copyEpoch.current === op) setCopyState('idle')
      }, 1500)
    } catch {
      if (copyEpoch.current !== op) return
      setCopyState('failed')
      copyTimer.current = setTimeout(() => {
        if (copyEpoch.current === op) setCopyState('idle')
      }, 2200)
    }
  }

  const tabIds = availableTabs.map(([id]) => id)

  return (
    <dialog
      ref={dialog}
      className="twin-dialog"
      aria-label="Agent twin inspector"
      onClose={onClose}
      onClick={event => event.target === dialog.current && onClose()}
    >
      <div className="twin-shell">
        <header className="twin-head">
          <div>
            <p className="eyebrow">Verified Agent Surface</p>
            <h2>Machine-readable twin</h2>
          </div>
          <button type="button" className="twin-close" onClick={onClose} aria-label="Close agent twin inspector">
            esc
          </button>
        </header>
        <div className="twin-bar">
          <div
            className="twin-tabs"
            role="tablist"
            aria-label="Twin representation"
            onKeyDown={event => onTabKeyDown(event, tabIds, activeTab, nextId => setTab(nextId), 'twin')}
          >
            {availableTabs.map(([id, label]) => (
              <button
                key={id}
                id={`twin-tab-${id}`}
                type="button"
                role="tab"
                aria-selected={activeTab === id}
                aria-controls="twin-panel"
                tabIndex={activeTab === id ? 0 : -1}
                onClick={() => setTab(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="twin-tools">
            <a href={targetUrl} target="_blank" rel="noreferrer" className="twin-raw">
              Raw ↗
            </a>
            <button
              type="button"
              className="twin-copy"
              disabled={!isReady}
              data-error={copyState === 'failed' ? '' : undefined}
              onClick={copyPayload}
              aria-label="Save twin text to clipboard"
            >
              <CopyIcon done={copyState === 'saved'} />
              <span>{copyState === 'saved' ? 'saved' : copyState === 'failed' ? 'copy failed' : 'copy'}</span>
            </button>
          </div>
        </div>
        <pre
          id="twin-panel"
          role="tabpanel"
          aria-labelledby={`twin-tab-${activeTab}`}
          className="twin-pre"
          tabIndex={0}
        >
          {isLoading ? 'Loading representation…' : entry.text}
        </pre>
      </div>
    </dialog>
  )
}

function Palette({ site, index, onTwin }) {
  const dialog = useRef(null)
  const input = useRef(null)
  const listRef = useRef(null)
  const router = useRouter()
  const leave = useHandoff()
  const [query, setQuery] = useState('')
  const [at, setAt] = useState(0)

  const items = useMemo(() => {
    const actions = [
      { group: 'Action', title: `Connect ${site.name}`, hint: '/docs/', href: '/docs/' },
      { group: 'Action', title: 'For coding agents & stop_if rules', hint: '/docs/agents/', href: '/docs/agents/' },
      { group: 'Action', title: 'Inspect agent twin (index.md · index.json)', hint: 'live drawer', twin: true },
      { group: 'Action', title: `Open paired showcase (${site.showcase.name})`, hint: site.showcase.repo, href: site.showcase.url, external: true },
      ...index.map(page => ({ group: page.group, title: page.title, hint: page.hint, href: page.href })),
      ...family.filter(item => item.slug !== site.slug).map(item => ({
        group: 'Peer Channels',
        title: `${item.name} → ${item.showcase.name}`,
        hint: item.role,
        member: item,
      })),
      { group: 'OctoLab Ecosystems', title: 'Hugs Showcases', hint: 'hugs.octolab.net', href: ecosystems.hugs.url, external: true },
      ...ecosystems.templates.map(tpl => ({ group: 'OctoLab Ecosystems', title: `Typical Go · ${tpl.name}`, hint: tpl.role, href: tpl.url, external: true })),
      { group: 'Source', title: 'Repository on GitHub', hint: site.repo, href: site.github, external: true },
    ]
    const needle = query.trim().toLowerCase()
    if (!needle) return actions
    return actions.filter(item => `${item.title} ${item.hint} ${item.group}`.toLowerCase().includes(needle))
  }, [query, index, site])

  const resetPalette = useCallback(() => {
    setQuery('')
    setAt(0)
    if (listRef.current) listRef.current.scrollTop = 0
  }, [])

  useEffect(() => {
    setAt(0)
    if (listRef.current) listRef.current.scrollTop = 0
  }, [query])

  useEffect(() => {
    if (!dialog.current?.open) return
    document.getElementById(`palette-${at}`)?.scrollIntoView({ block: 'nearest' })
  }, [at])

  useEffect(() => {
    const open = () => {
      if (dialog.current?.open) return
      resetPalette()
      dialog.current?.showModal()
      if (listRef.current) listRef.current.scrollTop = 0
      input.current?.focus()
    }
    const onKey = event => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        dialog.current?.open ? dialog.current.close() : open()
      }
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('palette:open', open)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('palette:open', open)
    }
  }, [resetPalette])

  const run = (item, event) => {
    if (!item) return
    dialog.current?.close()
    if (item.twin) onTwin()
    else if (item.member) leave(event, item.member)
    else if (item.external) window.open(item.href, '_blank', 'noreferrer')
    else router.push(item.href)
  }

  const onKeyDown = event => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setAt(value => Math.min(Math.max(0, items.length - 1), value + 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setAt(value => Math.max(0, value - 1))
    } else if (event.key === 'Home') {
      event.preventDefault()
      setAt(0)
    } else if (event.key === 'End') {
      event.preventDefault()
      setAt(Math.max(0, items.length - 1))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      run(items[at], { button: 0, preventDefault() {} })
    }
  }

  let group = ''
  return (
    <dialog
      ref={dialog}
      className="palette"
      aria-label="Command palette"
      onClose={resetPalette}
      onClick={event => event.target === dialog.current && dialog.current.close()}
    >
      <div className="palette-in">
        <label className="palette-field">
          <span className="sr">Search pages, channels and showcases</span>
          <span className="palette-prompt" aria-hidden="true">›</span>
          <input
            ref={input}
            value={query}
            onChange={event => setQuery(event.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Jump to docs, a release, a peer channel or a showcase…"
            autoComplete="off"
            spellCheck="false"
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-activedescendant={items[at] ? `palette-${at}` : undefined}
          />
          <kbd>esc</kbd>
        </label>
        <ul ref={listRef} className="palette-list" id="palette-list" role="listbox">
          {items.length === 0 && <li className="palette-none">No matching route or channel.</li>}
          {items.map((item, i) => {
            const head = item.group !== group
            group = item.group
            return (
              <li key={`${item.group}-${item.title}`} role="presentation">
                {head && <span className="palette-group">{item.group}</span>}
                <button
                  type="button"
                  id={`palette-${i}`}
                  role="option"
                  tabIndex={-1}
                  aria-selected={i === at}
                  className="palette-item"
                  style={item.member ? { '--accent': item.member.accent } : undefined}
                  onPointerMove={() => setAt(i)}
                  onClick={event => run(item, event)}
                >
                  <span className="palette-dot" />
                  <span>{item.title}</span>
                  <span className="palette-hint">{item.hint}</span>
                </button>
              </li>
            )
          })}
        </ul>
      </div>
    </dialog>
  )
}

function Foot({ site, cleanPath, hasTwin }) {
  const leave = useHandoff()
  const pathname = usePathname()
  return (
    <footer className="foot">
      <div className="foot-in">
        <div className="foot-brand">
          <Link href="/" className="brand">
            <Mark kind={site.kind} size={18} />
            <span className="brand-name">
              <span className="brand-family">hugs</span>
              <b>{site.name}</b>
            </span>
          </Link>
          <p>{site.line}</p>
          <div className="foot-twins" aria-label="Machine-readable representations">
            {hasTwin ? (
              <>
                <a href={withBase(`${cleanPath}index.md`)}>index.md</a>
                <a href={withBase(`${cleanPath}index.json`)}>index.json</a>
              </>
            ) : (
              <Link href="/docs/">docs</Link>
            )}
            <a href={withBase('/llms.txt')}>llms.txt</a>
            <a href={withBase('/changelog/feed.xml')}>feed.xml</a>
            <a href={withBase('/schema/page.v1.json')}>schema</a>
          </div>
        </div>
        <div className="foot-cols">
          <div>
            <p className="foot-head">Onboarding</p>
            <Link href="/docs/">Setup guide</Link>
            <Link href="/docs/agents/">For coding agents</Link>
            <Link href="/changelog/">Releases</Link>
            <a href={site.github} target="_blank" rel="noreferrer">
              GitHub ↗
            </a>
            <a href={site.showcase.url} target="_blank" rel="noreferrer">
              {site.showcase.name} ↗
            </a>
          </div>
          <div>
            <p className="foot-head">Peer Channels</p>
            {family.map(item =>
              item.slug === site.slug ? (
                <span key={item.slug} className="foot-here" style={{ '--dot': item.accent }}>
                  <i /> {item.name}
                </span>
              ) : (
                <a key={item.slug} href={sibling(item, pathname)} style={{ '--dot': item.accent }} onClick={event => leave(event, item)}>
                  <i /> {item.name}
                </a>
              ),
            )}
          </div>
          <div>
            <p className="foot-head">OctoLab Ecosystems</p>
            <a href={ecosystems.hugs.url} target="_blank" rel="noreferrer">
              Hugs Showcases ↗
            </a>
            {ecosystems.templates.map(tpl => (
              <a key={tpl.name} href={tpl.url} target="_blank" rel="noreferrer">
                Typical Go · {tpl.name} ↗
              </a>
            ))}
          </div>
        </div>
      </div>
      <div className="foot-base">
        <span>MIT © 2026 OctoLab</span>
        <span>{site.repo} → {site.showcase.name}</span>
      </div>
    </footer>
  )
}

export function Chrome({ site, index = [], children }) {
  const pathname = usePathname() || '/'
  const [twinOpen, setTwinOpen] = useState(false)

  const cleanPath = pathname === '/' ? '/' : `${pathname.replace(/\/$/, '')}/`
  const knownPaths = useMemo(() => new Set(['/', '/changelog/', ...index.map(item => item.href)]), [index])
  const hasTwin = knownPaths.has(cleanPath)

  return (
    <StageProvider>
      <Handoff site={site}>
        <Live />
        <a className="skip" href="#content">
          Skip to the content
        </a>
        <TopBar site={site} onTwin={() => setTwinOpen(true)} />
        {children}
        <Foot site={site} cleanPath={cleanPath} hasTwin={hasTwin} />
        <Palette site={site} index={index} onTwin={() => setTwinOpen(true)} />
        <TwinDrawer open={twinOpen} onClose={() => setTwinOpen(false)} cleanPath={cleanPath} hasTwin={hasTwin} />
      </Handoff>
    </StageProvider>
  )
}
