---
title: What the action decides
description: The steps of a publication in order, what each one checks, the showcase and its hugs.json, the gate, the decision the state of the showcase leads to, and what the action writes there; the commit with the entry, the card and the version file, its message and the catalog tag.
---

# What the action decides

A run of `command: publish` goes through six steps. Each can end the run:
successfully when there is nothing to do, with a failure when publishing would
break a rule. Only the last one writes.

## 1. The inputs and the tools

The action checks its inputs and that `go` and `git` are on `PATH`. A usage
error, such as a missing `token` or `catalog-repository`, or `packages: some`,
exits with code 2.

A prerelease tag ends here, successfully, as `skip`, with a notice: the
showcase keeps stable releases only. So does a stable tag whose GitHub release is marked
a draft or a prerelease; a tag without a release is judged by its form alone.

## 2. The repository and the module

With `github-token`, the action reads the repository: its id, which must be
the id of the repository the workflow runs in, its default branch, its
visibility, its topics, its description and homepage for the card, and the
template it was generated from, if any. Then it
lists the packages of the checked out commit, as
[Which packages are listed](/packages/) describes, and reads the module path
from `go.mod`.

## 3. The showcase

The action reads `hugs.json` at the root of the showcase’s `main` through
the API, before anything is decided:

```json
{"schema": 1, "type": "vanity", "site": "https://go.octolab.org"}
```

No file, a `type` other than `vanity`, a `schema` lower than the contract
the action writes, or no `site` of the form `https://<host>` refuses the
run; nothing is written. The host of `site` is the host of every module of
the showcase.

A module that has nothing to do with the showcase ends here with a warning,
as `skip`, before the release tag is even looked at:

- a module path outside the host of `site`;
- the module path of the template the repository was generated from, while
  the showcase gives that path to the template.

So a project generated from go-module, go-service or go-tool keeps a green
release until it declares a module of its own; then it publishes like any other.

## 4. The release tag

