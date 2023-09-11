# Agent guide

This repository is the publisher of the
[octolab/vanity](https://github.com/octolab/vanity) catalog behind
`go.octolab.org`: the action that a module's release workflow calls to write
its entry, and the `entry` command that prints an entry for maintainers. The
catalog holds only data and renders the pages. Read this before changing
anything.

## Layout

```text
action.yml               node24 action: command publish or entry
scripts/action.mjs       the action's entry point: inputs, outputs, step summary
bin/vanity-action.mjs    the entry command for maintainers (npx)
scripts/cli.mjs          the entry command: flags and repository metadata
scripts/entry.mjs        the entry: canonical bytes, rules, catalog invariants, versions
scripts/go.mjs           git and go: the commit's tree, the module path, the packages
scripts/packages.go      the package lister, run with the runner's go
scripts/github.mjs       REST and GraphQL on fetch
scripts/publish.mjs      the publication through the GitHub API
tests/                   unit and end-to-end tests on a fake GitHub
tests/fixtures/module/   a module with every kind of directory the lister meets
docs/                    the site at vanity-action.octolab.org: Nextra, see docs/README.md
docs/content/changelog/  the release notes, also the bodies of the GitHub releases
.github/scripts/pages.mjs  the Pages guardrails of cd.docs and doctor
.github/settings.json    the Pages domain, with HTTPS enforced
```

No npm dependencies and no build: the runner runs the sources on its own
Node.js 24, so there is no `dist/` to keep in step. The site in `docs/` has
dependencies of its own, in `docs/package.json`; the action never loads them. Node 22 or later and Go
1.21 or later locally. `scripts/packages.go` imports the standard library
only and runs in GOPATH mode, so it needs no `go.mod`.

The entry format and the catalog invariants are defined twice, here in
`scripts/entry.mjs` and in the catalog's `bin/catalog.py`; a change of one is
a change of both, and must keep reading the entries already published.

## Checks

```sh
npm test
actionlint
(cd docs && npm ci && TARGET=static SITE_URL=https://vanity-action.octolab.org/ npm run build)
```

The tests need `go` and `git` on `PATH`; they run git with no user
configuration and the action against a fake GitHub, in process and over
HTTP. `ci` runs actionlint, the tests and the action itself (`command:
entry` on the fixture) on every push and pull request, and monthly. `cd`
publishes the release of a version tag; see Releasing. `cd.docs` builds the
site on every change to `docs/`, and on `main` deploys it to GitHub Pages at
`vanity-action.octolab.org`: before the build it checks that Pages serves the
domain of `.github/settings.json` with Enforce HTTPS on, after the deploy that
the site serves its pages and assets and that `http://` and the default
`octomation.github.io/vanity-action/` redirect to it. `doctor` repeats both
checks daily, since a change in Settings → Pages triggers nothing.

Maintenance runs on schedule: `cleanup.stale` marks and closes inactive
issues and pull requests daily (`status: pending` exempts one), and
`cleanup.runs` deletes completed workflow runs monthly. Every workflow
reports to Slack through `.github/actions/notify` with the organization
secret `SLACK_WEBHOOK`, except `ci` and `cd.docs` on pull requests; an empty
secret skips the message. Dependabot proposes updates of the actions daily,
and of the site's npm packages in `docs/`.

Workflow rules: `permissions: contents: read` at the top, wider only on the
job that needs it; actions pinned to exact patch versions, Node.js and Go
too; `persist-credentials: false` on every checkout; no `${{ }}` inside
`run:`, values reach the shell through `env:`.

## Versions

A release is a signed tag `vX.Y.Z`, never moved or deleted. Consumers pin the
tag and Dependabot proposes the next one, so tag every change that consumers
should get, and only those. No floating major tag: nothing pins it.

The version describes the contract for the workflows that call the action:
its inputs, outputs, the entry it writes and what it accepts. The series
starts at `v0.1.0`: the contract is not stable until it has been proven in
practice, and 1.0.0 is a separate decision.

| Change | Before 1.0 | After 1.0 | Examples |
|:-------|:-----------|:----------|:---------|
| a fix inside; callers change nothing | patch | patch | retry logic, an error message, a dependency bump of a step |
| something new; existing calls work as before | patch | minor | a new optional input or output |
| callers must change their workflow, or a release that passed before is now refused | minor | major | an input renamed, removed or made required, a new token permission, a stricter tag rule, another package list for the same tree |

Before 1.0 this is the OctoLab rule: every `0.Y.*` release is compatible, a
breaking change is the next minor.

## Releasing

Immutable releases are on for the repository: while a published release
exists its tag can't be moved or deleted, and it gets a release attestation
from GitHub. Deleting the release unlocks the tag, but its name can never be
used again; our own rule is stricter: releases and tags stay.

1. `ci` is green on `main`.
2. Write `docs/content/changelog/vX.Y.Z.md`: a heading `# vX.Y.Z — Slogan.`
   and what changes for the workflows that call the action, with no front
   matter: `cd` reads its first line. It becomes the release body, and
   Dependabot quotes it in its pull requests. Bring the site along: the note's
   label in `docs/content/changelog/_meta.js`, a card on top of
   `docs/content/changelog/index.mdx` (the previous one becomes `STABLE`), the
   label of `docs/public/og.png` (see `docs/README.md`), and every pin of the
   previous version; only old notes and changelog cards may keep it:

   ```sh
   grep -rn 'vX\.Y\.W' README.md docs/README.md docs/content docs/components docs/scripts
   ```

   Pages that describe a changed input, output, decision or message change
   with it. Commit it, run the Checks above on this commit, the docs build
   included, and keep the commit local until step 4: on `main`,
   `cd.docs` deploys the site, which would advertise a tag that doesn't exist.
3. Write the tag annotation to a file outside the repository, following the
   previous tag (`git tag -l --format='%(contents)' vX.Y.W`): the heading,
   one or two sentences, lowercase imperative bullets, and
   `Release notes: docs/content/changelog/vX.Y.Z.md`.
4. Tag, and push the note's commit together with the tag; `cd` checks the
   tag (signed and verified by GitHub, on `main`, with its note), runs the
   tests and publishes the release, with the note's heading as the title and
   the rest as the body:

   ```sh
   git tag -s vX.Y.Z -F "$annotation"
   git tag -v vX.Y.Z
   git push --atomic origin main vX.Y.Z
   ```

   For a tag pushed before `cd` existed, or after it failed:
   `gh workflow run cd.yml -f tag=vX.Y.Z`.
5. `cd` is green: its last step checks that the release is immutable and
   `gh release verify vX.Y.Z` passes.
6. Update the pin in the modules' workflows, or let Dependabot do it.
7. Add a row for "Latest contributions" in the
   [kamilsk/kamilsk](https://github.com/kamilsk/kamilsk) profile README, in
   the checkout `~/Development/public/kamilsk/kamilsk`, as octopot/indexit's
   AGENTS.md shows: newest first, one row per release day, the reference
   label `ova` + version digits (`ova010` for v0.1.0), and a short phrase on what
   the projects get. Another project released the same day keeps its row
   under the date's first one, with `↳` in place of the date. Stage it and
   hand over its `git contrib` with a message that tells the release:

   ```text
   chore: add vanity-action vX.Y.Z to contribution log

   Announce vX.Y.Z, "Slogan.": what the user gets from the release, in one
   or two sentences of the note's scope, wrapped at 72 columns.

   Other changes of the table, if any, such as a row grouped under its date.

   Release notes: https://github.com/octomation/vanity-action/releases/tag/vX.Y.Z
   ```

Until `cd` publishes the release, the tag is not locked: if `cd` fails, fix
the cause and dispatch it again, or delete the tag before anyone pins it.
