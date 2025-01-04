---
title: Publish from a module
description: The hubs' workflow cd.hub.yml with the vanity regions, the job hub in the release workflow and the check in CI; the showcase and its token, publishing a tag again, the name in the showcase, private repositories, the neighbours, revoking a module, pinning the action, and the promises and trade-offs.
---

# Publish from a module

The action runs in the module’s own repository, on its release tag, with the
release checked out at the workspace root. It reads the repository and the
tag with the workflow’s token and writes to the vanity showcase the
workflow names in `catalog-repository` with a token of a GitHub App
installed on it. The action knows no showcase of its own: the examples
below use octolab/vanity. It changes nothing in your repository.

## The layout

The OctoLab hubs share one workflow in the module’s repository,
`.github/workflows/cd.hub.yml`, and the skill of the action writes the
vanity parts into it, between markers:

- the release workflow, `cd.yml`, calls `.github/workflows/cd.hub.yml` with
  the released tag once the release is built: the job `hub`;
- `cd.hub.yml` resolves the tag (job `tag`), runs the `link` of every
  channel the repository uses and merges their refs into one array (job
  `links`), and publishes to each showcase in a job of its own: vanity’s is
  the job `vanity`;
- CI runs `check` of every hub on every pull request and push to `main`, in
  the job `hub-check`.

Run the skill from the root of the repository; it writes what is missing
and names what only people can do:

```sh
node <skill-dir>/scripts/connect.mjs --catalog-repository <owner/name>   # --dry-run to see the plan
```

