---
title: What the action decides
description: The steps of a publication in order, what each one checks, the decision the state of the catalog leads to, and what the action writes there; the commit, its message and the catalog tag.
---

# What the action decides

A run of `command: publish` goes through four steps. Each can end the run:
successfully when there is nothing to do, with a failure when publishing would
break a rule. Only the last one writes.

## 1. The inputs and the tools

The action checks its inputs and that `go` and `git` are on `PATH`. A usage
error, such as a missing `token` or `packages: some`, exits with code 2.

A prerelease tag ends here, successfully, as `skip`, with a notice: the catalog
keeps stable releases only.

## 2. The repository and the module

With `github-token`, the action reads the repository: its default branch, its
visibility, its topics and the template it was generated from, if any. Then it
lists the packages of the checked out commit, as
[Which packages are listed](/packages/) describes, and reads the module path
from `go.mod`.

A module that has nothing to do with the catalog ends here with a warning, as
`skip`, before the release tag is even looked at:

- a module path outside `go.octolab.org`;
- the module path of the template the repository was generated from, while
  the catalog gives that path to the template.

So a project generated from go-module, go-service or go-tool keeps a green
release until it declares a module of its own; then it publishes like any other.

## 3. The release tag

The tag must be a stable `vX.Y.Z`, annotated, signed and verified by GitHub,
and point at the checked out commit; its major version must fit the module
path. [What a module promises](/rules/#2-a-release-is-a-signed-tag-on-the-released-commit)
has each rule. The entry of the release is built and checked on its own here.

## 4. The catalog

The action reads the catalog’s `main`, every entry under `modules/`, and its
tags, and decides:

| State of the catalog | Decision |
|:--|:--|
| `<name>--vX.Y.Z` exists with the same release | `published`: success, nothing written |
| `<name>--vX.Y.Z` exists with another release, or off `main` | failure: the release is frozen |
| no entry, a seeded entry (`version: null`), or an older version | `publish`: writes the entry, tags the commit |
| the same version on `main`, its tag missing | `tag`: tags the commit that published it, if GitHub verifies it and `octolab-releaser[bot]` wrote it |
| a newer version on `main`, this one published once, its tag missing | `tag`: the same repair |
| a newer version on `main`, this one never published | `backport`: success, a notice, nothing written |
| the entry belongs to another repository or name | failure: a maintainer moves or renames it |
| the result breaks a catalog rule | failure, naming the rule |

“The same release” is the same name, module, version, source commit, scope
and packages. Branch, visibility and topics are repository metadata: they
change with the repository, never fail a retry, and the next release
refreshes them.

With `packages: auto`, a retry compares in the scope the release was
published with: a repository made private after its release is still the
same release.

## What a publication writes

Exactly one file and one tag in the catalog, and nothing else.

The commit is made with GraphQL `createCommitOnBranch` on `main`, from the
head the action read, so GitHub signs it as the token’s App:

```text
chore(indexit): publish v0.4.2

Source: octopot/indexit@9f41c0e8d2f4… (v0.4.2)
Module: go.octolab.org/toolset/indexit
Scope: all (3 packages)
Publisher: octomation/vanity-action@v0.1.0
```

The catalog tag `<name>--vX.Y.Z` is a lightweight tag on that commit, created
only after GitHub reports the commit verified. When the tag appears meanwhile,
from a concurrent run of the same release, it is accepted on the same commit
or on a commit on `main` that holds the same release.

## When main moves

Another module may be published between the read and the write. The commit
names the head it was built on, so GitHub refuses it when `main` has moved;
the action then reads the catalog again and decides again, in up to five
attempts with a growing pause. After five attempts the job fails: run it again.

## The log and the summary

The log has, in this order, one line for the release, the state of the
migration from seeds, the entry as a diff against the one in the catalog, the
commit it wrote, and the decision:

```text
go.octolab.org/toolset/indexit v0.4.2 (indexit): scope all, 3 package(s), commit 9f41c0e8d2f4…
Self-published: 12 of 17 modules; on seeds: 5 (…)
modules/go.octolab.org/toolset/indexit.json:
  {
  …
-   "version": "v0.4.1",
+   "version": "v0.4.2",
  …
published https://github.com/octolab/vanity/commit/5d1e2a7… as indexit--v0.4.2
decision: publish
```

The step summary is one table: the module and version, the decision, the
scope, the package count and the catalog tag. A publication adds the line on
the seeds below it. [Inputs and outputs](/reference/#outputs) lists the step
outputs.
