'use client'

// Interactive documentation elements: copyable code blocks, accessible tabs,
// numbered sidebar navigation, scroll-spy TOC and reading hairline.
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Children, useEffect, useId, useRef, useState } from 'react'
import { CopyIcon } from './motion.jsx'

export function CodeBlock({ language, shellKind, filename, name = 'Copy code block', children }) {
  const box = useRef(null)
  const [done, setDone] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(box.current.querySelector('code')?.innerText.replace(/\n$/, '') ?? '')
      setDone(true)
      setTimeout(() => setDone(false), 1600)
    } catch {}
  }
  const caption =
    filename ||
    (shellKind === 'session'
      ? 'session transcript'
      : shellKind === 'template'
        ? 'terminal · template'
        : shellKind === 'command'
          ? 'terminal'
          : language || 'text')
  return (
    <figure className="code" data-shell={shellKind || undefined} ref={box}>
      <figcaption>
        <span className="code-name">{caption}</span>
        <button type="button" onClick={copy} data-done={done ? '' : undefined} aria-label={name}>
          <CopyIcon done={done} />
          <span>{done ? 'copied' : 'copy'}</span>
        </button>
      </figcaption>
      {children}
    </figure>
  )
}

export function TabsBox({ items, children }) {
  const id = useId()
  const [at, setAt] = useState(0)
  const panels = Children.toArray(children)
  const onKeyDown = event => {
    let next = -1
    if (event.key === 'ArrowRight') next = (at + 1) % items.length
    else if (event.key === 'ArrowLeft') next = (at - 1 + items.length) % items.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = items.length - 1
    if (next === -1) return
    event.preventDefault()
    setAt(next)
    document.getElementById(`${id}-tab-${next}`)?.focus()
  }
  return (
    <div className="tabs">
      <div className="tabs-list" role="tablist" onKeyDown={onKeyDown}>
        {items.map((item, i) => (
          <button key={item} type="button" role="tab" id={`${id}-tab-${i}`} aria-selected={i === at} aria-controls={`${id}-panel-${i}`} tabIndex={i === at ? 0 : -1} onClick={() => setAt(i)}>
            {item}
          </button>
        ))}
      </div>
      {panels.map((panel, i) => (
        <div key={i} role="tabpanel" id={`${id}-panel-${i}`} aria-labelledby={`${id}-tab-${i}`} hidden={i !== at}>
          <p className="tab-label">{items[i]}</p>
          {panel}
        </div>
      ))}
    </div>
  )
}

export function SideNav({ groups, label, numbered = false }) {
  const pathname = usePathname()
  const here = `${pathname.replace(/\/$/, '')}/`
  const [open, setOpen] = useState(false)
  useEffect(() => setOpen(false), [pathname])
  const current = groups.flatMap(group => group.items).find(item => item.href === here)
  return (
    <nav className="side-nav" aria-label={label} data-open={open ? '' : undefined} data-numbered={numbered ? '' : undefined}>
      <button type="button" className="side-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>{label}</span>
        <b>{current?.title}</b>
        <i aria-hidden="true" />
      </button>
      <div className="side-groups">
        {groups.map(group => (
          <div key={group.title} className="side-group">
            <p>{group.title}</p>
            <ul>
              {group.items.map(item => (
                <li key={item.href}>
                  <Link href={item.href} aria-current={item.href === here ? 'page' : undefined}>
                    <span>{item.title}</span>
                    {item.badge && <em>{item.badge}</em>}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </nav>
  )
}

export function Toc({ items }) {
  const [active, setActive] = useState(items[0]?.id)
  useEffect(() => {
    const headings = items.map(item => document.getElementById(item.id)).filter(Boolean)
    if (!headings.length) return
    let frame = 0
    const measure = () => {
      frame = 0
      const line = window.innerHeight * 0.28
      let current = headings[0].id
      for (const heading of headings) if (heading.getBoundingClientRect().top <= line) current = heading.id
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) current = headings[headings.length - 1].id
      setActive(current)
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure)
    }
    measure()
    window.addEventListener('scroll', schedule, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
    }
  }, [items])
  if (!items.length) return null
  return (
    <nav className="toc-nav" aria-label="On this page">
      <p>On this page</p>
      <ul>
        {items.map(item => (
          <li key={item.id} data-depth={item.depth}>
            <a href={`#${item.id}`} aria-current={item.id === active ? 'true' : undefined}>
              {item.value}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}

export function Progress() {
  const bar = useRef(null)
  useEffect(() => {
    let frame = 0
    const measure = () => {
      frame = 0
      const room = document.documentElement.scrollHeight - window.innerHeight
      bar.current?.style.setProperty('--read', room > 0 ? (window.scrollY / room).toFixed(4) : 0)
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure)
    }
    measure()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }
  }, [])
  return <div ref={bar} className="read" aria-hidden="true" />
}
