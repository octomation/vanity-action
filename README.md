# 🤴 Vanity action

A GitHub Action that publishes a Go module's release to a catalog of import
paths, such as [octolab/vanity](https://github.com/octolab/vanity) behind
`go.octolab.org`. CI runs `check` to show what the module's card will say; a
stable release tag runs `publish`, which writes the module's entry, card and
version file into the catalog in one GitHub-signed commit.

On a release, `publish` lists the module's packages at the released commit and
writes its entry, `modules/<module path>.json`, its card,
`cards/<name>/index.json` with the module's picture, its packages, its own
link (the page and the `go install` or `go get` commands) and the links of
the other hubs, and the file of the version, `history/<name>/<tag>.json`,
with the commands that install that version, in one
commit tagged `<name>--vX.Y.Z`, once the catalog's `PUB_VANITY` admits the
module. `link` tells the other hubs where the module's page is and how to
install it. The module lives and changes in its own repository; the catalog
renders the `go get` and `godoc` pages from the entries, and its site from
the cards and the version files.

📚 The documentation is at <https://vanity-action.octolab.org/>: a quick
start, the guides, the reference and the changelog.
<!-- 🤴 Publish Go modules to go.octolab.org through octolab/vanity. -->

## 🔌 Connect a module

The skill [`skills/vanity-action`](skills/vanity-action/SKILL.md) connects a
repository in one run: it inserts the hubs' common block and the vanity
block into `AGENTS.md`, puts the vanity regions into
`.github/workflows/cd.hub.yml`, the job `hub` into the release workflow and
the vanity check into CI, names what the people still have to do and shows
the `check` to run. Until the skills hub serves it, copy it from the tag with
one command:

```bash
curl -sSfL https://github.com/octomation/vanity-action/archive/refs/tags/v0.2.2.tar.gz \
  | tar -xz -C ~/.claude/skills --strip-components=2 vanity-action-0.2.2/skills/vanity-action
```

then ask the agent to connect the module, or run
`node ~/.claude/skills/vanity-action/scripts/connect.mjs` in the repository.
The skill also holds `scripts/revoke.mjs`, which an owner of the catalog's
organization runs to take a module out of the catalog.

## 🚀 Publish from a module

The hubs share one workflow in the module's repository,
`.github/workflows/cd.hub.yml` (template:
[`templates/cd.hub.yml`](skills/vanity-action/templates/cd.hub.yml)). The
release workflow calls it after the release, and it runs by hand to publish
a tag again. Its job `links` runs each hub's `link`, and each hub has its own
publishing job. Vanity's part:

```yaml
      # hub:link:vanity v1
      # link lists the module's packages with the go of the runner
      - name: Set up Go for vanity
        continue-on-error: true
        uses: actions/setup-go@d8cbb8045d7f43706b9177cceb36c1f91a6644d5 # v7.1.0
        with:
          go-version-file: go.mod
          cache: false
      - name: Link vanity
        continue-on-error: true
        uses: octomation/vanity-action@v0.2.2
        with:
          command: link
          tag: ${{ needs.tag.outputs.tag }}
          link-file: .hub-links/vanity.json
          packages: all
      # /hub:link:vanity
```

and the job `vanity`
([`templates/publish.vanity.yml`](skills/vanity-action/templates/publish.vanity.yml)):
checkout of the tag, Go, the catalog token of the GitHub App, then

```yaml
      - uses: octomation/vanity-action@v0.2.2
        with:
          command: publish
          tag: ${{ needs.tag.outputs.tag }}
          links: ${{ needs.links.outputs.links }}
          token: ${{ steps.token.outputs.token }}
          catalog-repository: octolab/vanity
          packages: all
          # name: ecosystem/tablo # when the repository name is taken or doesn't fit
```

The inputs are what only a Go module has, `name` and `packages`, and where
it goes. Everything the card shows comes from the repository itself: its
description, website, topics and license on GitHub, `README.md` and
`docs/public/thumb.png` at the tag, the name of the tag's GitHub release.
The common block of `AGENTS.md` lists what to keep in order.

The action runs on the runner's own Node.js and needs `go` and `git` on
`PATH`: Go 1.21 or later works, the module's `go` directive doesn't matter
and nothing is downloaded but `cue` v0.18.0, checked by its sha256, when the
runner has no `cue` of that version. Pin the action to the commit of a
release tag, with the version in a comment, `@<sha> # vX.Y.Z`: the skill
writes the pin, and Dependabot proposes the next one. Credentials that exist
but can't write to the catalog, or can't read its variables, fail the job
loudly.

To publish a tag again, re-run the job, or run the workflow `Hubs` by hand
with the tag (empty: the latest stable release): the same tag is published
again, the card and its version file follow what GitHub tells now; an older
tag writes only the file of that version.

| Input | Commands | Default | |
|:------|:---------|:--------|:--|
| `command` | | `publish` | `check`, `link` or `publish` |
| `name` | all | repository name | short name in the catalog, kebab-case segments joined by `/` (`indexit`, `ecosystem/tablo`), unique; the catalog tag is `<name>--vX.Y.Z` |
| `packages` | all | `auto` | `all`, `root`, or `auto`: all in a public repository, root only in a private or internal one |
| `tag` | all | | the release tag, `vX.Y.Z`. `publish` and `link`: the released tag, checked out; empty means the tag of the latest stable GitHub release of the repository, neither a draft nor a prerelease, read from the API, never the ref the workflow runs on. `check`: the tag the release will get; empty means the patch after the latest stable one, or the first release when there is none: `v0.1.0`, `vN.0.0` for a module path that ends in `/vN` |
| `links` | `publish` | | the links of the other hubs, `needs.links.outputs.links`; the card keeps the declared neighbours only, see [Neighbours](#-neighbours) |
| `link-file` | `link` | | the file `link` writes the link to; no link, no file |
| `catalog-repository` | `check`, `publish` | | the catalog, `owner/name`, e.g. `octolab/vanity`; required by `publish` |
| `token` | `publish`; `check` optionally | | token with contents write access to the catalog; it also reads `PUB_VANITY`, so mint it without `permission-*` inputs. `check` checks the admission only with it |
| `source-sha` | `publish` | | optional commit the workflow released; must be the checked out commit |
| `github-token` | all | `github.token` | token that reads the module's repository and its release |
| `dry-run` | `publish` | `false` | decide and log the records, write nothing |

| Output | Commands | |
|:-------|:---------|:--|
| `decision` | all | `publish`, `unchanged`, `history` or `skip` (publish: see below); `pass` or `refuse` (check); `link` or `none` (link) |
| `changed` | all | whether this run wrote a catalog commit; `false` for `check` and `link` |
| `catalog-commit` | `publish` | catalog commit that holds the records; empty when none |
| `catalog-tag` | `publish` | catalog tag of the release, `<name>--vX.Y.Z`; empty when none |
| `card-path` | `check`, `publish` | `cards/<name>/index.json`; empty for a module that is not public |
| `history-path` | `publish` | `history/<name>/<tag>.json`; empty for a module that is not public |
| `link` | `link` | the link as JSON; empty when there is none |
| `module` | `check`, `publish` | module path, e.g. `go.octolab.org/toolset/indexit` |
| `name` | `check`, `publish` | short name in the catalog |
| `entry-path` | `check`, `publish` | `modules/<module path>.json` |

The step summary shows the module, the decision, the scope, the package
count and the tag, and the card a publication writes. A publication also
logs and summarizes the catalog with its entry: how many modules publish
themselves and which are still seeds (`version: null`) waiting for their
first release.

## ✅ Check before the tag

`command: check` runs on the working copy as it is, before the tag exists,
and writes nothing; CI runs it on every pull request and push to `main` with
the patch after the latest stable tag (the first release, `v0.1.0` or
`vN.0.0`, when there is none), and the maintainer runs it with the
tag a release will get before every tag. It prints the module's entry with
the version of `tag` and a preview of the card: `repository_id`, `repository`,
`project` (with `name`), `thumb`, `module`, `main_packages`, `packages` and
`link` with the commands of `tag`, made by the code `publish` writes them
with, without the fields a release fills (`profile`, `publisher`, `tag`,
`sha`, `published_at`, `slogan`, `links`). Then one line per problem, a
field and its class:

```text
warning: maintainer: project.kind: warning no-declaration
warning: maintainer: thumb: warning no-file
admission: not checked: no token of the catalog
```

A warning doesn't stop anything. A form error, such as two `kind--` topics,
refuses, after a count of the topics (`topics: 3 of 20 taken; …`), and so do
a tag that breaks the major version rule, a prerelease tag, a module outside
`go.octolab.org` and, given the catalog token, a name `PUB_VANITY` doesn't
admit. `publish` would write the same fields as `null` with the same warning:
a text never stops a release.

Outside a workflow: `npx --yes github:octomation/vanity-action#v0.2.2 check --tag vX.Y.Z`
(see [the command line](#-the-command-line)).

## 🔁 Describe once, locally

`describe` is no longer a command of the action and runs on no schedule. It
stays on the command line for the initial fill of a catalog: over a checkout
of the catalog, it writes a `derived` card and the version files for every
public module without a `published` card, with the links of the other hubs
from their files, and leaves `published` cards alone; a maintainer commits
the result:

```bash
GITHUB_TOKEN="$(gh auth token)" npx --yes github:octomation/vanity-action#v0.2.2 \
  describe --hub ../vanity --gate gate.json --links brew=brew.json --links install=install.json --links skills=skills.json --out out
```

The repository is found by its id, from the card or from `--gate`, never by
name. A card updates without a release by running the workflow `Hubs` by
hand: the same tag is published again.

## 🗑️ Revoke a module

```sh
node skills/vanity-action/scripts/revoke.mjs <name>... --reason <text> [--hub <dir>] [--dry-run] [--no-push] [--check <cmd>]
```

run with the owner's `gh`, takes the names out of `PUB_VANITY`, then
deletes the card, its picture and the version files in one commit to the
catalog, keeps the entry so the import path still resolves, and writes the
mark `revoked/<name>.json`: the site hides the module and `publish` refuses
it. The catalog is checked before the push (`--check`, by default
`vanity-action vet` of the skill's version); a second run finishes an
interrupted one. `--hub <dir>` names a checkout of the catalog: on `main`,
with an origin that fetches from and pushes to `octolab/vanity` on
github.com, and no other commits ahead of it, or nothing is done; without it
the script clones the catalog into a temporary folder. `--dry-run` prints
the plan (the change of `PUB_VANITY`, the files removed, the commit
message) and changes nothing: no fetch, no merge, no write. `--no-push`
commits locally and does not push; a later run pushes the commit.

## 📜 What a module promises

A module on `go.octolab.org` keeps these promises; the action checks the
first three on every release:

1. Its module path is its `go.octolab.org` URL, declared by the `go.mod` at
   the root of its repository; no other project or template declares it.
   Only root modules are published.
2. A release is an annotated tag `vX.Y.Z` signed by a key of the tagger's
   GitHub account, so GitHub verifies it, on the released commit. Its major
   version follows Go's rule: v0 and v1 for a path without a suffix, vN for
   a path ending in `/vN`. Prereleases `vX.Y.Z-…` are not published: the run
   ends green with a notice.
3. A published release is frozen: its commit, scope and packages never
   change in the catalog. A fix is a new version.
4. Published tags are never deleted or moved, in the module's repository as
   in the catalog (a tag ruleset where the plan allows it).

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
   A module that has nothing to do with the catalog ends here with a
   warning, as `skip`, before the release tag is checked: a module path
   outside `go.octolab.org`, or the module path of the template this
   repository was generated from (GitHub's `template_repository`) while the
   catalog gives it to the template. So a project generated from
   go-module, go-service or go-tool keeps a green release until it declares
   a module of its own; then it publishes like any other.
4. Asks the gate: the catalog's organization variable `PUB_VANITY` must
   admit the module's name for this repository's id. A refusal, or a gate
   that can't be read, fails the run before anything is written, a dry run
   too; see [The gate](#-the-gate).
5. Reads the catalog's `main` and decides, in up to five attempts when
   `main` moves meanwhile:

| State of the catalog | Result |
|:--|:--|
| `<name>--vX.Y.Z` exists with the same release, nothing to change | `unchanged`: success, nothing written |
| `<name>--vX.Y.Z` exists with the same release; the card or its version file would change | `publish`: writes the card and the version file, no new tag |
| `<name>--vX.Y.Z` exists with another release, or off `main`; a version file of the tag with another commit | failure: the release is frozen |
| no entry, a seeded entry (`version: null`), or an older version | `publish`: writes the entry, the card and the version file, tags the commit |
| the same version on `main`, its tag missing | `publish` or `unchanged`: a repeat never tags the catalog; the version keeps its file of history |
| a newer version on `main` | `history`: writes the version file of this tag only, or `unchanged` when it is there as it is |
| a prerelease tag, or a release marked a draft or a prerelease | `skip`: success, a notice, nothing written |
| the module is revoked (`revoked/<name>.json`) | failure |
| the entry belongs to another repository or name | failure: a maintainer moves or renames it |
| the result breaks a catalog rule | failure, naming the rule |

"The same release" is the same name, module, version, source commit, scope
and packages. Branch, visibility and topics are repository metadata: they
change with the repository, never fail a retry, and the next release
refreshes them.

The catalog commit is made with GraphQL `createCommitOnBranch`, so GitHub
signs it as the token's App, `chore(<name>): publish vX.Y.Z`, with the source
commit, module, scope, card and publisher in its body. The publisher is
`octomation/vanity-action@v<version>`, the version of the action's
`package.json`, whatever ref the workflow pins. The tag is created only
after GitHub reports the commit verified.

## 📄 The entry

`modules/<module path>.json`, canonical bytes: two-space JSON, keys in this
order, ASCII, a final newline (`JSON.stringify(entry, null, 2) + "\n"`):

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
  "version": "v0.4.1",
  "commit": "cbc7add36a6b87e57f0ee412626d91dd2d51d262"
}
```

| Key | Rule |
|:--|:--|
| `schema` | `1` |
| `name` | kebab-case segments joined by `/`: `^[a-z0-9]+(-[a-z0-9]+)*(/[a-z0-9]+(-[a-z0-9]+)*)*$`, at most 64 characters, unique in the catalog |
| `module` | `go.octolab.org` or a lowercase path under it; the entry's path is `modules/<module>.json` |
| `repository` | `https://github.com/<owner>/<name>`, the repository that publishes it |
| `branch` | the default branch |
| `visibility` | `public`, `private` or `internal` |
| `scope` | `all`, or `root` with `packages` `[""]` |
| `packages` | `""` (the root) first, then `/a/b` paths; unique, sorted by bytes, at most 5000 |
| `topics` | the repository topics, unique, sorted by bytes, at most 20 |
| `version` | `vX.Y.Z`, or `null` for a seeded entry |
| `commit` | the commit the packages were listed from |

The catalog as a whole: every file under `modules/` is a valid entry at its
own path, `go.octolab.org` exists, no package path is listed by two entries,
no entry renders a page over another entry's package (the pages of an entry
are its packages and their parent directories inside the module), no name is
used twice. The action checks all of it on the result before it
writes; octolab/vanity checks it again before it deploys.

A catalog tag `<name>--vX.Y.Z` is always a valid git ref, and the tags of
any two names coexist: no name segment holds `--`, so no tag is a directory
of another (`a--v1.0.0` beside `a/b--v1.0.0`).

A private repository published with `packages: all` makes its package paths
public; `auto` publishes only the root of a private or internal one.

## 🪪 The card

`cards/<name>/index.json` is the card of the module that the catalog's site
shows. Its common part, the core, is the same in all four OctoLab hubs and
is a pure function of what GitHub and the repository say; vanity adds the
module, its packages and its own link. Two profiles:

- `published`: written by `publish`, in the commit of the entry; the next
  release replaces it, and a run by hand on the same tag rewrites it
  (`publish` again); a tag repair or an older tag writes none.
- `derived`: written by `describe`, locally and once, for a module whose
  card `publish` didn't write: a seed, or a module published by v0.1.0.
  The module's next `publish` replaces it.

A module that is not public gets no card: the catalog is public.

The card may carry `neighbors`, what the other hubs said about the module
when it was published; see [Neighbours](#-neighbours).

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
| `project.kind`, `theme`, `family`, `status` | topics of the form `<axis>--<value>`: `kind--…`, `theme--…`, `family--…`, `status--…`, one value each, and the Template flag (`kind: template`); `status` is `active` without a topic; the Archived flag, not a topic, declares an archived project |
| `project.archived`, `fork`, `upstream`, `license` | the repository's flags, the parent of a fork, the SPDX id |
| `thumb` | `thumb.png` when `docs/public/thumb.png` at the tag is a PNG of 2400×1260 or 1200×630 of at most 2 MiB, written next to the card; else `null` |
| `module` | the module path, the entry's `module` |
| `main_packages` | the packages named `main` at the tag that a user installs: the module root and `cmd/<name>`, full paths, sorted; may be `[]` |
| `packages` | the packages of the module at the tag, full import paths, sorted, the module root first: the `packages` of the entry written with the card (with `packages: root`, the root alone); a page lists them as they are |
| `link` | the card's own link, the shape every hub shares and the one `link` prints for the neighbours: `url`, the module's page `https://<module path>/`, and `install`, `{ "id": "go-install", "command": "go install <package>@<tag>" }` for each of `main_packages` in order, or one `{ "id": "go-get", "command": "go get <module>@<tag>" }` when there is none; `@latest` on a derived card of a seed |

`packages` and `link` arrived in v0.2.2 within `schema: 1`; a reader of a
card of schema 1 takes them as optional and falls back to its own view when
they are missing. The file of each version, `history/<name>/<tag>.json`,
carries `install` in the same form: the commands that install exactly that
version, from its own `main_packages`. The rule of addresses and commands
is one module, `scripts/address.mjs`: the card, the version file, `link`,
`check`, `vet` and `rewrite` all use it, and it refuses any value outside
the forms of a module path, a package of that module or a stable tag before
it makes a command of it. The schema holds each command to its exact form,
so a reader of `schema/vanity.cue` alone may show it as it is.

A value that breaks its rule is `null`, and the run prints one line per field
and class, such as `thumb: form error wrong-size (1733x908)` or
`project.emoji: warning no-emoji`; `check` refuses the form errors, `publish`
and `describe` never do. The rules are the same in all hubs and the action
reproduces the cases of the shared specification in its tests
(`tests/spec.test.mjs`, data in `tests/spec/`).

The bytes are canonical: two-space JSON, keys in this order, every character
from U+007F on escaped as `\uXXXX`, a final newline. The action owns the
format, [`schema/vanity.cue`](schema/vanity.cue), and checks with `cue vet`
before it writes anything: `publish` the card against `#Card` and the
version file against `#History`, `describe` the whole catalog. What fails writes nothing.

## 🤝 Neighbours

The job `links` of `cd.hub.yml` runs each hub's `link` and merges the
links into one JSON object, `{ <channel>: <link> }`, which `publish` takes
as `links`. The four hub actions accept a link by the same rules:

- an empty input, not JSON or not an object: the card has no `neighbors`,
  and one warning says why;
- only the neighbours this catalog declares are kept, `brew`, `changelog`,
  `install` and `skills`; its own channel, an undeclared channel and an
  unknown field of a link go without a word;
- `url` is required: an `https://` URL, one line, at most 2048 characters;
  a link without a good one is dropped whole, with a warning;
- `install` is a list of `{ id, command }`: an element without a string
  `id` is dropped with a warning, one of an id outside the
  open list (`brew`, `curl`, `wget`, `go-install`, `go-get`, `claude`,
  `codex`, `skills`, `binary`) is skipped without a word, one of a known id
  with a command that is not one line of at most 512 characters is dropped
  with a warning; not a list, `install` is dropped with a warning;
- `life`, brew's commands of an installed package, is a list of
  `{ role, command }` read the same way: the roles `upgrade`, `remove`,
  `start` and `stop`, another one skipped without a word;
- the facts are optional, and a bad one is dropped alone, with a warning:
  `since` (a stable `vX.Y.Z` without leading zeros), `platforms`
  (`os/arch`, unique), `skills` (kebab-case, at most 64 characters,
  unique), `name`, `service` (a boolean), `service_url` and
  `slogan` (one line of at most 48 characters, without a single closing
  period);
- then the link is cut to the fields declared for its neighbour: `brew`
  `url`, `install`, `life`, `service`; `changelog` `url`, `slogan`; `install`
  `url`, `install`, `since`; `skills` `url`, `skills`.

A bad link never fails the publication. The release note of the
`changelog` neighbour is also the `notes` of the version file.

## 🚧 The gate

The catalog admits a module by one organization variable of its owner,
`PUB_VANITY`: a JSON object of module name, the entry's `name`, to the id of
the repository that releases it, shared with the catalog repository alone.
Keyed by the id, a moved or renamed repository stays admitted:

```json
{"pkg": 123456789, "indexit": 865234102, "ecosystem/tablo": 556677889}
```

The action reads it with the catalog token, so the App needs the repository
permission **Variables: read** and the token is minted without `permission-*`
inputs. A refusal names its cause and ends with the command that fixes it:

```text
octolab/vanity does not admit indexit from octopot/indexit. The owner admits it: id="$(gh api repos/octopot/indexit -q .id)" && v="$(gh variable get PUB_VANITY --org octolab)" && … && gh variable set PUB_VANITY --org octolab --visibility selected --repos vanity --body "$v" && gh variable get PUB_VANITY --org octolab | jq -e … Then run the job again.
```

An owner of the catalog's organization runs it with their own `gh`; it adds
the pair and reads the variable back to confirm it survived a concurrent
edit. Then rerun the failed job: `gh run rerun <run-id> --failed`. Other
refusals:

- `admits <name> for another repository`: the name belongs to someone else;
  set the `name` input, or the owner moves the name;
- `cannot read the organization variables` (401, 403): grant the App
  Variables: read, mint the token without `permission-*`, or wait out a rate
  limit;
- `not readable (404)`, `could not be read`: install the App on the catalog,
  or run the job again. The gate never publishes unchecked.

The gate states intent and stops mistakes. It is not an access boundary:
anyone who can mint a token for the catalog can write past it, and the
catalog checks every publication again before it deploys.

## 🏠 What a catalog repository provides

- **A branch `main`** that the action commits to and tags.
- **The schema.** Entries and cards follow `schema/vanity.cue` of the action
  version the catalog pins by the commit of its tag, with the version in a
  comment. One command
  checks the whole catalog: every entry, card, version file and mark, and
  the links between them (the card's directory and name, its entry, one card
  per module, a card only for a public module, the card's tag not newer than
  the entry's version, a version file next to its card, not newer than the
  entry's version and, at the entry's version, equal to a card of that
  version, a mark with its entry and without a card):

  ```sh
  cue vet -c schema/vanity.cue --with-context -l '"files"' -l filename \
    $(git ls-files 'modules/*.json' 'cards/*/index.json' 'history/*.json' 'revoked/*.json')
  ```

  The schema holds a card's `link` and the `install` of a version file to
  their exact commands, and the `packages` of a card of its entry's version
  to that entry's. A second command checks what CUE cannot see: canonical
  ASCII bytes of every record, `thumb.png` next to a card exactly when it
  says so; it holds the link and the packages of every card and the
  `install` of every version file to the rule of addresses and the entry
  once more and names the fix of each (`vanity-action rewrite --hub .`, or
  publish the module again); it refuses a directory without `modules/`:

  ```sh
  npx --yes github:octomation/vanity-action#v0.2.2 vet .
  ```

- **The gate**, `PUB_VANITY`, above, and publishers allowed to write
  `modules/<module path>.json`, `cards/<name>/index.json`,
  `cards/<name>/thumb.png` and `history/<name>/<tag>.json`.
- **A GitHub App** installed on the catalog, with Contents: write and
  Variables: read; its key is available to the modules as secrets.
## ⬆️ From v0.2.1

v0.2.2 is a patch that breaks, as the series may before 1.0 while the
contract settles: the card carries `packages` and its own `link`, and the
version file `install`.

- Breaking for a catalog: the schema of v0.2.2 requires `packages` and
  `link` on every card and `install` on every version file, and `vet`
  refuses one whose value is not what the rule of addresses and the entry
  give. The schema of v0.2.1 refuses the new fields. So a catalog moves in
  one commit: `vanity-action rewrite --hub .` writes the new fields in
  place and offline, the entries untouched, then the pin of its check and
  its copy of `schema/vanity.cue` move to v0.2.2.
- Breaking for a module: a catalog on v0.2.2 refuses a card written by
  v0.2.1 or older. Move the pin once the catalog has moved: run the skill
  again, or take Dependabot's update.
- `link` and the card's link are one code: the commands `link` prints are
  the card's. `link --hub` gives no link for a card in the folder of
  another name, with a notice.
- The links of the neighbours: `wget` is a known id, and brew's `life` is
  kept.

## ⬆️ From v0.2.0

- The input `source-tag` is gone: the action reads only `tag`. A workflow
  that still passes it gets the runner's warning about an unexpected input.
- An empty `tag` of `publish` and `link` is the latest stable GitHub
  release of the repository, never the ref the workflow runs on.
- The decisions of `publish` are those of every hub action: `republish` is
  `publish`, `published` is `unchanged`, and `catalog-commit` is empty when
  nothing was committed. `changed` is set for `check` and `link` too.
- The links of the other hubs follow the rules every hub shares (see
  [Neighbours](#-neighbours)), and `link --hub` gives one link per
  repository, the main module's.

## ⬆️ From v0.1.0

v0.2.0 is a minor release: the publication moves into the hubs' workflow,
and the catalog admits a module before it writes anything.

- Run the skill: it writes `cd.hub.yml` with the vanity regions, the job
  `hub` in the release workflow and the check in CI, and names the old job
  that called the action; remove that job.
- The catalog admits a module by `PUB_VANITY`, an organization variable of
  the catalog's owner; the catalog token needs Variables: read, and each
  module is admitted once.
- `command: entry` is `check` now, with the card's preview; the decisions
  `tag` and `backport` are gone (a repeat never tags the catalog, an older
  version writes its file of history).
- `tag` replaces `source-tag`, which still works. `check` without a tag
  checks the next patch, or the first release.
- `publish` takes `links`, writes the card and the file of the version, and
  refuses a revoked module; new outputs: `card-path`, `history-path`, and
  `link` of `command: link`.

## 🧑‍🔧 The command line

```bash
npx --yes github:octomation/vanity-action#v0.2.2 check --tag vX.Y.Z \
  [--path DIR] [--name NAME] [--packages auto|all|root] [--repository OWNER/NAME]
```

prints what `command: check` prints for the working copy at `--path`; the
repository defaults to `GITHUB_REPOSITORY`, then to the GitHub `origin` of
the checkout, and is read with `GITHUB_TOKEN` when it is set.

```bash
npx --yes github:octomation/vanity-action#v0.2.2 entry --path . \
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
npx --yes github:octomation/vanity-action#v0.2.2 vet [<catalog dir>]
```

checks the bytes, the links, the packages and the commands of a catalog
checkout, as above, and warns about a card whose version has no file of
history.

```bash
npx --yes github:octomation/vanity-action#v0.2.2 rewrite --hub <catalog dir>
```

writes the cards and the version files of a catalog checkout in the form of
this version, in place and without the network: each card of schema 1 gets
`packages` from its entry and its `link`, each version file its `install`;
every other field and file stays as it is, the entries byte for byte. It
leaves, and names on stderr, a card behind its entry (publish that module
again), a card in the folder of another name or without its entry, a card
of a newer schema, a folder that is no catalog name and anything that is not
a regular file or a directory: it follows no symbolic link, so it writes
nothing outside the catalog. Exit 1 when it left anything; run `vet` and
`cue vet` after it.

A card behind its entry has no packages to take: the catalog holds the
packages of the entry’s version only. So, before the catalog moves, publish
that module’s current version again with the action it still pins (its
`Hubs` workflow by hand with the entry’s tag); the card catches up, and then
`rewrite` gives it its packages and link. After the move, a module on the
older pin is refused, and only a publication with the new pin brings the
card up.

```bash
npx --yes github:octomation/vanity-action#v0.2.2 link --tag vX.Y.Z [--path DIR] [--link-file FILE]
npx --yes github:octomation/vanity-action#v0.2.2 link --hub <catalog dir>
```

prints the link of the module at the tag, or the links of every public card
of a catalog checkout by repository id, for the initial fill of the other
hubs. Several modules of one repository give one link, the main module's:
the module whose name is the repository's name (ASCII case ignored), else
the one with the newest tag, a tie by name; a notice names the others.

```bash
npx --yes github:octomation/vanity-action#v0.2.2 core <snapshot dir>...
```

prints the core block and its diagnostics for a snapshot in the layout of
the shared specification (`repo.json`, `release.json`, `README.md`,
`thumb.png`). Exit codes: 0 done, 1 refused, 2 usage.

<p align="right">made with ❤️ for everyone by <a href="https://www.octolab.org/">OctoLab</a></p>
