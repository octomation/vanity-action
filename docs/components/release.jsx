'use client'

// The illustrations of the landing page (content/index.mdx). They show sample
// runs: the module, the commits and the hashes are made up, the decisions,
// rules, messages and package lists are the action's own (scripts/publish.mjs,
// scripts/entry.mjs and tests/fixtures/module).
import { useState } from 'react'

/* ——— A command with a copy button ——— */

export function Command({ children, label, prompt = '$' }) {
  const [state, setState] = useState('')
  const copy = async () => {
    try { await navigator.clipboard.writeText(children); setState('Copied') }
    catch { setState('Select and copy') }
    setTimeout(() => setState(''), 2000)
  }
  return (
    <div className="va-command">
      <code tabIndex={0}>{prompt && <span aria-hidden="true">{prompt} </span>}{children}</code>
      <button type="button" onClick={copy}>{state || 'Copy'}<span className="demo-sr-only"> {label}</span></button>
      <span className="demo-sr-only" role="status">{state}</span>
    </div>
  )
}

/* ——— The hero: one release, from the tag to go get ——— */

// In the order the action checks them (scripts/publish.mjs).
const CHECKS = [
  ['go.mod', 'go.octolab.org/toolset/indexit'],
  ['3 packages', 'listed from the commit’s tracked files'],
  ['v0.4.2', 'annotated, signed, verified by GitHub'],
  ['9f41c0e', 'the tag’s commit, checked out; v0 fits the path'],
  ['catalog', 'with the entry, every rule of octolab/vanity holds'],
]

// Every element of the stage enters at its own beat (--d), in CSS: the page
// works without script, and reduced motion shows the finished run at once.
// Replay mounts the stage again, which restarts the animations.
export function ReleaseStage() {
  const [run, setRun] = useState(0)
  return (
    <figure className="va-stage" aria-label="A sample release: a signed tag, the checks of the action, the signed catalog commit and go get">
      <div className="va-stage-grid" key={run}>
        <section className="va-pane">
          <header><span className="va-dots" aria-hidden="true"><i /><i /><i /></span><span>octopot/indexit</span></header>
          <div className="va-term">
            <p className="va-beat" style={{ '--d': 0 }}><b>$</b> git tag -s v0.4.2 -m 'v0.4.2 — Small fixes.'</p>
            <p className="va-beat" style={{ '--d': 1 }}><b>$</b> git push origin v0.4.2</p>
            <p className="va-beat va-term-out" style={{ '--d': 1.6 }}>* [new tag] v0.4.2 → v0.4.2</p>
          </div>
          <div className="va-job va-beat" style={{ '--d': 2.2 }}>
            <span className="va-job-dot" aria-hidden="true" />
            <span><b>Hubs</b> · Vanity</span>
            <small>uses: octomation/vanity-action@v0.2.1</small>
          </div>
        </section>

        <section className="va-pane is-action">
          <header><span className="va-crown" aria-hidden="true">🤴</span><span>vanity-action · publish</span></header>
          <ol className="va-checks">
            {CHECKS.map(([key, text], i) => (
              <li key={key} className="va-beat" style={{ '--d': 3 + i * 0.7 }}>
                <span className="va-tick" aria-hidden="true">✓</span>
                <code>{key}</code><span>{text}</span>
              </li>
            ))}
          </ol>
          <p className="va-decision va-beat" style={{ '--d': 6.6 }}>decision: <b>publish</b></p>
        </section>

        <section className="va-pane">
          <header><span className="va-dots" aria-hidden="true"><i /><i /><i /></span><span>octolab/vanity · main</span></header>
          <div className="va-commit va-beat" style={{ '--d': 7.3 }}>
            <p><b>chore(indexit): publish v0.4.2</b><span className="va-verified">Verified</span></p>
            <small>octolab-releaser[bot] committed · 5d1e2a7</small>
          </div>
          <div className="va-diff va-beat" style={{ '--d': 7.9 }}>
            <p className="va-diff-file">modules/go.octolab.org/toolset/indexit.json</p>
            <p className="is-del">-  "version": "v0.4.1",</p>
            <p className="is-del">-  "commit": "cbc7add36a6b…"</p>
            <p className="is-add">+  "version": "v0.4.2",</p>
            <p className="is-add">+  "commit": "9f41c0e8d2f4…"</p>
          </div>
          <p className="va-tag va-beat" style={{ '--d': 8.6 }}><span aria-hidden="true">⌁</span> indexit--v0.4.2</p>
        </section>
      </div>

      <div className="va-goget">
        <p className="va-beat" key={`get-${run}`} style={{ '--d': 9.4 }}><b>$</b> go get go.octolab.org/toolset/indexit@v0.4.2</p>
        <p className="va-beat va-term-out" key={`added-${run}`} style={{ '--d': 10 }}>go: added go.octolab.org/toolset/indexit v0.4.2</p>
        <button type="button" className="va-replay" onClick={() => setRun(run + 1)}>Run it again <span aria-hidden="true">↻</span></button>
      </div>
      <figcaption>A sample run: the module and the hashes are made up; the checks, the commit and the tag are what the action writes.</figcaption>
    </figure>
  )
}

