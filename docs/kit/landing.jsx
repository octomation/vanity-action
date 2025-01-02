'use client'

// Linear × Stripe — Dichroic Crystal Gallery Promotion Page (`/`).
// Shared family grammar (obsidian negative space, top conveyor, unnumbered
// wavelength peer channels) paired with 100% domain-bespoke sculptures,
// headlines, live stage cards, and architectural mechanism figures.
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useHandoff } from './chrome.jsx'
import { pin } from './commands/text.mjs'
import { ecosystems, family, sibling } from './family.mjs'
import { Command, CopyIcon, useSeen } from './motion.jsx'
import { DomainSpotlight } from './spotlight.jsx'
import { DichroicBench, useStage } from './stage.jsx'
import { onTabKeyDown } from './tabs.jsx'
import { withBase } from './urls.mjs'

const noOrphan = text => text.replace(/\s+(\S{1,4})$/, '\u00A0$1')
const SKILL_NAME_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/

// Mirrors scripts/lib.mjs isSkillName(name) without silently mutating user input:
// lowercase kebab-case, at most 64 characters, single hyphens inside, not only digits.
function validateSkillParam(raw) {
  if (!raw) return { valid: false, value: '', error: null }
  if (raw.length > 64) {
    return {
      valid: false,
      value: '',
      error: `Skill folder name must be at most 64 characters (got ${raw.length}); keeping <tool> template.`,
    }
  }
  if (/^\d+$/.test(raw)) {
    return {
      valid: false,
      value: '',
      error: 'Skill folder name cannot be digits only (use lowercase kebab-case like rocket); keeping <tool> template.',
    }
  }
  if (!SKILL_NAME_RE.test(raw)) {
    return {
      valid: false,
      value: '',
      error: 'Invalid skill folder name: use lowercase a-z, 0-9, and single hyphens inside (max 64 chars); keeping <tool> template.',
    }
  }
  return { valid: true, value: raw, error: null }
}

function splitHeadline(text) {
  const clean = text.replace(/\s+/g, ' ').trim()
  const dot = clean.indexOf('. ')
  if (dot === -1) return [noOrphan(clean), '']
  return [noOrphan(clean.slice(0, dot + 1)), noOrphan(clean.slice(dot + 2))]
}

function WorkflowTemplate({ code, siteName, usesNote }) {
  const [done, setDone] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setDone(true)
      setTimeout(() => setDone(false), 1600)
    } catch {}
  }
  return (
    <div className="glass-code">
      <div className="glass-code-head">
        <span>.github/workflows/cd.hub.yml</span>
        <span className="tpl-tag">template · pin &lt;sha&gt;</span>
        <button type="button" onClick={copy} aria-label={`Copy workflow template for ${siteName}`} data-done={done ? '' : undefined}>
          <CopyIcon done={done} />
          <span>{done ? 'Copied' : 'Copy template'}</span>
        </button>
      </div>
      <pre tabIndex={0}>
        <code>{code}</code>
      </pre>
      {usesNote && <p className="wire-note wire-note-box">{usesNote}</p>}
    </div>
  )
}

// ---------- SECTION 1: DICHROIC SCULPTURE GALLERY HERO ----------

