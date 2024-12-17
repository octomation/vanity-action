---
title: The card and the gate
description: The card of a module that a release writes next to its entry and the catalog's describe keeps current, cards/<name>/index.json with its picture, its schema and where its fields come from; the gate PUB_VANITY that admits a module, and what a catalog repository provides.
---

# The card and the gate

Since v0.2.0 a publication writes two files about the module: the entry,
which the catalog serves `go get` from, and the card, which the catalog’s
site shows; the catalog’s daily `describe` keeps the card current. And it writes them only into a catalog that admits the module.
Both follow the model of
[changelog-action](https://changelog-action.octolab.org/): one variable of
the catalog’s owner as the gate, a schema the action owns and the catalog
pins, and the catalog named by the workflow.

## The card

`cards/<name>/index.json` is the card of the module that the catalog's site
shows. Its common part, the core, is the same in all four OctoLab hubs and
is a pure function of what GitHub and the repository say; vanity adds the
module and its commands. Two profiles:

- `published`: written by `publish`, in the commit of the entry; the next
  release replaces it, and a retry, a tag repair or a backport writes none.
  `describe` keeps it up to date in place.
- `derived`: written by the catalog's `describe` for a module whose card
  `publish` didn't write: a seed, a module published by v0.1.0, or a card
  behind its entry.

A module that is not public gets no card: the catalog is public.

```json
{
  "schema": 1,
  "profile": "published",
  "repository_id": 325270885,
  "repository": "octomation/maintainer",
  "tag": "v0.6.2",
  "sha": "8b73de35768ff20dada7cd4930983e92c0513ba4",
  "published_at": "2026-11-27T18:25:27Z",
  "slogan": "Room to breathe",
  "links": {
    "release": "https://github.com/octomation/maintainer/releases/tag/v0.6.2"
  },
  "publisher": "octomation/vanity-action@v0.2.0",
  "project": {
    "name": "maintainer",
    "title": "I'm a maintainer",
    "about": "Contribution assistant for open-source projects.",
    "description": null,
    "emoji": "👨‍🔧",
    "url": "https://maintainer.octolab.org/",
    "kind": null,
    "theme": null,
    "family": null,
    "status": "active",
    "archived": false,
    "fork": false,
    "upstream": null,
    "license": "MIT"
  },
  "thumb": null,
  "module": "go.octolab.org/toolset/maintainer",
  "main_packages": [
    "go.octolab.org/toolset/maintainer"
  ]
}
```

| Field | Source |
|:--|:--|
| `schema`, `profile` | `1`; `published` or `derived` |
| `repository_id`, `repository` | the repository by its id, its current `owner/name` |
| `tag`, `sha` | the release tag and its commit; for `derived` the entry's `version` and `commit`, `null` for a seed |
| `published_at` | the tag's GitHub release, UTC to the second; `null` for a tag without a release |
| `slogan` | the release name `<tag> — Slogan.`: the slogan without the final period, at most 48 characters, or `null` |
| `links.release` | `https://github.com/<repository>/releases/tag/<tag>` when the release exists, else `null` |
| `publisher` | `octomation/vanity-action@vX.Y.Z` that wrote the card |
| `project.name` | the entry's `name`, also the card's directory |
| `project.title`, `project.description` | `README.md` at the tag: the `# Title` line and the paragraph under it, at most 400 characters |
| `project.emoji`, `project.about` | the repository description `<emoji> <what it is>` |
| `project.url` | the website, when it is an https URL |
| `project.kind`, `theme`, `family`, `status` | topics `kind-…`, `theme-…`, `family-…`, `status-…`, and the Template flag (`kind: template`); `status` is `active` without a topic |
| `project.archived`, `fork`, `upstream`, `license` | the repository's flags, the parent of a fork, the SPDX id |
| `thumb` | `thumb.png` when `docs/public/thumb.png` at the tag is a PNG of 2400×1260 or 1200×630 of at most 2 MiB, written next to the card; else `null` |
| `module` | the module path, the entry's `module` |
| `main_packages` | the packages named `main` at the tag that a user installs: the module root and `cmd/<name>`, full paths, sorted; may be `[]` |

A value that breaks its rule is `null`, and the run prints one line per field
and class, such as `thumb: form error wrong-size (1733x908)` or
`project.emoji: warning no-emoji`; `check` refuses the form errors, `publish`
and `describe` never do. The rules are the same in all hubs and the action
reproduces the cases of the shared specification in its tests
(`tests/spec.test.mjs`).

The bytes are canonical: two-space JSON, keys in this order, every character
from U+007F on escaped as `\uXXXX`, a final newline. Two runs over the same
answers write the same bytes, and an unchanged card makes no commit.

### The picture

`docs/public/thumb.png` at the tag is written next to the card as
`cards/<name>/thumb.png` when it is a PNG of exactly 2400×1260 or 1200×630,
at most 2 MiB: the picture of changelog-action’s announcements, and the
`og:image` of the module’s site. There is no input for another path.

- No picture: `thumb: warning no-file`, and the card says `"thumb": null`.
- A picture that fails the check: a form error with the reason (`not-png`,
  `wrong-size`, `too-large`), and the card goes without it.
- A picture the next release no longer has is removed, so `thumb.png` is next
  to the card exactly when the card names it; one whose bytes are the same is
  not sent again. `describe` keeps the picture of a `published` card.

### The schema

The action owns the format,
[`schema/vanity.cue`](https://github.com/octomation/vanity-action/blob/main/schema/vanity.cue).
`publish` checks the card it writes against `#Card`, and `describe` the
whole catalog as it will be, every entry and every card, with the command a
catalog runs:

```sh
cue vet -c -d '#Card' schema/vanity.cue index.json
cue vet -c schema/vanity.cue --with-context -l '"files"' -l filename \
  $(git ls-files 'modules/*.json' 'cards/*/index.json')
```

What fails writes nothing, the entry included. The action runs
`cue` v0.18.0: the runner’s own when it is that version, otherwise the
release from GitHub, checked by its sha256.

## The gate

A catalog admits a module by one organization variable of its owner,
`PUB_VANITY`: a JSON object of module name, the entry’s `name`, to the id of
the repository that releases it. It is shared with the catalog repository
alone (visibility `selected`):

```json
{"pkg": 123456789, "indexit": 865234102, "ecosystem/tablo": 556677889}
```

The action reads it with the catalog token before anything is written, a dry
run and a retry included. The token is minted without `permission-*` inputs,
so it carries the App’s Variables: read. The decision:

| `PUB_VANITY` | Result |
|:--|:--|
| maps the name to this repository’s id | admitted: the run goes on |
| doesn’t have the name | refused, with the command that admits it |
| maps the name to another id | refused: set the `name` input, or the owner moves the name |
| is missing, or not a JSON object of ids | refused: the owner creates or fixes it |
| can’t be read: 401, 403, 404, another error | refused: grant Variables: read, install the App, or rerun |

The command that admits a module reads the variable, adds the pair, writes
it back and reads it again, so a concurrent edit that lost the pair fails
the command instead of the next release:

```sh
id="$(gh api repos/octopot/indexit -q .id)" \
  && v="$(gh variable get PUB_VANITY --org octolab)" \
  && v="$(printf '%s' "$v" | jq -ce --arg p 'indexit' --argjson id "$id" '. + {($p): $id}')" \
  && gh variable set PUB_VANITY --org octolab --visibility selected --repos vanity --body "$v" \
  && gh variable get PUB_VANITY --org octolab | jq -e --arg p 'indexit' --argjson id "$id" '.[$p] == $id'
```

An owner of the catalog’s organization runs it with their own `gh`; then
rerun the failed job. The log of the job carries the decision and this
command, never the registry.

The gate states intent and stops mistakes. It is not an access boundary:
anyone who can mint a token for the catalog can write past it, and the
catalog checks every publication again before it deploys.

## What a catalog repository provides

- **A branch `main`** that the action commits to and tags.
- **The schema.** Entries and cards follow `schema/vanity.cue` of the action
  version the catalog pins, for example with an npm dependency on a tag,
  `"vanity-action": "github:octomation/vanity-action#v0.2.0"`, which
  Dependabot bumps. One command checks the whole catalog: every entry, every
  card, and the links between them (the card's directory and name, its
  entry, one card per module, a card only for a public module, the card's
  tag not newer than the entry's version):

  ```sh
  cue vet -c schema/vanity.cue --with-context -l '"files"' -l filename \
    $(git ls-files 'modules/*.json' 'cards/*/index.json')
  ```

  and a second one checks what CUE cannot see: canonical ASCII bytes of every
  entry and card, `thumb.png` next to a card exactly when it says so; it
  refuses a directory without `modules/`:

  ```sh
  npx --yes github:octomation/vanity-action#v0.2.0 vet .
  ```

- **The gate**, `PUB_VANITY`, above, and publishers allowed to write
  `modules/<module path>.json` and `cards/<name>/index.json` and
  `cards/<name>/thumb.png`.
- **A GitHub App** installed on the catalog, with Contents: write and
  Variables: read; its key is available to the modules as secrets.
- **The scheduled describe**, with `contents: write` for its `GITHUB_TOKEN`
  and `gate: ${{ vars.PUB_VANITY }}`, followed by the check above and the
  build of the site. The build enables the schedule again at every run,
  since GitHub disables a quiet scheduled workflow after 60 days.