/* ——— The job, shortened ——— */

const k = (s) => <span className="k">{s}</span>
const s = (x) => <span className="s">{x}</span>

export function JobFigure() {
  return (
    <figure className="va-tile" aria-label="The vanity job of the hubs' workflow cd.hub.yml, shortened">
      <pre className="va-yaml" tabIndex={0}>
        {k('vanity')}:{'\n'}
        {'  '}{k('name')}: Vanity{'\n'}
        {'  '}{k('needs')}: [ tag, links ]{'\n'}
        {'  '}{k('runs-on')}: ubuntu-24.04{'\n'}
        {'  '}{k('steps')}:{'\n'}
        {'    '}- {k('uses')}: {s('actions/checkout@3d3c42e… # v7.0.1')}{'\n'}
        {'      '}{k('with')}: {'{ ref: ${{ needs.tag.outputs.tag }} }'}{'\n'}
        {'    '}- {k('uses')}: {s('actions/setup-go@d8cbb80… # v7.1.0')}{'\n'}
        {'      '}{k('with')}: {'{ go-version-file: go.mod, cache: false }'}{'\n'}
        {'    '}- {k('id')}: token{'\n'}
        {'      '}{k('uses')}: {s('actions/create-github-app-token@f418cff… # v3.4.0')}{'\n'}
        {'      '}{k('with')}: <span className="c"># the Releaser App, for octolab/vanity</span>{'\n'}
        <span className="hl">{'    '}- {k('uses')}: {s('octomation/vanity-action@v0.2.1')}</span>{'\n'}
        <span className="hl">{'      '}{k('with')}:</span>{'\n'}
        <span className="hl">{'        '}{k('command')}: publish</span>{'\n'}
        <span className="hl">{'        '}{k('tag')}: {'${{ needs.tag.outputs.tag }}'}</span>{'\n'}
        <span className="hl">{'        '}{k('links')}: {'${{ needs.links.outputs.links }}'}</span>{'\n'}
        <span className="hl">{'        '}{k('token')}: {'${{ steps.token.outputs.token }}'}</span>{'\n'}
        <span className="hl">{'        '}{k('catalog-repository')}: octolab/vanity</span>{'\n'}
        <span className="hl">{'        '}{k('packages')}: all</span>
      </pre>
    </figure>
  )
}

/* ——— The decision: what the catalog holds decides what a run does ——— */

const MODULE = 'go.octolab.org/toolset/indexit'
const CASES = [
  {
    id: 'new', label: 'No entry yet', state: `The catalog has no entry for ${MODULE}.`,
    decision: 'publish', changed: true, tag: 'indexit--v0.4.2', tone: 'ok',
    result: 'Writes modules/go.octolab.org/toolset/indexit.json in one commit signed by the App, then tags that commit.',
  },
  {
    id: 'seed', label: 'A seeded entry', state: 'The entry exists with "version": null: a catalog maintainer seeded it, the first release fills it in.',
    decision: 'publish', changed: true, tag: 'indexit--v0.4.2', tone: 'ok',
    result: 'Replaces the seed with the release: the version, the commit and the packages.',
  },
  {
    id: 'older', label: 'An older version', state: 'main holds v0.4.1.',
    decision: 'publish', changed: true, tag: 'indexit--v0.4.2', tone: 'ok',
    result: 'Writes the new version over the old one. indexit--v0.4.1 stays where it is.',
  },
  {
    id: 'unchanged', label: 'Already published', state: 'indexit--v0.4.2 exists and holds this very release; nothing on GitHub changed since.',
    decision: 'unchanged', changed: false, tag: 'indexit--v0.4.2', tone: 'ok',
    result: 'Nothing to write. Rerunning a finished job is safe, even after the topics or the default branch changed.',
  },
  {
    id: 'again', label: 'Published again', state: 'indexit--v0.4.2 holds this release, and the description on GitHub changed since.',
    decision: 'publish', changed: true, tag: 'indexit--v0.4.2', tone: 'ok',
    result: 'Rewrites the card and its version file from what GitHub tells now, in one commit; the catalog tag stays where it is.',
  },
  {
    id: 'history', label: 'A newer version', state: 'main holds v0.5.0; v0.4.2 is an older release.',
    decision: 'history', changed: true, tag: '', tone: 'note',
    result: 'Writes only history/indexit/v0.4.2.json, the page of that version; the entry and the card stay on v0.5.0.',
  },
  {
    id: 'frozen', label: 'Another release', state: 'indexit--v0.4.2 exists, with another commit or other packages.',
    decision: 'failure', tone: 'fail',
    log: `::error::indexit--v0.4.2 already exists on 5d1e2a7… with another release of ${MODULE}; a published release is frozen, ship a new version`,
    result: 'The job fails: a published release never changes. Tag v0.4.3.',
  },
  {
    id: 'pre', label: 'A prerelease', state: 'The tag is v0.5.0-rc.1.',
    decision: 'skip', changed: false, tag: '', tone: 'note', module: '',
    log: '::notice::v0.5.0-rc.1 is a prerelease: the catalog keeps stable releases only, nothing to publish',
    result: 'A notice and a green run, before anything is read.',
  },
  {
    id: 'outside', label: 'Another host', state: 'go.mod declares github.com/acme/tool.',
    decision: 'skip', changed: false, tag: '', tone: 'note', module: 'github.com/acme/tool',
    log: '::warning title=Vanity::github.com/acme/tool is not a go.octolab.org module: nothing to publish. Remove the vanity job, or declare a go.octolab.org module path in go.mod.',
    result: 'A warning and a green run: a project generated from go-module keeps a green release until it declares its own path.',
  },
]

