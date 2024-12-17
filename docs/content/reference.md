---
title: Inputs and outputs
description: Every input and output of the action, the three commands check, link and publish, the step summary and the exit codes.
---

# Inputs and outputs

```yaml
- uses: octomation/vanity-action@v0.2.0
  with:
    token: ${{ steps.catalog.outputs.token }}
    catalog-repository: octolab/vanity
    packages: all
```

## Commands

| `command` | Where | What it does |
|:--|:--|:--|
| `check` | the module, in CI and before the tag | prints the entry and a preview of the card of the working copy with its warnings; refuses what the release would publish wrong; writes nothing |
| `link` | the module, in the job `links` of `cd.hub.yml` | the link this catalog gives the neighbouring hubs for the tag, into `link-file`: the module’s page and its `go install` commands |
| `publish`, the default | the module, on the tag | publishes the checked out release: the entry, the card, its version file and the catalog tag |

The catalog rewrites nothing on a schedule: to refresh a card without a
release, run the workflow `Hubs` by hand, and `publish` republishes the tag.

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
| `tag` | all | | the release tag, `vX.Y.Z`. `publish`: empty means the tag the workflow runs on, else the tag of the latest stable GitHub release, neither a draft nor a prerelease. `link`: the released tag, checked out. `check`: the tag the release will get; empty means the patch after the latest stable tag, or the first release: `v0.1.0`, `vN.0.0` for a module path that ends in `/vN` |
| `source-tag` | all | | the name of `tag` in v0.1.0, read when `tag` is empty |
| `links` | `publish` | | the links of the neighbouring hubs, the JSON object the job `links` of `cd.hub.yml` merges; empty or invalid, the card has no neighbours and a warning says why |
| `link-file` | `link` | | the file the link goes to, `.hub-links/vanity.json` in `cd.hub.yml`; no link, no file |
| `source-sha` | `publish` | | optional commit the workflow released; must be the checked out commit |
| `github-token` | all | `github.token` | a token that reads the module’s repository and its release |
| `dry-run` | `publish` | `false` | decide and log the records, write nothing |

v0.2.0 has no `kind`, `thumb` or `notes-url` input: the kind comes from a
`kind-…` topic, the picture from `docs/public/thumb.png`, and the card links
the GitHub release.

## Outputs

| Output | Commands | |
|:-------|:---------|:--|
| `decision` | all | publish: `publish`, `republish`, `history`, `published` or `skip`; check: `pass` or `refuse`; link: `link` or `none` |
| `changed` | `publish` | whether this run wrote a catalog commit |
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
| `publish` | a new version: the entry, the card, its version file and the catalog tag; in a dry run, would have | `true`, `false` in a dry run |
| `republish` | the current version again: the card and its version file, where the data changed | `true` when something changed |
| `history` | an older version: its version file only | `true` when it was written |
| `published` | the same tag again and nothing changed; a repeat never tags the catalog | `false` |
| `skip` | a prerelease, a release marked a draft or a prerelease, a module outside `go.octolab.org`, or a template’s module in a project generated from it | `false` |

## check

`check` reads the working copy as it is, the repository’s metadata with
`github-token`, and prints:

- the entry, with the version of `tag`;
- the preview of the card: `repository_id`, `repository`, `project` with
  `name`, `thumb`, `module`, `main_packages`. The fields a release fills
  (`profile`, `publisher`, `tag`, `sha`, `published_at`, `slogan`, `links`)
  are not in it;
- one line per problem, `<name>: <field>: warning <code>` or
  `<name>: <field>: form error <code>`;
- the admission, or `admission: not checked: no token of the catalog`.

It refuses on a form error, after counting the topics; on a tag that is
not `vX.Y.Z`, is a prerelease or breaks the major version rule; on a module
outside `go.octolab.org`; and, with the catalog token, on a name
`PUB_VANITY` doesn’t admit. Warnings refuse nothing.

## link

`link` gives nothing, with a notice and `decision: none`, for a private or
internal repository, a prerelease tag, a tag whose GitHub release is marked
a draft or a prerelease, or a module outside `go.octolab.org`. It never
fails the release: the step in `cd.hub.yml` continues on error.

A `skip` sets only some of them: a prerelease, and a release marked a draft
or a prerelease, set `decision` and `changed`; the other skips add `module` and empty `entry-path`, `catalog-commit`,
`catalog-tag` and `card-path`. A refusal of `check` sets `decision: refuse`
and the paths. Any other failure sets no outputs: the step fails, and an `::error::`
annotation names the reason. [Troubleshooting](/troubleshooting/) lists them.

Use the outputs in a later step:

```yaml
- name: Publish the module to go.octolab.org
  id: vanity
  uses: octomation/vanity-action@v0.2.0
  with:
    token: ${{ steps.catalog.outputs.token }}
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
