'use client'

// Interactive engineering workbench for vanity-action:
// 1. Live Go commit directory scanner & resolved go get path preview
// 2. 6-state showcase decision simulator (seeded entry, frozen tag, template skip)
import { useMemo, useState } from 'react'
import { useStage } from '../kit/stage.jsx'
import { onTabKeyDown } from '../kit/tabs.jsx'

const TAB_IDS = ['scanner', 'states']

const byteSort = list => [...list].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))

// Mirrors scripts/entry.mjs rendered(): counts module packages plus intermediate parent paths
function countRenderedPages(modulePath, packages) {
  const pages = new Set()
  for (let p of packages) {
    for (;;) {
      pages.add(modulePath + p)
      if (!p) break
      p = p.slice(0, p.lastIndexOf('/'))
    }
  }
  return pages.size
}

const DIRS = [
  { path: '.', note: 'rocket.go · module root', pkg: '' },
  { path: 'cmd/rocket', note: 'main.go · CLI binary', pkg: '/cmd/rocket' },
  { path: 'launch', note: 'runner.go · public library', pkg: '/launch' },
  { path: 'internal/cgo', note: 'import "C" · listed without cgo', pkg: '/internal/cgo' },
  { path: 'internal/windows', note: '//go:build windows · listed on Linux', pkg: '/internal/windows' },
  { path: 'internal/ignored', note: '//go:build ignore · excluded', pkg: null },
  { path: 'testdata', note: 'skipped like go list', pkg: null },
  { path: 'vendor', note: 'skipped like go list', pkg: null },
]

const CASES = [
  {
    id: 'new',
    label: 'Fresh module',
    tone: 'ok',
    decision: 'publish',
    changed: 'true',
    tag: 'rocket--v1.2.0',
    state: 'octolab/vanity has no modules/go.octolab.org/rocket.json yet.',
    log: 'chore(rocket): publish v1.2.0 · signed by octolab-releaser[bot]',
    result: 'Writes the 11-key #VanityEntry, #VanityRecord card and version history in one commit, then tags rocket--v1.2.0.',
  },
  {
    id: 'seed',
    label: 'Seeded null entry',
    tone: 'ok',
    decision: 'publish',
    changed: 'true',
    tag: 'rocket--v1.2.0',
    state: 'Entry exists with "version": null (pre-seeded by showcase maintainer before v0.1.0).',
    log: 'chore(rocket): publish v1.2.0 · fills seeded entry with commit & packages',
    result: 'Replaces the null seed with the verified release tag, commit SHA and package list.',
  },
  {
    id: 'unchanged',
    label: 'Idempotent rerun',
    tone: 'ok',
    decision: 'unchanged',
    changed: 'false',
    tag: 'rocket--v1.2.0',
    state: 'rocket--v1.2.0 already points to this exact commit and package list.',
    log: 'modules/go.octolab.org/rocket.json is already up to date',
    result: 'Zero writes, green exit. Safe to rerun any time.',
  },
  {
    id: 'history',
    label: 'Backport older tag',
    tone: 'note',
    decision: 'history',
    changed: 'true',
    tag: '—',
    state: 'main already holds v1.3.0; this workflow run publishes patch v1.2.1.',
    log: 'writing history/rocket/v1.2.1.json only; entry stays on v1.3.0',
    result: 'Records v1.2.1 in version history while keeping latest module metadata on v1.3.0.',
  },
  {
    id: 'outside',
    label: 'Template scaffold host',
    tone: 'note',
    decision: 'skip',
    changed: 'false',
    tag: '—',
    state: 'go.mod still declares github.com/acme/starter instead of go.octolab.org/...',
    log: '::warning title=Vanity::github.com/acme/starter is not a go.octolab.org module: skipping cleanly',
    result: 'Keeps releases green in freshly templated repositories until they adopt a vanity path.',
  },
  {
    id: 'frozen',
    label: 'Frozen tag conflict',
    tone: 'fail',
    decision: 'failure',
    changed: 'false',
    tag: 'rocket--v1.2.0',
    state: 'rocket--v1.2.0 already exists in octolab/vanity with a different commit SHA.',
    log: '::error::rocket--v1.2.0 already exists with another release; published Go versions are frozen — tag v1.2.1',
    result: 'Hard stop: protects Go proxy checksums from conflicting commits under one version.',
  },
]