export function DecisionDemo() {
  const [id, setId] = useState('new')
  const c = CASES.find(x => x.id === id)
  const module = c.module ?? MODULE
  return (
    <div className="va-decide">
      <div className="va-decide-cases" role="group" aria-label="What the catalog holds">
        {CASES.map(x => (
          <button key={x.id} type="button" aria-pressed={x.id === id} onClick={() => setId(x.id)} className={`is-${x.tone}`}>
            <i aria-hidden="true" />{x.label}
          </button>
        ))}
      </div>
      <div className="va-decide-run" aria-live="polite">
        <p className="va-decide-state">{c.state}</p>
        {c.decision === 'failure' ? (
          <div className="va-annotation is-fail"><b>✕ Publishing the module</b><code>{c.log}</code></div>
        ) : (
          <>
            {c.log && <div className={`va-annotation is-${c.log.startsWith('::warning') ? 'warn' : 'note'}`}><code>{c.log}</code></div>}
            <div className="va-summary">
              <p className="va-summary-head">go.octolab.org</p>
              <div className="va-summary-table" role="table" aria-label="Step summary">
                <div role="row"><span role="columnheader">Module</span><span role="columnheader">Decision</span><span role="columnheader">Catalog tag</span></div>
                <div role="row"><span role="cell"><code>{module || '—'}</code>{c.decision !== 'skip' && ' v0.4.2'}</span><span role="cell"><b className={`va-chip is-${c.tone}`}>{c.decision}</b></span><span role="cell">{c.tag || '—'}</span></div>
              </div>
              <p className="va-outputs"><code>decision={c.decision}</code> <code>changed={String(c.changed)}</code></p>
            </div>
          </>
        )}
        <p className="va-decide-result">{c.result}</p>
      </div>
    </div>
  )
}

/* ——— The packages: what the lister reads, and what the entry publishes ——— */

// The directories of tests/fixtures/module, with what the lister makes of them.
const DIRS = [
  { path: '.', file: 'fixture.go', pkg: '', why: 'the module root, always the first package' },
  { path: 'cmd/tool', file: 'main.go', pkg: '/cmd/tool', why: 'a command is a package too' },
  { path: 'internal/cgo', file: 'c.go · import "C"', pkg: '/internal/cgo', why: 'listed with or without cgo on the runner' },
  { path: 'internal/tagged', file: '//go:build integration', pkg: '/internal/tagged', why: 'some build includes it: a tag is not a reason to hide it' },
  { path: 'internal/testonly', file: 'x_test.go', pkg: '/internal/testonly', why: 'test files count' },
  { path: 'internal/windows', file: '//go:build windows', pkg: '/internal/windows', why: 'listed whatever the runner’s GOOS and GOARCH' },
  { path: 'internal/ignored', file: '//go:build ignore', why: 'only the ignore tag builds it' },
  { path: 'internal/empty', file: 'README.md', why: 'no Go file' },
  { path: 'generated', file: 'untracked', why: 'not in the commit: only tracked files count' },
  { path: 'testdata', file: 't.go', why: 'skipped, as go list skips it' },
  { path: 'vendor', file: 'example.com/dep', why: 'skipped, as go list skips it' },
  { path: '_private, .hidden', file: 'p.go, h.go', why: 'a leading _ or . hides a directory' },
  { path: 'tools', file: 'go.mod', why: 'a nested module, with everything under it' },
]

