---
title: Inputs and outputs
description: Every input and output of the action, the three commands check, link and publish, the step summary and the exit codes.
---

# Inputs and outputs

```yaml
- uses: octomation/vanity-action@v0.2.2
  with:
    command: publish
    tag: ${{ needs.tag.outputs.tag }}
    links: ${{ needs.links.outputs.links }}
    token: ${{ steps.token.outputs.token }}
    catalog-repository: octolab/vanity
    packages: all
```

`<sha>` is the commit of the release tag; the skill writes the pin.

## Commands

| `command` | Where | What it does |
|:--|:--|:--|
| `check` | the module, in CI and before the tag | prints the entry and a preview of the card of the working copy with its warnings; refuses what the release would publish wrong; writes nothing |
| `link` | the module, in the job `links` of `cd.hub.yml` | the link this catalog gives the neighbouring hubs for the tag, into `link-file`: the module’s page and its `go install` commands |
| `publish`, the default | the module, on the tag | publishes the checked out release: the entry, the card, its version file and the catalog tag |

The catalog rewrites nothing on a schedule: to refresh a card without a
release, run the workflow `Hubs` by hand, and `publish` publishes the tag
again.

The inputs are what only a Go module has, `name` and `packages`, and where
the records go. There is no input for a text of the card: it comes from the
repository (see [the card](/card/)).

## Inputs

