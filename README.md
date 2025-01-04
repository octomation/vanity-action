# 🤴 Vanity action

A GitHub Action that writes the facts of a Go module's release into a vanity
showcase of Hugs, such as [octolab/vanity](https://github.com/octolab/vanity)
behind `go.octolab.org`. CI runs `check` to show what the module's card will
say; a stable release tag runs `publish`, which writes the module's entry,
card and version file into the showcase the workflow names, in one
GitHub-signed commit.

A showcase is a repository with `hugs.json` of the type `vanity` at its
root, which names its site. On a release, `publish` reads that file first,
lists the module's packages at the released commit and writes its entry,
`modules/<module path>.json`, its card, `catalog/<name>/index.json` with the
module's picture, its packages and the facts the other channels of the
release gave, and the file of the version, `history/<name>/<tag>.json`, in
one commit tagged `<name>--vX.Y.Z`, once the showcase's `PUB_VANITY` admits
the repository. `link` gives the other channels the facts of the module: its
path and its packages main. The records hold facts by the contract of Hugs,
never a page or a command: the site of the showcase serves the import paths
from the entries and makes the pages and the `go install` or `go get`
commands from the cards and the version files.

📚 The documentation is at <https://vanity-action.octolab.org/>: a quick
start, the guides, the reference and the changelog.
<!-- 🤴 Publish Go modules to a vanity showcase of Hugs. -->

## 🔌 Connect a module

The skill [`skills/vanity-action`](skills/vanity-action/SKILL.md) connects a
repository in one run: it inserts the hubs' common block and the vanity
block into `AGENTS.md`, puts the vanity regions into
`.github/workflows/cd.hub.yml`, the job `hub` into the release workflow and
the vanity check into CI, names what the people still have to do and shows
the `check` to run. Until the skills hub serves it, copy it from the tag with
one command:

```bash
curl -sSfL https://github.com/octomation/vanity-action/archive/refs/tags/v0.4.0.tar.gz \
  | tar -xz -C ~/.claude/skills --strip-components=2 vanity-action-0.4.0/skills/vanity-action
```

then ask the agent to connect the module, or run
`node ~/.claude/skills/vanity-action/scripts/connect.mjs --catalog-repository <owner/name>`
in the repository: the showcase is required, the skill knows none of its
own. The skill also holds `scripts/revoke.mjs`, which an owner of the
showcase's organization runs to take a module out of it.

## 🚀 Publish from a module

The hubs share one workflow in the module's repository,
`.github/workflows/cd.hub.yml` (template:
[`templates/cd.hub.yml`](skills/vanity-action/templates/cd.hub.yml)). The
release workflow calls it after the release, and it runs by hand to publish
a tag again. Its job `links` runs each channel's `link` and merges the links
into one array, and each channel has its own publishing job. Vanity's part:

```yaml
      # hub:link:vanity v1
      # link gives the facts of the module for the vanity showcase it names;
      # it lists the module's packages with the go of the runner, the latest
      # stable Go: the go directive of the module decides nothing
      - name: Set up Go for vanity
        continue-on-error: true
        uses: actions/setup-go@d8cbb8045d7f43706b9177cceb36c1f91a6644d5 # v7.1.0
        with:
          go-version: stable
          cache: false
      - name: Link vanity
        continue-on-error: true
        uses: octomation/vanity-action@v0.4.0
        with:
          command: link
          tag: ${{ needs.tag.outputs.tag }}
          catalog-repository: octolab/vanity
          link-file: .hub-links/vanity.json
      # /hub:link:vanity
```

and the job `vanity`
([`templates/publish.vanity.yml`](skills/vanity-action/templates/publish.vanity.yml)):
checkout of the tag, Go, the token of the GitHub App for the showcase, then

```yaml
      - uses: octomation/vanity-action@v0.4.0
        with:
          command: publish
          tag: ${{ needs.tag.outputs.tag }}
          links: ${{ needs.links.outputs.links }}
          token: ${{ steps.token.outputs.token }}
          catalog-repository: octolab/vanity
          packages: all
          # name: ecosystem/tablo # when the repository name is taken or doesn't fit
```

`octolab/vanity` is an example: the workflow names its own showcase, the
action knows none. The inputs are what only a Go module has, `name` and
`packages`, and where it goes. Everything the card shows comes from the
repository itself: its description, website, topics and license on GitHub,
`README.md` and `docs/public/thumb.png` at the tag, the name of the tag's
GitHub release. The common block of `AGENTS.md` lists what to keep in order.

The action runs on the runner's own Node.js and needs `go` and `git` on
`PATH`. The skill's workflows set up the latest stable Go, `go-version:
stable`, whatever the module's `go` directive says: the action lists the
packages with a helper that reads the files and builds nothing. The helper
needs Go 1.17 or later and refuses an older one by name; reading a `go.mod`
with a `toolchain` line or a `go` directive of three parts, `go 1.22.0`,
needs Go 1.21. Nothing is downloaded but `cue` v0.18.0, checked by its
sha256, when the runner has no `cue` of that version. Pin the action to the
commit of a release tag, with the version in a comment, `@<sha> # vX.Y.Z`:
the skill writes the pin, and Dependabot proposes the next one. Credentials
that exist but can't write to the showcase, or can't read its variables,
fail the job loudly.

To publish a tag again, re-run the job, or run the workflow `Hubs` by hand
with the tag (empty: the latest stable release): the same tag is published
again, the card and its version file follow what GitHub tells now; an older
tag writes only the file of that version.

| Input | Commands | Default | |
|:------|:---------|:--------|:--|
| `command` | | `publish` | `check`, `link` or `publish`. Use `vet` to check a showcase checkout |
| `path` | | `.` | `vet` only. The root of the showcase to check. The check reads local records and writes nothing |
| `name` | all | repository name | short name in the showcase, kebab-case segments joined by `/` (`indexit`, `ecosystem/tablo`), unique; the catalog tag is `<name>--vX.Y.Z` |
| `packages` | all | `auto` | `all`, `root`, or `auto`: all in a public repository, root only in a private or internal one |
| `tag` | all | | the release tag, `vX.Y.Z`. `publish` and `link`: the released tag, checked out; empty means the tag of the latest stable GitHub release of the repository, neither a draft nor a prerelease, read from the API, never the ref the workflow runs on. `check`: the tag the release will get; empty means the patch after the latest stable one, or the first release when there is none: `v0.1.0`, `vN.0.0` for a module path that ends in `/vN` |
| `links` | `publish` | | the facts of the other channels, `needs.links.outputs.links`: a JSON array of their refs; see [Neighbours](#-neighbours) |
| `link-file` | `link` | | the file `link` writes the link to; no link, no file |
| `catalog-repository` | all | | the vanity showcase, `owner/name`, e.g. `octolab/vanity`; required, there is no default |
| `token` | `publish`; `check` optionally | | token with contents write access to the showcase; it also reads `PUB_VANITY`, so mint it without `permission-*` inputs. `check` checks the admission only with it |
| `source-sha` | `publish` | | optional commit the workflow released; must be the checked out commit |
| `github-token` | all | `github.token` | token that reads the module's repository and its release |
| `dry-run` | `publish` | `false` | decide and log the records, write nothing |

| Output | Commands | |
|:-------|:---------|:--|
| `decision` | all | `publish`, `unchanged`, `history` or `skip` (publish: see below); `pass` or `refuse` (check); `link` or `none` (link) |
| `changed` | all | whether this run wrote a catalog commit; `false` for `check` and `link` |
| `catalog-commit` | `publish` | catalog commit that holds the records; empty when none |
| `catalog-tag` | `publish` | catalog tag of the release, `<name>--vX.Y.Z`; empty when none |
| `card-path` | `check`, `publish` | `catalog/<name>/index.json`; empty for a module that is not public |
| `history-path` | `publish` | `history/<name>/<tag>.json`; empty for a module that is not public |
| `link` | `link` | the ref of the module, one JSON object of `#VanityRef`; empty when there is none |
| `module` | `check`, `link`, `publish` | module path, e.g. `go.octolab.org/toolset/indexit` |
| `name` | `check`, `publish` | short name in the showcase |
| `entry-path` | `check`, `publish` | `modules/<module path>.json` |

The step summary opens with every warning of the run under `Needs
attention`, then shows the module, the decision, the scope, the package
count and the tag, and the card a publication writes. A publication also
logs and summarizes the showcase with its entry: how many modules publish
themselves and which are still seeds (`version: null`) waiting for their
first release.

## ✅ Check before the tag

`command: check` runs on the working copy as it is, before the tag exists,
and writes nothing; CI runs it on every pull request and push to `main` with
the patch after the latest stable tag (the first release, `v0.1.0` or
`vN.0.0`, when there is none), and the maintainer runs it with the
tag a release will get before every tag. It prints the module's entry with
the version of `tag` and a preview of the card: `repository_id`, `repository`,
`project` (with `name`), `thumb`, `module`, `main_packages` and `packages`,
made by the code `publish` writes them with, without the fields a release
fills (`profile`, `written_by`, `neighbors`, `tag`, `sha`, `published_at`,
`slogan`, `links`). Then one line per problem, a field and its class:

```text
warning: maintainer: project.kind: warning no-declaration
warning: maintainer: thumb: warning no-file
admission: not checked: no token of the catalog
ownership: maintainer: yours
```

A warning doesn't stop anything. A form error, such as two `kind--` topics,
refuses, after a count of the topics (`topics: 3 of 20 taken; …`), and so do
a tag that breaks the major version rule, a prerelease tag, a module path
that is not a Go module path with a host and, given the catalog token, a
repository `PUB_VANITY` doesn't admit. Whose the name is in the showcase,
`check` reads in its [`ownership.yml`](#-ownershipyml): without a token from
a public showcase, else with the token it has. `<name>: yours` and `<name>:
free, claimed by the first publication; a maintainer can reserve it now`
pass; `<name>: held by <owner/repo> (repository <id>)` refuses; a file it
cannot read is a warning, `not checked: ownership.yml of <showcase> is not
readable`, never a silent pass, and so is a readable showcase without the
file, `<showcase>: ownership.yml is missing; every showcase holds its names
in it`. `check` takes the host of `go.mod` as it
is: `publish` holds it to the site of the showcase. `publish` would write
the same fields as `null` with the same warning: a text never stops a
release.

To group modules, add one `series--<slug>` topic alongside `family--<family>`.
To link guides for people or agents, put one or both paths in
`.github/hugs.json`, for example
`{"guides":{"human":"docs/","agent":"docs/agents/"}}`. Paths are relative
to the project’s HTTPS website. `check` reads the working copy and
`publish` reads the release commit. Upgrade Hugs and the showcase’s
`vet` before a publisher uses either optional field of contract 1.

Outside a workflow: `npx --yes github:octomation/vanity-action#v0.4.0 check --tag vX.Y.Z`
(see [the command line](#-the-command-line)).

## 🔁 Describe once, locally

`describe` is no longer a command of the action and runs on no schedule. It
stays on the command line for the initial fill of a showcase: over a
checkout of the showcase, with its `hugs.json`, it writes a `derived` card
and the version files for every public module without a `published` card,
with the neighbours from the files that `link --hub` of the other channels
printed, and leaves `published` cards alone; a maintainer commits the
result:

```bash
GITHUB_TOKEN="$(gh auth token)" npx --yes github:octomation/vanity-action#v0.4.0 \
  describe --hub ../vanity --catalog-repository octolab/vanity \
  --links brew.json --links install.json --links skills.json --out out
```

The repository of a card is found by its `repository_id`, which a rename
keeps; a module with no card yet, by the repository its entry names, which
GitHub answers with its id. A name without a line in `ownership.yml` gets
one for the repository of its card; a name another repository's line
holds fails that module alone; a broken `ownership.yml` stops `describe`
before anything is written, and a missing one is seeded from the
`repository_id` of the cards, version files and marks. A name it leaves
without a line (a private module, a revoked or failed one) is named in a
warning, `<name> has records but no line in ownership.yml; the check of
the showcase refuses it until a maintainer adds the line`. `describe` reads no gate: `PUB_VANITY` admits
publishers, and `describe` publishes nothing of theirs. A card updates without a release by running the workflow `Hubs` by
hand: the same tag is published again.

## 🗑️ Revoke a module

```sh
node skills/vanity-action/scripts/revoke.mjs <name>... --catalog <owner/name> --reason <text> [--hub <dir>] [--dry-run] [--no-push] [--check <cmd>]
```

run with the owner's `gh`, deletes the card, its picture and the version
files in one commit to the showcase, keeps the entry so the import path still resolves, and writes the
mark `revoked/<name>.json`: the site hides the module and `publish` refuses
it. `--catalog` names the showcase and is required. The showcase is checked
before the push (`--check`, by default `vanity-action vet` of the skill's
version); a second run finishes an interrupted one. `--hub <dir>` names a
checkout of the showcase: on `main`, with an origin that fetches from and
pushes to the repository of `--catalog` on github.com, and no other commits
ahead of it, or nothing is done; without it the script clones the showcase
into a temporary folder. `--dry-run` prints the plan (the files removed,
the commit message) and changes nothing: no fetch, no merge, no write.
`--no-push` commits locally and does not push; a later run pushes the
commit. The mark carries the module's `repository_id`: its card's, or, for a
private module, the id GitHub gives the repository of its entry.

Revoke does not touch `PUB_VANITY`: the gate admits repositories, not
modules. Whether the publisher stays admitted is the owner's separate
decision; revoke prints the command that removes its key and does not run
it, since that stops every module of the repository, not only the revoked
one. While the repository stays admitted, the mark keeps the module out all
the same: `publish` refuses a revoked name, and `vet` refuses a card next to
a mark.

Revoke does not free the name either: its line of `ownership.yml` stays,
and `vet` requires it while the mark is there. Removing the line frees the
name, a maintainer's commit of its own.

## 📜 What a module promises

A module in a vanity showcase keeps these promises; the action checks the
first three on every release:

1. Its module path is under the host of the showcase's site (`go.octolab.org`
   for octolab/vanity), declared by the `go.mod` at the root of its
   repository; no other project or template declares it. Only root modules
   are published.
2. A release is an annotated tag `vX.Y.Z` signed by a key of the tagger's
   GitHub account, so GitHub verifies it, on the released commit. Its major
   version follows Go's rule: v0 and v1 for a path without a suffix, vN for
   a path ending in `/vN`. Prereleases `vX.Y.Z-…` are not published: the run
   ends green with a notice.
3. A published release is frozen: its commit, scope and packages never
   change in the showcase. A fix is a new version.
4. Published tags are never deleted or moved, in the module's repository as
   in the showcase (a tag ruleset where the plan allows it).

## ⚙️ What the action does

1. Checks the inputs (exit 2 on a usage error) and that `go` and `git` are
   on `PATH`; a prerelease tag ends here, successfully, as `skip`.
2. Reads the repository (id, default branch, visibility, topics,
   description, homepage, flags, license) and the tag's GitHub release with
   `github-token`, and requires the id to be the workflow's and the release
   tag to be annotated, signed, verified by GitHub and to point at the
   checked out commit. A tag without a GitHub release is published, with
   the release fields of the card `null` and a warning.
3. Lists the packages from a fresh copy of the commit's tracked files, not
   from the working directory: build outputs, untracked or modified files
   don't count, `export-ignore`'d ones do. A directory is a package when it
   holds a Go file some build includes, whatever the runner's GOOS, GOARCH
   or cgo; `testdata`, `vendor`, `_*`, `.*`, symbolic links and nested
   modules are skipped. The module path comes from `go.mod`.
4. Reads `hugs.json` of the showcase on its `main` through the API: no
   file, a type other than `vanity`, a `schema` lower than the contract the
   action writes, or no `site` of the form `https://<host>` refuses, before
   anything is written. A module that has nothing to do with the showcase
   ends here with a warning, as `skip`, before the release tag is checked:
   a module path outside the host of `site`, or the module path of the
   template this repository was generated from (GitHub's
   `template_repository`) while the showcase gives it to the template. So a
   project generated from go-module, go-service or go-tool keeps a green
   release until it declares a module of its own; then it publishes like
   any other.
5. Asks the gate: the showcase's organization variable `PUB_VANITY` must
   admit this repository, by its id. A refusal, or a gate that can't be
   read, fails the run before anything is written, a dry run too; see
   [The gate](#-the-gate). Whether the name is this repository's,
   [`ownership.yml`](#-ownershipyml) of the showcase says, read on the
   head the commit is built on, with the records below.
6. Checks the links of the other channels against the contract (see
   [Neighbours](#-neighbours)), reads the showcase's `main` and decides, in
   up to five attempts when `main` moves meanwhile:

| State of the showcase | Result |
|:--|:--|
| `<name>--vX.Y.Z` exists with the same release, nothing to change | `unchanged`: success, nothing written |
| `<name>--vX.Y.Z` exists with the same release; the card or its version file would change | `publish`: writes the card and the version file, no new tag |
| `<name>--vX.Y.Z` exists with another release, or off `main`; a version file of the tag with another commit | failure: the release is frozen |
| no entry, a seeded entry (`version: null`), or an older version | `publish`: writes the entry, the card and the version file, tags the commit |
| the same version on `main`, its tag missing | `publish` or `unchanged`: a repeat never tags the showcase; the version keeps its file of history |
| a newer version on `main` | `history`: writes the version file of this tag only, or `unchanged` when it is there as it is |
| a prerelease tag, or a release marked a draft or a prerelease | `skip`: success, a notice, nothing written |
| the module is revoked (`revoked/<name>.json`) | failure |
| the entry belongs to another repository or name | failure: a maintainer moves or renames it |
| the name's line of `ownership.yml` is another repository's | failure: `<name> is held by …; choose another name, or a maintainer moves the line` |
| no line of the name | the line is claimed in the same commit, with a notice |
| this repository's line under an old `owner/repo` | the label is rewritten in the same commit, with a notice |
| no `ownership.yml`, one that breaks its form, or a card or version file of the name of another repository than the line's (than this one, with no line yet) | failure: a maintainer fixes the showcase |
| the result breaks a rule of the showcase | failure, naming the rule |

"The same release" is the same name, module, version, source commit, scope
and packages. Branch, visibility and topics are repository metadata: they
change with the repository, never fail a retry, and the next release
refreshes them.

The catalog commit is made with GraphQL `createCommitOnBranch`, so GitHub
signs it as the token's App, `chore(<name>): publish vX.Y.Z`, with the source
commit, module, scope, card, version file and `Written-by:` in its body. The
writer is `octomation/vanity-action@v<version>`, the version of the action's
`package.json`, whatever ref the workflow pins. The tag is created only
after GitHub reports the commit verified.

## 📄 The entry

`modules/<module path>.json`, `#VanityEntry` of the contract, canonical
bytes: two-space JSON, keys in this order, ASCII, a final newline
(`JSON.stringify(entry, null, 2) + "\n"`):

```json
{
  "schema": 1,
  "name": "indexit",
  "module": "go.octolab.org/toolset/indexit",
  "repository": "https://github.com/octopot/indexit",
  "branch": "main",
  "visibility": "public",
  "scope": "all",
  "packages": [
    "",
    "/cmd/indexit",
    "/internal"
  ],
  "topics": [
    "go",
    "telegram"
  ],
  "version": "v0.4.0",
  "commit": "cbc7add36a6b87e57f0ee412626d91dd2d51d262"
}
```

| Key | Rule |
|:--|:--|
| `schema` | `1` |
| `name` | kebab-case segments joined by `/`: `^[a-z0-9]+(-[a-z0-9]+)*(/[a-z0-9]+(-[a-z0-9]+)*)*$`, at most 64 characters, unique in the showcase |
| `module` | the host of the showcase's site or a lowercase path under it; the entry's path is `modules/<module>.json` |
| `repository` | `https://github.com/<owner>/<name>`, the repository that publishes it |
| `branch` | the default branch |
| `visibility` | `public`, `private` or `internal` |
| `scope` | `all`, or `root` with `packages` `[""]` |
| `packages` | `""` (the root) first, then `/a/b` paths; unique, sorted by bytes, at most 5000 |
| `topics` | the repository topics, unique, sorted by bytes, at most 20 |
| `version` | `vX.Y.Z`, or `null` for a seeded entry |
| `commit` | the commit the packages were listed from |

The showcase as a whole: every file under `modules/` is a valid entry at its
own path, of a module of the host of its site; the root module, the host
itself, exists; no package path is listed by two entries, no entry renders
a page over another entry's package (the pages of an entry are its packages
and their parent directories inside the module), no name is used twice. The
action checks all of it on the result before it writes; the showcase checks
it again with `vet` before it deploys.

A catalog tag `<name>--vX.Y.Z` is always a valid git ref, and the tags of
any two names coexist: no name segment holds `--`, so no tag is a directory
of another (`a--v1.0.0` beside `a/b--v1.0.0`).

A private repository published with `packages: all` makes its package paths
public; `auto` publishes only the root of a private or internal one.

## 🪪 The card

`catalog/<name>/index.json` is the card of the module, `#VanityRecord` of
the contract of Hugs. Its common part, the core, is the same in every type
of showcase and is a pure function of what GitHub and the repository say;
vanity adds the module and its packages. The card holds facts only: the
site of the showcase makes the module's page and its `go install` or
`go get` commands from `module` and `main_packages`. Two profiles:

- `published`: written by `publish`, in the commit of the entry; the next
  release replaces it, and a run by hand on the same tag rewrites it
  (`publish` again); a tag repair or an older tag writes none.
- `derived`: written by `describe`, locally and once, for a module whose
  card `publish` didn't write: a seed, or a module published by v0.1.0.
  The module's next `publish` replaces it.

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
  "written_by": "octomation/vanity-action@v0.4.0",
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
| `project.kind`, `theme`, `family`, `status` | topics of the form `<axis>--<value>`: `kind--…`, `theme--…`, `family--…`, `status--…`, one value each, and the Template flag (`kind: template`); `status` is `active` without a topic; the Archived flag, not a topic, declares an archived project |
| `project.series` | optional `series--<slug>` topic within the family |
| `project.guides` | one or both guide paths, relative to the project’s HTTPS website |
| `project.archived`, `fork`, `upstream`, `license` | the repository's flags, the parent of a fork, the SPDX id |
| `neighbors` | the refs of the other channels of the release, from the input `links`; `[]` without them, see [Neighbours](#-neighbours) |
| `thumb` | `thumb.png` when `docs/public/thumb.png` at the tag is a PNG of 2400×1260 or 1200×630 of at most 2 MiB, written next to the card; else `null` |
| `module` | the module path, the entry's `module` |
| `main_packages` | the packages named `main` at the tag that a user installs: the module root and `cmd/<name>`, full paths, sorted; may be `[]` |
| `packages` | the packages of the module at the tag, full import paths, sorted, the module root first: the `packages` of the entry written with the card (with `packages: root`, the root alone) |

The file of each version, `history/<name>/<tag>.json`, is `#VanityVersion`:
`schema`, `type`, `profile`, `repository_id`, `tag`, `sha`, `published_at`,
`listed_at` (when the version appeared in the showcase, or `null`),
`slogan`, `links.release`, `notes`, `written_by`, `module` and
`main_packages` of that version. `notes` is `{ url, slogan }`, the release
note of the first `changelog` neighbour that names one, or `null`. The file
of the card's tag says what the card says.

For descriptive text and pictures, an invalid value becomes `null`. The run prints one line per field
and class, such as `thumb: form error wrong-size (1733x908)` or
`project.emoji: warning no-emoji`. Only `check` refuses those form errors.
Invalid series or guide declarations stop all three commands for the
affected module. The rules are the same in all hubs and the action
reproduces the cases of the shared specification in its tests
(`tests/spec.test.mjs`, data in `tests/spec/`).

The bytes are canonical: two-space JSON, keys in this order, every character
from U+007F on escaped as `\uXXXX`, a final newline. The contract is the
package of Hugs, copied into [`dist/schema/hugs/`](dist/schema/hugs/) without a
change, and the action checks with `cue vet` before it writes anything:
`publish` the card against `#VanityRecord`, the version file against
`#VanityVersion`, a new entry against `#VanityEntry` and the links against
`#Neighbor`, `link` its ref against
`#VanityRef`, `describe` the whole showcase. What fails writes nothing.

## 🤝 Neighbours

The `link` of each channel writes one ref into `.hub-links/<channel>.json`;
the job `links` of `cd.hub.yml` merges them into one JSON array
(`jq -c -s '.'`), which `publish` takes as `links`. Each element is a
`#Neighbor` of the contract: `type`, `showcase`, `name`, `tag` and the facts
of its type (`brew`: `package`, `service`; `changelog`: `notes`, `slogan`;
`install`: `since`, `platforms`; `skills`: `skills`; `vanity`: `module`,
`main_packages`). The card keeps them as `neighbors`, in their order:

- an empty input: the card has no neighbours, and a warning says so;
- not JSON, or not an array (such as the object `{ <channel>: <link> }` of
  the previous frame): the publication is refused;
- a link of a form the contract does not know, or a second link of one type
  and showcase: the publication is refused, before anything is written;
- the link to this showcase itself is dropped, with a notice.

The ref of the `changelog` neighbour also gives the `notes` of the version
file.

## 🚧 The gate

The showcase admits publishers by one organization variable of its owner,
`PUB_VANITY`, shared with the showcase repository alone: a JSON object of
repository id to `owner/repo`. A repository is admitted when its id is a
key; that is the whole check. One key admits every module of the
repository. The value is for the people who read the variable and decides
nothing: a moved or renamed repository keeps its id and stays admitted,
and a value that no longer names it only brings a warning that suggests
updating it.

```json
{"123456789": "octolab/pkg", "865234102": "octopot/indexit"}
```

The gate holds no module names, and never reads or writes
[`ownership.yml`](#-ownershipyml), the file of the showcase that says
which repository holds which name. `publish` reads it on the showcase it
is about to write, so an admitted repository can't take a name the
showcase holds for another one; an entry name is one module's, and the
module of an entry stays with the repository the entry names.

The action reads it with the catalog token, so the App needs the repository
permission **Variables: read** and the token is minted without `permission-*`
inputs. A refusal names its cause and ends with the command that fixes it:

```text
octolab/vanity does not admit octopot/indexit (repository 865234102). The owner admits it: id="$(gh api repos/octopot/indexit -q .id)" && v="$(gh variable get PUB_VANITY --org octolab)" && v="$(printf '%s' "$v" | jq -ce --arg id "$id" --arg r octopot/indexit '…')" && gh api -X PATCH orgs/octolab/actions/variables/PUB_VANITY -f value="$v" && gh variable get PUB_VANITY --org octolab | jq -e --arg id "$id" '.[$id] != null'. Then run the job again.
```

An owner of the showcase's organization runs it with their own `gh`; it adds
the pair `{"<id>": "owner/repo"}` and reads the variable back to confirm the
key is there. Its `jq` fails, and nothing is written, unless every key of
the variable is a repository id and every value a string: it never adds a
pair to a gate of the earlier form. Run again for an admitted repository,
it brings the value up to date. Then rerun the failed job:
`gh run rerun <run-id> --failed`. Other refusals:

- `PUB_VANITY: a key is not a repository id; the gate is {"<repository id>": "owner/repo"}`:
  the variable is of the earlier form, module name to id, or broken; the
  owner rewrites it. The messages about the variable are fixed: they never
  show a key or a value of it;
- `is claimed by`, `name <name> is taken by both`: the module or its name
  belongs to another repository in the showcase; set the `name` input, or a
  maintainer moves the module;
- `<name> is held by <owner/repo> (repository <id>) in ownership.yml`: the
  line of the name is another repository's; choose another name, or a
  maintainer moves the line;
- `cannot read the organization variables` (401, 403): grant the App
  Variables: read, mint the token without `permission-*`, or wait out a rate
  limit;
- `not readable (404)`, `could not be read`: install the App on the
  showcase, or run the job again. The gate never publishes unchecked.

The gate states intent and stops mistakes. It is not an access boundary:
anyone who can mint a token for the showcase can write past it, and the
showcase checks every publication again before it deploys.

## 📒 ownership.yml

The names the showcase holds, one line per name, at its root and in its
history, like a `CODEOWNERS` that says who holds which name:

```yaml
cli: {"175062925": "octolab/cli"}
ecosystem/tablo: {"203407151": "octopot/tablo"}
maintainer: {"325270885": "octomation/maintainer"}
```

The name is the module's name, as in `catalog/<name>/`, never the import
path; the key is the repository id, the value its `owner/repo` for the
reader. Nothing else is in the file: no comments, no blank lines, no
indentation; the lines are sorted bytewise by name, every name once, and
the file ends with a newline. An empty file holds no names. It is valid
YAML, read by this line grammar alone: a line that breaks it refuses with
its number, `ownership.yml:<n>: expected <name>: {"<repository id>":
"owner/repo"}`, `ownership.yml:<n>: <name> is out of order; lines are
sorted by name` or `ownership.yml:<n>: <name> appears twice`.

- **The first publication claims the name.** `publish` adds the line, in
  sorted place, in the same commit as the records, with the notice
  `<name>: claimed in ownership.yml for <owner/repo> (repository <id>)`.
  A publication by the id of the line goes on, and rewrites a stale
  `owner/repo` in the same commit; a line of another id refuses.
- **A maintainer reserves a name** by adding its line by hand, in a commit
  of its own, before the module publishes.
- **Only removing the line frees a name.** A revocation does not: the mark
  keeps the module out, and the line stays.
- **The check holds the records to it.** `vet` refuses a showcase without
  the file (`ownership.yml is missing; every showcase holds its names in
  it`; an empty file holds no names), a name with records (an entry, a card, a version file, a mark) and
  no line (`<name> has records but no line in ownership.yml`), and a record
  whose `repository_id` is not the line's (`<path>: repository <id> does
  not hold <name>; ownership.yml gives it to <owner/repo> (<id>)`). A line
  without records is a reservation.
- **The gate does not read it.** `PUB_VANITY` admits repositories; the
  file says which names they hold.

## 🏠 What a showcase repository provides

- **`hugs.json`** at its root, the configuration of the showcase:

  ```json
  {"schema": 1, "type": "vanity", "site": "https://go.octolab.org"}
  ```

  `type` is `vanity`, `schema` the highest number of the contract it
  accepts, `site` its site, `https://<host>` without a path. The host of
  `site` is the host of every module of the showcase, and the showcase
  holds the root module entry of that host, `modules/<host>.json`.
- **`ownership.yml`** at its root: the names it holds, one line each
  ([above](#-ownershipyml)), seeded from its records before the showcase
  takes v0.3.0.
- **A branch `main`** that the action commits to and tags.
- **The check.** Entries, cards, version files and marks follow the
  contract of Hugs, `dist/schema/hugs/`. One command, pinned by the commit of
  the tag of the action version the showcase takes, checks the whole
  showcase: `hugs.json`; no `cards/` of the previous layout; every record
  against the definition of its place; canonical ASCII bytes of every
  record and `thumb.png` next to a card exactly when it says so; the
  invariants of the entries; and the agreement of the records (the card's
  directory and name, its entry, one card per module, a card only for a
  public module, the card's tag not newer than the entry's version and, at
  that version, its commit and packages, a version file next to its card,
  of the same repository and, at the card's tag, equal to it, a mark with
  its entry and without a card), and `ownership.yml`: every name with
  records has its line, and every card, version file and mark carries the
  line's `repository_id`. It names a card of a newer contract than
  the one it reads, and a file under `catalog/` or `history/` that is no
  record. So one module name belongs to one `repository_id`. It reads no
  gate: `PUB_VANITY` admits publishers, and is read where a publication is
  judged, never by a check of the whole showcase:

  ```sh
  npx --yes github:octomation/vanity-action#v0.4.0 vet .
  ```

  It prints `OK <N> records`, or one line per problem and exit 1, and
  warns about a card whose version has no file of history.
- **The gate**, `PUB_VANITY`, above: the repositories allowed to write
  `modules/<module path>.json`, `catalog/<name>/index.json`,
  `catalog/<name>/thumb.png` and `history/<name>/<tag>.json`.
- **A GitHub App** installed on the showcase, with Contents: write and
  Variables: read; its key is available to the modules as secrets.

## ⬆️ From v0.2.3

v0.3.0 is a new minor, since it breaks: `PUB_VANITY` admits publishers, nothing else.

- The gate is `{"<repository id>": "owner/repo"}`, one key per publishing
  repository, whatever modules it publishes; the value is for the reader
  and decides nothing. The earlier form, module name to id, is refused with
  a fixed message, and `publish` of an older version refuses the new form.
  So the switch is one step: the owner rewrites the variable together with
  moving the publishers to v0.3.0, with the one-liner of
  [the release note](https://vanity-action.octolab.org/changelog/v0.3.0/)
  that turns a gate of the earlier form into the new one.
- `vet` no longer reads `PUB_VANITY`: the showcase's check holds one module
  name to one `repository_id` on its records, whatever the gate. Drop the
  variable from the environment of the step that runs it.
- The showcase holds [`ownership.yml`](#-ownershipyml), seeded from its
  records before a publisher takes v0.3.0: `publish` refuses a showcase
  without it, and `vet` a name with records and no line. The first
  publication of a name claims its line.
- `describe` takes no `--gate`: a module with no card is found by the
  repository its entry names. `revoke.mjs` no longer edits the variable; it
  prints the command that removes a repository's key.

## ⬆️ From v0.2.2

v0.2.3 is a patch that breaks, as the series may before 1.0 while the
contract settles: the action writes the facts of a module by contract 1 of
Hugs, and the site of the showcase makes every page and command from them.

- The card is `catalog/<name>/index.json` instead of `cards/<name>/index.json`,
  its picture next to it. The card and the version file carry `type` and
  `written_by` instead of `publisher`; the card carries no `link`, the
  version file no `install`; `neighbors` is an array of the refs of the
  other channels, and the input `links` is that array.
- The showcase moves first. Its owner adds `hugs.json` at the root
  (`{"schema": 1, "type": "vanity", "site": "https://<host>"}`) and moves
  the pin of its check to `vanity-action vet` of v0.2.3. `publish` of
  v0.2.3 refuses a showcase without `hugs.json`. There is no rewrite: `vet`
  refuses a showcase that still has `cards/`, and a record of the previous
  form does not pass the contract.
- Then each module moves its pin to v0.2.3 (run the skill again with
  `--catalog-repository`, or take Dependabot's update) and publishes its
  current version again: its `Hubs` workflow by hand. That writes the new
  card and version file. `link` needs `catalog-repository` now,
  and the step `Merge the links` of `cd.hub.yml` gives an array: the skill
  replaces the step of the previous frame.
- `vanity-action rewrite`, the bundle `vet.mjs` and `schema/vanity.cue` are
  gone; `link --hub` and `describe` need `--catalog-repository`, and
  `revoke.mjs` needs `--catalog`.

## ⬆️ From v0.2.1

v0.2.2 was a patch that broke: the card carried `packages` and its own
`link`, and the version file `install`. The showcase moved with
`vanity-action rewrite`. v0.2.3 supersedes it: the card carries no `link`
and the version file no `install`, and `rewrite` is gone; move straight to
v0.2.3 as "From v0.2.2" above says.

## ⬆️ From v0.2.0

- The input `source-tag` is gone: the action reads only `tag`. A workflow
  that still passes it gets the runner's warning about an unexpected input.
- An empty `tag` of `publish` and `link` is the latest stable GitHub
  release of the repository, never the ref the workflow runs on.
- The decisions of `publish` are those of every hub action: `republish` is
  `publish`, `published` is `unchanged`, and `catalog-commit` is empty when
  nothing was committed. `changed` is set for `check` and `link` too.
- The links of the other hubs followed the rules every hub shared then; the
  contract of Hugs replaces them in v0.2.3 (see [Neighbours](#-neighbours)).
  `link --hub` gives one link per repository, the main module's.

## ⬆️ From v0.1.0

v0.2.0 is a minor release: the publication moves into the hubs' workflow,
and the showcase admits a module before it writes anything.

- Run the skill: it writes `cd.hub.yml` with the vanity regions, the job
  `hub` in the release workflow and the check in CI, and names the old job
  that called the action; remove that job.
- The showcase admits a module by `PUB_VANITY`, an organization variable of
  the showcase's owner; the catalog token needs Variables: read, and each
  module is admitted once.
- `command: entry` is `check` now, with the card's preview; the decisions
  `tag` and `backport` are gone (a repeat never tags the showcase, an older
  version writes its file of history).
- `tag` replaces `source-tag`. `check` without a tag checks the next patch,
  or the first release.
- `publish` takes `links`, writes the card and the file of the version, and
  refuses a revoked module; new outputs: `card-path`, `history-path`, and
  `link` of `command: link`.

## 🧑‍🔧 The command line

```bash
npx --yes github:octomation/vanity-action#v0.4.0 check --tag vX.Y.Z \
  [--path DIR] [--name NAME] [--packages auto|all|root] [--repository OWNER/NAME] \
  [--catalog-repository OWNER/NAME]
```

prints what `command: check` prints for the working copy at `--path`; the
repository defaults to `GITHUB_REPOSITORY`, then to the GitHub `origin` of
the checkout, and is read with `GITHUB_TOKEN` when it is set. With
`--catalog-repository` it also says whose the name is in `ownership.yml` of
that showcase, and without it prints `ownership.yml is not checked: no
catalog-repository`; it never asks the gate.

```bash
npx --yes github:octomation/vanity-action#v0.4.0 entry --path . \
  [--name NAME] [--packages auto|all|root] [--repository OWNER/NAME] \
  [--branch B] [--visibility V] [--topics a,b] [--commit SHA] [--version vX.Y.Z]
```

prints the canonical entry of the module at `--path`: the root of a git
checkout, listed at `--commit` (HEAD by default), or a plain directory with
`--commit`. Metadata not given on flags comes from the repository with
`GITHUB_TOKEN`; `--repository` defaults to `GITHUB_REPOSITORY`, then to the
GitHub `origin`, `--name` to
the repository name, `--version` to `null`.

```bash
npx --yes github:octomation/vanity-action#v0.4.0 vet [<showcase dir>]
```

checks a showcase checkout, as above: `hugs.json`, no `cards/`, every record
against the contract, the bytes, the pictures, the entries, the agreement of
the records, a card of a newer contract, a stray file under `catalog/` or
`history/`; it reads no gate. It refuses a directory without `hugs.json` or
`modules/`.

```bash
npx --yes github:octomation/vanity-action#v0.4.0 link --tag vX.Y.Z --catalog-repository OWNER/NAME \
  [--path DIR] [--name NAME] [--repository OWNER/NAME] [--link-file FILE]
npx --yes github:octomation/vanity-action#v0.4.0 link --hub <showcase dir> --catalog-repository OWNER/NAME
```

prints the ref of the module at the tag for the showcase of
`--catalog-repository`, `#VanityRef`:

```json
{
  "type": "vanity",
  "showcase": "octolab/vanity",
  "name": "maintainer",
  "tag": "v0.6.2",
  "module": "go.octolab.org/toolset/maintainer",
  "main_packages": [
    "go.octolab.org/toolset/maintainer"
  ]
}
```

or, with `--hub`, the refs of every public card of a showcase checkout by
repository id, for the initial fill of the other channels. Several modules
of one repository give one link, the main module's: the module whose name is
the repository's name (ASCII case ignored), else the one with the newest
tag, a tie by name; a notice names the others.

```bash
npx --yes github:octomation/vanity-action#v0.4.0 core <snapshot dir>...
```

prints the core block and its diagnostics for a snapshot in the layout of
the shared specification (`repo.json`, `release.json`, `README.md`,
`thumb.png`). Exit codes: 0 done, 1 refused, 2 usage.

<p align="right">made with ❤️ for everyone by <a href="https://www.octolab.org/">OctoLab</a></p>
