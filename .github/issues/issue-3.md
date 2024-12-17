---
code: null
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
state: OPEN
stateReason: null
duplicateOf: null
createdAt: 2026-12-01T12:45:37Z
updatedAt: 2026-12-07T11:25:06Z
lastEditedAt: 2026-12-07T11:25:06Z
closedAt: null
---

# publish: admit by PUB_VANITY, write the module's card, name the catalog in the call

## Motivation

Who may publish into octolab/vanity is decided today only by who holds the Releaser App key and by the ownership checks of the entry, and what go.octolab.org says about a module (emoji, tagline, site, release notes) is a card the maintainer writes by hand in the catalog's `docs/catalog.json`. A new module needs a commit in the catalog besides its release, and a new description is edited twice.

octomation/changelog-action v0.1.0 proved a model on the changelog hub in octopot/kamil.samigullin.info: one organization variable of the hub's owner as the gate (`PUB_CHANGELOG`, a JSON object of project name to repository id, fail-closed), a record built from what the project already provides (the repository's description `<emoji> <what it is>`, its homepage, `docs/public/thumb.png`), a schema the action owns and the hub pins with an npm dependency on a tag and checks with `cue vet`, and the hub named in the call. vanity takes the same model, adapted: one card per module, replaced by each release, not a record per release; `changelog/<date>-<project>-<tag>/` is the changelog hub's history and has no place here. It replaces the hub-kit design (a variable `PUB_<NAME>` per publisher, `.github/card.json`, `catalog/<name>/`), which never shipped.

## PoC

```text
$ # a release of a module the catalog does not admit, before anything is written
::error::octolab/vanity does not admit indexit from octopot/indexit. The owner admits it: id="$(gh api repos/octopot/indexit -q .id)" && v="$(gh variable get PUB_VANITY --org octolab)" && … && gh variable set PUB_VANITY --org octolab --visibility selected --repos vanity --body "$v" && gh variable get PUB_VANITY --org octolab | jq -e … Then run the job again.

$ # an admitted release: one commit in octolab/vanity
chore(indexit): publish v0.4.2
  modules/go.octolab.org/toolset/indexit.json
  cards/indexit/index.json
  cards/indexit/thumb.png

Source: octopot/indexit@9f41c0e8d2f4… (v0.4.2)
Module: go.octolab.org/toolset/indexit
Scope: all (3 packages)
Card: cards/indexit/index.json with cards/indexit/thumb.png
Publisher: octomation/vanity-action@v0.2.0
```

## Acceptance criteria

- [ ] `catalog-repository` has no default and is required for `publish`; a run without it is a usage error (exit 2).
- [ ] Before any write and any decision, dry runs and retries included, `publish` reads the catalog's organization variable `PUB_VANITY` (a JSON object of the entry's `name` to repository id) with the catalog token and goes on only when it maps the name to the id of the caller's repository. An unknown name refuses with the command that admits it (read, add, write, read back); a name of another id, a missing or malformed variable, 401/403, 404 and other read errors refuse with their fix. Messages are fixed strings and never carry the registry.
- [ ] The repository id the API reports must equal `GITHUB_REPOSITORY_ID`.
- [ ] Every existing ownership check of the entry stays; `modules/<module path>.json` stays entry schema 1, byte for byte as v0.1.0 writes it, and `checkCatalog` reads `modules/` only.
- [ ] The commit that writes the entry writes `cards/<name>/index.json` in canonical bytes (two-space JSON, fixed key order, every character from U+007F escaped), built from the repository's description, its https homepage, the `kind` and `notes-url` inputs, the tag and its commit, and the publisher; and `cards/<name>/thumb.png` from the `thumb` input (`docs/public/thumb.png`) when it is a PNG of 2400×1260 or 1200×630 of at most 2 MiB. No picture is a notice, a picture that fails or an emoji the schema doesn't take a warning; a picture the release no longer has is removed; unchanged bytes are not sent again.
- [ ] A retry, a tag repair and a backport write no card.
- [ ] `schema/vanity.cue` defines `#Card`; the action checks every card with `cue vet -c -d '#Card'` (cue v0.18.0, the runner's or a download checked by sha256) before it writes anything, and a failure writes nothing. `package.json` ships `bin/`, `schema/` and `scripts/`, so a catalog pins the schema with `github:octomation/vanity-action#vX.Y.Z`.
- [ ] The publisher of the commit and the card is `octomation/vanity-action@v<version>` from `package.json`, whatever ref pins the action; `cd` refuses a tag that differs from it.
- [ ] New inputs `kind`, `thumb`, `notes-url`, a new output `card-path`, and a `Card:` line in the commit body and the step summary.
- [ ] README ("The card", "The gate", "What a catalog repository provides"), AGENTS.md ("The card and the gate", "A catalog refused the publication") and the site (a page "The card and the gate", upgrade notes) describe it; `npm test`, actionlint and the docs build pass.

## Out of scope

- Seeding `PUB_VANITY` for the modules of the catalog, and the App's Variables: read: the owner of octolab does them before the release.
- octolab/vanity's side: pinning the schema, vetting `cards/`, opening `cards/<name>/(index.json|thumb.png)` to publishers in `cd.urls`, and building the page from the cards next to the curated `docs/catalog.json`.
- The modules' workflows: Dependabot proposes the pin; `catalog-repository` and a token without `permission-*` are edited by hand with it.