| Input | Commands | Default | |
|:------|:---------|:--------|:--|
| `command` | | `publish` | `check`, `link` or `publish` |
| `name` | all | repository name | short name in the catalog, kebab-case segments joined by `/` (`indexit`, `ecosystem/tablo`), unique; the catalog tag is `<name>--vX.Y.Z` |
| `packages` | all | `auto` | `all`, `root`, or `auto`: all in a public repository, the root only in a private or internal one |
| `catalog-repository` | `check`, `publish` | | the catalog, `owner/name`, e.g. `octolab/vanity`; required, there is no default |
| `token` | `publish`; `check` optionally | | a token with contents write access to the catalog; it also reads `PUB_VANITY`, so mint it without `permission-*` inputs. `check` checks the admission only with it |
| `tag` | all | | the release tag, `vX.Y.Z`. `publish` and `link`: the released tag, checked out; empty means the tag of the latest stable GitHub release of the repository, neither a draft nor a prerelease, read from the API, never the ref the workflow runs on. `check`: the tag the release will get; empty means the patch after the latest stable tag, or the first release: `v0.1.0`, `vN.0.0` for a module path that ends in `/vN` |
| `links` | `publish` | | the links of the neighbouring hubs, the JSON object the job `links` of `cd.hub.yml` merges; empty or invalid, the card has no neighbours and a warning says why; see [the neighbours](/card/#the-neighbours) |
| `link-file` | `link` | | the file the link goes to, `.hub-links/vanity.json` in `cd.hub.yml`; no link, no file |
| `source-sha` | `publish` | | optional commit the workflow released; must be the checked out commit |
| `github-token` | all | `github.token` | a token that reads the module’s repository and its release |
| `dry-run` | `publish` | `false` | decide and log the records, write nothing |

There is no `kind`, `thumb` or `notes-url` input: the kind comes from a
`kind--…` topic, the picture from `docs/public/thumb.png`, and the card links
the GitHub release. The input `source-tag` of v0.1.0 is gone: a workflow
that still passes it gets the runner’s warning about an unexpected input,
and the action reads only `tag`.

## Outputs

| Output | Commands | |
|:-------|:---------|:--|
| `decision` | all | publish: `publish`, `unchanged`, `history` or `skip`; check: `pass` or `refuse`; link: `link` or `none` |
| `changed` | all | whether this run wrote a catalog commit; `false` for `check` and `link` |
| `catalog-commit` | `publish` | the catalog commit that holds this run’s records; empty when none |
| `catalog-tag` | `publish` | the catalog tag of the release, `<name>--vX.Y.Z`; empty when none |
| `history-path` | `publish` | `history/<name>/<tag>.json`, the version file this run wrote or kept; empty for a module that is not public |
| `link` | `link` | the link, one JSON object; empty when there is none |
| `card-path` | `check`, `publish` | `cards/<name>/index.json`, the card this run wrote or would write; empty for a module that is not public |
| `entry-path` | `check`, `publish` | `modules/<module path>.json` |
| `module` | all | the module path, e.g. `go.octolab.org/toolset/indexit` |
| `name` | `check`, `publish` | the short name in the catalog |

The decisions of `publish`:

| `decision` | Meaning | `changed` |
|:--|:--|:--|
| `publish` | a new version: the entry, the card, its version file and the catalog tag; or the current version published again whose card or version file changed, written without a catalog tag; in a dry run, would have | `true`, `false` in a dry run |
| `unchanged` | published again and nothing changed: no commit, `catalog-commit` empty | `false` |
| `history` | a tag older than the catalog’s current version: its version file only | `true` when it was written |
| `skip` | a prerelease, a release marked a draft or a prerelease, a module outside `go.octolab.org`, or a template’s module in a project generated from it | `false` |

## check

`check` reads the working copy as it is, the repository’s metadata with
`github-token`, and prints:

- the entry, with the version of `tag`;
- the preview of the card: `repository_id`, `repository`, `project` with
  `name`, `thumb`, `module`, `main_packages`, `packages`, and `link` with the
  commands of `tag`, by the code `publish` writes them with. The fields a
  release fills (`profile`, `publisher`, `tag`, `sha`, `published_at`,
  `slogan`, `links`) are not in it;
- one line per problem, `<name>: <field>: warning <code>` or
  `<name>: <field>: form error <code>`;
- the admission, or `admission: not checked: no token of the catalog`.

It refuses on a form error, after counting the topics; on a tag that is
not `vX.Y.Z`, is a prerelease or breaks the major version rule; on a module
outside `go.octolab.org`; on a package or a command the card’s link could
not carry; and, with the catalog token, on a name `PUB_VANITY` doesn’t
admit. Warnings refuse nothing.

## link

`link` gives nothing, with a notice and `decision: none`, for a private or
internal repository, a prerelease tag, a tag whose GitHub release is marked
a draft or a prerelease, or a module outside `go.octolab.org`. It never
fails the release: the step in `cd.hub.yml` continues on error.

The link is the card’s own `link`, made by the same code: the page
`https://<module path>/` and `go install <package>@<tag>` of each package a
user installs, or `go get <module>@<tag>` for a library.

On the command line, `vanity-action link --hub <catalog dir>` prints the
links of every public card of a catalog checkout by repository id, for the
initial fill of the other hubs. Several modules of one repository give one
link, the main module’s: the module whose name is the repository’s name
(ASCII case ignored), else the one with the newest tag, a tie by name; a
notice names the others. A card in the folder of another name gives no
link, with a notice.

## rewrite

On the command line only, for the owner of a catalog: `vanity-action
rewrite --hub <catalog dir>` writes the cards and the version files of a
catalog checkout in the form of this version, in place and without the
network. Each card of schema 1 gets `packages` from its entry and its
`link`; each version file gets `install`. Every other field and file stays
as it is, the entries byte for byte. It names each file it wrote on stdout
and each it left on stderr (a card behind its entry, a card in the folder of
another name or without its entry, a card of a newer schema, a folder that
is no catalog name, a symbolic link), exit 1 when it left one. Run `vet`
and `cue vet` after it.

A `skip` sets only some of them: a prerelease, and a release marked a draft
or a prerelease, set `decision`, `changed` and an empty `catalog-commit`;
the other skips add `module` and empty `entry-path`, `catalog-tag` and
`card-path`. A refusal of `check` sets `decision: refuse`
and the paths. Any other failure sets no outputs: the step fails, and an `::error::`
annotation names the reason. [Troubleshooting](/troubleshooting/) lists them.

Use the outputs in a later step:

```yaml
- name: Publish the module to go.octolab.org
  id: vanity
  uses: octomation/vanity-action@v0.2.2
  with:
    command: publish
    tag: ${{ needs.tag.outputs.tag }}
    token: ${{ steps.token.outputs.token }}
    catalog-repository: octolab/vanity
- name: Announce the release
  if: steps.vanity.outputs.changed == 'true'
  env:
    TAG: ${{ steps.vanity.outputs.catalog-tag }}
  run: echo "published as ${TAG}"
```

## The step summary

Every run that succeeds writes one table to the step summary:

| Module | Decision | Scope | Packages | Catalog tag |
|:--|:--|:--|--:|:--|
| `go.octolab.org/toolset/indexit` v0.4.2 | publish | all | 3 | indexit--v0.4.2 |

A dry run says `publish (dry run)`. A publication adds a line below it: how
many modules of the catalog publish themselves, and which are still seeds;
and one more with the card it writes, `Card: cards/indexit/index.json`.

## Exit codes

| Code | |
|:--|:--|
| 0 | done, or nothing to do |
| 1 | refused, or an API failure |
| 2 | a usage error: an input, `go` or `git` missing |
