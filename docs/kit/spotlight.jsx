'use client'

// Bespoke Domain Mechanism Figures for each of the 5 Hugs Actions channels.
// Every snippet is verified against the real CLI / contract validator of its repo.

export function DomainSpotlight({ kind }) {
  if (kind === 'install') return <InstallSpotlight />
  if (kind === 'brew') return <BrewSpotlight />
  if (kind === 'vanity') return <VanitySpotlight />
  if (kind === 'skills') return <SkillsSpotlight />
  if (kind === 'changelog') return <ChangelogSpotlight />
  return null
}

function InstallSpotlight() {
  return (
    <figure className="spotlight spotlight-install" aria-label="GoReleaser config to verified POSIX installer pipeline">
      <div className="spot-card">
        <span className="spot-tag">1 · In your repository</span>
        <b className="spot-head">.goreleaser.yml</b>
        <pre className="spot-code">
          <code>{`version: 2
project_name: rocket
archives:
  - name_template: >-
      {{ .ProjectName }}_{{ .Os }}_{{ .Arch }}
checksum:
  name_template: checksums.txt`}</code>
        </pre>
        <span className="spot-foot">Zero extra config files to maintain</span>
      </div>

      <div className="spot-card spot-accent">
        <span className="spot-tag">2 · Synthesized POSIX capsule</span>
        <b className="spot-head">Built-in shell guards</b>
        <ul className="spot-checks">
          <li>
            <i />
            <code>uname -s / -m</code>
            <span>darwin · linux · amd64 · arm64 · armv7</span>
          </li>
          <li>
            <i />
            <code>sha256sum ∥ shasum</code>
            <span>verifies archive digest before unpack</span>
          </li>
          <li>
            <i />
            <code>main &quot;$@&quot;</code>
            <span>EOF guard prevents half-streamed execution</span>
          </li>
          <li>
            <i />
            <code>-b ~/.local/bin</code>
            <span>rootless target directory (defaults to ./bin)</span>
          </li>
        </ul>
      </div>

      <div className="spot-card spot-terminal">
        <span className="spot-tag">3 · User terminal</span>
        <b className="spot-head">install.octolab.org/rocket</b>
        <pre className="spot-code">
          <code>{`$ curl -sSf https://install.octolab.org/rocket | sh -s -- -b ~/.local/bin
==> platform: darwin/arm64 (sha256 verified)
==> installed: ~/.local/bin/rocket (v1.2.0)`}</code>
        </pre>
        <div className="spot-pills">
          <span>macOS Silicon</span>
          <span>macOS Intel</span>
          <span>Linux x64 / ARM64</span>
        </div>
      </div>
    </figure>
  )
}

