---
title: The card and the gate
description: The card of a module that a release writes next to its entry, catalog/<name>/index.json with its picture, by the contract of Hugs, and where its fields come from; the topic axes, the neighbours, the version history and a revoked module; the gate PUB_VANITY that admits a repository by its id, and what a showcase repository provides.
---

# The card and the gate

A publication writes three files about the module: the entry, which the
showcase serves `go get` from, the card, which the showcase's site shows,
and the version file of the tag. The showcase does not follow the
repository: the card changes when the module publishes again. And the
action writes only into a showcase that admits its repository. The records hold
facts, by contract 1 of Hugs, never a page, a link or a command: the site of
the showcase makes them. The model is the one of
[changelog-action](https://changelog-action.octolab.org/): one variable of
the showcase's owner as the gate, a contract every showcase and every
action share, and the showcase named by the workflow.

## The card

`catalog/<name>/index.json` is the card of the module, `#VanityRecord` of
the contract. Its common part, the core, is the same in every type of
showcase and is a pure function of what GitHub and the repository say;
vanity adds the module and its packages. The site makes the module's page
and its `go install` or `go get` commands from `module` and
`main_packages`. Two profiles:

- `published`: written by `publish`, in the commit of the entry; the next
  release replaces it, and the workflow `Hubs` run by hand on the same tag
  writes it again from what GitHub tells now; an older tag writes none.
- `derived`: written once, by the local `describe` that fills a showcase
  when it is prepared, for a module whose card `publish` didn't write: a
  seed, or a module published by v0.1.0. The module’s next `publish`
  replaces it.

A module that is not public gets no card: the showcase is public.

```json
{
  "schema": 1,
  "type": "vanity",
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
  "written_by": "octomation/vanity-action@v0.3.3",
  "project": {
    "name": "maintainer",
    "title": "I'm a maintainer",
    "about": "Contribution assistant for open-source projects.",
    "description": null,
    "emoji": "👨‍🔧",
    "url": "https://maintainer.octolab.org/",
    "kind": "service",
    "theme": "dev-workflow",
    "family": "octolab",
    "status": "active",
    "archived": false,
    "fork": false,
    "upstream": null,
    "license": "MIT"
  },
  "neighbors": [
    {
      "type": "changelog",
      "showcase": "octolab/changelog",
      "name": "maintainer",
      "tag": "v0.6.2",
      "notes": "https://maintainer.octolab.org/changelog/v0.6.2/",
      "slogan": "Room to breathe"
    }
  ],
  "thumb": "thumb.png",
  "module": "go.octolab.org/toolset/maintainer",
  "main_packages": [
    "go.octolab.org/toolset/maintainer"
  ],
  "packages": [
    "go.octolab.org/toolset/maintainer",
    "go.octolab.org/toolset/maintainer/internal/command",
    "…",
    "go.octolab.org/toolset/maintainer/web"
  ]
}
```

| Field | Source |
|:--|:--|
| `schema`, `type`, `profile` | `1`; `vanity`; `published` or `derived` |
| `repository_id`, `repository` | the repository by its id, its current `owner/name` |
| `tag`, `sha` | the release tag and its commit; for `derived` the entry's `version` and `commit`, `null` for a seed |
| `published_at` | the tag's GitHub release, UTC to the second; `null` for a tag without a release |
| `slogan` | the release name `<tag> — Slogan.`: the slogan without the final period, at most 48 characters, or `null` |
| `links.release` | `https://github.com/<repository>/releases/tag/<tag>` when the release exists, else `null` |
| `written_by` | `octomation/vanity-action@vX.Y.Z` that wrote the card, or `manual` for a card written by hand |
| `project.name` | the entry's `name`, also the card's directory |
| `project.title`, `project.description` | `README.md` at the tag: the `# Title` line and the paragraph under it, at most 400 characters |
| `project.emoji`, `project.about` | the repository description `<emoji> <what it is>` |
| `project.url` | the website, when it is an https URL |
| `project.kind`, `theme`, `family`, `status` | the topic axes `kind--…`, `theme--…`, `family--…`, `status--…` (see [Topic axes](#topic-axes)), and the Template flag (`kind: template`); `status` is `active` without a topic |
| `project.series` | optional `series--<slug>` topic within the family |
| `project.guides` | one or both guide paths, relative to the project’s HTTPS website |
| `project.archived`, `fork`, `upstream`, `license` | the repository's flags, the parent of a fork, the SPDX id |
| `neighbors` | the refs of the other channels of the release, from the input `links`; `[]` without them (see [The neighbours](#the-neighbours)) |
| `thumb` | `thumb.png` when `docs/public/thumb.png` at the tag is a PNG of 2400×1260 or 1200×630 of at most 2 MiB, written next to the card; else `null` |
| `module` | the module path, the entry's `module` |
| `main_packages` | the packages named `main` at the tag that a user installs: the module root and `cmd/<name>`, full paths, sorted; may be `[]` |
| `packages` | the packages of the module at the tag, full import paths, sorted, the module root first: the `packages` of the entry written with the card; a page lists them as they are |

For descriptive text and pictures, an invalid value becomes `null`. The run prints one line per field
and class, such as `thumb: form error wrong-size (1733x908)` or
`project.emoji: warning no-emoji`. Only `check` refuses those form errors.
Invalid series or guide declarations stop all three commands for the
affected module. The rules are the same in all hubs and the action
reproduces the cases of the shared specification in its tests
(`tests/spec.test.mjs`).

The bytes are canonical: two-space JSON, keys in this order, every character
from U+007F on escaped as `\uXXXX`, a final newline. Two runs over the same
answers write the same bytes, and an unchanged card makes no commit.

### The picture

`docs/public/thumb.png` at the tag is written next to the card as
`catalog/<name>/thumb.png` when it is a PNG of exactly 2400×1260 or
1200×630, at most 2 MiB: the picture of changelog-action’s announcements,
and the `og:image` of the module’s site. There is no input for another path.

- No picture: `thumb: warning no-file`, and the card says `"thumb": null`.
- A picture that fails the check: a form error with the reason (`not-png`,
  `wrong-size`, `too-large`), and the card goes without it.
- A picture the next release no longer has is removed, so `thumb.png` is next
  to the card exactly when the card names it; one whose bytes are the same is
  not sent again.

### The contract

The format is the contract of Hugs: its package is copied into
[`dist/schema/hugs/`](https://github.com/octomation/vanity-action/tree/main/dist/schema/hugs)
without a change, and a new version of it comes from Hugs. `publish` checks
the card it writes against `#VanityRecord`, the version file against
`#VanityVersion` and the links against `#Neighbor`; `link` checks its ref
against `#VanityRef`; the initial fill checks the whole showcase as it will
be, with the check a showcase runs. One record alone:

```sh
cue vet -c -d '#VanityRecord' dist/schema/hugs/*.cue catalog/maintainer/index.json
```

What fails writes nothing, the entry included. The action runs
`cue` v0.18.0: the runner’s own when it is that version, otherwise the
release from GitHub, checked by its sha256.

### Topic axes

The card reads five axes from the repository’s topics, each of the form
`<axis>--<value>`:

| Topic | Field | |
|:--|:--|:--|
| `kind--<kind>` | `project.kind` | exactly one; a template repository needs none, the Template flag says it |
| `theme--<theme>` | `project.theme` | exactly one |
| `family--<family>` | `project.family` | at most one |
| `series--<slug>` | `project.series` | at most one, requires a family |
| `status--<status>` | `project.status` | only when the project is not active: `experimental`, `legacy` |

The prefixes `kind--`, `theme--`, `family--`, `series--` and `status--` are reserved: a
topic that starts with one is always a declaration. Values are open, so a
new value is carried as it is; two values of one axis are a form error. An
archived project is declared by the repository’s Archived flag, never by a
topic. `check` prints the axes it read and counts the topics, at most 20.

### Series and guides

A series groups related modules within a family. Two families can use
the same series name independently. Use lowercase letters and digits
with single hyphens between words. Change topics and refresh the card
to change its series.

To link a guide for people, a guide for agents or both, add a regular
UTF-8 file named `.github/hugs.json` of at most 4096 bytes to the module
repository.

```json
{"guides":{"human":"docs/","agent":"docs/agents/"}}
```

The paths start at the project’s HTTPS website. For a site at
`https://example.org/tool`, the agent guide above opens at
`https://example.org/tool/docs/agents/`. Use simple relative paths
without a leading slash, parent segments, query or fragment.

`check` previews the working copy. `publish` reads the tagged commit.
The initial fill with `describe` reads the commit of the entry’s tag, or
the checked-out default branch commit for a module without a version.
An incomplete tree fails that module’s check. Changing a path takes a
new release. Moving the site only requires refreshing the card.

Both fields are optional under contract 1. Upgrade Hugs and the showcase’s
`vet` before updating publishers. Older validators reject the extra keys.
Check existing topics first, since the next publication picks up any
series already declared.

### The neighbours

The `link` of each channel of the release writes one ref into
`.hub-links/<channel>.json`, and the job `links` of the hubs’ workflow
merges them into one JSON array, `jq -c -s '.'`, which `publish` takes as
`links`. Each element is a `#Neighbor` of the contract: `type`, `showcase`,
`name`, `tag` and the facts of its type:

| `type` | Facts |
|:--|:--|
| `brew` | `package` (`formula` or `cask`), `service` |
| `changelog` | `notes`, the URL of the release note, `slogan` |
| `install` | `since`, `platforms` |
| `skills` | `skills` |
| `vanity` | `module`, `main_packages` |

The card keeps them as `neighbors`, in their order:

- an empty input: `neighbors` is `[]`, and a warning says so;
- not JSON, or not an array, such as the object `{ <channel>: <link> }` of
  the previous frame: the publication is refused;
- a link of a form the contract does not know, or a second link of one type
  and showcase: the publication is refused before anything is written;
- the link to this showcase itself is dropped, with a notice.

What a card says about its neighbours is what the publisher passed at the
time of publishing: a neighbour that failed to publish, or was revoked
since, shows until the module publishes again. The site of the showcase
makes the neighbour's page and commands from its ref and the site of its
showcase.

For the neighbouring channels, `link` gives the module's own ref,
`#VanityRef`: `{ type, showcase, name, tag, module, main_packages }`, for
the showcase in `catalog-repository`. It takes the host of `go.mod` as it
is: `publish` holds it to the site of the showcase. A private repository, a
prerelease and a release marked a draft or a prerelease give no link
(`decision: none`).

### The version history

Every version of a public module has a file of its own,
`history/<name>/<tag>.json`, `#VanityVersion` of the contract: the common
part of the records (`schema`, `type`, `profile`, `repository_id`, `tag`,
`sha`, `published_at`, `slogan`, `links.release`, `written_by`), when the
version appeared in the showcase as `listed_at` (`null` when unknown), the
release note as `notes`, and the module’s `module` and `main_packages` at
that tag. `notes` is `{ url, slogan }` of the first `changelog` neighbour
that names a note, or `null`. A publication writes the file of its tag with
the card; the file of the card’s tag says what the card says. Publishing a
tag older than the showcase’s current version writes only that file
(`decision: history`); the entry and the card stay.

### A revoked module

An owner of the showcase’s organization revokes a module with the skill’s
`revoke.mjs --catalog <owner/name>`: one commit deletes `catalog/<name>/`, the card and its picture, and the version
files and writes the mark `revoked/<name>.json` with the reason. The entry
stays, so the import path keeps resolving for those who already depend on
the module; the site shows no page for it, and `publish` refuses the name.
What was already spread is revoked by Go’s own means, a `retract` directive
in `go.mod` of a new version. `PUB_VANITY` is not touched: whether the
publisher stays admitted is the owner’s separate decision, and `revoke.mjs`
prints the command that removes its key, without running it, since that
stops every module of the repository. While the repository stays admitted,
the mark keeps the module out all the same: `publish` refuses a revoked
name, and `vet` refuses a card next to a mark. The revocation does not free
the name: its line of [`ownership.yml`](#ownershipyml) stays, and only a
maintainer’s commit that removes the line frees it.

## The gate

A showcase admits publishers by one organization variable of its owner,
`PUB_VANITY`, shared with the showcase repository alone (visibility
`selected`): a JSON object of repository id to `owner/repo`. A repository
is admitted when its id is a key, and that is the whole check; one key
admits every module of the repository:

```json
{"123456789": "octolab/pkg", "865234102": "octopot/indexit"}
```

The value is for the people who read the variable and decides nothing:
repositories are renamed and moved, the id stays. A value that does not
name the repository that publishes brings a warning that suggests updating
it, never a refusal. The gate holds no module names, and never reads or
writes [`ownership.yml`](#ownershipyml), which says which repository holds
which name. `publish` reads that file on the showcase it is about to write,
so an admitted repository can’t take a name the showcase holds for another
one; an entry name is one module's, and an entry stays with the repository
it names.

The action reads the variable with the catalog token before anything is
written, a dry run and a retry included. The token is minted without
`permission-*` inputs, so it carries the App’s Variables: read. The
decision:

| `PUB_VANITY` | Result |
|:--|:--|
| has this repository’s id as a key | admitted: the run goes on; a value that does not name it is a warning |
| doesn’t have it | refused, with the command that admits it |
| is missing | refused, with the command that creates it with this repository |
| is not `{"<repository id>": "owner/repo"}`, the earlier form of module name to id included | refused with a fixed message: the owner rewrites it |
| can’t be read: 401, 403, 404, another error | refused: grant Variables: read, install the App, or rerun |

The command that admits a repository reads the variable, adds the pair of
its id and `owner/repo`, writes it back and reads it again to show the key
is there. Its `jq` fails, and nothing is written, unless every key of the
variable is a repository id and every value a string, so it never adds a
pair to a gate of the earlier form. Run for an admitted repository, it
brings the value up to date. For octolab/vanity:

```sh-template
id="$(gh api repos/octopot/indexit -q .id)" \
  && v="$(gh variable get PUB_VANITY --org octolab)" \
  && v="$(printf '%s' "$v" | jq -ce --arg id "$id" --arg r octopot/indexit 'if type == "object" and (keys | all(test("^[1-9][0-9]*$"))) and all(.[]; type == "string") then . + {($id): $r} else error("…") end')" \
  && gh api -X PATCH orgs/octolab/actions/variables/PUB_VANITY -f value="$v" \
  && gh variable get PUB_VANITY --org octolab | jq -e --arg id "$id" '.[$id] != null'
```

An owner of the showcase’s organization runs it with their own `gh`; then
rerun the failed job. The log of the job carries the decision and this
command, never a key or a value of the variable.

The gate states intent and stops mistakes. It is not an access boundary:
anyone who can mint a token for the showcase can write past it, and the
showcase checks every publication again before it deploys.

## ownership.yml

The names a showcase holds, one line per name, in a file at its root and
in its history: like `CODEOWNERS`, it says who holds what, though not in
its form.

```yaml
cli: {"175062925": "octolab/cli"}
ecosystem/tablo: {"203407151": "octopot/tablo"}
maintainer: {"325270885": "octomation/maintainer"}
```

A line is `<name>: {"<repository id>": "owner/repo"}`. The name is the
module’s name as in `catalog/<name>/`, kebab-case segments joined by `/`,
written bare; never the import path. The id is the repository’s id, a
decimal number; `owner/repo` is for the reader and decides nothing.
Nothing else is in the file: no comments, no blank lines, no indentation,
no other keys. The lines are sorted bytewise by name, every name once, LF
line ends, a newline at the end; an empty file holds no names. It is valid
YAML, but read by this line grammar alone, and `publish` writes it in the
same form.

| Who | What |
|:--|:--|
| the first publication of a name | adds its line, sorted, in the same commit as the records, with a notice |
| a publication by the id of the line | goes on; a stale `owner/repo` is rewritten in the same commit, with a notice |
| a publication by another id | refused: `<name> is held by <owner/repo> (repository <id>) in ownership.yml` |
| `describe` | adds the line of a name with a card and no line, for the card’s repository; seeds a missing file from the records first, and names the names it left without a line (a private module, a revoked or failed one) |
| a maintainer | reserves a name before it publishes by adding its line, and frees one by removing it, each in a commit of its own |
| `revoke.mjs` | nothing: a revocation does not free a name, its line stays |

`vet` holds the records to the file: a showcase without it (an empty file
is the showcase that holds no names), a name with
records (an entry, a card, a version file, a mark) and no line, and a card,
version file or mark whose `repository_id` is not the line’s are refused.
A line without records is a reservation and passes. `check` says whose a
name is before the tag: `yours`, `free`, or `held by`, which refuses. The
gate never reads the file: `PUB_VANITY` admits a repository, the file says
which names it holds.

## What a showcase repository provides

- **`hugs.json`** at its root, the configuration of the showcase:

  ```json
  {"schema": 1, "type": "vanity", "site": "https://go.octolab.org"}
  ```

  `type` is `vanity`; `schema` is the highest number of the contract it
  accepts; `site` is its site, `https://<host>` without a path. `publish`
  reads it first and refuses a showcase without it, of another type, or of
  a lower `schema` than the action writes. The host of `site` is the host of
  every module of the showcase, and the showcase holds the root module
  entry of that host, `modules/<host>.json`.
- **`ownership.yml`** at its root, [above](#ownershipyml): seeded from the
  records before the showcase takes v0.3.0; `publish` refuses a showcase
  without it.
- **A branch `main`** that the action commits to and tags.
- **The check**, `vanity-action vet` of the action version the showcase
  takes, pinned by the commit of its tag. It checks the whole showcase:
  `hugs.json`; no `cards/` of the previous layout; every record against the
  definition of its place in the contract; canonical ASCII bytes of every
  record and `thumb.png` next to a card exactly when it says so; the
  invariants of the entries; and the agreement of the records (the card's
  directory and name, its entry, one card per module, a card only for a
  public module, the card's tag not newer than the entry's version and, at
  that version, its commit and packages, a version file next to its card,
  of the same repository and, at the card’s tag, equal to it, a mark with
  its entry and without a card), and `ownership.yml`: every name with
  records has its line, every card, version file and mark the line’s
  `repository_id`. It names a card of a newer contract than
  the one it reads, and a file under `catalog/` or `history/` that is no
  record. So one module name belongs to one `repository_id`. It reads no
  gate: `PUB_VANITY` admits publishers, and is read where a publication is
  judged, never by a check of the whole showcase:

  ```sh
  npx --yes github:octomation/vanity-action#v0.3.3 vet .
  ```

  It prints `OK <N> records`, or one line per problem and exit 1.
- **The gate**, `PUB_VANITY`, above: the repositories allowed to write
  `modules/<module path>.json`, `catalog/<name>/index.json`,
  `catalog/<name>/thumb.png` and `history/<name>/<tag>.json`.
- **A GitHub App** installed on the showcase, with Contents: write and
  Variables: read; its key is available to the modules as secrets.
- **The check above** before the build of the site. Nothing rewrites the
  cards on a schedule: a card changes when its module publishes, and the
  local `describe` fills a showcase once, when it is prepared.

### Move a showcase to the contract of Hugs

v0.2.3 moves the cards into `catalog/<name>/index.json` and writes them,
with the version files, by contract 1 of Hugs. The showcase moves first: its
owner adds `hugs.json` and moves the pin of its check to `vet` of v0.2.3.
There is no rewrite: `vet` refuses a showcase that still has `cards/`, and
a record of the previous form does not pass the contract. Each module then
moves its pin to v0.2.3 and publishes its current version again, with its
`Hubs` workflow by hand: that writes the new card and version file.
`publish` of v0.2.3 refuses a showcase without `hugs.json`, so a module
that moves its pin before the showcase is refused until the showcase moves.