export function PackagesDemo() {
  const [packages, setPackages] = useState('auto')
  const [visibility, setVisibility] = useState('public')
  const scope = packages === 'auto' ? (visibility === 'public' ? 'all' : 'root') : packages
  const listed = DIRS.filter(d => d.pkg !== undefined).map(d => d.pkg)
  const published = scope === 'root' ? [''] : listed
  return (
    <div className="va-pkgs">
      <div className="va-pkgs-controls">
        <div className="va-switch" role="group" aria-label="packages input">
          <span>packages:</span>
          {['auto', 'all', 'root'].map(p => <button key={p} type="button" aria-pressed={packages === p} onClick={() => setPackages(p)}>{p}</button>)}
        </div>
        <div className="va-switch" role="group" aria-label="repository visibility">
          <span>repository:</span>
          {['public', 'private'].map(v => <button key={v} type="button" aria-pressed={visibility === v} onClick={() => setVisibility(v)}>{v}</button>)}
        </div>
      </div>
      <ul className="va-tree" aria-label="The directories of a module at the released commit">
        {DIRS.map(d => {
          const on = d.pkg !== undefined && published.includes(d.pkg)
          return (
            <li key={d.path} className={d.pkg === undefined ? 'is-skipped' : on ? 'is-on' : 'is-off'}>
              <span className="va-tree-mark" aria-hidden="true">{d.pkg === undefined ? '·' : on ? '●' : '○'}</span>
              <span className="demo-sr-only">{d.pkg === undefined ? 'skipped: ' : on ? 'published: ' : 'listed, not published: '}</span>
              <span className="va-tree-path">{d.path}<small>{d.file}</small></span>
              <span className="va-tree-why">{d.why}</span>
            </li>
          )
        })}
      </ul>
      <div className="va-pkgs-side">
        <pre className="va-json" tabIndex={0} aria-live="polite">{`"visibility": "${visibility}",
"scope": "${scope}",
"packages": [
${published.map(p => `  "${p}"`).join(',\n')}
],`}</pre>
        <p className="va-pkgs-note">{scope === 'root'
          ? packages === 'auto' ? 'auto publishes only the root of a private or internal repository: its package paths stay private.' : 'root publishes the module root only, whatever the repository.'
          : packages === 'auto' ? 'auto publishes every package of a public repository.' : 'all publishes every package: in a private repository, their paths become public.'}</p>
      </div>
    </div>
  )
}

/* ——— The entry, with the rule of each key ——— */

const KEYS = [
  ['schema', '1', 'always 1'],
  ['name', '"indexit"', 'kebab-case segments joined by /, unique: the catalog tag is <name>--vX.Y.Z'],
  ['module', `"${MODULE}"`, 'from go.mod; the entry lives at modules/<module>.json'],
  ['repository', '"https://github.com/octopot/indexit"', 'the repository that publishes it'],
  ['branch', '"main"', 'the default branch'],
  ['visibility', '"public"', 'public, private or internal'],
  ['scope', '"all"', 'all, or root with the root package only'],
  ['packages', '[\n  "",\n  "/cmd/indexit",\n  "/internal"\n]', 'the root first, unique, sorted by bytes'],
  ['topics', '[\n  "go",\n  "telegram"\n]', 'the repository topics, sorted'],
  ['version', '"v0.4.2"', 'vX.Y.Z, or null for a seed'],
  ['commit', '"9f41c0e8d2f4…"', 'the commit the packages were listed from'],
]

export function EntryFigure() {
  const [active, setActive] = useState('packages')
  const rule = KEYS.find(k => k[0] === active)
  return (
    <div className="va-entry">
      <div className="va-entry-file">
        <p className="va-diff-file">modules/go.octolab.org/toolset/indexit.json</p>
        <div className="va-entry-lines">
          <span className="va-brace">{'{'}</span>
          {KEYS.map(([key, value], i) => (
            <button key={key} type="button" aria-pressed={key === active} onClick={() => setActive(key)} onMouseEnter={() => setActive(key)} onFocus={() => setActive(key)}>
              <span className="va-k">"{key}"</span>: <span className="va-v">{value}</span>{i < KEYS.length - 1 ? ',' : ''}
            </button>
          ))}
          <span className="va-brace">{'}'}</span>
        </div>
      </div>
      <p className="va-entry-rule" aria-live="polite"><code>{rule[0]}</code> {rule[2]}</p>
    </div>
  )
}
