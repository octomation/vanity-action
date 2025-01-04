---
title: Get started
description: Publish a Go module to a vanity showcase of Hugs with its next release, step by step. The module path under the showcase’s host, the Releaser secrets and the admission, a signing key GitHub knows, the connection by the skill, and the first signed tag.
---

# Get started

By the end of this page, your module’s next release tag puts it into a
vanity showcase of Hugs: `go get <host>/<path>@vX.Y.Z` resolves to your
repository, and the showcase has your entry and your module's card. The
examples use [octolab/vanity](https://github.com/octolab/vanity), whose site
is `https://go.octolab.org`; put the showcase you publish to in their place.
It takes five steps, and the first three are done once per repository.

## 1. Declare the module path

The module path is under the host of the showcase’s site, the `site` of
its `hugs.json`, in the `go.mod` at the root of the repository:

```go
module go.octolab.org/toolset/indexit
```

Only root modules are published: `go.mod` sits at the root of the
repository, and nested modules are not. From major version 2, the
path ends in the major version, as Go requires: `go.octolab.org/toolset/indexit/v2`
for `v2.x.y` releases.

## 2. Make the Releaser credentials available, and get admitted

The action writes to the showcase with a token of a GitHub App installed on
it, the OctoLab Releaser App for octolab/vanity, minted in the job from two
secrets:

| Secret | What it is |
|:--|:--|
| `OCTOLAB_RELEASER_CLIENT_ID` | the client ID of the App |
| `OCTOLAB_RELEASER_KEY` | its private key |

In the OctoLab organizations they are organization secrets: check that the
repository can see them in **Settings → Secrets and variables → Actions**.
Elsewhere, ask a maintainer of the showcase; see
[Publish from a module](/publish/#the-catalog-token).

The showcase admits your repository by the organization variable
`PUB_VANITY`: its id is a key there, with `owner/repo` as the value for the
reader. An owner of the showcase’s organization adds it once, and one key
admits every module of the repository; a release before that fails with the
command that does it, and a rerun of the job publishes. See
[The card and the gate](/card/#the-gate).

Optionally, describe the module for its card on the showcase's site: the
repository's description on GitHub as `<emoji> <what it is>`, an https
homepage, the topics `kind--<kind>`, `theme--<theme>` and
`family--<family>`, and a picture `docs/public/thumb.png` of 2400×1260. The
same set serves the announcements of
[changelog-action](https://changelog-action.octolab.org/) and the cards of
the other hubs; see [The card and the gate](/card/#topic-axes).

## 3. Sign your tags with a key GitHub knows

The action accepts only an annotated tag whose signature GitHub verifies.
Any key you already sign commits with works. To set up an SSH key:

```sh-template
git config --global gpg.format ssh
git config --global user.signingkey ~/.ssh/id_ed25519.pub
git config --global tag.gpgSign true
```

Then add the same public key on GitHub in **Settings → SSH and GPG keys** as
a **Signing key**, and tag with an email that is verified on your account.
A GPG key works the same way.

## 4. Connect the module

The skill of the action, `skills/vanity-action`, connects the repository in
one run. Unpack it from the release tag:

```sh
mkdir -p ~/.claude/skills && curl -sSfL https://github.com/octomation/vanity-action/archive/refs/tags/v0.5.0.tar.gz \
  | tar -xz -C ~/.claude/skills --strip-components=2 vanity-action-0.5.0/skills/vanity-action
```

Preview the plan without writing files (`--dry-run`):

```sh
node ~/.claude/skills/vanity-action/scripts/connect.mjs --catalog-repository octolab/vanity --dry-run
```

Then apply the connection (writes `.github/workflows/` and `AGENTS.md`):

```sh
node ~/.claude/skills/vanity-action/scripts/connect.mjs --catalog-repository octolab/vanity
```

or ask your agent to connect the module to the showcase. `--catalog-repository`
names the showcase and is required: the skill knows none of its own. The
script writes, each part between its markers:

- `.github/workflows/cd.hub.yml`, the hubs’ shared workflow, with the step
  `Link vanity` and the job `vanity` that publishes the tag;
- the job `hub` in the workflow that releases your tags, which calls
  `cd.hub.yml` with the tag; without a release workflow, a minimal `cd.yml`
  that creates the GitHub release and then calls it;
- the job `hub-check` in CI with the step `Check vanity`;
- the hubs’ common block and the vanity block in `AGENTS.md`.

It pins the action to the commit of the tag `v0.5.0`, with the version in a
comment. [Publish from a module](/publish/) shows every region.

Before the tag, check what the card will say:

```sh-template
gh api repos/<owner>/<repo> | npx --yes github:octomation/vanity-action#v0.5.0 check --repository-file - --tag v0.4.2 --packages all
```

## 5. Push a signed tag

```sh-template
git tag -s v0.4.2 -m 'v0.4.2'
git push origin v0.4.2
```

The release workflow calls `Hubs`; the step summary of its job `vanity`
names the module, the decision, the scope, the number of packages, the
catalog tag and the card:

| Module | Decision | Scope | Packages | Catalog tag |
|:--|:--|:--|--:|:--|
| `go.octolab.org/toolset/indexit` v0.4.2 | publish | all | 3 | indexit--v0.4.2 |

Card: `catalog/indexit/index.json`

In the showcase, `main` has a new commit `chore(indexit): publish v0.4.2`
signed by the App, with the entry, the card and the version file
`history/indexit/v0.4.2.json`, tagged `indexit--v0.4.2`. Once the showcase
deploys its site, the import path resolves:

```sh
go get go.octolab.org/toolset/indexit@v0.4.2
```

## Next

- [Publish from a module](/publish/): the layout, publishing a tag again,
  the name in the showcase, revoking a module, the promises and trade-offs.
- [What a module promises](/rules/): the rules the action checks on every release.
- [Troubleshooting](/troubleshooting/): what each refusal means and how to fix it.
