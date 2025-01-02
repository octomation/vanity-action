// The Hugs Actions family: five independent GitHub Actions that deliver signed
// releases to public showcases ("wire once, delivered forever"). Channels are
// unnumbered peers — each has its own domain sculpture, artifact & mechanism.

const origins = Object.fromEntries(
  (process.env.FAMILY_ORIGINS || '')
    .split(',')
    .map(pair => pair.trim().split('='))
    .filter(pair => pair.length === 2 && pair[0] && pair[1])
    .map(([slug, url]) => [slug, url.replace(/\/*$/, '/')]),
)

export const family = [
  {
    slug: 'install-action',
    kind: 'install',
    name: 'install-action',
    short: 'Install',
    role: 'POSIX shell installers',
    line: 'Verified curl | sh capsule synthesized from .goreleaser.yml.',
    conveyorIn: '.goreleaser.yml @ v1.2.0',
    originSub: '.goreleaser.yml',
    sculpture: 'Terminal Keycap · POSIX sh · SHA-256',
    artifact: 'catalog/rocket/install.sh',
    stageCard: {
      line: 'curl -sSf …/rocket | sh',
      chips: ['darwin', 'linux', 'sha256 ✓'],
    },
    fastStart: {
      admission: '#the-catalog-admits-the-repository',
      connect: '#3-add-the-job',
      preflight: '#check-before-the-tag',
      release: '#4-release',
    },
    hue: 155,
    accent: '#38ef9c',
    url: 'https://install-action.octolab.org/',
    repo: 'octomation/install-action',
    gate: 'PUB_INSTALL',
    contract: '#InstallRecord',
    showcase: {
      name: 'install.octolab.org',
      url: 'https://install.octolab.org/',
      repo: 'octolab/install',
    },
  },
  {
    slug: 'brew-action',
    kind: 'brew',
    name: 'brew-action',
    short: 'Brew',
    role: 'Homebrew Formulae & Casks',
    line: 'Decoupled, zero-Ruby Formula & Cask delivery to your tap.',
    conveyorIn: 'dist/homebrew/*.rb',
    originSub: 'skip_upload: true',
    sculpture: 'Tap Carafe · Node.js Parser · 0 Ruby',
    artifact: 'Formula/rocket.rb',
    stageCard: {
      line: 'brew install octolab/tap/rocket',
      chips: ['Formula', 'Cask', 'services ✓'],
    },
    fastStart: {
      admission: '#3-admit-the-project-in-github',
      connect: '#4-add-cdhubyml',
      preflight: '#6-check-in-ci-then-release',
      release: '#5-call-it-from-the-release-workflow',
    },
    hue: 75,
    accent: '#ffb638',
    url: 'https://brew-action.octolab.org/',
    repo: 'octomation/brew-action',
    gate: 'PUB_BREW',
    contract: '#BrewRecord',
    showcase: {
      name: 'brew.octolab.org',
      url: 'https://brew.octolab.org/',
      repo: 'octolab/homebrew-tap',
    },
  },
  {
    slug: 'vanity-action',
    kind: 'vanity',
    name: 'vanity-action',
    short: 'Vanity',
    role: 'Go vanity import paths',
    line: 'Zero-server ?go-get=1 custom Go imports on GitHub Pages.',
    conveyorIn: 'go.mod @ v1.2.0',
    originSub: 'tracked Go tree',
    sculpture: 'Newton Prism · ?go-get=1 · Frozen Tag',
    artifact: 'modules/go.octolab.org/rocket.json',
    stageCard: {
      line: 'go.octolab.org/rocket@v1.2.0',
      chips: ['?go-get=1', 'all GOOS', 'frozen ✓'],
    },
    fastStart: {
      admission: '#2-make-the-releaser-credentials-available-and-get-admitted',
      connect: '#4-connect-the-module',
      preflight: '/docs/entry-command/',
      release: '#5-push-a-signed-tag',
    },
    hue: 222,
    accent: '#4db8ff',
    url: 'https://vanity-action.octolab.org/',
    repo: 'octomation/vanity-action',
    gate: 'PUB_VANITY',
    contract: '#VanityRecord',
    showcase: {
      name: 'go.octolab.org',
      url: 'https://go.octolab.org/',
      repo: 'octolab/vanity',
    },
  },
  {
    slug: 'skills-action',
    kind: 'skills',
    name: 'skills-action',
    short: 'Skills',
    role: 'Agent skills marketplace',
    line: 'Co-located SKILL.md plugins for Claude Code & Codex.',
    conveyorIn: 'skills/rocket/SKILL.md',
    originSub: 'SKILL.md + digest',
    sculpture: 'Crystal Codex · Provenance · Plugin',
    artifact: 'plugins/rocket/.claude-plugin/plugin.json',
    stageCard: {
      line: 'skills add … --skill rocket',
      chips: ['Claude', 'Codex', '>=1.2 <1.3'],
    },
    fastStart: {
      admission: '#the-gate',
      connect: '#the-workflow',
      preflight: '/docs/check/',
      release: '/docs/connect/',
    },
    hue: 300,
    accent: '#d47aff',
    url: 'https://skills-action.octolab.org/',
    repo: 'octomation/skills-action',
    gate: 'PUB_SKILLS',
    contract: '#SkillsRecord',
    showcase: {
      name: 'skills.octolab.org',
      url: 'https://skills.octolab.org/',
      repo: 'octolab/skills',
    },
  },
  {
    slug: 'changelog-action',
    kind: 'changelog',
    name: 'changelog-action',
    short: 'Changelog',
    role: 'Release announcements',
    line: 'Pre-tag checked release notes broadcast with neighbor links.',
    conveyorIn: 'changelog/v1.2.0.md',
    originSub: 'v1.2.0.md + PNG',
    sculpture: 'Broadcast Horn · <=48c · #Neighbors',
    artifact: 'history/rocket/2026-11-15-v1.2.0.json',
    stageCard: {
      line: '🚀 v1.2.0 — Launch…',
      dots: [
        ['#38ef9c', 'install'],
        ['#ffb638', 'brew'],
        ['#4db8ff', 'go'],
        ['#d47aff', 'skills'],
      ],
    },
    fastStart: {
      admission: '#4-the-admission',
      connect: '#5-the-job',
      preflight: '/docs/project/',
      release: '#6-the-first-release',
    },
    hue: 25,
    accent: '#ff6b4a',
    url: 'https://changelog-action.octolab.org/',
    repo: 'octomation/changelog-action',
    gate: 'PUB_CHANGELOG',
    contract: '#ChangelogVersion',
    showcase: {
      name: 'changelog.octolab.org',
      url: 'https://changelog.octolab.org/',
      repo: 'octolab/changelog',
    },
  },
].map(item => ({ ...item, url: origins[item.slug] || item.url }))

export const member = slug => family.find(item => item.slug === slug || item.kind === slug)

export const ecosystems = {
  hugs: {
    name: 'Hugs Showcases',
    line: 'The public product passports and five storefronts where users and agents install what these Actions publish.',
    url: 'https://hugs.octolab.net/',
  },
  templates: [
    { name: 'go-module', role: 'Go library', url: 'https://go-module.octolab.org/' },
    { name: 'go-tool', role: 'Go CLI', url: 'https://go-tool.octolab.org/' },
    { name: 'go-service', role: 'Go service', url: 'https://go-service.octolab.org/' },
  ],
}

export function sibling(target, pathname = '/') {
  if (pathname.startsWith('/docs/agents')) return `${target.url}docs/agents/`
  if (pathname.startsWith('/docs')) return `${target.url}docs/`
  if (pathname.startsWith('/changelog')) return `${target.url}changelog/`
  return target.url
}