function BrewSpotlight() {
  return (
    <figure className="spotlight spotlight-brew" aria-label="Coupled GoReleaser tap upload versus decoupled brew-action">
      <div className="spot-card spot-muted">
        <div className="spot-row-top">
          <span className="spot-tag">Without brew-action · Coupled</span>
          <span className="spot-badge-bad">Rebuilds all binaries</span>
        </div>
        <b className="spot-head">GoReleaser pushes directly to tap</b>
        <div className="spot-flow-line">
          <code>release job (cross-compile)</code>
          <span className="spot-arrow">→</span>
          <code>tap push conflict ✕</code>
        </div>
        <p className="spot-note">Exposes your tap token inside the build job and forces a full GoReleaser rebuild whenever tap delivery fails.</p>
      </div>

      <div className="spot-card spot-accent">
        <div className="spot-row-top">
          <span className="spot-tag">With brew-action · skip_upload: true</span>
          <span className="spot-badge-ok">Rerun brew job alone · 0 Ruby</span>
        </div>
        <b className="spot-head">Immutable artifact → Node.js text verifier → signed tap commit</b>
        <div className="spot-flow-line">
          <code>dist/homebrew/*.rb</code>
          <span className="spot-arrow">→</span>
          <code>URL &amp; SHA-256 archive gate</code>
          <span className="spot-arrow">→</span>
          <code>octolab/homebrew-tap ✓</code>
        </div>
        <p className="spot-note">Checks every Formula/Cask download URL against release assets and verifies SHA-256 sums when the release publishes a checksums file.</p>
        <div className="spot-pills">
          <span>Formula/rocket.rb</span>
          <span>Casks/rocket.rb</span>
          <span>brew services</span>
          <span>Backport-safe</span>
        </div>
      </div>
    </figure>
  )
}

function VanitySpotlight() {
  return (
    <figure className="spotlight spotlight-vanity" aria-label="Zero-server static Go vanity import resolution">
      <div className="spot-card">
        <span className="spot-tag">1 · At release publish (git push v1.2.0)</span>
        <b className="spot-head">Multi-OS tree scan &amp; freeze</b>
        <div className="spot-pills">
          <span>darwin</span>
          <span>linux</span>
          <span>windows</span>
          <span>cgo</span>
          <span>/v2+ aware</span>
        </div>
        <p className="spot-note">
          Scans the clean release commit once and freezes <code>v1.2.0 → 5b7a9ab</code> permanently so <code>sum.golang.org</code> never drifts.
        </p>
      </div>

      <div className="spot-card">
        <span className="spot-tag">2 · Consumer go get request</span>
        <b className="spot-head">Custom domain import</b>
        <pre className="spot-code">
          <code>{`$ go get go.octolab.org/rocket/cmd/rocket@v1.2.0

GET /rocket/cmd/rocket?go-get=1 HTTP/2
Host: go.octolab.org`}</code>
        </pre>
      </div>

      <div className="spot-card spot-accent">
        <span className="spot-tag">3 · Static GitHub Pages · 0 servers</span>
        <b className="spot-head">Deterministic meta tags</b>
        <pre className="spot-code">
          <code>{`<meta name="go-import"
  content="go.octolab.org/rocket git https://github.com/acme/rocket">`}</code>
        </pre>
        <span className="spot-foot">No redirect daemon, no Worker, zero uptime paging</span>
      </div>
    </figure>
  )
}

function SkillsSpotlight() {
  return (
    <figure className="spotlight spotlight-skills" aria-label="Co-located SKILL.md published to three agent surfaces">
      <div className="spot-card spot-accent">
        <span className="spot-tag">Co-located in your repo PR</span>
        <b className="spot-head">skills/rocket/SKILL.md</b>
        <pre className="spot-code">
          <code>{`---
name: rocket
description: Start, watch, and stop local project services.
metadata:
  tool: rocket
  version: "1.2.0"
  tool-version-range: ">=1.2.0 <1.3.0"
  platforms: macos linux
  summary: Starts and watches local project services.
---`}</code>
        </pre>
        <span className="spot-foot">Validated by checkSkill &amp; hashed into sha256 provenance</span>
      </div>

      <div className="spot-fan">
        <div className="spot-surface">
          <b>Claude Code Marketplace</b>
          <code>plugins/rocket/.claude-plugin/plugin.json</code>
          <span>Installable straight from octolab/skills</span>
        </div>
        <div className="spot-surface">
          <b>Codex &amp; Antigravity</b>
          <code>SKILL.md + machine-checked stop_if</code>
          <span>Version-locked to matching CLI flags</span>
        </div>
        <div className="spot-surface">
          <b>skills CLI</b>
          <code>skills add https://skills.octolab.org --skill rocket</code>
          <span>Frozen per release tag with ownership.yml guard</span>
        </div>
      </div>
    </figure>
  )
}

function ChangelogSpotlight() {
  return (
    <figure className="spotlight spotlight-changelog" aria-label="Pre-tag gate and live multi-showcase release broadcast card">
      <div className="spot-card">
        <span className="spot-tag">Two-phase workflow gate</span>
        <b className="spot-head">Checked pre-tag. Announced with links.</b>
        <ul className="spot-checks">
          <li>
            <i />
            <code>cd.yml · check</code>
            <span>verifies &lt;=48-char slogan &amp; 2400×1260 / 1200×630 PNG IHDR</span>
          </li>
          <li>
            <i />
            <code>GitHub REST API</code>
            <span>reads tagged note &amp; card with zero git clone</span>
          </li>
          <li>
            <i />
            <code>cd.hub.yml · matrix</code>
            <span>joins sibling channel outputs &amp; posts to org + personal feeds</span>
          </li>
        </ul>
      </div>

      <div className="spot-card spot-broadcast">
        <div className="spot-row-top">
          <span className="spot-tag">Sample feed entry · acme/rocket</span>
          <span className="spot-badge-ok">Atom XML + Web</span>
        </div>
        <div className="broadcast-preview">
          <div className="broadcast-meta">
            <span>🚀 acme/rocket</span>
            <code>v1.2.0 · 2026-11-15</code>
          </div>
          <b className="broadcast-title">v1.2.0 — Launch from anywhere.</b>
          <p>Rocket installs from every showcase of the family, and its service starts with brew services.</p>
          <div className="broadcast-neighbors">
            <span style={{ '--n': '#38ef9c' }}>
              <i />
              install.sh
            </span>
            <span style={{ '--n': '#ffb638' }}>
              <i />
              Formula/rocket.rb
            </span>
            <span style={{ '--n': '#4db8ff' }}>
              <i />
              go.octolab.org
            </span>
            <span style={{ '--n': '#d47aff' }}>
              <i />
              SKILL.md
            </span>
          </div>
        </div>
      </div>
    </figure>
  )
}
