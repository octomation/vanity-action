'use client'

// Viewport visibility hook, uniquely-named copy buttons, and pointer specular
// tracking. Without JS or under reduced motion, every element stands in its
// final readable state immediately.
import { useEffect, useRef, useState } from 'react'
import { copyName, textOf } from './commands/text.mjs'

export function useSeen(options = { rootMargin: '0px 0px -10% 0px', threshold: 0.14 }) {
  const ref = useRef(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || seen) return
    if (!('IntersectionObserver' in window)) {
      setSeen(true)
      return
    }
    const watch = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        setSeen(true)
        watch.disconnect()
      }
    }, options)
    watch.observe(el)
    return () => watch.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seen])
  return [ref, seen]
}

export function Reveal({ as: Tag = 'div', className = '', i: _i, now: _now, children, ...rest }) {
  return (
    <Tag className={className || undefined} {...rest}>
      {children}
    </Tag>
  )
}

export function Command({ children, className = '', prompt = '$', label = copyName(textOf(children)) }) {
  const [done, setDone] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(String(children))
      setDone(true)
      setTimeout(() => setDone(false), 1600)
    } catch {}
  }
  return (
    <span className={`cmd ${className}`} data-prompt={prompt || undefined}>
      <code>{children}</code>
      <button type="button" onClick={copy} aria-label={label} data-done={done ? '' : undefined}>
        <CopyIcon done={done} />
      </button>
    </span>
  )
}

export function CopyIcon({ done }) {
  return done ? (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M3 8.5l3.2 3.2L13 4.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" />
    </svg>
  ) : (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" stroke="currentColor" strokeWidth="1.4" />
      <path d="M10.5 3.5v-.5a1 1 0 0 0-1-1H3.5a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h.5" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  )
}

export function Live() {
  useEffect(() => {
    const root = document.documentElement
    root.dataset.live = ''
    const move = event => {
      const card = event.target.closest?.('.glow')
      if (!card) return
      const box = card.getBoundingClientRect()
      card.style.setProperty('--mx', `${event.clientX - box.left}px`)
      card.style.setProperty('--my', `${event.clientY - box.top}px`)
    }
    document.addEventListener('pointermove', move, { passive: true })
    return () => document.removeEventListener('pointermove', move)
  }, [])
  return null
}
