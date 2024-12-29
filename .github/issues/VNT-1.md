---
code: VNT-1
id: I_kwDOVr8nCc8AAAABkJTd9Q
databaseId: 6720642549
number: 3
url: https://github.com/octomation/vanity-action/issues/3
title: "publish: admit by PUB_VANITY, write the module's card, name the catalog in the call"
issueType: Feature
labels:
  - "type: feature"
  - "scope: code"
  - "scope: docs"
  - "impact: high"
  - "effort: medium"
assignees:
  - kamilsk
milestone: null
parent: null
issueFields: {}
state: CLOSED
stateReason: COMPLETED
duplicateOf: null
createdAt: 2026-12-01T12:45:37Z
updatedAt: 2026-12-07T12:25:00Z
lastEditedAt: 2026-12-07T12:24:56Z
closedAt: 2026-12-07T12:25:00Z
---

# publish: admit by PUB_VANITY, write the module's card, name the catalog in the call

## Motivation

Who may publish into octolab/vanity was decided only by who holds the Releaser App key and by the ownership checks of the entry, and what go.octolab.org says about a module (emoji, tagline, site, release notes) was a card the maintainer wrote by hand in the catalog's `docs/catalog.json`. A new module needed a commit in the catalog besides its release, and a new description was edited twice.

octomation/changelog-action v0.1.0 proved a model on the changelog hub: one organization variable of the hub's owner as the gate (a JSON object of project name to repository id, fail-closed), a record built from what the project already provides, a schema the action owns and the hub checks with `cue vet`, and the hub named in the call. vanity takes the same model, adapted: one card per module, replaced by each release, and a file per version, `history/<name>/<tag>.json`.

## PoC

```text
$ # a release of a module the catalog does not admit, before anything is written
::error::octolab/vanity does not admit indexit from octopot/indexit. The owner admits it: id="$(gh api repos/octopot/indexit -q .id)" && v="$(gh variable get PUB_VANITY --org octolab)" && … && gh variable set PUB_VANITY --org octolab --visibility selected --repos vanity --body "$v" && gh variable get PUB_VANITY --org octolab | jq -e … Then run the job again.

$ # an admitted release: one commit in octolab/vanity
chore(indexit): publish v0.4.2
  modules/go.octolab.org/toolset/indexit.json
  cards/indexit/index.json
  history/indexit/v0.4.2.json

Source: octopot/indexit@9f41c0e8d2f4… (v0.4.2)
Module: go.octolab.org/toolset/indexit
Scope: all (3 packages)
Card: cards/indexit/index.json
Publisher: octomation/vanity-action@v0.2.0
```

## Acceptance criteria

- [x] `catalog-repository` has no default and is required for `publish`; a run without it is a usage error (exit 2).
- [x] Before any write and any decision, dry runs and retries included, `publish` reads the catalog's organization variable `PUB_VANITY` (a JSON object of the entry's `name` to repository id) with the catalog token and goes on only when it maps the name to the id of the caller's repository. An unknown name refuses with the command that admits it (read, add, write, read back); a name of another id, a missing or malformed variable, 401/403, 404 and other read errors refuse with their fix. Messages are fixed strings and never carry the registry.
- [x] The repository id the API reports must equal `GITHUB_REPOSITORY_ID`.
- [x] Every existing ownership check of the entry stays, and `modules/<module path>.json` stays entry schema 1.
- [x] The commit that writes the entry of a public module writes `cards/<name>/index.json` (profile `published`) and `history/<name>/<tag>.json` in canonical bytes (two-space JSON, fixed key order, every character from U+007F escaped). The card is built from what GitHub and the repository say: the description `<emoji> <what it is>`, the https website, the topics `kind-…`, `theme-…`, `family-…`, `status-…` and the Template flag, the `# Title` of `README.md` and the paragraph under it, the release and its slogan, the tag and its commit, the packages named `main`, and the neighbours of the `links` input. `cards/<name>/thumb.png` comes from `docs/public/thumb.png` at the tag when it is a PNG of 2400×1260 or 1200×630 of at most 2 MiB. A value that breaks its rule is `null` with one warning line; a picture the release no longer has is removed.
- [x] A tag repair and an older tag write no card; an older tag writes its file of version; a run by hand on the same tag rewrites the card.
- [x] `schema/vanity.cue` defines `#Card`, `#History`, `#Revoked` and the entry; the action checks the card and the file of version with `cue vet` (cue v0.18.0, the runner's or a download checked by sha256) before it writes anything, and a failure writes nothing. `package.json` ships `bin/`, `schema/` and `scripts/`, and `vanity-action vet` checks what CUE cannot see, so a catalog pins both by the action's commit.
- [x] The publisher of the commit and the card is `octomation/vanity-action@v<version>` from `package.json`, whatever ref pins the action; `cd` refuses a tag that differs from it.
- [x] A new output `card-path` (and `history-path`), and a `Card:` line in the commit body and the step summary. The inputs `kind`, `thumb` and `notes-url` of the first design are not needed: the kind comes from the topics, the picture from `docs/public/thumb.png`, and the release note from the changelog hub's link in `links`.
- [x] README ("The card", "The gate", "What a catalog repository provides", "From v0.1.0"), AGENTS.md ("The card and the gate", "A catalog refused the publication") and the site (the card, the gate, the notes of v0.2.0) describe it; `npm test`, actionlint and the docs build pass.

## Out of scope

- Seeding `PUB_VANITY` for the modules of the catalog, and the App's Variables: read: the owner of octolab does them before the first publication.
- octolab/vanity's side: pinning the action, vetting `cards/` and `history/`, opening them to publishers in its delivery, and building the site from the cards.
- The modules' workflows: the skill of the action writes them; Dependabot proposes the pin.

<!-- 2026-12-07T12:24Z https://github.com/octomation/vanity-action/issues/3#issuecomment-7481940061
Released in v0.2.0: https://github.com/octomation/vanity-action/releases/tag/v0.2.0. `publish` admits a module by `PUB_VANITY` and writes its card and its file of version in the commit of the entry; the criteria above are updated to what shipped (the kind, the picture and the release note come from the topics, `docs/public/thumb.png` and `links` instead of three new inputs).
-->
