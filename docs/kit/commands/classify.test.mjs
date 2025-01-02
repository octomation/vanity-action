import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { test } from 'node:test'
import { classifyShell, validateRunnableCommand } from './classify.mjs'

test('classifies runnable POSIX and CLI commands as command (including gh auth token and jq string literals)', () => {
  const valid = [
    ['sh', 'npx --yes github:octomation/install-action#v0.4.3 preview --path .'],
    ['bash', 'GITHUB_TOKEN="$(gh auth token)" npx --yes github:octomation/brew-action#v0.3.3 check --name tool'],
    ['bash', 'gh release verify v0.4.6 -R octomation/skills-action'],
    ['bash', 'gh workflow run cd.hub.yml   # the latest stable release'],
    ['sh', 'shopt -s nullglob\nfor dir in plugins/*/; do\n  [ -f "${dir}provenance.json" ] || continue\n  npx --yes github:octomation/skills-action#v0.4.6 inspect "$(basename "${dir}")"\ndone'],
    // Single-quoted jq filter strings containing <repository id>, "owner/repo" or "…" are literal jq programs, not shell templates:
    [
      'sh',
      `printf '%s' "{}" | jq -ce 'if type == "object" then . else error("expected {\\"<repository id>\\": \\"owner/repo\\"}") end'`,
    ],
    [
      'sh',
      `v="$(printf '%s' "$v" | jq -ce --arg id "$id" --arg r octomation/maintainer 'if type == "object" then . else error("PUB_INSTALL is not in the form {\\"<repository id>\\": \\"owner/repo\\"}") end')"`,
    ],
    ['sh', `printf '%s' "{}" | jq -ce 'if type == "object" then . else error("…") end'`],
  ]

  for (const [lang, cmd] of valid) {
    assert.equal(classifyShell(cmd, lang), 'command', `expected command for:\n${cmd}`)
    assert.equal(validateRunnableCommand(cmd), null, `expected validateRunnableCommand=null for:\n${cmd}`)
    execFileSync('/bin/sh', ['-n'], { input: cmd })
  }
})

test('honors explicit author template fence metadata even on syntactically complete commands', () => {
  assert.equal(classifyShell('gh release verify v0.4.6 -R octomation/skills-action', 'sh-template'), 'template')
  assert.equal(classifyShell('gh release verify v0.4.6 -R octomation/skills-action', 'bash-template'), 'template')
  assert.equal(classifyShell('gh release verify v0.4.6 -R octomation/skills-action', 'sh', 'template'), 'template')
  assert.equal(classifyShell('gh release verify v0.4.6 -R octomation/skills-action', 'sh', 'filename="template"'), 'template')
  assert.equal(classifyShell('gh release verify v0.4.6 -R octomation/skills-action', 'bash template'), 'template')
})

test('classifies placeholders, single/double-quoted repo paths, acme migrations, example mirrors and ellipsis tokens as template', () => {
  const templates = [
    ['bash', 'curl -sSf https://install.octolab.org/<name> | sh -s -- -b /usr/local/bin'],
    ['sh', 'node <the skill>/scripts/connect.mjs --repo . --catalog octolab/install'],
    ['sh', 'node bin/octolab-skills.mjs discovery <hub checkout> <listing.json>'],
    ['bash', 'node ~/.claude/skills/skills-action/scripts/revoke.mjs rocket --reason "<why>"'],
    ['bash', 'npx --yes github:octomation/brew-action#v0.3.3 check [--name NAME] [--formula FILE | --cask FILE]'],
    ['bash', 'npx --yes github:octomation/brew-action#v0.3.3 link --catalog OWNER/NAME (--formula FILE | --cask FILE)'],
    ['bash', 'GITHUB_TOKEN="$(gh auth token)" npx --yes github:octomation/vanity-action#v0.3.3 entry --path . --repository OWNER/NAME --packages all'],
    ['sh', 'npx --yes github:octomation/skills-action#v0.4.6 vet /path/to/skills-hub'],
    ['sh', 'npx --yes github:octomation/skills-action#v0.4.6 check --path . --tool <tool> --hub octolab/skills'],
    ['sh', 'npx --yes github:octomation/vanity-action#v0.3.3 check --path . --catalog-repository octolab/vanity --tag vX.Y.Z'],
    ['bash', 'gh repo edit owner/tool --description "🧰 What the tool does." --homepage https://tool.octolab.org/'],
    ['bash', 'id="$(gh api repos/owner/tool -q .id)" && gh api -X PATCH orgs/octolab/actions/variables/PUB_BREW -f value="$v"'],
    ['sh', 'sha="$(gh api repos/OWNER/REPO/git/ref/tags/v1.2.3 -q .object.sha)"\ngh api "repos/OWNER/REPO/git/tags/${sha}" -q .verification'],
    ['sh', "gh api 'repos/OWNER/REPO'"],
    ['sh', "GITHUB_TOKEN='…' npx install-action check"],
    ['sh', 'GITHUB_TOKEN="…" npx install-action check'],
    ['sh', 'curl -sSf https://install.octolab.org/maintainer | INSTALLER_GITHUB_URL=https://github.example.com sh'],
    ['sh', 'gh variable get PUB_INSTALL --org acme'],
    ['sh', 'gh variable get PUB_INSTALL --org=acme'],
    [
      'sh',
      '( set -e; v="$(gh variable get PUB_INSTALL --org acme)"; gh api -X PATCH orgs/acme/actions/variables/PUB_INSTALL -f value="$v" )',
    ],
  ]

  for (const [lang, cmd] of templates) {
    assert.equal(classifyShell(cmd, lang), 'template', `expected template for:\n${cmd}`)
  }
})

test('validateRunnableCommand independently rejects token ellipsis, single-quoted repo placeholders, mutations and dual dispatches', () => {
  const unsafe = [
    "GITHUB_TOKEN='…' npx install-action check",
    'GITHUB_TOKEN="…" npx install-action check',
    'GH_TOKEN=... npx install-action check',
    "gh api 'repos/OWNER/REPO'",
    "gh api 'repos/owner/tool/git/refs'",
    'gh repo edit octomation/maintainer --description "test"',
    'gh variable get PUB_INSTALL --org acme',
    'gh variable get PUB_INSTALL --org=acme',
    'gh api -X PATCH orgs/acme/actions/variables/PUB_BREW -f value="{}"',
    'gh api --method PATCH orgs/example/actions/variables/PUB_BREW -f value="{}"',
    'gh api --method=POST orgs/example/actions/variables -f name=PUB_BREW',
    'curl -sSf https://install.octolab.org/maintainer | INSTALLER_GITHUB_URL=https://github.example.com sh',
    'gh workflow run cd.hub.yml -f tag=v1.2.0\ngh workflow run cd.hub.yml',
    'git push origin v0.4.2',
    'git config --global tag.gpgSign true',
  ]
  for (const cmd of unsafe) {
    assert.notEqual(validateRunnableCommand(cmd), null, `expected validateRunnableCommand rejection for:\n${cmd}`)
  }
})

test('classifies console blocks and $-prefixed transcripts as session', () => {
  assert.equal(
    classifyShell('$ brew-action check --release --formula dist/homebrew/Formula/maintainer.rb --tag v0.6.2\nFormula/maintainer.rb: Formula maintainer v0.6.2', 'console'),
    'session',
  )
  assert.equal(
    classifyShell('$ brew-action link --catalog octolab/homebrew-tap --formula Formula/maintainer.rb\n{"type":"brew"}', 'sh'),
    'session',
  )
  assert.equal(classifyShell('uses: octomation/install-action@v0.4.3', 'yaml'), null)
})