[Get started](/quick-start/#4-connect-the-module) has the whole run.

## In the workflow you release with

When a workflow already runs on your `v*` tags, the skill adds the job
`hub` after the job that releases:

```yaml
  hub:
    needs: [ release ]
    if: ${{ !cancelled() && needs.release.result == 'success' && startsWith(github.ref, 'refs/tags/') }}
    uses: ./.github/workflows/cd.hub.yml
    with:
      tag: ${{ github.ref_name }}
    secrets: inherit
```

It is a job of its own for a reason: when publishing fails after the
release is out, rerun the failed job of `Hubs` only.

## A workflow of its own

A repository without a release workflow gets a minimal
`.github/workflows/cd.yml`: the job `release` creates the GitHub release of
the tag from its annotation, then the job `hub` publishes it. The release
matters: `Hubs` run by hand with an empty tag takes the latest stable
release, so a tag without one could never be published again.

```yaml
name: CD
on:
  push:
    tags: [ 'v*' ]
permissions:
  contents: read
jobs:
  release:
    name: Release
    runs-on: ubuntu-24.04
    permissions:
      contents: write
    steps:
      # --notes-from-tag reads the annotation of the local tag: a full
      # checkout keeps the tag annotated
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          fetch-depth: 0
          persist-credentials: false
      - name: Create the GitHub release
        env:
          GH_TOKEN: ${{ github.token }}
          TAG: ${{ github.ref_name }}
        run: |
          if gh release view "$TAG" > /dev/null 2>&1; then
            echo "the release $TAG is there already"
          else
            gh release create "$TAG" --verify-tag --notes-from-tag
          fi
  hub:
    needs: [ release ]
    uses: ./.github/workflows/cd.hub.yml
    with:
      tag: ${{ github.ref_name }}
    secrets: inherit
```

## The vanity regions of cd.hub.yml

The step `Link vanity` in the job `links` gives the other channels the
module’s facts, its path and its packages main, for the showcase it names:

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
        uses: octomation/vanity-action@v0.5.0
        with:
          command: link
          tag: ${{ needs.tag.outputs.tag }}
          catalog-repository: octolab/vanity
          link-file: .hub-links/vanity.json
          # name: ecosystem/tablo # when the repository name is taken or doesn't fit
      # /hub:link:vanity
```

The job `vanity` publishes the tag:

```yaml
  # hub:publish:vanity v1
  vanity:
    name: Vanity
    needs: [ tag, links ]
    if: ${{ !cancelled() && needs.tag.result == 'success' }}
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          ref: ${{ needs.tag.outputs.tag }}
          persist-credentials: false
      - uses: actions/setup-go@d8cbb8045d7f43706b9177cceb36c1f91a6644d5 # v7.1.0
        with:
          go-version: stable
          cache: false
      # no permission-* inputs: the token gets every permission of the App's
      # installation, Variables: read among them, which PUB_VANITY needs
      - id: token
        uses: actions/create-github-app-token@f418cff399f7aef4c2f0ad47e25ca7a6abbdd6fc # v3.4.0
        with:
          client-id: ${{ secrets.OCTOLAB_RELEASER_CLIENT_ID }}
          private-key: ${{ secrets.OCTOLAB_RELEASER_KEY }}
          owner: octolab
          repositories: vanity
      # links: the facts of the other channels of this release; the link to
      # this showcase itself is dropped. A problem of the card's texts is a
      # warning and never stops the release; the showcase, identity,
      # admission, signature and the artifact do; a prerelease tag is skipped
      - uses: octomation/vanity-action@v0.5.0
        with:
          command: publish
          tag: ${{ needs.tag.outputs.tag }}
          links: ${{ needs.links.outputs.links }}
          token: ${{ steps.token.outputs.token }}
          catalog-repository: octolab/vanity
          packages: all
          # name: ecosystem/tablo # when the repository name is taken or doesn't fit
  # /hub:publish:vanity
```

The skill writes the action pinned to the commit of the tag `v0.5.0`, with
the version in a comment, and the showcase of `--catalog-repository` into
`catalog-repository` of the `link` and `publish` regions and into `owner`
and `repositories` of the token. Set `name` and `packages` the same in the
regions `link`, `publish` and `check`.

## The check in CI

The job `hub-check` of CI holds the step `Check vanity`:

```yaml
      # hub:check:vanity v1
      # check makes zero network calls: repository metadata comes from
      # event-file, and without a tag it takes the patch after the latest
      # local stable tag (or v0.1.0 / vN.0.0)
      - name: Set up Go for vanity
        if: ${{ !cancelled() }}
        uses: actions/setup-go@d8cbb8045d7f43706b9177cceb36c1f91a6644d5 # v7.1.0
        with:
          go-version: stable
          cache: false
      - name: Check vanity
        if: ${{ !cancelled() }}
        uses: octomation/vanity-action@v0.5.0
        with:
          command: check
          event-file: ${{ github.event_path }}
          packages: all
          # name: ecosystem/tablo # when the repository name is taken or doesn't fit
      # /hub:check:vanity
```

Without a tag it checks the patch after the latest local stable tag (or
`v0.1.0` / `vN.0.0` without one), with zero network calls; before every
tag, run it yourself with that tag. [Inputs and outputs](/reference/#check)
has what it prints.

## The catalog token

The token is minted without `permission-*` inputs: it then carries every
permission the App has on the showcase, Contents: write and Variables:
read. The action needs both: it reads `hugs.json`, writes the commit and the
tag, and reads the gate, `PUB_VANITY`, one of the organization variables
shared with the showcase. A token narrowed to `permission-contents: write` can’t read the
gate, and the run fails with `cannot read the organization variables (403)`.
[The card and the gate](/card/#the-gate) has the gate and its refusals.

The secrets `OCTOLAB_RELEASER_CLIENT_ID` and `OCTOLAB_RELEASER_KEY` are
organization secrets in the OctoLab organizations; elsewhere, ask a
maintainer of the showcase. Credentials that exist but can’t write to the
showcase fail the job loudly, with the API’s answer.

## Publish again

Between releases the showcase does not follow the repository. To bring the
card up to date without a release, run the workflow `Hubs` by hand
(**Actions → Hubs → Run workflow**), with the tag or with an empty tag for
the latest stable release:

```sh-template
gh workflow run cd.hub.yml -f tag=v0.4.2
```

A rerun is always safe:

- the same tag, something changed on GitHub: `publish`, the card and its
  version file are written again, and the catalog tag stays where it is;
- the same tag, nothing changed: `unchanged`, nothing is written;
- a tag older than the showcase’s current version: `history`, only the
  version file of that tag;
- a prerelease tag, or a tag whose GitHub release is a draft or a
  prerelease: `skip`, a notice and a green step.

[What the action decides](/decisions/) has every case.

## Try it dry

With `dry-run: true` on the step that calls `publish`, the action does
everything but write: it checks the tag, lists the packages, reads
`hugs.json`, asks the gate, reads the showcase, decides, checks the card
against the contract, and logs the entry and the card as diffs against the
ones in the showcase. The step
summary says `(dry run)`.

## The name in the showcase

Each module has a short name, unique in the showcase: the repository name by
default. It is the scope of the commit, `chore(<name>): publish vX.Y.Z`, and
the prefix of the catalog tag, `<name>--vX.Y.Z`. Set the `name` input when
the repository name is taken or doesn’t fit, the same in the three regions:

```yaml
with:
  command: publish
  name: ecosystem/tablo
```

A name is kebab-case segments joined by `/`, at most 64 characters:
`indexit`, `go-module`, `ecosystem/tablo`. Once published, a module keeps its
name: a release under another name fails, and a maintainer of the showcase
renames it. The name is the showcase’s: the first publication claims its
line in [`ownership.yml`](/card/#ownershipyml) of the showcase, and a
module of another repository is refused under it, whatever `PUB_VANITY`
admits. A maintainer of the showcase can reserve a name for a module that
has not published yet, and only removing its line frees it.

## Private and internal repositories

`packages: auto`, the default, publishes every package of a public repository
and the module root only of a private or internal one: the entry would
otherwise make their package paths public. `all` and `root` choose explicitly
whatever the visibility. [Which packages are listed](/packages/) has the rules.

## The neighbours

The job `links` of `cd.hub.yml` merges the refs of every channel the
repository uses into one array, and `publish` lays them into the card as
`neighbors`: the Homebrew tap, the install scripts, the skills showcase and
the changelog, each the type, the showcase, the name, the tag and the facts
of its type. No links is no neighbours, with a warning. A link of a form the
contract does not know, or a second link of one type and showcase, refuses
the publication; the link to this showcase itself is dropped.
[The card and the gate](/card/#the-neighbours) has the rules.

## Revoke a module

Taking a module out of the showcase is the owner’s step, run through the
skill’s script with the owner’s `gh`:

```sh
node <skill-dir>/scripts/revoke.mjs <name>... --catalog <owner/name> --reason <text> [--hub <dir>] [--dry-run] [--no-push] [--check <cmd>]
```

`--catalog` names the showcase and is required. One commit to the showcase
deletes `catalog/<name>/`, the card
and its picture, and the version files, and writes the mark
`revoked/<name>.json`; the entry stays, so the import path keeps resolving.
`--dry-run` prints the plan, `--no-push` commits without pushing, `--hub`
names a local clone of the showcase (without it the script clones one), and
`--check` replaces the check of the showcase that runs before the commit.
`PUB_VANITY` is not touched: it admits the repository, not the module. The
script prints the command that removes the repository’s key, for the owner
to run if that is the decision; it stops every module of that repository.
`ownership.yml` is not touched either: a revocation does not free the name,
whose line stays until a maintainer removes it in a commit of its own.
[The card and the gate](/card/#a-revoked-module) has what the showcase keeps.

## Pin the action

Pin the commit of a release tag, with the version in a comment, never a
branch: tags of the action are signed, immutable and never moved, and there
is no floating major tag.
The skill writes the pin; Dependabot proposes the next release with its
notes, when the repository has a `github-actions` update in
`.github/dependabot.yml`:

```yaml
version: 2
updates:
  - package-ecosystem: github-actions
    directory: /
    schedule:
      interval: weekly
```

## Upgrade from v0.2.3

v0.3.0 reads `PUB_VANITY` in a new form, `{"<repository id>": "owner/repo"}`:
it admits repositories, one key each, and holds no module names. The switch
is one step for the owner of the showcase: rewrite the variable, one key per
publishing repository, together with moving the publishers to v0.3.0,
with the one-liner of [the release note](/changelog/v0.3.0/#breaking-changes);
`publish` of an older version refuses the new form, and v0.3.0 refuses the
old one with a fixed message. The showcase’s check, `vet`, no longer reads
`PUB_VANITY`: drop it from the environment of the step, and from
`describe` drop `--gate`, which is no flag any more. The showcase holds
[`ownership.yml`](/card/#ownershipyml), seeded from its records before the
publishers move: v0.3.0 refuses a showcase without it.

## Upgrade from v0.2.2

v0.2.3 writes the facts of a module by contract 1 of Hugs. The showcase
moves first: its owner adds `hugs.json` and moves the pin of its check to
`vet` of v0.2.3; until then, `publish` of v0.2.3 refuses it. Then run the
skill again with `--catalog-repository`, or take Dependabot’s update: the
regions get `catalog-repository`, and the step `Merge the links` of
`cd.hub.yml` gives an array. Publish the current version again, with the
workflow `Hubs` by hand: that writes the card `catalog/<name>/index.json`
and the version file in the new form. There is no rewrite.

## Upgrade from v0.2.0

- The input `source-tag` is gone: the action reads only `tag`. A workflow
  that still passes it gets the runner’s warning about an unexpected input.
- An empty `tag` is the latest stable GitHub release of the repository,
  never the ref the workflow runs on.
- `decision` has the words of every hub action: `republish` is `publish`,
  `published` is `unchanged`; `catalog-commit` is empty when nothing was
  committed.
- `link --hub` gives one link per repository, the main module’s.

## Upgrade from v0.1.0

Run the skill: it writes `cd.hub.yml` with the vanity regions, the job `hub`
in the release workflow and the check in CI, and names the old job that
called the action; remove that job. The showcase’s owner admits the module to
`PUB_VANITY` once: a release before that fails with the command that admits
it; after it, rerun the failed job.

## Promises and trade-offs

1. The showcase does not follow the repository: a change of the description,
   topics, website, archived flag, name or release text reaches the card
   only when the project publishes again (the `Hubs` workflow by hand, an
   empty tag for the latest stable release).
2. What the card says about the neighbours is what the publisher passed at
   the time of publishing; it may differ from the neighbour’s showcase (a
   publish failed there, the neighbour was revoked). Publishing again fixes
   it.
3. No data about a neighbour, no neighbour block: a missing link is not an
   error for the card, the build or the publish.
4. A revoked module disappears from the showcase: its card and version files
   go, and the site shows no page for it. The entry stays, so the import
   path keeps resolving for those who already depend on the module; what
   was already spread is revoked by Go’s own means (a `retract` directive in
   `go.mod` of a new version).
5. The App token of the publish step is minted without `permission-*` and
   gets all the permissions of the App installation: it needs them to read
   the admission variable `PUB_VANITY`. The risk is accepted: every
   publisher is in the owner’s own organizations.

## What the runner needs

The action runs on the runner’s own Node.js, as a `node24` action, and needs
`go` and `git` on `PATH`. The workflows of the skill set up the latest
stable Go, `go-version: stable`, whatever the module’s `go` directive says:
the action lists the packages with a helper that reads the files and builds
nothing. The helper needs Go 1.17 or later and refuses an older one by name;
reading a `go.mod` with a `toolchain` line or a `go` directive of three
parts, `go 1.22.0`, needs Go 1.21. No toolchain is switched and nothing is
downloaded but `cue` v0.18.0, checked by its sha256, to check the records,
when the runner has no `cue` of that version. The workflow’s own token is
enough to read the repository and its tag; the job needs no permission
beyond `contents: read`.
