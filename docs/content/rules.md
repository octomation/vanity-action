---
title: What a module promises
description: The promises of a module on go.octolab.org, and the ones the action checks on every release. The module path at the repository root, a signed annotated tag on the released commit, Go's major version rule, a frozen release and tags that never move.
---

# What a module promises

A module on `go.octolab.org` keeps four promises. The action checks the first
three on every release and refuses one that breaks them; the fourth is yours
to keep, with a tag ruleset where the plan allows it.

## 1. Its path is its go.octolab.org URL

The module path is `go.octolab.org` or a path under it, declared by the
`go.mod` at the root of the repository, and no other project or template
declares it.

- Only root modules are published. A checkout whose `go.mod` is not at the
  repository root is refused.
- A path outside `go.octolab.org` is not refused: the run ends green with a
  warning and publishes nothing. A project generated from a template keeps a
  green release this way, until it declares a path of its own.
- The same holds for a path that is still the template’s own: when the
  repository was generated from a template, and the catalog gives that path
  to the template, the run warns and ends green.

## 2. A release is a signed tag on the released commit

A release is an annotated tag `vX.Y.Z`, signed by a key of the tagger’s
GitHub account, so that GitHub verifies it, and pointing at the commit the
workflow checked out.

- A lightweight tag is refused: release tags are annotated and signed.
- A tag GitHub doesn’t verify is refused, with GitHub’s reason:
  `unsigned`, `unknown_key`, `bad_email` and so on.
- The tag object’s own name must be the version: a ref that points at a tag
  object signed for another tag is refused.
- The tag must point at the checked out commit, and at a commit, not at a tree
  or another tag.
- A prerelease `vX.Y.Z-…` is not published: the run ends green with a notice.
  So is a tag whose GitHub release is marked a draft or a prerelease; a tag
  without a release is judged by its form alone.
  Build metadata, `+…`, is not a Go module version and is refused.

### Go’s major version rule

The major version follows the module path, as Go requires:

| Module path | Releases |
|:--|:--|
| `go.octolab.org/toolset/indexit` | `v0.x.y` and `v1.x.y` |
| `go.octolab.org/toolset/indexit/v2` | `v2.x.y` only |
| `go.octolab.org/toolset/indexit/v3` | `v3.x.y` only |

A `/v0`, `/v1`, `/v02` or `/v2.1` suffix is never valid. To release `v2.0.0`,
change the module path to end in `/v2` first: it is a new module for Go, and
a new entry in the catalog.

## 3. A published release is frozen

Once a version is in the catalog, its commit, its scope and its packages
never change there. A fix is a new version.

What may change is the repository’s metadata: its default branch, its
visibility and its topics. They are copied into the entry when a release is
written, a retry never fails because of them, and the next release refreshes
them.

## 4. Tags are never deleted or moved

Published tags stay where they are, in the module’s repository as in the
catalog. Go’s checksum database remembers what a version contained: a moved
tag breaks every build that already fetched it. Protect `v*` tags with a tag
ruleset where the plan allows it.

## What the catalog adds

The catalog has rules of its own, about all entries at once; the action checks
them on the catalog as it would be with your entry, before it writes:

- a package path is listed by one entry only;
- no entry renders a page over another entry’s package;
- a name is used by one module only.

[The entry and the catalog](/entry/#the-catalog) explains each of them.
