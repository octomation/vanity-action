---
title: Which packages are listed
description: How the action lists a module's packages from the released commit's tracked files, whatever the runner's GOOS, GOARCH or cgo; which directories count and which are skipped, and how packages auto, all and root choose what the entry publishes.
---

# Which packages are listed

The site of the showcase renders a page for every package of an entry, so
that `go get` and `godoc` find it. The action lists those packages from the
released commit, the same way on every runner.

## From the commit, not the working directory

The packages come from a fresh copy of the commit’s tracked files, read as git
objects:

- build outputs, untracked and modified files don’t count, even when they sit
  in the checkout;
- files marked `export-ignore` in `.gitattributes` do count: they are in the
  commit;
- no checkout filter, line-ending conversion or LFS smudge of the runner’s
  configuration touches them;
- symbolic links and submodules are left out.

Only `.go` files and `go.mod` files are copied: nothing else decides what a
package is.

## What makes a directory a package

A directory is a package when it holds a Go file that some build could
include. Build constraints are read for every target at once, so the answer
doesn’t depend on the runner:

| A directory with | Listed |
|:--|:--|
| ordinary Go files | yes |
| only `_test.go` files | yes |
| files behind `//go:build windows`, `js && wasm` or another target | yes, on any runner |
| `import "C"` | yes, with or without cgo |
| files behind a custom tag, `//go:build integration` | yes |
| a syntax error | yes: the file is still there |
| only files behind `//go:build ignore` or `// +build ignore` | no |
| only files named `_*.go` or `.*.go` | no |
| no Go file at all | no |

Like `go list ./...`, the lister skips whole directories: `testdata` and
`vendor`, names starting with `.` or `_`, and nested modules, a directory with
its own `go.mod` and everything under it.

The lister is `scripts/packages.go`, run with the runner’s `go` in GOPATH
mode: it imports the standard library only, needs no module, and runs with no
network, no workspace, no toolchain switch and no flags of the caller.

## The paths in the entry

A package is its directory relative to the module: `""` for the root, which
is always the first, then `/a/b` paths, unique and sorted by bytes. An entry
holds at most 5000 packages.

```json
"packages": [
  "",
  "/cmd/indexit",
  "/internal"
]
```

## auto, all and root

The `packages` input chooses which of the listed packages the entry publishes:

| `packages` | Public repository | Private or internal repository |
|:--|:--|:--|
| `auto`, the default | all | the root only |
| `all` | all | all: their paths become public |
| `root` | the root only | the root only |

The entry records the choice as its `scope`: `all`, or `root` with
`packages` `[""]`. A release keeps the scope it was published with: with
`auto`, a retry after the repository changed its visibility is the same
release.

## Check it before a release

Print the entry of a checkout with the [entry command](/entry-command/), or
run the action with `command: check` in a workflow. Both list the packages
exactly as a publication would, and write nothing.
