---
title: Publish from a module
description: The vanity job in an existing release workflow, or a cd.yml of its own with a dispatch; a dry run, publishing a tag again, the name in the catalog, private repositories, and pinning the action.
---

# Publish from a module

The action runs in the module’s own repository, on its release tag, with the
release checked out at the workspace root. It reads the repository and the
tag with the workflow’s token and writes to the catalog with a token of the
Releaser App. It changes nothing in your repository.

## In the workflow you release with

When a workflow already runs on your `v*` tags, add the `vanity` job of
[Get started](/quick-start/#4-add-the-job) after the release job, with
`needs: [ release ]`. It is a job of its own for a reason: when publishing
fails after the release is out, rerun this job only.

The job’s `if` keeps prereleases out:

```yaml
if: startsWith(github.ref, 'refs/tags/v') && !contains(github.ref_name, '-')
```

The action would end a prerelease green anyway, with a notice; the condition
only saves the runner.

## A workflow of its own

A repository without a release workflow gets `.github/workflows/cd.yml` with
the job alone, and a dispatch to publish a tag again or to try it dry:

```yaml
name: Continuous delivery

on:
  push:
    tags: [ 'v*' ]
  workflow_dispatch:
    inputs:
      tag:
        description: The released tag to publish, e.g. v1.2.3.
        type: string
        required: true
      dry-run:
        description: Check the publication without writing it.
        type: boolean
        default: true

concurrency:
  group: cd-${{ inputs.tag || github.ref_name }}
  cancel-in-progress: false

permissions:
  contents: read

jobs:
  vanity:
    name: Publishing the module
    if: ${{ startsWith(inputs.tag || github.ref_name, 'v') && !contains(inputs.tag || github.ref_name, '-') }}
    runs-on: ubuntu-24.04

    steps:
      # the credentials check of the job in Get started
      - name: Check the Releaser credentials
        id: preflight
        env:
          OCTOLAB_RELEASER_CLIENT_ID: ${{ secrets.OCTOLAB_RELEASER_CLIENT_ID }}
          OCTOLAB_RELEASER_KEY: ${{ secrets.OCTOLAB_RELEASER_KEY }}
        run: |
          if [ -n "${OCTOLAB_RELEASER_CLIENT_ID}" ] && [ -n "${OCTOLAB_RELEASER_KEY}" ]; then
            echo 'ready=true' >> "${GITHUB_OUTPUT}"
          else
            echo '::warning title=Vanity::OCTOLAB_RELEASER_CLIENT_ID and OCTOLAB_RELEASER_KEY are not available to this repository; set them as organization or repository secrets to publish the module to go.octolab.org. Nothing was published.'
            echo 'ready=false' >> "${GITHUB_OUTPUT}"
          fi
      - name: Checkout the release
        if: steps.preflight.outputs.ready == 'true'
        uses: actions/checkout@v7.0.1
        with:
          ref: refs/tags/${{ inputs.tag || github.ref_name }}
          persist-credentials: false
      - name: Set up Go environment
        if: steps.preflight.outputs.ready == 'true'
        uses: actions/setup-go@v7.0.0
        with: { go-version: 1.27.4, cache: false }
      - name: Mint the catalog token
        if: steps.preflight.outputs.ready == 'true'
        id: catalog
        uses: actions/create-github-app-token@v3.3.0
        with:
          client-id: ${{ secrets.OCTOLAB_RELEASER_CLIENT_ID }}
          private-key: ${{ secrets.OCTOLAB_RELEASER_KEY }}
          owner: octolab
          repositories: vanity
          permission-contents: write
      - name: Publish the module to go.octolab.org
        if: steps.preflight.outputs.ready == 'true'
        uses: octomation/vanity-action@v0.1.0
        with:
          token: ${{ steps.catalog.outputs.token }}
          packages: all
          source-tag: ${{ inputs.tag || github.ref_name }}
          dry-run: ${{ github.event_name == 'workflow_dispatch' && inputs.dry-run }}
```

The `concurrency` group serializes the runs of one tag, and the dispatch
checks the tag out and passes it as `source-tag`: on a branch,
`github.ref_name` is the branch name.

## Without the credentials

The first step checks that `OCTOLAB_RELEASER_CLIENT_ID` and
`OCTOLAB_RELEASER_KEY` reach the job. When they don’t, as in a project
generated from a template outside the organization or a private repository
on the Free plan, the job writes a warning and ends green: nothing was
published, and the release is not red because of it.

Credentials that exist but can’t write to the catalog are another matter:
the job fails loudly, with the API’s answer.

## Try it dry

With `dry-run: true` the action does everything but write: it checks the tag,
lists the packages, reads the catalog, decides and logs the entry as a diff
against the one in the catalog. The step summary says `(dry run)`. Dispatch
the workflow above with the default `dry-run` to see what a real run would do.

## Publish a tag again

Rerun the job, or dispatch a workflow that checks the tag out and passes it as
`source-tag`, with `dry-run` off. A rerun is always safe:

- a release that is already in the catalog is `published`, and nothing is written;
- a release that reached `main` without its catalog tag gets the tag: `tag`;
- an older version that never reached the catalog is a `backport`, a notice
  and a green run.

[What the action decides](/decisions/) has every case.

## The name in the catalog

Each module has a short name, unique in the catalog: the repository name by
default. It is the scope of the commit, `chore(<name>): publish vX.Y.Z`, and
the prefix of the catalog tag, `<name>--vX.Y.Z`. Set the `name` input when
the repository name is taken or doesn’t fit:

```yaml
with:
  token: ${{ steps.catalog.outputs.token }}
  name: ecosystem/tablo
```

A name is kebab-case segments joined by `/`, at most 64 characters:
`indexit`, `go-module`, `ecosystem/tablo`. Once published, a module keeps its
name: a release under another name fails, and a catalog maintainer renames it.

## Private and internal repositories

`packages: auto`, the default, publishes every package of a public repository
and the module root only of a private or internal one: the entry would
otherwise make their package paths public. `all` and `root` choose explicitly
whatever the visibility. [Which packages are listed](/packages/) has the rules.

## Pin the action

Pin a release tag, `octomation/vanity-action@v0.1.0`, never a branch: tags of
the action are signed, immutable and never moved, and there is no floating
major tag. Dependabot proposes the next release with its notes, when the
repository has a `github-actions` update in `.github/dependabot.yml`:

```yaml
version: 2
updates:
  - package-ecosystem: github-actions
    directory: /
    schedule:
      interval: daily
```

Before 1.0, every `0.Y.*` release is compatible with the workflows that call
it; a release that asks you to change your workflow is the next minor.

## What the runner needs

The action runs on the runner’s own Node.js, as a `node24` action, and needs
`go` and `git` on `PATH`. Go 1.21 or later works, whatever the module’s `go`
directive says: no toolchain is switched and nothing is downloaded. The
workflow’s own token is enough to read the repository and its tag; the job
needs no permission beyond `contents: read`.
