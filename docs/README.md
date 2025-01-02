# vanity-action site

The public site of `octomation/vanity-action` at `https://vanity-action.octolab.org/`, covering Go vanity module import-path registration and static package discovery (`octolab/vanity` at `https://go.octolab.org/`). Built on Next.js 16 and Nextra 4 with the shared **Hugs Actions** family kit (`docs/kit/`).

The site separates **promotion** from **onboarding**:

- `/` — the promotion gallery page with a live WebGL dichroic laser bench, workflow wiring template, interactive state workbench, showcase contract (`#VanityRecord` + `PUB_VANITY`), agent setup prompt and unnumbered peer channels.
- `/docs/` — task-oriented onboarding guides, contract reference, troubleshooting and `/docs/agents/` stop rules.
- `/changelog/` and `/changelog/vX.Y.Z/` — release history, Atom feed (`/changelog/feed.xml`) and historical version notices.
- `/llms.txt`, `**/index.md`, `**/index.json` and `/schema/page.v1.json` — the build-verified AI-native surface paired 1:1 with every HTML page.

## Run locally

Use Node.js 24 (the CI version). From `docs/`:

```sh
npm ci
npm run dev
```

To link all five Hugs Actions sites locally during cross-family review, pass `FAMILY_ORIGINS`:

```sh
FAMILY_ORIGINS="install-action=http://install-action.localhost:12341/,brew-action=http://brew-action.localhost:12342/,vanity-action=http://vanity-action.localhost:12343/,skills-action=http://skills-action.localhost:12344/,changelog-action=http://changelog-action.localhost:12345/" npm run build
```

## Build for GitHub Pages

From `docs/`:

```sh
npm ci
TARGET=static SITE_URL=https://vanity-action.octolab.org/ npm run build
```

Static output is written to `docs/dist/`, followed by `kit/agents/check.mjs`, which verifies HTML, Markdown twins (`index.md`), structured JSON records (`index.json` against `public/schema/page.v1.json`), `stop_if` tables, shell commands, `llms.txt` and all local links.

## Layout

| Path | Purpose |
| --- | --- |
| `site.config.mjs` | Domain identity, wavelength accent, paired showcase and wiring snippet |
| `site.mjs` | Build-time `SITE_URL` resolution |
| `landing/copy.mjs` | Domain-specific copy for the promotion gallery |
| `landing/lab.jsx` | Interactive domain state workbench |
| `content/docs/` | Onboarding documentation (`index.md`, guides, reference, `agents.mdx`, `_meta.js`) |
| `content/changelog/v*.md` | Release notes (`# vX.Y.Z — Slogan.`, slogan at most 48 characters) |
| `kit/` | Shared Hugs Actions family shell, WebGL dichroic sculpture stage, bespoke domain figures, docs layout, JSON-LD and AI-native twin checks |
| `app/` | Static App Router routes for HTML, `index.md`, `index.json`, `llms.txt`, `feed.xml`, `robots.txt` and `sitemap.xml` |
| `public/icon.svg` | Square channel mark (64×64, under 64 KiB, no scripts or external references) |
| `public/thumb.png` | 2400×1260 OpenGraph card and release announcement picture |
| `public/art/*.webp` | Bespoke ray-traced dichroic crystal sculptures for the five Hugs Actions channels |
| `scripts/thumb.html`, `scripts/thumb.mjs` | Reproducible 2400×1260 renderer for `public/thumb.png` |

## Release notes

Add `content/changelog/vX.Y.Z.md` (`# vX.Y.Z — Slogan.`, slogan at most 48 characters), update any pinned action version references across `docs/`, and update `<div class="version">vX.Y.Z</div>` in `scripts/thumb.html` before re-rendering `public/thumb.png`. The `/changelog/` ledger, release navigation and Atom feed (`/changelog/feed.xml`) discover `content/changelog/v*.md` and git tag dates automatically (`fetch-depth: 0` in CI).

## Social preview image

`public/thumb.png` (2400×1260, at most 2 MiB) is rendered from `scripts/thumb.html` via headless Chrome:

```sh
PLAYWRIGHT_CORE=/path/to/playwright-core/index.mjs PLAYWRIGHT_CHANNEL=chrome npm run thumb
```

Update `<div class="version">vX.Y.Z</div>` in `scripts/thumb.html` and re-render `public/thumb.png` when cutting a new release.
