---
title: Inputs and outputs
description: Every input and output of the action, the two commands publish and entry, the step summary and the exit codes.
---

# Inputs and outputs

```yaml
- uses: octomation/vanity-action@v0.1.0
  with:
    token: ${{ steps.catalog.outputs.token }}
    packages: all
```

## Commands

| `command` | What it does |
|:--|:--|
| `publish`, the default | publishes the checked out release to the catalog |
| `entry` | prints the entry of the checked out module, with `version: null`, and writes nothing |

`entry` reads the repository with `github-token` and takes `name` and
`packages`; the other inputs are for `publish`.

## Inputs

| Input | Default | |
|:------|:--------|:--|
| `command` | `publish` | `publish`, or `entry` to print the entry of the checked out module |
| `token` | | publish: a token with contents write access to the catalog |
| `name` | repository name | short name in the catalog, kebab-case segments joined by `/` (`indexit`, `ecosystem/tablo`), unique; the catalog tag is `<name>--vX.Y.Z` |
| `packages` | `auto` | `all`, `root`, or `auto`: all in a public repository, the root only in a private or internal one |
| `source-tag` | `github.ref_name` | publish: the release tag, `vX.Y.Z` |
| `source-sha` | | publish: optional commit the workflow released; must be the checked out commit |
| `catalog-repository` | `octolab/vanity` | publish: the catalog to publish to |
| `github-token` | `github.token` | a token that reads the module’s repository |
| `dry-run` | `false` | publish: decide and log the entry, write nothing |

## Outputs

| Output | |
|:-------|:--|
| `decision` | `publish`, `tag`, `published`, `backport`, `skip` or `entry` |
| `changed` | publish: whether this run wrote a catalog commit |
| `catalog-commit` | publish: the catalog commit that holds the release; empty when none |
| `catalog-tag` | publish: the catalog tag of the release, `<name>--vX.Y.Z`; empty when none |
| `module` | the module path, e.g. `go.octolab.org/toolset/indexit` |
| `name` | the short name in the catalog |
| `entry-path` | `modules/<module path>.json` |

The decisions:

| `decision` | Meaning | `changed` |
|:--|:--|:--|
| `publish` | wrote the entry and tagged its commit; in a dry run, would have | `true`, `false` in a dry run |
| `tag` | tagged the commit of an earlier publication | `false` |
| `published` | the release is in the catalog already | `false` |
| `backport` | an older version that never reached the catalog: nothing to do | `false` |
| `skip` | a prerelease, a module outside `go.octolab.org`, or a template’s module in a project generated from it | `false` |
| `entry` | `command: entry` printed the entry | |

A `skip` sets only some of them: a prerelease sets `decision` and
`changed`; the other skips add `module` and empty `entry-path`, `catalog-commit` and
`catalog-tag`. A failure sets no outputs: the step fails, and an `::error::`
annotation names the reason. [Troubleshooting](/troubleshooting/) lists them.

Use the outputs in a later step:

```yaml
- name: Publish the module to go.octolab.org
  id: vanity
  uses: octomation/vanity-action@v0.1.0
  with:
    token: ${{ steps.catalog.outputs.token }}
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
many modules of the catalog publish themselves, and which are still seeds.

## Exit codes

| Code | |
|:--|:--|
| 0 | done, or nothing to do |
| 1 | refused, or an API failure |
| 2 | a usage error: an input, `go` or `git` missing |
