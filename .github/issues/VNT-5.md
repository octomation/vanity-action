---
code: VNT-5
id: I_kwDOVr8nCc8AAAABpcxbSQ
databaseId: 7076600649
number: 12
url: https://github.com/octomation/vanity-action/issues/12
title: "action: the packages helper runs on the Go of the tag's go.mod, so a tag with an old go directive cannot be published"
issueType: Bug
labels:
  - "effort: easy"
  - "impact: low"
  - "scope: code"
  - "type: bug"
assignees:
  - kamilsk
milestone: null
parent: null
issueFields: {}
state: OPEN
stateReason: null
duplicateOf: null
createdAt: 2026-12-17T11:35:04Z
updatedAt: 2026-12-17T11:35:04Z
lastEditedAt: null
closedAt: null
---

# action: the packages helper runs on the Go of the tag's go.mod, so a tag with an old go directive cannot be published

## Problem

`link` and `publish` list the packages of a module with `scripts/packages.go`, run by the `go` of the runner (`scripts/go.mjs`, `listPackages`). The workflow templates of the skill set that `go` from the module itself: `go-version-file: go.mod` in `skills/vanity-action/templates/link.vanity.yml`, `publish.vanity.yml` and `check.vanity.yml`, and the same in README and `docs/content/publish.md`. So the Go that runs the helper of the action is the Go of the tag being published, not a Go the action is written for.

The helper imports `io/fs` and `go/build/constraint` and calls `filepath.WalkDir` and `os.ReadDir`, all of Go 1.16 or later; AGENTS.md asks for Go 1.21 or later. A tag whose `go.mod` names an older `go` directive cannot be published again by the `Hubs` workflow: the helper does not build. octomation/go-module v1.0.0 is such a tag, with `go 1.11`.

It concerns only tags older than the helper's minimum: a module whose `go.mod` names Go 1.21 or later is not affected.

## PoC

Not run on a runner; the steps follow from the files named above.

```console
$ git -C go-module show v1.0.0:go.mod
module go.octolab.org/template/module

go 1.11
$ # the job checks out v1.0.0; actions/setup-go with go-version-file: go.mod installs Go 1.11
$ go run scripts/packages.go .
# the build fails: package io/fs and package go/build/constraint are not in GOROOT
```

## Expected behavior

The helper runs on a Go the action chooses, whatever the `go` directive of the published tag is, and `link` and `publish` of an old tag list its packages. The Go of the module still decides nothing else: the helper reads files and build constraints and does not build the module.

## Acceptance criteria

- [ ] `link` and `publish` of a tag whose `go.mod` names `go 1.11` list its packages on a runner set up as the templates of the skill say.
- [ ] The templates of the skill, README and `docs/content/publish.md` name one way to set up Go for the action, and it does not depend on the `go` directive of the published tag.
- [ ] When the `go` on `PATH` is older than the helper needs, the action refuses with a message that names the version it needs, not with a compiler error.
- [ ] A test covers a module whose `go.mod` names a `go` directive older than the helper's minimum.

## Out of scope

Publishing prerelease tags, and changing which packages a module lists.
