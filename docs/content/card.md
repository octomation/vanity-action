---
title: The card and the gate
description: The card of a module that a release writes next to its entry, cards/<name>/index.json with its picture, its schema and where its fields come from; the topic axes, the neighbours, the version history and a revoked module; the gate PUB_VANITY that admits a module, and what a catalog repository provides.
---

# The card and the gate

Since v0.2.0 a publication writes two files about the module: the entry,
which the catalog serves `go get` from, and the card, which the catalog’s
site shows, with the version file of the tag next to it. The catalog does
not follow the repository: the card changes when the module publishes
again. And the action writes only into a catalog that admits the module.
Both follow the model of
[changelog-action](https://changelog-action.octolab.org/): one variable of
the catalog’s owner as the gate, a schema the action owns and the catalog
pins, and the catalog named by the workflow.

## The card

`cards/<name>/index.json` is the card of the module that the catalog's site
shows. Its common part, the core, is the same in all four OctoLab hubs and
is a pure function of what GitHub and the repository say; vanity adds the
module, its packages and its own link with the commands. Two profiles:

- `published`: written by `publish`, in the commit of the entry; the next
  release replaces it, and the workflow `Hubs` run by hand on the same tag
  writes it again from what GitHub tells now; an older tag writes none.
- `derived`: written once, by the local `describe` that fills a catalog when
  it is prepared, for a module whose card `publish` didn't write: a seed, or
  a module published by v0.1.0. The module’s next `publish` replaces it.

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
  "publisher": "octomation/vanity-action@v0.2.2",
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
  ],
  "packages": [
    "go.octolab.org/toolset/maintainer",
    "go.octolab.org/toolset/maintainer/internal/command",
    "…",
    "go.octolab.org/toolset/maintainer/web"
  ],
  "link": {
    "url": "https://go.octolab.org/toolset/maintainer/",
    "install": [
      {
        "id": "go-install",
        "command": "go install go.octolab.org/toolset/maintainer@v0.6.2"
      }
    ]
  }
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
| `project.kind`, `theme`, `family`, `status` | the topic axes `kind--…`, `theme--…`, `family--…`, `status--…` (see [Topic axes](#topic-axes)), and the Template flag (`kind: template`); `status` is `active` without a topic |
| `project.archived`, `fork`, `upstream`, `license` | the repository's flags, the parent of a fork, the SPDX id |
| `thumb` | `thumb.png` when `docs/public/thumb.png` at the tag is a PNG of 2400×1260 or 1200×630 of at most 2 MiB, written next to the card; else `null` |
| `module` | the module path, the entry's `module` |
| `main_packages` | the packages named `main` at the tag that a user installs: the module root and `cmd/<name>`, full paths, sorted; may be `[]` |
| `packages` | the packages of the module at the tag, full import paths, sorted, the module root first: the `packages` of the entry written with the card; a page lists them as they are |
| `link` | the card’s own link, the shape every hub shares: `url`, the page `https://<module path>/`, and `install`, `go install <package>@<tag>` (id `go-install`) for each of `main_packages` in order, or `go get <module>@<tag>` (id `go-get`) when there is none; `@latest` on a derived card of a seed. The same link `link` prints for the neighbours |
| `neighbors` | what the other hubs said about the module when it was published; absent without a good link (see [The neighbours](#the-neighbours)) |

A value that breaks its rule is `null`, and the run prints one line per field
and class, such as `thumb: form error wrong-size (1733x908)` or
`project.emoji: warning no-emoji`; `check` refuses the form errors,
`publish` and the initial fill never do. The rules are the same in all hubs and the action
reproduces the cases of the shared specification in its tests
(`tests/spec.test.mjs`).

The bytes are canonical: two-space JSON, keys in this order, every character
from U+007F on escaped as `\uXXXX`, a final newline. Two runs over the same
answers write the same bytes, and an unchanged card makes no commit.

### The link and the packages

`packages` and `link` arrived in v0.2.2 within `schema: 1`: a reader of a
card of schema 1 takes them as optional and falls back to its own view
when they are missing, and the catalog’s check requires them. One module of
the action, `scripts/address.mjs`, is the rule of addresses and commands:
the card’s link, the `install` of each version file, the link `link`
prints, the preview of `check`, `vet` and `rewrite` all come from it. It
holds every value to its form before it makes a command of it (a module
path of `go.octolab.org`, the root or `cmd/<name>` of that module, a stable
tag) and refuses anything else, and the schema holds each command to its
exact text, so a page that reads only `schema/vanity.cue` may show a
command as it is.

The catalog’s check refuses a card without `link` or `packages`, a `link`
other than the rule gives for its module, packages main and tag, the
`packages` of a card of its entry’s version other than that entry’s, and a
version file without the `install` of its version, each naming the fix:
`vanity-action rewrite --hub .`, or publish the module again.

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
  not sent again.

### The schema

The action owns the format,
[`schema/vanity.cue`](https://github.com/octomation/vanity-action/blob/main/schema/vanity.cue).
`publish` checks the card it writes against `#Card` and the version file
against `#History`; the initial fill checks the whole catalog as it will
be, with the command a catalog runs:

```sh
cue vet -c -d '#Card' schema/vanity.cue index.json
cue vet -c schema/vanity.cue --with-context -l '"files"' -l filename \
  $(git ls-files 'modules/*.json' 'cards/*/index.json' 'history/*.json' 'revoked/*.json')
```

What fails writes nothing, the entry included. The action runs
`cue` v0.18.0: the runner’s own when it is that version, otherwise the
release from GitHub, checked by its sha256.

### Topic axes

The card reads four axes from the repository’s topics, each of the form
`<axis>--<value>`:

| Topic | Field | |
|:--|:--|:--|
| `kind--<kind>` | `project.kind` | exactly one; a template repository needs none, the Template flag says it |
| `theme--<theme>` | `project.theme` | exactly one |
| `family--<family>` | `project.family` | at most one |
| `status--<status>` | `project.status` | only when the project is not active: `experimental`, `legacy` |

The prefixes `kind--`, `theme--`, `family--` and `status--` are reserved: a
topic that starts with one is always a declaration. Values are open, so a
new value is carried as it is; two values of one axis are a form error. An
archived project is declared by the repository’s Archived flag, never by a
topic. `check` prints the axes it read and counts the topics, at most 20.

### The neighbours

The job `links` of the hubs’ workflow runs the `link` of every hub the
repository uses and passes their links to `publish` as one JSON object,
`{ <channel>: <link> }`. The card keeps them as `neighbors`, by the rules
every hub action shares:

- an empty input, not JSON or not an object: no `neighbors`, one warning;
- only the declared neighbours are kept: `brew` (`url`, `install`, `life`,
  `service`), `changelog` (`url`, `slogan`), `install` (`url`, `install`,
  `since`) and `skills` (`url`, `skills`); the catalog’s own channel, an
  undeclared channel and an unknown field go without a word;
- `url` is required: an `https://` URL of one line, at most 2048
  characters; a link without a good one is dropped whole, with a warning;
- `install` is a list of `{ id, command }`: an element without a string
  `id` is dropped with a warning; one of an id outside the open list `brew`, `curl`, `wget`, `go-install`, `go-get`, `claude`, `codex`,
  `skills`, `binary` is skipped without a word; one of a known id with a
  command that is not one line of at most 512 characters is dropped with a
  warning;
- `life`, brew’s commands of an installed package, is a list of
  `{ role, command }` read the same way: the roles `upgrade`, `remove`,
  `start` and `stop`, another one skipped without a word;
- each fact is optional, and a bad one is dropped alone, with a warning:
  `since` a stable `vX.Y.Z` without leading zeros, `skills` kebab-case
  names of at most 64 characters without repeats,
  `service` a boolean, `slogan` one line of at most 48 characters without a
  single closing period.

A bad link never fails the publication. What a card says about its
neighbours is what the publisher passed at the time of publishing: a
neighbour that failed to publish, or was revoked since, shows until the
module publishes again.

For the neighbouring hubs, the catalog gives each module a link of its own,
the card’s `link`: the page `https://<module path>/` and the commands `go
install <package>@<tag>` of the packages a user installs, or `go get
<module>@<tag>` for a library. A private repository, a prerelease and a
release marked a draft or a prerelease give no link (`decision: none`).

### The version history

Every version of a public module has a file of its own,
`history/<name>/<tag>.json`: the common part of the hubs’ records
(`repository_id`, `tag`, `sha`, `published_at`, `slogan`, `links.release`,
the release note as `notes`, `profile`, `publisher`), the module’s
`module` and `main_packages`, and `install`, the commands that install
exactly that version in the form of the card’s link (`go install
<package>@<tag>` or `go get <module>@<tag>`), so a page shows them for any
version as they are, without reading git. A publication writes the file of its tag
with the card; the file of the card’s tag equals the card on every common
field, and its `notes` equal the card’s `neighbors.changelog`. Publishing a
tag older than the catalog’s current version writes only that file
(`decision: history`); the entry and the card stay.

### A revoked module

An owner of the catalog’s organization revokes a module with the skill’s
`revoke.mjs`: the name leaves `PUB_VANITY`, and one commit deletes the card,
its picture and the version files and writes the mark `revoked/<name>.json`
with the reason. The entry stays, so the import path keeps resolving for
those who already depend on the module; the site shows no page for it, and
`publish` refuses the name. What was already spread is revoked by Go’s own
means, a `retract` directive in `go.mod` of a new version.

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
  version the catalog pins, by the commit of a tag. One command checks the
  whole catalog: every entry, card, version file and mark, and the links
  between them (the card's directory and name, its entry, one card per
  module, a card only for a public module, the card's tag not newer than
  the entry's version, a version file next to its card and, at the card’s
  tag, equal to it, a mark with its entry and without a card):

  ```sh
  cue vet -c schema/vanity.cue --with-context -l '"files"' -l filename \
    $(git ls-files 'modules/*.json' 'cards/*/index.json' 'history/*.json' 'revoked/*.json')
  ```

  The schema holds a card’s `link` and a version file’s `install` to their
  exact commands, and the `packages` of a card of its entry’s version to
  that entry’s. A second command checks what CUE cannot see: canonical
  ASCII bytes of every entry and card, `thumb.png` next to a card exactly
  when it says so; it holds the links, the packages and the commands once
  more and names the fix of each; it refuses a directory without
  `modules/`:

  ```sh
  npx --yes github:octomation/vanity-action#v0.2.2 vet .
  ```

- **The gate**, `PUB_VANITY`, above, and publishers allowed to write
  `modules/<module path>.json`, `cards/<name>/index.json`,
  `cards/<name>/thumb.png` and `history/<name>/<tag>.json`.
- **A GitHub App** installed on the catalog, with Contents: write and
  Variables: read; its key is available to the modules as secrets.
- **The checks above** before the build of the site. Nothing rewrites the
  cards on a schedule: a card changes when its module publishes, and the
  local `describe` fills a catalog once, when it is prepared.

### Move a catalog to a new form of the card

A version of the action that changes the form of the card moves the catalog
first, in one commit: rewrite the cards and the version files in place,
without the network, check, and move the pin of the check with the copy of
`schema/vanity.cue`:

```sh
npx --yes github:octomation/vanity-action#v0.2.2 rewrite --hub .
npx --yes github:octomation/vanity-action#v0.2.2 vet .
```

`rewrite` gives each card of schema 1 its `packages`, from its entry, and
its `link`, and each version file its `install`; every other field and file
stays as it is, the entries byte for byte. It leaves, and names, a card
behind its entry (publish that module again), a card in the folder of
another name or without its entry, a card of a newer schema and anything
that is not a regular file or a directory: it follows no symbolic link.
Then the modules move their pin: the catalog’s check refuses the cards of
the older form.

A card behind its entry has no packages to take: the catalog holds the
packages of the entry’s version only. So, before the catalog moves, publish
that module’s current version again with the action it still pins (its
`Hubs` workflow by hand with the entry’s tag); the card catches up, and then
`rewrite` gives it its packages and link. After the move, a module on the
older pin is refused, and only a publication with the new pin brings the
card up.
