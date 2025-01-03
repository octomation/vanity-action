---
code: VNT-4
id: I_kwDOVr8nCc8AAAABpLOlGg
databaseId: 7058203930
number: 11
url: https://github.com/octomation/vanity-action/issues/11
title: "skill: connect takes a tags filter that only excludes for a workflow that runs on tags"
issueType: Bug
labels:
  - "type: bug"
  - "scope: code"
  - "impact: medium"
  - "effort: easy"
assignees:
  - kamilsk
milestone: null
parent: null
issueFields: {}
state: OPEN
stateReason: null
duplicateOf: null
createdAt: 2026-12-16T17:07:38Z
updatedAt: 2026-12-25T11:04:32Z
lastEditedAt: 2026-12-25T11:04:32Z
closedAt: null
---

# skill: connect takes a tags filter that only excludes for a workflow that runs on tags

## Problem

The connect script of the skill takes every workflow with a `tags:` key under `on: push` for a workflow that runs on tags, and does not read the patterns. A filter that only excludes, such as `tags: [ '!*' ]`, runs on no tag, yet the script counts the workflow as a release workflow. A repository whose CI carries such a filter and that has no release workflow gets no `.github/workflows/cd.yml` and no job `hub`: with one such workflow the script looks for a release job in CI, with two it refuses with "more than one workflow runs on tags". The maintainer has to remove the filter or write `cd.yml` by hand before the skill connects the project.

## PoC

A module with `go.mod`, a README and one or two workflows of this form, and no other workflow:

```yaml
on:
  pull_request:
  push:
    branches: [ main ]
    tags: [ '!*' ]
```

```console
$ ls .github/workflows
ci.yml
$ node skills/vanity-action/scripts/connect.mjs --catalog-repository octolab/vanity --dry-run
…
.github/workflows/ci.yml: no job releases (GoReleaser or a GitHub release): no job hub added; add after the release job:
…
$ ls .github/workflows
ci.yml  tools.yml
$ node skills/vanity-action/scripts/connect.mjs --catalog-repository octolab/vanity --dry-run
…
more than one workflow runs on tags (.github/workflows/ci.yml, .github/workflows/tools.yml): no job hub added; add it by hand to the one that releases (see templates/hub.job.yml)
…
```

## Expected behavior

A workflow whose `tags` filter holds only patterns that exclude runs on no tag, and connect treats it so. In both cases above no workflow runs on a tag, so connect writes the minimal `.github/workflows/cd.yml` of the skill, as it does for a repository without any `tags:` key:

```text
.github/workflows/cd.yml: written; the tag v* runs .github/workflows/cd.hub.yml
```

## Acceptance criteria

- [ ] A workflow whose `tags` filter under `on: push` holds only patterns that start with `!` does not count as a workflow that runs on tags; both cases of the PoC end with `.github/workflows/cd.yml: written`.
- [x] A workflow with at least one pattern that includes a tag (`tags: [ 'v*' ]`, `tags: [ 'v*', '!v*-rc*' ]`) counts as before.
- [ ] The tests of the skill cover the flow and the block form of the filter, with only excluding patterns and with a mix.
- [ ] The other connect scripts of the line that decide the same thing agree: `skills/skills-action/scripts/connect.mjs` of octomation/skills-action also counts `tags-ignore:` as running on tags.

## Out of scope

- Evaluating the patterns against real tags: it is enough to tell a filter that can admit a tag from one that cannot.
- The choice among several workflows that do run on tags: it stays as it is.
