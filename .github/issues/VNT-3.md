---
code: VNT-3
id: I_kwDOVr8nCc8AAAABmvzszA
databaseId: 6895234252
number: 9
url: https://github.com/octomation/vanity-action/issues/9
title: "card: carry its own link, the packages of the module and the command of each version"
issueType: Feature
labels:
  - "type: feature"
  - "scope: code"
  - "scope: docs"
  - "impact: medium"
  - "effort: medium"
assignees:
  - kamilsk
milestone: null
parent: null
issueFields: {}
state: OPEN
stateReason: null
duplicateOf: null
createdAt: 2026-12-09T12:25:39Z
updatedAt: 2026-12-25T11:04:30Z
lastEditedAt: 2026-12-25T11:04:30Z
closedAt: null
---

# card: carry its own link, the packages of the module and the command of each version

## Motivation

The catalog sites of the line move onto one build, the build of [octolab/hugs](https://github.com/octolab/hugs), and that build knows no hub by name: what a page of a catalog shows comes from the records. For go.octolab.org it repeats today the rule of the page of a module and of its `go install` and `go get` commands, the rule that `link` of this action already computes for the neighbours. The card now carries that link for itself, so the build reads it and repeats nothing.

The page of a module also lists its packages. They are named in the entry, `modules/*.json`, not in the card, so the build cannot show them without a reader of the entry that only go.octolab.org needs. The card carries them, as a list a page shows the same way it shows the skills of a tool in skills.octolab.org.

The go-import pages stay where they are: the catalog's own generator writes them for every module and package, private ones included, and the build of Hugs copies them.

## PoC

```console
$ jq '{link, packages}' cards/maintainer/index.json
{
  "link": { "url": "https://go.octolab.org/toolset/maintainer/", "install": [{ "id": "go-install", "command": "go install go.octolab.org/toolset/maintainer@v0.6.2" }] },
  "packages": ["go.octolab.org/toolset/maintainer", "go.octolab.org/toolset/maintainer/cmd/maintainer", "…"]
}
$ jq .install history/maintainer/v0.6.2.json
```

## Acceptance criteria

- [x] The card carries its own link in the form `link` prints for the neighbours: `url` of the page and `install` with `go install <package>@<tag>` of each main package, or `go get <module>@<tag>` for a library.
- [x] The card carries the packages of the module at the tag, full import paths, sorted.
- [x] `history/<name>/<tag>.json` carries the command that installs that version.
- [x] `check` refuses a card whose link or packages differ from what the entry and the rule of addresses give, and names the fix.
- [ ] The cards of octolab/vanity are written again in one commit; the schema stays `schema: 1`, the new fields are optional for a reader.
- [x] The documentation, the skill and the release note describe the new fields.
- [ ] The move lands with the same change in install-action (https://github.com/octomation/install-action/issues/11), brew-action (https://github.com/octomation/brew-action/issues/9) and skills-action (https://github.com/octomation/skills-action/issues/11).

## Out of scope

- The go-import and go-source pages, `modules.yml` and the private modules: the catalog's generator keeps them.
- The names of the new fields: the action chooses and documents them; the build of octolab/hugs reads what the action documents.
- The build of octolab/hugs and the site of octolab/vanity: they move in their own repositories once the cards carry the link.