function OpticalHero({ site, copy, latest }) {
  const stage = useStage()
  const { hero } = copy
  const [first, second] = splitHeadline(hero.title)
  const [lit, setLit] = useState(null)

  useEffect(() => {
    if (!stage?.onPulse) return
    let timers = []
    const off = stage.onPulse(() => {
      timers.forEach(clearTimeout)
      setLit(0)
      timers = [
        setTimeout(() => setLit(1), 210),
        setTimeout(() => setLit(2), 440),
        setTimeout(() => setLit(null), 1350),
      ]
    })
    return () => {
      off()
      timers.forEach(clearTimeout)
    }
  }, [stage])

  return (
    <section className="hero-section" aria-labelledby="hero-h1">
      <div className="gallery-frame">
        {/* Whisper-slim top conveyor: domain input -> action -> paired showcase */}
        <div className="conveyor" data-pulsing={lit !== null ? '' : undefined} aria-label="Automated release conveyor">
          <span className="conv-node" data-lit={lit === 0 ? '' : undefined}>
            <i />
            <code>{site.conveyorIn || 'git push v1.2.0'}</code>
          </span>
          <span className="conv-rail" data-lit={lit === 0 || lit === 1 ? '' : undefined} aria-hidden="true">
            <b />
          </span>
          <span className="conv-node conv-action" data-lit={lit === 1 ? '' : undefined}>
            <i />
            <code>{site.repo}</code>
          </span>
          <span className="conv-rail" data-lit={lit === 1 || lit === 2 ? '' : undefined} aria-hidden="true">
            <b />
          </span>
          <a className="conv-node conv-showcase" data-lit={lit === 2 ? '' : undefined} href={site.showcase.url} target="_blank" rel="noreferrer">
            <i />
            <code>{site.showcase.name} ↗</code>
          </a>
        </div>

        <div className="hero-split">
          <div className="hero-copy">
            {latest && (
              <Link className="release-pill" href={`/changelog/${latest.version}/`}>
                <b>{latest.version}</b>
                <span>{latest.slogan}</span>
                <span className="arrow">→</span>
              </Link>
            )}

            <h1 id="hero-h1" className="hero-h1">
              <span className="sr-only">{site.name} — </span>
              <span className="hero-display">
                <span>{first}</span>
                {second && (
                  <>
                    {' '}
                    <em>{second}</em>
                  </>
                )}
              </span>
            </h1>

            <p className="hero-sub">{hero.lead}</p>

            <div className="hero-actions">
              <Link
                className="btn-optic"
                href="/docs/"
                onPointerEnter={() => stage?.pulse(0.95)}
                onFocus={() => stage?.pulse(0.95)}
              >
                <span>Connect workflow</span>
                <span className="arrow">→</span>
              </Link>
              <a className="link-quiet" href="#agents">
                Agent setup <span className="arrow">↓</span>
              </a>
            </div>
          </div>

          <div className="hero-stage">
            <DichroicBench site={site} />
          </div>
        </div>
      </div>
    </section>
  )
}

// ---------- SECTION 2: DOMAIN MECHANISM FIGURE & WORKFLOW WIRING ----------

