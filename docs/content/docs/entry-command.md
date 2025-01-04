---
title: Print an entry
description: The entry command for showcase maintainers and module authors. Print the canonical entry of a checkout or a plain directory with npx, without a release; its flags, where the metadata comes from, and command entry in a workflow.
---

# Print an entry

The `entry` command prints the canonical entry of a module, the way a
publication would write it, and writes nothing. Showcase maintainers seed the
showcase with it; module authors check their packages before a release.

```bash
GITHUB_TOKEN="$(gh auth token)" npx --yes github:octomation/vanity-action#v0.4.1 \
  entry --path . --repository OWNER/NAME --packages all
```

It needs Node.js 22 or later, Go 1.21 or later (the packages helper alone
needs 1.17) and `git`, and no install:
`npx` runs the release from GitHub. `--repository` defaults to
`GITHUB_REPOSITORY`, then to the GitHub `origin` of `--path`; a plain
directory without either needs it.

## Flags

```bash
npx --yes github:octomation/vanity-action#v0.4.1 entry --path . \
  [--name NAME] [--packages auto|all|root] [--repository OWNER/NAME] \
  [--branch B] [--visibility V] [--topics a,b] [--commit SHA] [--version vX.Y.Z]
```

| Flag | Default | |
|:--|:--|:--|
| `--path` | `.` | the module: the root of a git checkout, or a plain directory with `--commit` |
| `--name` | repository name | short name in the showcase |
| `--packages` | `auto` | `auto`, `all` or `root`, as [the input](/packages/#auto-all-and-root) |
| `--repository` | `GITHUB_REPOSITORY`, then the GitHub `origin` | `OWNER/NAME`; required for a plain directory outside GitHub Actions |
| `--branch` | from GitHub | the default branch |
| `--visibility` | from GitHub | `public`, `private` or `internal` |
| `--topics` | from GitHub | comma-separated topics; `''` for none |
| `--commit` | `HEAD` | the full commit hash to list the packages at |
| `--version` | `null` | `vX.Y.Z`, checked against the module path’s major version |

Flags take a value as `--flag value` or `--flag=value`, once each.

## Where the metadata comes from

Branch, visibility and topics not given on flags come from the repository on
GitHub, read with `GITHUB_TOKEN` or `GH_TOKEN`:

```bash
GITHUB_TOKEN="$(gh auth token)" npx --yes github:octomation/vanity-action#v0.4.1 \
  entry --path . --repository octopot/indexit
```

Give all three to work offline:

```bash
npx --yes github:octomation/vanity-action#v0.4.1 entry --path . \
  --repository octopot/indexit --branch main --visibility public --topics go,telegram
```

## A checkout or a directory

In a git checkout, `--path` must be the root of the repository. The packages
are listed at `--commit`, `HEAD` by default, from a fresh copy of the
commit’s tracked files: the state of the working directory doesn’t matter.

A plain directory, such as a release archive unpacked, is read as it is and
needs `--commit`: the hash of the commit it holds, recorded in the entry.

## In a workflow

Since v0.2.0 the action has no `command: entry`: `command: check` prints the
entry of the checked out module in a job, with the preview of its card, and
needs the tag the next release will get:

```yaml
- name: Check the module
  id: check
  uses: octomation/vanity-action@v0.4.1
  with:
    command: check
    catalog-repository: octolab/vanity
    tag: v1.2.3
    packages: all
- run: echo "${ENTRY_PATH}"
  env:
    ENTRY_PATH: ${{ steps.check.outputs.entry-path }}
```

It sets the outputs `decision` (`pass` or `refuse`), `changed` (`false`), `module`, `name`,
`entry-path` and `card-path`, and writes the step summary. On the command
line, `vanity-action check --tag vX.Y.Z` prints the same.

## Exit codes

`0` printed, `1` refused (an invalid entry, a major version that doesn’t fit,
a checkout whose `go.mod` is not at the root), `2` usage (an unknown flag, a
missing `--repository`, `go` or `git` not on `PATH`).

`--path` inside a checkout but not at its root fails with
`<dir> is not the root of its repository <top>: only a module with go.mod at the repository root can be published`:
point it at the root of the repository.
