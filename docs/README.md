# vanity-action documentation

An English site for vanity-action v0.2.2: a landing page that plays one release from the signed tag to `go get`, the guides of a module’s release workflow, the reference and the changelog. Nextra 4 on Next.js, the stack and layout shared with octopot/indexit, octomation/maintainer, octomation/pulse and octopot/sushi.

The release notes in `content/changelog/` and the picture `public/thumb.png` are also read by the release workflow and by octomation/changelog-action, which announces each release: keep their paths.

## Run locally

Use Node 24 (the CI version). From `docs/`:

```sh
npm ci
npm run dev
```

Open the local URL printed by Next.js, normally <http://localhost:3000>.

## Build

For GitHub Pages, from `docs/`:

```sh
npm ci
TARGET=static SITE_URL=https://vanity-action.octolab.org/ npm run build
```

This is everything CI needs: no install in the repository root. Static output is written to `docs/dist/`. `SITE_URL` is required; add `BASE_PATH=/vanity-action` only when hosting under a path, as on the default `octomation.github.io/vanity-action/`. The [Pages workflow](../.github/workflows/cd.docs.yml) supplies both: from the Pages configuration on main, from `.github/settings.json` for pull requests.

For a production server: `npm run build`, then `npm start`.

## Edit the content

| Location | Purpose |
| --- | --- |
| `content/index.mdx` | The landing page: the hero, the release stage, one section per idea, the release band, the install band |
| `components/release.jsx` | The landing’s illustrations: the release stage, the job, the decision, the packages and the entry. Sample module and hashes; the decisions, messages and package rules are the action’s own |
| `components/reveal.jsx` | Fades a block in when it scrolls into view |
| `content/quick-start.md` | Get started: the module path, the secrets, a signing key, the job, the first tag |
| `content/publish.md` | Both workflows, the credentials check, a dry run, publishing a tag again, the name, private repositories, pinning |
| `content/rules.md` | What a module promises: the path, the signed tag, the major version, a frozen release |
| `content/decisions.md` | The steps of a publication, the decision table, the commit and the tag it writes |
| `content/packages.md` | How the packages are listed, and `packages: auto`, `all` and `root` |
| `content/entry.md` | The entry format, the catalog invariants and the catalog tags |
| `content/card.md` | The card of a module, its schema, and the gate `PUB_VANITY`, which admits repositories by id |
| `content/reference.md` | Inputs, outputs, the step summary and the exit codes |
| `content/entry-command.md` | The `entry` command for maintainers |
| `content/troubleshooting.md` | Every warning, notice and refusal, quoted, with its fix |
| `content/changelog/index.mdx` | Release overview |
| `content/changelog/v0.2.2.md` | The release notes, also the GitHub release body and the announcement (see [below](#release-notes)) |
| `content/**/_meta.js` | Navigation order and labels |
| `navigation.mjs` | Release groups in the sidebar; keeps published release URLs unchanged |
| `app/globals.css` | Shared styles, byte-identical to octopot/indexit |
| `app/brand.css` | vanity-action’s tokens over the shared styles: ivory paper, plum ink, royal violet, a little gold |
| `app/landing.css` | The landing page and its consoles, dark in either theme |
| `app/layout.jsx` | Site identity and Nextra theme |
| `app/[[...mdxPath]]/page.jsx` | Page titles and social metadata |
| `public/icon.svg` | The favicon: a gold crown on violet |
| `public/thumb.png` | The picture of the project, 2400×1260: the social preview of the home page and the picture of every announcement (see [below](#the-picture)) |
| `scripts/thumb.html`, `scripts/thumb.mjs` | The source of `thumb.png` and its renderer |

The public origin in metadata comes from `SITE_URL` (see `site.mjs`). Internal links use Next.js/Nextra and keep the configured base path. Get started lives at `/quick-start/`; the guides stay at the top level, such as `/publish/` and `/decisions/`. The changelog is a section of the same sidebar, with All releases first; `navigation.mjs` groups release pages into `v0.1.x` and later branches, newest first. Add each release note and its label to `content/changelog/_meta.js`; keep the notes at `content/changelog/{tag}.md`, so published links, `cd.yml` and the announcement stay valid.

The guides restate the action’s contract: when an input, an output, a decision or a message changes in `action.yml` or `scripts/`, change the page that quotes it, and the illustrations in `components/release.jsx` that show it.

## Release notes

A note starts with the heading `# vX.Y.Z — Slogan.`, with a slogan of at most 48 characters. Front matter is optional: a `description` of one line, at most 400 characters, becomes the description of the announcement and of the page; a `title`, if there is one, must equal the heading. `cd.yml` reads the note with `scripts/release-note.mjs`, the rules of changelog-action, before the release exists: the heading is the title of the GitHub release, and what follows it is the body.

## The picture

`public/thumb.png`, 2400×1260 RGB, is the social preview of the home page; other pages share a link without an image (`app/[[...mdxPath]]/page.jsx`). The same file is the picture of every announcement of changelog-action: it reads the file at the tag, so it stays a PNG of 2400×1260 of at most 2 MiB, and `cd.yml` checks it before the release. On ivory paper with a faint grid, it shows the `🤴 vanity-action` wordmark, the slogan "Tag the release. go.octolab.org follows." with the second sentence in violet, the monospaced line "One signed tag in. One signed commit out." and the version label at the bottom left. On the right are two panes of the landing’s release stage, held at the end of the run: the checks of the action with its decision, and the signed catalog commit with its diff and tag.

`scripts/thumb.html` uses the styles of `app/brand.css` and `app/landing.css`. It is laid out at 1733×908 and zoomed to 1200×630; render it at a device scale of 2 with headless Chrome, with a copy of `playwright-core` the script can import:

```sh
PLAYWRIGHT_CORE=/path/to/playwright-core/index.js PLAYWRIGHT_CHANNEL=chrome npm run thumb
```

The version label `v0.3.3` is set in `ui-monospace` (Menlo on macOS), weight 600, 26 px before the zoom, colour `#6c3fb4`; its box in the PNG is x 133, y 1135, 130×36 px. A release changes only the text of `.version` in `thumb.html` and renders again; the script prints the box of the label. Compare the result with the previous image: only the pixels inside that box may change.

## Change the domain

The site is served from the custom domain `vanity-action.octolab.org`, recorded as `pages.cname` in [`.github/settings.json`](../.github/settings.json), with HTTPS enforced; `octomation.github.io/vanity-action/` redirects to it, keeping the path. The build bakes the domain into asset paths and metadata, and changing it in Settings → Pages triggers no rebuild. To change it:

1. Change Settings → Pages → Custom domain, and keep Enforce HTTPS on once the certificate is issued.
2. Update `pages.cname` to match (remove it for the default domain), and the places that spell the domain out: the build command here, `site.mjs`, `AGENTS.md`, the root `README.md`, and `tests/pages.test.mjs`, which asserts `pages.cname`. Push to main: a change to `.github/settings.json` runs [`cd.docs.yml`](../.github/workflows/cd.docs.yml), which rebuilds and deploys the site; otherwise run `gh workflow run cd.docs.yml -f reason="domain change"`.

The daily [`doctor.yml`](../.github/workflows/doctor.yml) compares the Pages configuration with `.github/settings.json`, HTTPS enforcement included, and checks the live site.
