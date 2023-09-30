---
code: null
id: I_kwDOVr8nCc8AAAABkJTd9Q
databaseId: 6720642549
number: 3
url: https://github.com/octomation/vanity-action/issues/3
title: "publish: gate by organization variables and write the catalog record"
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
updatedAt: 2026-12-01T12:45:38Z
lastEditedAt: null
closedAt: null
---

# publish: gate by organization variables and write the catalog record

## Motivation

Who may publish into octolab/vanity is decided today only by who holds the Releaser App key and by the ownership checks of the entry, and what go.octolab.org says about a module (title, tagline, summary, icon, site, changelog) is a card the maintainer writes by hand in the catalog's `docs/catalog.json`. A new module therefore needs a commit in the catalog besides its release, and a new description is edited twice.

The OctoLab hubs move to one contract, hub-kit: an Actions variable of the octolab organization per publisher, `PUB_<NAME>` = `<name>=<owner>/<repo>`, shared with the hubs that admit it, and a record `catalog/<name>/` that comes with the publication from the project's `.github/card.json`. For vanity the name is the entry's `name` (`reminders` for go.octolab.org/tact/reminders, `pkg` for the root module), which already names the catalog tags. The catalog side is the octolab/vanity issue "catalog: build the page from catalog/ records and show what publishers bring": the catalog reads `catalog/`, and `cd.urls.yml` opens `catalog/<name>/` to publishers. It lands first.

## PoC

```text
$ # a release of a repository the catalog does not admit, before anything is written
::error::octolab/vanity does not admit indexit=octopot/indexit. The owner of octolab admits it: create the variable PUB_INDEXIT = "indexit=octopot/indexit" … Then run the failed job again.

$ # an admitted release with .github/card.json: one commit in octolab/vanity
chore(indexit): publish v0.4.2
  modules/go.octolab.org/toolset/indexit.json
  catalog/indexit/index.json
  catalog/indexit/icon.svg
  catalog/indexit/og.png

Module: go.octolab.org/toolset/indexit
Scope: all (3 packages)
Source: octopot/indexit@9f41c0e8d2f4…
Publisher: octomation/vanity-action@v0.2.0
```

## Acceptance criteria

- [ ] `scripts/hub-kit.mjs` and `tests/fixtures/hub-kit/*` are byte-for-byte copies of the hub-kit master (sha256), and `tests/hub-kit.test.mjs` differs from the master's test only in its import path.
- [ ] Before any write (the publication commit, or the repair of a lost catalog tag), dry runs included, `publish` calls `admitted({ rest, hub: <catalog repository>, name: <entry name>, repository: <caller> })` with the catalog token; `refused` fails the run with `refusal()` as the error, `forbidden` (401, 403) fails it with its reason, `unverified` is a warning and the run goes on. A run that writes nothing (`published`, `backport`) does not read the gate.
- [ ] Every existing ownership check stays and comes first: a module claimed by another repository, or published under another name, is refused as before.
- [ ] `modules/<module path>.json` stays entry schema 1, byte for byte as v0.1.0 writes it.
- [ ] The same commit writes `catalog/<name>/index.json` (`canonical(recordFor(…))`, hub `vanity`, from `.github/card.json` at the source tag, `hubs.vanity` section), and `icon.svg` and `og.png` when they pass `checkSvg` and `checkPng`; a file that fails is left out with a warning, and a file the record no longer names is removed.
- [ ] No manifest, or one `checkManifest` refuses: the entry is published alone, with a warning; a record the catalog holds stays.
- [ ] `checkCatalog` and the action's catalog validation read `modules/` only: files under `catalog/`, binary ones included, never fail a publication.
- [ ] The commit body ends with `trailers()`: `Source: <owner>/<repo>@<sha>` and `Publisher: octomation/vanity-action@vX.Y.Z`.
- [ ] `Publisher` and the record's `publisher` take the version from `package.json`, not from the pinned ref, so a pin by commit writes a valid record; `cd` refuses a tag that differs from `package.json`'s version.
- [ ] The record changes only with the next release: a retry, a tag repair or a backport writes nothing; README says so.
- [ ] The documented job mints the catalog token without `permission-*` inputs, so it keeps the App's Variables: read; the docs say the App needs it.
- [ ] README, AGENTS.md (section "A hub refused the publication") and the site describe the gate, the record and the commit, and say that nothing checks an unverified admission again until the hub's provenance check is on; `npm test`, actionlint and the docs build pass.

## Out of scope

- Seeding the variables (`seed-publishers.mjs`, the owner runs it) and reading `catalog/` in octolab/vanity.
- The provenance check of the hub builds.
- `release.mjs hubs` and the CI preflight in the projects.