function ConnectSection({ site, copy, latest }) {
  const { sequence } = copy
  const [ref, seen] = useSeen({ threshold: 0.2 })
  const [modeIdx, setModeIdx] = useState(0)
  const [step, setStep] = useState(0)
  const [round, setRound] = useState(0)
  const [paramInput, setParamInput] = useState('')

  const stable = latest?.stable
  const paramSpec = site.wire.param
  const paramCheck = paramSpec ? validateSkillParam(paramInput) : { valid: false, value: '', error: null }
  const validParam = paramCheck.valid ? paramCheck.value : ''
  const applyParam = text => (paramSpec && validParam ? text.replaceAll(paramSpec.placeholder, validParam) : text)

  const usesText = applyParam(pin(site.wire.uses, stable))
  const cmdText = applyParam(pin(site.wire.command, stable))
  const isUnfilledTemplate = Boolean(site.wire.commandTemplate && !validParam)
  const current = sequence.modes[modeIdx]
  const steps = current.steps
  const modeIds = sequence.modes.map((_, idx) => idx)

  useEffect(() => {
    if (!seen) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setStep(steps.length)
      return
    }
    setStep(0)
    let at = 0
    const timer = setInterval(() => {
      at += 1
      setStep(at)
      if (at >= steps.length) clearInterval(timer)
    }, 520)
    return () => clearInterval(timer)
  }, [seen, modeIdx, round, steps.length])

  return (
    <section className="airy-section" ref={ref}>
      <div className="section-intro">
        <p className="eyebrow">{sequence.eyebrow || 'How this channel works'}</p>
        <h2 className="section-title">{sequence.title}</h2>
        <p className="section-sub">{sequence.lead}</p>
      </div>

      {/* Bespoke visual architecture diagram unique to this domain */}
      <DomainSpotlight kind={site.kind} />

      <div className="wire-split">
        <div className="wire-col">
          <WorkflowTemplate code={usesText} siteName={site.name} usesNote={site.wire.usesNote} />
          <div className="preflight-row">
            <span className="micro-label">
              {isUnfilledTemplate ? 'Preflight template · substitute your skill folder' : 'Preflight check in your repository'}
            </span>
            {paramSpec && (
              <>
                <label className="wire-param" data-invalid={paramCheck.error ? '' : undefined}>
                  <span>{paramSpec.label}:</span>
                  <code>skills/</code>
                  <input
                    value={paramInput}
                    onChange={e => setParamInput(e.target.value)}
                    placeholder="rocket"
                    spellCheck="false"
                    autoComplete="off"
                    aria-invalid={paramCheck.error ? 'true' : undefined}
                    aria-describedby={paramCheck.error ? 'wire-param-error' : undefined}
                  />
                  <code>/SKILL.md</code>
                </label>
                {paramCheck.error && (
                  <p id="wire-param-error" className="wire-param-error" role="alert">
                    {paramCheck.error}
                  </p>
                )}
              </>
            )}
            <Command label={`Copy preflight command for ${site.name}`}>{cmdText}</Command>
            {site.wire.note && <p className="wire-note">{site.wire.note}</p>}
          </div>
        </div>

        <div className="glass-panel">
          <div className="panel-bar">
            <div
              className="panel-tabs"
              role="tablist"
              aria-label="Gate trace mode"
              onKeyDown={event =>
                onTabKeyDown(
                  event,
                  modeIds,
                  modeIdx,
                  nextIdx => {
                    setModeIdx(nextIdx)
                    setRound(v => v + 1)
                  },
                  'seq',
                )
              }
            >
              {sequence.modes.map((item, i) => (
                <button
                  key={item.name}
                  id={`seq-tab-${i}`}
                  type="button"
                  role="tab"
                  tabIndex={i === modeIdx ? 0 : -1}
                  aria-selected={i === modeIdx}
                  aria-controls={`seq-panel-${i}`}
                  onClick={() => {
                    setModeIdx(i)
                    setRound(v => v + 1)
                  }}
                >
                  {item.name}
                </button>
              ))}
            </div>
            <button type="button" className="replay-btn" onClick={() => setRound(v => v + 1)}>
              ↻ Replay
            </button>
          </div>

          {sequence.modes.map((mode, mIdx) => {
            const modeCmd = applyParam(pin(mode.command, stable))
            const stillTemplate = Boolean(mode.template && (!paramSpec || !validParam || !mode.command.includes(paramSpec.placeholder)))
            return (
              <div
                key={mode.name}
                id={`seq-panel-${mIdx}`}
                className="panel-body"
                role="tabpanel"
                aria-labelledby={`seq-tab-${mIdx}`}
                hidden={mIdx !== modeIdx}
              >
                <div className="cmd-stack">
                  {mode.simulated && <span className="sample-badge">Simulated example · acme/rocket</span>}
                  {stillTemplate && <span className="sample-badge">{mode.templateLabel || 'Template · substitute placeholder before running'}</span>}
                  <Command label={`Copy ${mode.name} command`}>{modeCmd}</Command>
                </div>
                <ol className="gate-list">
                  {mode.steps.map((item, i) => {
                    const st = mIdx !== modeIdx ? 'done' : i < step ? 'done' : i === step ? 'run' : 'wait'
                    return (
                      <li key={item.gate} data-state={st}>
                        <i aria-hidden="true" />
                        <b>{item.gate}</b>
                        <span>{item.note}</span>
                      </li>
                    )
                  })}
                </ol>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}

// ---------- SECTION 3: INTERACTIVE DOMAIN WORKBENCH & SHOWCASE CONTRACT ----------

function LabAndPassport({ site, copy, latest, children }) {
  const { lab, bridge } = copy
  const stable = latest?.stable
  const contractLabel = bridge.contract || site.contract

  return (
    <section className="airy-section">
      <div className="section-intro">
        <p className="eyebrow">{lab.eyebrow}</p>
        <h2 className="section-title">{lab.title}</h2>
        <p className="section-sub">{lab.lead}</p>
      </div>

      <div className="lab-wrap">{children}</div>

      <div className="passport-block">
        <div className="passport-intro">
          <p className="eyebrow">{bridge.eyebrow}</p>
          <h3 className="subsection-title">{bridge.title}</h3>
          <p className="section-sub">{bridge.lead}</p>
        </div>

        <div className="passport-split">
          <details className="record-drawer" open>
            <summary>
              <span>{bridge.recordPath}</span>
              <b>✓ CUE v1 · {contractLabel}</b>
            </summary>
            <pre tabIndex={0}>
              <code>{pin(bridge.recordJson, stable)}</code>
            </pre>
          </details>

          <div className="surfaces-card">
            <div className="surfaces-head">
              <a href={bridge.hugsUrl} target="_blank" rel="noreferrer">
                Hugs Showcases ↗
              </a>
              <span>Sample release · acme/rocket v1.2.0</span>
            </div>
            <ol className="surfaces-list">
              {bridge.channels.map(item => (
                <li key={`${item.type}-${item.host}`} style={{ '--dot': item.accent || 'var(--accent)' }}>
                  <div className="surf-row">
                    <b>{item.name}</b>
                    <span>{item.what}</span>
                    <a href={item.href} target="_blank" rel="noreferrer">
                      {item.host} ↗
                    </a>
                  </div>
                  {item.command && (
                    <div className="cmd-stack">
                      {item.demo && <span className="sample-badge">Sample consumer command · acme/rocket</span>}
                      <Command label={`Copy ${item.name} command`}>{pin(item.command, stable)}</Command>
                    </div>
                  )}
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </section>
  )
}

// ---------- SECTION 4: AGENT PROMPT & FIVE INDEPENDENT PEER CHANNELS ----------

function PeersAndAgents({ site, copy }) {
  const { agents, lineup } = copy
  const leave = useHandoff()
  const [done, setDone] = useState(false)

  const copyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(agents.prompt)
      setDone(true)
      setTimeout(() => setDone(false), 1600)
    } catch {}
  }

  return (
    <section className="airy-section" id="agents">
      <div className="agent-box">
        <div className="agent-copy">
          <p className="eyebrow">{agents.eyebrow}</p>
          <h2 className="section-title">{agents.title}</h2>
          <p className="section-sub">{agents.lead}</p>
          <Link className="link-quiet" href="/docs/agents/">
            Read agent contract &amp; stop_if rules <span className="arrow">→</span>
          </Link>
        </div>

        <div className="prompt-card">
          <div className="prompt-bar">
            <span>Prompt for Claude Code · Codex · Antigravity</span>
            <button type="button" onClick={copyPrompt} aria-label="Copy agent setup prompt" data-done={done ? '' : undefined}>
              <CopyIcon done={done} />
              <span>{done ? 'Copied' : 'Copy prompt'}</span>
            </button>
          </div>
          <blockquote>{agents.prompt}</blockquote>
        </div>
      </div>

      {/* Five independent peer channels — each with its own iconic crystal sculpture */}
      <div className="peers-block">
        <div className="section-intro">
          <p className="eyebrow">{lineup.eyebrow}</p>
          <h2 className="section-title">{lineup.title}</h2>
          <p className="section-sub">{lineup.lead}</p>
        </div>

        <ul className="peer-grid">
          {family.map(item => {
            const current = item.slug === site.slug
            return (
              <li key={item.slug} className="peer-card" data-current={current ? '' : undefined} style={{ '--peer': item.accent }}>
                <div className="peer-art">
                  <img
                    src={withBase(`/art/${item.kind}.webp`)}
                    alt={`${item.name} — ${item.sculpture}`}
                    width="1024"
                    height="1024"
                    loading="lazy"
                    decoding="async"
                  />
                </div>
                <div className="peer-meta">
                  <span className="peer-dot-name">
                    <i />
                    <b>{item.name}</b>
                  </span>
                  <small className="peer-role">{item.role}</small>
                  <p>{item.line}</p>
                </div>
                <div className="peer-links">
                  {current ? (
                    <Link className="peer-primary" href="/docs/">
                      Connect →
                    </Link>
                  ) : (
                    <a className="peer-switch" href={sibling(item, '/')} onClick={event => leave(event, item)}>
                      Explore →
                    </a>
                  )}
                  <a className="peer-ext" href={item.showcase.url} target="_blank" rel="noreferrer">
                    {item.showcase.name} ↗
                  </a>
                </div>
              </li>
            )
          })}
        </ul>

        <div className="eco-strip">
          <div>
            <span>Public Showcases</span>
            <a href={ecosystems.hugs.url} target="_blank" rel="noreferrer">
              hugs.octolab.net ↗
            </a>
          </div>
          <div>
            <span>Pre-wired Go Starters</span>
            {ecosystems.templates.map(tpl => (
              <a key={tpl.name} href={tpl.url} target="_blank" rel="noreferrer">
                {tpl.name}.octolab.org ↗
              </a>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}

export function Landing({ site, copy, latest, children }) {
  return (
    <main id="content" className="gallery">
      <OpticalHero site={site} copy={copy} latest={latest} />
      <ConnectSection site={site} copy={copy} latest={latest} />
      <LabAndPassport site={site} copy={copy} latest={latest}>
        {children}
      </LabAndPassport>
      <PeersAndAgents site={site} copy={copy} />
    </main>
  )
}
