---
title: Troubleshooting
description: What each warning, notice and error of the action means and how to fix it. Credentials, the release tag and its signature, the module path and major version, names, frozen releases and the catalog rules.
---

# Troubleshooting

Every refusal names its reason in an `::error::` annotation of the job, and
most name the fix. The messages below are quoted as the action writes them,
with your values in place of `<…>`.

## Green, but nothing was published

**`OCTOLAB_RELEASER_CLIENT_ID and OCTOLAB_RELEASER_KEY are not available to this repository`**

The credentials check of the job found no secrets. Make them available to the
repository as organization or repository secrets; see
[Get started](/quick-start/#2-make-the-releaser-credentials-available).

**`<tag> is a prerelease: the catalog keeps stable releases only, nothing to publish`**

As intended: `vX.Y.Z-…` tags are not published. The stable release will be.

**`<module> is not a go.octolab.org module: nothing to publish.`**

`go.mod` declares a path outside `go.octolab.org`, typically in a project
generated from a template. Declare a `go.octolab.org` path, or remove the
vanity job.

**`<module> belongs to <template>, the template this repository was generated from: nothing to publish.`**

The project still declares its template’s module path. Rename the module in
`go.mod`, or remove the vanity job.

**`octolab/vanity already holds <module> <newer>; <tag> is older and was never published, nothing to do`**

A `backport`: the catalog serves the newest release, and this older one never
reached it. Nothing to fix.

## The release tag

**`<tag>: a lightweight tag; release tags are annotated and signed`**

Delete the tag before anyone pins it, and tag again, annotated and signed:
`git tag -s <tag> -m <tag>`, then push it.

**`<tag>: GitHub does not verify its signature (<reason>)`**

GitHub could not tie the signature to your account. By the reason:

- `unsigned`: the tag has no signature; tag with `-s`.
- `unknown_key`: the key is not on your GitHub account as a **Signing key**;
  add it in **Settings → SSH and GPG keys**.
- `bad_email`, `unverified_email`, `no_user`: the tagger email is not a
  verified email of the account that holds the key.

Check what GitHub sees:

```sh
sha="$(gh api repos/OWNER/REPO/git/ref/tags/v1.2.3 -q .object.sha)"
gh api "repos/OWNER/REPO/git/tags/${sha}" -q .verification
```

**`<tag>: the ref points at the tag object of "<other>"`**

The tag was created from another tag’s object. Tag the commit again with its
own name.

**`<tag> points at <sha>, but the checkout is at <head>; check out the tag`**

The job checked out another commit: a branch, or a dispatch without
`ref: refs/tags/<tag>`. Check out the tag, as the
[cd.yml](/publish/#a-workflow-of-its-own) does.

**`source-tag <tag>: release tags look like vX.Y.Z`**

The tag is not a version, or has build metadata, `+…`. On a branch,
`github.ref_name` is the branch name: pass `source-tag`.

**`source-sha <sha> is not the checked out commit <head>`**

The commit the workflow released is not the one checked out. Check out the
release, or leave `source-sha` out.

## The module

**`no go.mod at the repository root: only a module with go.mod at the repository root can be published`**

Only root modules are published: `go.mod` sits at the root of the
repository.

**`<workspace>: not a git checkout; check out the repository at the workspace root first`**

The job has no checkout step, or checks out into a `path:`. Check the
repository out at the workspace root, without `path:`.

**`<tag> is major version <N>, but <module> has no /v<N> suffix: Go requires the module path <module>/v<N> for it`**

From v2, the module path ends in the major version. Change `go.mod` to
`<module>/v<N>`, update the imports, and release again; see
[Go’s major version rule](/rules/#gos-major-version-rule).

**`<tag> does not match the major version suffix of <module>`**

A `/vN` module releases `vN.x.y` only: a `/v2` module takes no `v3.0.0`.

**`name "<name>" must be kebab-case segments (a-z, 0-9, -) joined by /, at most 64 characters; the repository name <repo> doesn't fit, set the name input`**

The repository name is not a valid catalog name, such as one with capitals or
dots. Set the `name` input.

## The catalog

**`<name>--<tag> already exists on <sha> with another release of <module>; a published release is frozen, ship a new version`**

This version was published from another commit, scope or package list. A
published release never changes: release the next version.

**`<name>--<tag> already exists on <sha> for another module: the name <name> belongs to another module, set the name input`**

Another module took the name. Set the `name` input to a free one.

**`<module> is published under the name <old>, not <name>; set the name input to <old>, or a maintainer renames it`**

The module keeps the name it was published with. Set `name: <old>`, or ask
a catalog maintainer to rename it.

**`<module> is claimed by <repository>; a maintainer moves it to <yours>`**

The entry belongs to another repository, such as the one the module moved
from. A catalog maintainer moves it.

**`the catalog with this entry is invalid: …`**

The new entry would break a [catalog invariant](/entry/#the-catalog), named
after the colon:

- `package <path> is listed by both <a> and <b>`: two modules publish the
  same package; one of them has to give it up.
- `<a> renders <page>, which <b> publishes as a package`: a parent directory
  of your package is another module’s package.
- `name <name> is taken by both <a> and <b>`: set another `name`.

**`main of octolab/vanity kept moving; 5 attempts failed, run it again`**

Other publications kept landing in between. Rerun the job.

**`<catalog>@<sha>: GitHub does not report the commit as verified; refusing to tag it`**

The entry is on `main`, but GitHub has not verified the commit yet. Rerun the
job: it finds the commit and tags it, as `tag`.

**`<sha> published <module> <tag> but is not a verified commit of octolab-releaser[bot]; a maintainer tags it <name>--<tag>`**

The version reached `main` in a commit the action did not write. A catalog
maintainer checks it and creates the tag.

## Tokens and the API

**`<owner>/<name>: repository not found or not readable with the token`**

`github-token` can’t read the module’s repository. The workflow’s own token
can; a custom one needs read access.

**`octolab/vanity: no main branch, or the token can't read it`**, or a
`GET …: 403`, `POST …: 403` or `graphql: …` error

The catalog token can’t read or write the catalog. Mint it as the job does,
for `owner: octolab`, `repositories: vanity` and
`permission-contents: write`, and check that the Releaser App is installed on
the catalog.

**`go is not on PATH; set it up before the action`**

Add `actions/setup-go` before the action. Go 1.21 or later works, whatever
the module’s `go` directive says.
