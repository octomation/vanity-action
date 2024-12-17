---
title: Get started
description: Publish a Go module to go.octolab.org with its next release, step by step. The module path, the Releaser secrets and the admission, a signing key GitHub knows, the job in the release workflow, and the first signed tag.
---

# Get started

By the end of this page, your module’s next release tag puts it on
`go.octolab.org`: `go get go.octolab.org/<path>@vX.Y.Z` resolves to your
repository, and the catalog has your entry and your module's card. It takes
five steps, and the first three are done once per repository.

## 1. Declare the module path

The module path is the `go.octolab.org` URL, in the `go.mod` at the root of
the repository:

```go
module go.octolab.org/toolset/indexit
```

Only root modules are published: `go.mod` sits at the root of the
repository, and nested modules are not. From major version 2, the
path ends in the major version, as Go requires: `go.octolab.org/toolset/indexit/v2`
for `v2.x.y` releases.

## 2. Make the Releaser credentials available, and get admitted

The action writes to [octolab/vanity](https://github.com/octolab/vanity) with
a token of the OctoLab Releaser GitHub App, minted in the job from two secrets:

| Secret | What it is |
|:--|:--|
| `OCTOLAB_RELEASER_CLIENT_ID` | the client ID of the App |
| `OCTOLAB_RELEASER_KEY` | its private key |

In the OctoLab organizations they are organization secrets: check that the
repository can see them in **Settings → Secrets and variables → Actions**.
Elsewhere, ask a catalog maintainer. Without them the job warns and ends
green, so a release never fails for want of them; see
[Publish from a module](/publish/#without-the-credentials).

The catalog admits a module by the organization variable `PUB_VANITY`: its
name, the repository name by default, maps to the id of your repository. An
owner of octolab adds it once; a release before that fails with the command
that does it, and a rerun of the job publishes. See
[The card and the gate](/card/#the-gate).

Optionally, describe the module for its card on the catalog's site: the
repository's description on GitHub as `<emoji> <what it is>`, an https
homepage, and a picture `docs/public/thumb.png` of 2400×1260. The same set
serves the announcements of
[changelog-action](https://changelog-action.octolab.org/).

## 3. Sign your tags with a key GitHub knows

The action accepts only an annotated tag whose signature GitHub verifies.
Any key you already sign commits with works. To set up an SSH key:

```sh
git config --global gpg.format ssh
git config --global user.signingkey ~/.ssh/id_ed25519.pub
git config --global tag.gpgSign true
```

Then add the same public key on GitHub in **Settings → SSH and GPG keys** as
a **Signing key**, and tag with an email that is verified on your account.
A GPG key works the same way.

## 4. Add the job

Add a job to the workflow that already runs on your release tags, after the
release job:

```yaml
  # a job of its own: if publishing fails after the release is out, rerun
  # only this job; the catalog keeps stable releases only
  vanity:
    name: Publishing the module
    needs: [ release ]
    if: startsWith(github.ref, 'refs/tags/v') && !contains(github.ref_name, '-')
    runs-on: ubuntu-24.04
    permissions:
      contents: read

    steps:
      # without the Releaser credentials (a project generated from a template,
      # a private repository on the Free plan) warn and end successfully
      - name: Check the Releaser credentials
        id: preflight
        env:
          OCTOLAB_RELEASER_CLIENT_ID: ${{ secrets.OCTOLAB_RELEASER_CLIENT_ID }}
          OCTOLAB_RELEASER_KEY: ${{ secrets.OCTOLAB_RELEASER_KEY }}
        run: |
          if [ -n "${OCTOLAB_RELEASER_CLIENT_ID}" ] && [ -n "${OCTOLAB_RELEASER_KEY}" ]; then
            echo 'ready=true' >> "${GITHUB_OUTPUT}"
          else
            echo '::warning title=Vanity::OCTOLAB_RELEASER_CLIENT_ID and OCTOLAB_RELEASER_KEY are not available to this repository; set them as organization or repository secrets to publish the module to go.octolab.org. Nothing was published.'
            echo 'ready=false' >> "${GITHUB_OUTPUT}"
          fi
      - name: Checkout the repository
        if: steps.preflight.outputs.ready == 'true'
        uses: actions/checkout@v7.0.1
        with: { persist-credentials: false }
      - name: Set up Go environment
        if: steps.preflight.outputs.ready == 'true'
        uses: actions/setup-go@v7.0.0
        with: { go-version: 1.27.4, cache: false }
      # no permission-* inputs: the token inherits Variables: read, which
      # the gate needs to read PUB_VANITY
      - name: Mint the catalog token
        if: steps.preflight.outputs.ready == 'true'
        id: catalog
        uses: actions/create-github-app-token@v3.3.0
        with:
          client-id: ${{ secrets.OCTOLAB_RELEASER_CLIENT_ID }}
          private-key: ${{ secrets.OCTOLAB_RELEASER_KEY }}
          owner: octolab
          repositories: vanity
      - name: Publish the module to go.octolab.org
        if: steps.preflight.outputs.ready == 'true'
        uses: octomation/vanity-action@v0.2.0
        with:
          token: ${{ steps.catalog.outputs.token }}
          catalog-repository: octolab/vanity
          packages: all
          # name: ecosystem/tablo # when the repository name is taken or doesn't fit
```

No release workflow yet? [Publish from a module](/publish/#a-workflow-of-its-own)
has a `cd.yml` with this job alone, and a dispatch to try it dry first.

## 5. Push a signed tag

```sh
git tag -s v0.4.2 -m 'v0.4.2'
git push origin v0.4.2
```

The job’s step summary names the module, the decision, the scope, the number
of packages, the catalog tag and the card:

| Module | Decision | Scope | Packages | Catalog tag |
|:--|:--|:--|--:|:--|
| `go.octolab.org/toolset/indexit` v0.4.2 | publish | all | 3 | indexit--v0.4.2 |

Card: `cards/indexit/index.json`

In octolab/vanity, `main` has a new commit `chore(indexit): publish v0.4.2`
signed by the App, with the entry and the card, tagged `indexit--v0.4.2`. Once the catalog deploys its
pages, the import path resolves:

```sh
go get go.octolab.org/toolset/indexit@v0.4.2
```

## Next

- [Publish from a module](/publish/): both workflows, a dry run, publishing a
  tag again, the name in the catalog.
- [What a module promises](/rules/): the rules the action checks on every release.
- [Troubleshooting](/troubleshooting/): what each refusal means and how to fix it.
