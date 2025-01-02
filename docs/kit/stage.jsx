'use client'

// Dichroic Optical Stage Context & Bespoke Domain Sculpture Bench.
// Synchronizes WebGL sculpture, origin label, caption, and live destination card
// coherently during peer-channel hover previews; never recreates WebGL across pulses,
// preserves fallback until first rendered frame, and recovers from WebGL context loss.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { withBase } from './urls.mjs'

const OpticsContext = createContext(null)

export function StageProvider({ children }) {
  const engineRef = useRef(null)
  const listenersRef = useRef(new Set())
  const previewListenersRef = useRef(new Set())

  const api = useMemo(
    () => ({
      get engine() {
        return engineRef.current
      },
      attach(instance) {
        engineRef.current = instance
      },
      pulse(strength = 1) {
        engineRef.current?.pulse(strength)
        for (const fn of listenersRef.current) fn(strength)
      },
      onPulse(fn) {
        listenersRef.current.add(fn)
        return () => listenersRef.current.delete(fn)
      },
      preview(member) {
        engineRef.current?.preview(member)
        for (const fn of previewListenersRef.current) fn(member || null)
      },
      onPreview(fn) {
        previewListenersRef.current.add(fn)
        return () => previewListenersRef.current.delete(fn)
      },
    }),
    [],
  )

  return <OpticsContext value={api}>{children}</OpticsContext>
}

export const useStage = () => useContext(OpticsContext)

export function DichroicBench({ site }) {
  const stage = useStage()
  const canvasRef = useRef(null)
  const readyDispatched = useRef(false)
  const [reducedMotion, setReducedMotion] = useState(false)
  const [mode, setMode] = useState('init') // 'init' | 'webgl' | 'lost' | 'static'
  const [pulsing, setPulsing] = useState(false)
  const [arrived, setArrived] = useState(false)
  const [previewMember, setPreviewMember] = useState(null)

  useEffect(() => {
    const mql = window.matchMedia('(prefers-reduced-motion: reduce)')
    if (mql.matches) {
      setReducedMotion(true)
      setMode('static')
    }
    const onChange = event => {
      setReducedMotion(event.matches)
      setMode(event.matches ? 'static' : 'init')
    }
    mql.addEventListener('change', onChange)
    return () => mql.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    if (!stage?.onPreview) return
    return stage.onPreview(member => setPreviewMember(member))
  }, [stage])

  useEffect(() => {
    if (!stage?.onPulse) return
    let t1 = null
    let t2 = null
    const off = stage.onPulse(() => {
      clearTimeout(t1)
      clearTimeout(t2)
      setPulsing(true)
      t1 = setTimeout(() => setArrived(true), 440)
      t2 = setTimeout(() => {
        setPulsing(false)
        setArrived(false)
      }, 1300)
    })
    return () => {
      off()
      clearTimeout(t1)
      clearTimeout(t2)
    }
  }, [stage])

  useEffect(() => {
    const root = document.documentElement
    if (reducedMotion || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      root.dataset.stage = 'off'
      setMode('static')
      return
    }

    let cancelled = false
    let instance = null
    setMode('init')

    import('./three/optics.js')
      .then(({ createOptics }) => {
        if (cancelled || !canvasRef.current) return
        try {
          instance = createOptics(canvasRef.current, {
            kind: site.kind,
            accent: site.accent,
            onReady() {
              if (cancelled) return
              root.dataset.stage = 'on'
              setMode('webgl')
              if (!readyDispatched.current) {
                readyDispatched.current = true
                window.dispatchEvent(new Event('stage:ready'))
              }
            },
            onLost(reason) {
              if (cancelled) return
              root.dataset.stage = reason === 'lost' ? 'lost' : 'off'
              setMode(reason === 'lost' ? 'lost' : 'static')
            },
            onRestored() {
              if (cancelled) return
              root.dataset.stage = 'on'
              setMode('webgl')
            },
          })
          stage?.attach(instance)
        } catch {
          root.dataset.stage = 'off'
          setMode('static')
        }
      })
      .catch(() => {
        if (!cancelled) {
          root.dataset.stage = 'off'
          setMode('static')
        }
      })

    return () => {
      cancelled = true
      stage?.attach(null)
      instance?.dispose()
    }
  }, [site.kind, site.accent, stage, reducedMotion])

  const trigger = useCallback(() => {
    stage?.pulse(1.1)
  }, [stage])

  const active = previewMember || site
  const card = active.stageCard || { line: active.artifact, chips: [] }

  return (
    <div
      className="optics"
      data-mode={mode}
      data-pulsing={pulsing ? '' : undefined}
      style={previewMember ? { '--accent': active.accent } : undefined}
      onClick={mode === 'webgl' ? trigger : undefined}
    >
      {!reducedMotion && (
        <canvas
          ref={canvasRef}
          className="optics-canvas"
          aria-label={`Dichroic sculpture of ${active.name} (${active.sculpture}) delivering to ${active.showcase.name}`}
        />
      )}

      <img
        src={withBase(`/art/${active.kind}.webp`)}
        alt={`${active.name} — ${active.sculpture}`}
        width="1024"
        height="1024"
        className="optics-fallback"
        decoding="async"
      />

      {/* Interactive replay pulse trigger on left */}
      <button
        type="button"
        className="optics-origin"
        onClick={e => {
          e.stopPropagation()
          trigger()
        }}
        title="Replay release pulse"
      >
        <span className="optics-pin" aria-hidden="true" />
        <span className="optics-origin-text">
          <code>Replay · v1.2.0</code>
          <small>{active.originSub}</small>
        </span>
      </button>

      {/* Desktop sculpture label + mobile clickable destination pill */}
      <a
        href={active.showcase.url}
        target="_blank"
        rel="noreferrer"
        className="optics-caption"
        onClick={e => e.stopPropagation()}
      >
        <span className="optics-cap-desk">{active.sculpture}</span>
        <span className="optics-cap-mob">
          {active.showcase.name} · <code>{active.artifact.split('/').pop()}</code> ↗
        </span>
      </a>

      {/* Domain-specific Showcase Destination Card on right */}
      <a
        href={active.showcase.url}
        target="_blank"
        rel="noreferrer"
        className="optics-card"
        data-arrived={arrived ? '' : undefined}
        onClick={e => e.stopPropagation()}
        title={`Open ${active.showcase.name}`}
      >
        <span className="optics-card-host">{active.showcase.name} ↗</span>
        <code className="optics-card-file">{card.line}</code>
        {card.chips && (
          <span className="optics-card-chips">
            {card.chips.map(chip => (
              <b key={chip}>{chip}</b>
            ))}
          </span>
        )}
        {card.dots && (
          <span className="optics-card-dots">
            {card.dots.map(([color, label]) => (
              <b key={label} style={{ '--d': color }}>
                <i />
                {label}
              </b>
            ))}
          </span>
        )}
      </a>
    </div>
  )
}
