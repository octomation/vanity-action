---
title: The entry and the catalog
description: The format of a catalog entry, modules/<module path>.json, in its canonical bytes; the rule of each key, the invariants of the catalog as a whole, and the catalog tags.
---

# The entry and the catalog

The catalog, [octolab/vanity](https://github.com/octolab/vanity), holds one
file per module, `modules/<module path>.json`, and renders the pages of
`go.octolab.org` from them. A release replaces its module’s entry and touches
no other file.

## The entry

An entry is written in canonical bytes: two-space JSON, keys in this order,
ASCII, a final newline. In JavaScript, that is
`JSON.stringify(entry, null, 2) + "\n"` with the keys in order. The same
values always give the same bytes.

```json
{
  "schema": 1,
  "name": "indexit",
  "module": "go.octolab.org/toolset/indexit",
  "repository": "https://github.com/octopot/indexit",
  "branch": "main",
  "visibility": "public",
  "scope": "all",
  "packages": [
    "",
    "/cmd/indexit",
    "/internal"
  ],
  "topics": [
    "go",
    "telegram"
  ],
  "version": "v0.4.1",
  "commit": "cbc7add36a6b87e57f0ee412626d91dd2d51d262"
}
```

| Key | Rule |
|:--|:--|
| `schema` | `1` |
| `name` | kebab-case segments joined by `/`: `^[a-z0-9]+(-[a-z0-9]+)*(/[a-z0-9]+(-[a-z0-9]+)*)*$`, at most 64 characters, unique in the catalog |
| `module` | `go.octolab.org` or a lowercase path under it; the entry’s path is `modules/<module>.json` |
| `repository` | `https://github.com/<owner>/<name>`, the repository that publishes it |
| `branch` | the default branch |
| `visibility` | `public`, `private` or `internal` |
| `scope` | `all`, or `root` with `packages` `[""]` |
| `packages` | `""` (the root) first, then `/a/b` paths; unique, sorted by bytes, at most 5000 |
| `topics` | the repository topics, unique, sorted by bytes, at most 20 |
| `version` | `vX.Y.Z`, or `null` for a seeded entry |
| `commit` | the full commit hash the packages were listed from |

A package path never has a `testdata` or `vendor` segment, nor one starting
with `.` or `_`. The version obeys Go’s
[major version rule](/rules/#gos-major-version-rule) for the module path.

### Seeded entries

An entry with `"version": null` is a seed: a catalog maintainer wrote it, with
the [entry command](/entry-command/), for a module that has not published
itself yet. Its first release through the action replaces it. A publication
logs how far the catalog has come: `Self-published: N of M modules; on
seeds: K (…)`.

## The catalog

The catalog as a whole keeps five invariants. The action checks all of them
on the catalog as it would be with the new entry, and refuses before writing
when one breaks; octolab/vanity checks them again before it deploys.

1. Every file under `modules/` is a valid entry, in canonical bytes, at its
   own path.
2. The root module, `modules/go.octolab.org.json`, exists.
3. No package path is listed by two entries.
4. No entry renders a page over another entry’s package. The pages of an
   entry are its packages and their parent directories inside the module:
   an entry for `go.octolab.org/a` with the package `/b/c` renders
   `go.octolab.org/a/b` too, so no other entry may publish that as a package.
5. No name is used twice.

## Catalog tags

Every publication tags its commit `<name>--vX.Y.Z`: `indexit--v0.4.2`,
`ecosystem/tablo--v1.0.0`. The tag is always a valid git ref, and the tags of
any two names coexist: no name segment holds `--`, so no tag is a directory of
another, as `a--v1.0.0` beside `a/b--v1.0.0`.

A catalog tag marks the commit that published a release. It is what makes a
release frozen: a later run of the same version finds it and compares.

## Kept in step

The entry format and the catalog invariants are defined twice: in this
repository, in `scripts/entry.mjs`, and in the catalog, in `bin/catalog.py`.
A change of one is a change of both, and must keep reading the entries
already published.
