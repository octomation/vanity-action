// Landing copy for octomation/vanity-action ("Linear × Stripe — Dichroic Laser Optics").

export const copy = {
  hero: {
    title: 'Own your Go domain. Run zero servers.',
    lead: 'Scans tracked Go packages across every OS and build tag on release and publishes static custom import metadata to go.octolab.org.',
  },

  pillars: [
    {
      title: 'Static Pages hosting',
      text: 'Serves ?go-get=1 meta tags on GitHub Pages with zero redirect servers.',
    },
    {
      title: 'All build tags',
      text: 'Discovers darwin, linux, windows, and cgo packages from the clean commit tree.',
    },
    {
      title: 'Immutable versions',
      text: 'Freezes published module tags so Go proxy checksums never drift.',
    },
  ],

  sequence: {
    title: 'Every package listed. Every tag frozen.',
    lead: 'Exports the tagged git tree cleanly and validates both #VanityEntry and #VanityRecord before committing.',
    modes: [
      {
        name: 'Release publish',
        simulated: true,
        command: 'git push origin v1.2.0',
        steps: [
          { gate: 'PUB_VANITY', note: 'checks showcase hugs.json type=vanity and repository ID admission' },
          { gate: 'tracked tree', note: 'scans clean commit tree at v1.2.0 across GOOS, GOARCH, and cgo' },
          { gate: 'CUE contracts', note: 'validates #VanityEntry + #VanityRecord against Hugs contract v1' },
          { gate: 'signed commit', note: 'commits with CAS retry protection and tags rocket--v1.2.0' },
        ],
      },
      {
        name: 'PR preflight',
        template: true,
        templateLabel: 'Template · pass your upcoming release tag',
        command: 'npx --yes github:octomation/vanity-action#vX.Y.Z check --path . --catalog-repository octolab/vanity --tag <release-tag>',
        steps: [
          { gate: 'go.mod path', note: 'verifies custom host prefix and Go major-version /v2+ suffix rule' },
          { gate: 'ownership', note: 'checks module ownership and repository card metadata' },
          { gate: 'read-only', note: 'reports any contract issue on pull requests before tagging' },
        ],
      },
      {
        name: 'Local entry',
        command: 'npx --yes github:octomation/vanity-action#vX.Y.Z entry --path .',
        steps: [
          { gate: 'package filter', note: 'excludes testdata, vendor, hidden dirs, and nested go.mod subtrees' },
          { gate: 'privacy scope', note: 'applies packages: auto | all | root deterministically' },
          { gate: 'stdout JSON', note: 'prints canonical 11-key #VanityEntry with zero network writes' },
        ],
      },
    ],
  },

  lab: {
    eyebrow: 'Package scanner & freeze matrix',
    title: 'Live go get resolver & showcase states.',
    lead: 'Toggle packages: auto | all | root and repository visibility to inspect resolved import routes, or step through six freeze states.',
  },

  bridge: {
    contract: '#VanityRecord',
    eyebrow: 'Showcase contract',
    title: 'Canonical module facts. Static Go resolution.',
    lead: 'Writes modules/<module>.json (#VanityEntry) and catalog/<name>/index.json (#VanityRecord) into octolab/vanity.',
    recordPath: 'catalog/rocket/index.json',
    recordJson: `{
  "schema": 1,
  "type": "vanity",
  "profile": "published",
  "repository_id": 700000001,
  "repository": "acme/rocket",
  "tag": "v1.2.0",
  "sha": "5b7a9aba9e46ca6d6382553aff33fee77268ddfd",
  "published_at": "2026-11-15T10:30:00Z",
  "slogan": "Launch from anywhere",
  "links": {
    "release": "https://github.com/acme/rocket/releases/tag/v1.2.0"
  },
  "written_by": "octomation/vanity-action@vX.Y.Z",
  "project": {
    "name": "rocket",
    "title": "Rocket",
    "about": "Launches local services from the command line.",
    "description": "Rocket starts, watches and stops the services of a project on a laptop, with one command for each.",
    "emoji": "🚀",
    "url": "https://rocket.acme.example/",
    "kind": "cli",
    "theme": "dev-workflow",
    "family": "acme",
    "status": "active",
    "archived": false,
    "fork": false,
    "upstream": null,
    "license": "MIT"
  },
  "neighbors": [
    {
      "type": "install",
      "showcase": "octolab/install",
      "name": "rocket",
      "tag": "v1.2.0",
      "since": "v1.0.0",
      "platforms": ["darwin/amd64", "darwin/arm64", "linux/amd64", "linux/arm64"]
    },
    {
      "type": "brew",
      "showcase": "octolab/homebrew-tap",
      "name": "rocket",
      "tag": "v1.2.0",
      "package": "formula",
      "service": true
    }
  ],
  "thumb": "thumb.png",
  "module": "go.octolab.org/rocket",
  "main_packages": ["go.octolab.org/rocket/cmd/rocket"],
  "packages": [
    "go.octolab.org/rocket",
    "go.octolab.org/rocket/cmd/rocket",
    "go.octolab.org/rocket/launch"
  ]
}`,
    hugsUrl: 'https://hugs.octolab.net/',
    note: 'Published module versions and commit SHAs are frozen permanently so go.sum and proxy.golang.org never observe drift.',
    channels: [
      {
        type: 'go',
        accent: '#4db8ff',
        demo: true,
        name: 'Paired showcase',
        what: 'Serves ?go-get=1 meta tags & module catalog',
        host: 'go.octolab.org',
        href: 'https://go.octolab.org/',
        command: 'go get go.octolab.org/rocket/cmd/rocket@v1.2.0',
      },
      {
        type: 'skills',
        accent: '#d47aff',
        name: 'Bundled agent skill',
        what: 'Wires Go modules into cd.hub.yml and CI',
        host: 'skills.octolab.org',
        href: 'https://skills.octolab.org/',
      },
      {
        type: 'changelog',
        accent: '#ff6b4a',
        name: 'Release feed',
        what: 'Announces releases with verified neighbor links',
        host: 'changelog.octolab.org',
        href: 'https://changelog.octolab.org/',
      },
    ],
  },

  agents: {
    eyebrow: 'Agent-native setup',
    title: 'Connect a Go module in one prompt.',
    lead: 'skills/vanity-action/SKILL.md wires cd.hub.yml and CI checks while keeping starter templates green before module rename.',
    prompt: 'Connect this Go module to octolab/vanity using octomation/vanity-action with packages: auto. Read AGENTS.md and https://vanity-action.octolab.org/docs/agents/index.md (including stop_if rules) first, pin by commit SHA, and verify locally with vanity-action entry.',
  },

  lineup: {
    eyebrow: 'Hugs Actions family',
    title: 'Five independent channels.',
    lead: 'Connect one channel or all five — each owns its showcase while sharing CUE v1 schemas, SHA pins, and idempotent reruns.',
  },
}