export function Lab() {
  const stage = useStage()
  const [tab, setTab] = useState('scanner')
  const [pkgMode, setPkgMode] = useState('auto')
  const [vis, setVis] = useState('public')
  const [caseId, setCaseId] = useState('new')

  const scope = pkgMode === 'auto' ? (vis === 'public' ? 'all' : 'root') : pkgMode
  const published = useMemo(() => {
    const raw = scope === 'root' ? [''] : DIRS.filter(d => d.pkg !== null).map(d => d.pkg)
    return byteSort(raw)
  }, [scope])
  const pageCount = useMemo(() => countRenderedPages('go.octolab.org/rocket', published), [published])
  const entryJson = useMemo(
    () =>
      `${JSON.stringify(
        {
          schema: 1,
          name: 'rocket',
          module: 'go.octolab.org/rocket',
          repository: 'https://github.com/acme/rocket',
          branch: 'main',
          visibility: vis,
          scope,
          packages: published,
          topics: ['family--acme', 'kind--cli', 'theme--dev-workflow'],
          version: 'v1.2.0',
          commit: '5b7a9aba9e46ca6d6382553aff33fee77268ddfd',
        },
        null,
        2,
      )}\n`,
    [vis, scope, published],
  )
  const current = CASES.find(c => c.id === caseId)

  const resolvedImport = scope === 'root' ? 'go get go.octolab.org/rocket@v1.2.0' : 'go get go.octolab.org/rocket/cmd/rocket@v1.2.0'

  const pickCase = item => {
    setCaseId(item.id)
    stage?.pulse(item.tone === 'ok' ? 0.85 : 0.4)
  }

  return (
    <div className="lab-card">
      <div
        className="lab-modes"
        role="tablist"
        aria-label="vanity-action engineering workbench"
        onKeyDown={e => onTabKeyDown(e, TAB_IDS, tab, setTab, 'vanity-lab')}
      >
        <button
          id="vanity-lab-tab-scanner"
          type="button"
          role="tab"
          tabIndex={tab === 'scanner' ? 0 : -1}
          aria-selected={tab === 'scanner'}
          aria-controls="vanity-lab-panel-scanner"
          onClick={() => setTab('scanner')}
        >
          Go Package Scanner
        </button>
        <button
          id="vanity-lab-tab-states"
          type="button"
          role="tab"
          tabIndex={tab === 'states' ? 0 : -1}
          aria-selected={tab === 'states'}
          aria-controls="vanity-lab-panel-states"
          onClick={() => setTab('states')}
        >
          Freeze &amp; State Matrix (6)
        </button>
      </div>

      <div
        id="vanity-lab-panel-scanner"
        className="lab-pane"
        role="tabpanel"
        aria-labelledby="vanity-lab-tab-scanner"
        hidden={tab !== 'scanner'}
      >
          <div className="lab-pills" role="group" aria-label="packages input and visibility">
            {['auto', 'all', 'root'].map(mode => (
              <button
                key={mode}
                type="button"
                className="lab-pill"
                data-tone="ok"
                aria-pressed={pkgMode === mode}
                onClick={() => {
                  setPkgMode(mode)
                  stage?.pulse(0.6)
                }}
              >
                <i aria-hidden="true" />
                packages: {mode}
              </button>
            ))}
            {['public', 'private'].map(v => (
              <button
                key={v}
                type="button"
                className="lab-pill"
                data-tone={v === 'private' ? 'note' : 'ok'}
                aria-pressed={vis === v}
                onClick={() => {
                  setVis(v)
                  stage?.pulse(0.75)
                }}
              >
                <i aria-hidden="true" />
                repo: {v}
              </button>
            ))}
          </div>

          <div className="lab-summary">
            <div>
              <span>Resolved Go command</span>
              <b data-tone="ok">{resolvedImport}</b>
            </div>
            <div>
              <span>Effective scope</span>
              <b data-tone={scope === 'root' ? 'note' : 'ok'}>
                {scope} ({published.length} {published.length === 1 ? 'package' : 'packages'} · {pageCount} static ?go-get=1 {pageCount === 1 ? 'page' : 'pages'})
              </b>
            </div>
          </div>

          <ul className="lab-grid-list" aria-label="Tracked commit directories">
            {DIRS.map(d => {
              const included = d.pkg !== null && published.includes(d.pkg)
              return (
                <li key={d.path} data-on={included ? '' : undefined}>
                  <span>
                    <code>{d.path}</code> · {d.note}
                  </span>
                  <b>{d.pkg === null ? 'skipped' : included ? `go.octolab.org/rocket${d.pkg}` : 'hidden (private root scope)'}</b>
                </li>
              )
            })}
          </ul>

          <p className="micro-label">modules/go.octolab.org/rocket.json · #VanityEntry (11 canonical keys)</p>
          <pre className="lab-code" tabIndex={0}>
            <code>{entryJson}</code>
          </pre>
      </div>

      <div
        id="vanity-lab-panel-states"
        className="lab-pane"
        role="tabpanel"
        aria-labelledby="vanity-lab-tab-states"
        hidden={tab !== 'states'}
      >
          <div className="lab-pills" role="group" aria-label="Showcase state">
            {CASES.map(item => (
              <button key={item.id} type="button" className="lab-pill" data-tone={item.tone} aria-pressed={item.id === caseId} onClick={() => pickCase(item)}>
                <i aria-hidden="true" />
                {item.label}
              </button>
            ))}
          </div>

          <p className="lab-state">{current.state}</p>
          <div className="lab-log" data-tone={current.tone}>
            <code>{current.log}</code>
          </div>
          <div className="lab-summary">
            <div>
              <span>Module</span>
              <b>go.octolab.org/rocket</b>
            </div>
            <div>
              <span>Decision</span>
              <b data-tone={current.tone}>{current.decision}</b>
            </div>
            <div>
              <span>Changed</span>
              <b>{current.changed}</b>
            </div>
            <div>
              <span>Showcase tag</span>
              <b>{current.tag}</b>
            </div>
          </div>
          <p className="lab-result">{current.result}</p>
      </div>
    </div>
  )
}