The tag must be a stable `vX.Y.Z`, annotated, signed and verified by GitHub,
and point at the checked out commit; its major version must fit the module
path. [What a module promises](/rules/#2-a-release-is-a-signed-tag-on-the-released-commit)
has each rule. The entry of the release is built and checked on its own here.

## 5. The gate

The showcase’s organization variable `PUB_VANITY` must admit this
repository: its id is a key of the variable. The action reads it with the
catalog token. A refusal fails the run before anything is written, with the
command that admits the repository; a gate that can’t be read, or is not of
the form `{"<repository id>": "owner/repo"}`, fails it too, since the job can
be rerun and nothing unchecked is written. A dry run and a retry ask the
gate as well. The gate decides nothing about names: whose a name is,
[`ownership.yml`](/card/#ownershipyml) of the showcase says, in the next
step. [The card and the gate](/card/#the-gate) has every refusal.

## 6. The showcase’s state

The action checks the links of the other channels against the contract
(see [the neighbours](/card/#the-neighbours)): a link of unknown form, or a
second link of one type and showcase, refuses here. Then it reads the
showcase’s `main`, every entry under `modules/`, the files of the module’s
card `catalog/<name>/`, its version files `history/<name>/`,
`ownership.yml` and its tags, and decides:

| State of the showcase | Decision |
|:--|:--|
| `<name>--vX.Y.Z` exists with the same release, nothing to change | `unchanged`: success, nothing written |
| `<name>--vX.Y.Z` exists with the same release; the card or its version file would change | `publish`: writes the card and the version file again, no new tag |
| `<name>--vX.Y.Z` exists with another release, or off `main`; a version file of the tag with another commit | failure: the release is frozen |
| no entry, a seeded entry (`version: null`), or an older version | `publish`: writes the entry, the card and the version file, tags the commit |
| the same version on `main`, its tag missing | `publish` or `unchanged`: a repeat never tags the showcase |
| a newer version on `main` | `history`: writes the version file of this tag only, or `unchanged` when it is there as it is |
| the module is revoked (`revoked/<name>.json`) | failure |
| the entry belongs to another repository or name | failure: a maintainer moves or renames it |
| the name’s line of `ownership.yml` is another repository’s | failure: choose another name, or a maintainer moves the line |
| no line of the name | the line is claimed in the same commit, with a notice |
| this repository’s line under an old `owner/repo` | the label is rewritten in the same commit, with a notice |
| no `ownership.yml`, one that breaks its form, a card or version file of the name of another repository than the line’s (than this one, with no line yet), or one whose repository can’t be read | failure: a maintainer fixes the showcase |
| the result breaks a rule of the showcase | failure, naming the rule |

The words are the same in every hub action: `publish` when something was
written, `unchanged` when nothing was, `history` for an older tag and
`skip` for a release the showcase does not take.

“The same release” is the same name, module, version, source commit, scope
and packages. Branch, visibility and topics are repository metadata: they
change with the repository, never fail a retry, and the next release
refreshes them.

With `packages: auto`, a retry compares in the scope the release was
published with: a repository made private after its release is still the
same release.

## What a publication writes

One commit and one tag in the showcase, and nothing else. The commit holds
the entry `modules/<module path>.json`, the card `catalog/<name>/index.json`,
with `catalog/<name>/thumb.png` when the release has a picture, and the
version file `history/<name>/<tag>.json`; a file whose bytes are the same is
not sent again, and a picture the release no longer has is removed. The
card, the version file and a new entry are checked against the contract
first, `#VanityRecord`, `#VanityVersion` and `#VanityEntry` of
`dist/schema/hugs/`: a record that fails
writes nothing. [The card and the gate](/card/) has their
format. A tag published again writes the card and its version file, the
entry only when its visibility changed, and never a new tag;
`catalog-commit` is empty when nothing was committed.

The commit is made with GraphQL `createCommitOnBranch` on `main`, from the
head the action read, so GitHub signs it as the token’s App:

```text
chore(indexit): publish v0.4.2

Source: octopot/indexit@9f41c0e8d2f4… (v0.4.2)
Module: go.octolab.org/toolset/indexit
Scope: all (3 packages)
Card: catalog/indexit/index.json with catalog/indexit/thumb.png
History: history/indexit/v0.4.2.json
Written-by: octomation/vanity-action@v0.3.2
```

The writer is the version of the action’s `package.json`, whatever ref the
workflow pins: a tag or its commit. The card and the version file carry the
same value as `written_by`.

### Facts, not pages

The sites of the showcases are made by Hugs, one build that makes every
page and every command from the facts its channels write. So the card
carries the facts of the module, `module`, `main_packages` and `packages`,
the latter those of the entry written in the same commit, as full import
paths, and no page and no command: the site makes the module's page and its
`go install` or `go get` commands from them and from its own `site`. The
version file carries the module and its packages main at its tag.

The catalog tag `<name>--vX.Y.Z` is a lightweight tag on that commit, created
only after GitHub reports the commit verified. When the tag appears meanwhile,
from a concurrent run of the same release, it is accepted on the same commit
or on a commit on `main` that holds the same release.

## When main moves

Another module may be published between the read and the write. The commit
names the head it was built on, so GitHub refuses it when `main` has moved;
the action then reads the showcase again and decides again, in up to five
attempts with a growing pause. After five attempts the job fails: run it again.

## The log and the summary

The log has, in this order, one line for the release, the gate’s decision,
the state of the migration from seeds, the entry and the card as diffs
against the ones in the showcase, the picture, the commit it wrote, and the
decision:

```text
go.octolab.org/toolset/indexit v0.4.2 (indexit): scope all, 3 package(s), commit 9f41c0e8d2f4…
octolab/vanity admits octopot/indexit (repository 865234102)
Self-published: 12 of 17 modules; on seeds: 5 (…)
modules/go.octolab.org/toolset/indexit.json:
  {
  …
-   "version": "v0.4.1",
+   "version": "v0.4.2",
  …
catalog/indexit/index.json:
  …
catalog/indexit/thumb.png: 522015 bytes, unchanged
published https://github.com/octolab/vanity/commit/5d1e2a7… as indexit--v0.4.2
decision: publish
```

The step summary is one table: the module and version, the decision, the
scope, the package count and the catalog tag. A publication adds the line on
the seeds and the card it wrote below it. [Inputs and outputs](/reference/#outputs) lists the step
outputs.
