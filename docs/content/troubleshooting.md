---
title: Troubleshooting
description: What each warning, notice and error of the action means and how to fix it. Credentials, the gate, the card, the release tag and its signature, the module path and major version, names, frozen releases and the catalog rules.
---

# Troubleshooting

Every refusal names its reason in an `::error::` annotation of the job, and
most name the fix. The messages below are quoted as the action writes them,
with your values in place of `<…>`.

## Green, but nothing was published

**`<tag> is a prerelease: the catalog keeps stable releases only, nothing to publish`**

As intended: `vX.Y.Z-…` tags are not published. The stable release will be.

**`the release <tag> is marked a draft: the catalog keeps stable releases only, nothing to publish`** (or `a prerelease`)

As intended: the GitHub release of the tag is not a stable release. Publish it,
or clear its pre-release mark, then run the workflow `Hubs` by hand with the tag.

**`<module> is not a go.octolab.org module: nothing to publish.`**

`go.mod` declares a path outside `go.octolab.org`, typically in a project
generated from a template. Declare a `go.octolab.org` path, or remove the
vanity job.

**`<module> belongs to <template>, the template this repository was generated from: nothing to publish.`**

The project still declares its template’s module path. Rename the module in
`go.mod`, or remove the vanity job.

**`<module> <tag> is older than <current>, and the module is <visibility>: no file of history`**

A tag older than the catalog’s current version of a module that is not
public: `history`, and nothing to write, since only a public module has
version files. Nothing to fix.

**`decision: unchanged`**

The tag was published again and nothing on GitHub changed since: no commit,
`catalog-commit` is empty. Change the description, topics or release
first, then run `Hubs` again.

## The gate

The gate refuses before anything is written; after the fix, rerun the failed
job: `gh run rerun <run-id> --failed`.

**`<catalog> does not admit <name> from <repository>. The owner admits it: id="$(gh api repos/<repository> -q .id)" && … Then run the job again.`**

`PUB_VANITY` has no entry for the module’s name. An owner of the catalog’s
organization runs the printed command with their own `gh`: it adds the name
with your repository’s id and reads the variable back.

**`<catalog> has no PUB_VANITY shared with it, so it admits no module. The owner of <org> creates it with the first module: …`**

The catalog has no gate yet. Its owner creates the variable with the printed
command.

**`<catalog> admits <name> for another repository, not <repository>; set the name input to another name, or the owner moves the name`**

The name belongs to another repository’s id. Set the `name` input, or ask the
owner to move the name, for example to a repository that replaced the old one.

**`<catalog>: the token cannot read the organization variables shared with it (403); grant the App the repository permission Variables: read and mint the token without permission-* inputs, or wait out a rate limit, then run the job again`**

The catalog token can’t read the gate. Drop `permission-contents: write` and
any other `permission-*` input from the step that mints it, and check that
the App has Variables: read on the catalog.

**`<catalog>: the organization variables are not readable (404); install the App on it, then run the job again`**, **`<catalog>: the organization variables could not be read (<status>); run the job again`**

The App is not installed on the catalog, or the API didn’t answer. The gate
never publishes unchecked: fix the installation, or rerun the job.

**`<catalog>: PUB_VANITY is not valid JSON; the owner fixes the variable`**, and the like

The variable is broken. Its owner fixes it: a JSON object of module name to
repository id.

**`<repository> has id <id>, but the workflow runs in repository <other>`**

The `github-token` reads another repository than the one the workflow runs
in. Use the workflow’s own token.

## The card

A problem of a text of the card never stops `publish` or the initial fill: the
field is `null` and the log has one line per field and class,
`<name>: <field>: warning <code>` or `<name>: <field>: form error <code>`.
`check` refuses the form errors, so fix them before the tag.

**`thumb: warning no-file`**

The module has no picture. Add a PNG of 2400×1260 or 1200×630 at
`docs/public/thumb.png`.

**`thumb: form error not-png`, `first-chunk-not-ihdr`, `wrong-size (<w>x<h>)`, `too-large`**

The picture is not a PNG, not 2400×1260 or 1200×630, or larger than 2 MiB.
The next release with a picture that passes brings it.

**`project.emoji: warning no-emoji`**, **`project.about: form error invalid-about`**

Write the repository’s description as `<emoji> <what it is>`, one line,
with one emoji: not a character that Unicode counts as a letter, a digit or
a space.

**`project.kind: warning no-declaration`**, **`form error multiple-values`**, **`form error unknown-value`**

Declare the axes with topics of the form `<axis>--<value>`: exactly one
`kind--<kind>`, one `theme--<theme>`, at most one `family--<family>`, and
`status--<status>` when the project is not active; the values in use are in
the common block of `AGENTS.md`. A topic that starts with a reserved prefix
is always a declaration. See [Topic axes](/card/#topic-axes).

**`project.title: warning no-heading`**, **`project.description: warning no-paragraph`**, **`too-long`**

Open `README.md` with a `# Name` line and a paragraph of at most 400
characters before the first subheading.

**`published_at: warning no-release`**

The tag has no GitHub release: the card goes without `published_at`,
`slogan` and `links.release`. Create the release, then run the workflow
`Hubs` by hand with the tag: the card is published again with them.

**`slogan: warning no-slogan`**

Title the GitHub release `<tag> — Slogan.`, with a slogan of at most 48
characters.

**`the card does not pass schema/vanity.cue: …`**, **`the catalog with these cards does not pass schema/vanity.cue; nothing is written: …`**

The card `publish` built, or the catalog the initial fill built, fails its schema, named by `cue vet` below
the line; nothing was written. Report it: it is a bug of the action, or a
catalog edited by hand.

**`describe`: `<name>: <repository> has no tag <tag>, the version of the entry`**, **`repository <id> not found`**

The local initial fill of a catalog lists it as failed: the module’s card
stays as it is and the others are written. Restore the tag, or let a
maintainer fix the entry.

## The neighbours

A link of another hub never fails the publication; what is wrong with it is
dropped, with a warning. [The neighbours](/card/#the-neighbours) has the
rules.

**`links: none given; the card has no neighbors`**, **`links: not JSON`**, **`links: not a JSON object`**

The job `links` of `cd.hub.yml` gave nothing usable: no hub gave a link, or
the input is not `${{ needs.links.outputs.links }}`.

**`links.<channel> has no https url of one line and at most 2048 characters; the link is dropped`**

That hub gave a link without a good address. Its own `link` is to blame.

**`links.<channel>.install: the <id> command is not one line of at most 512 characters; dropped`**, **`links.<channel>.life: the <role> command is not one line of at most 512 characters; dropped`**, **`links.<channel>.<fact> is not valid; dropped`**

One command or one fact is dropped, the rest of the link stays.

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
`ref: <tag>`. Check out the tag, as the job `vanity` of
[cd.hub.yml](/publish/#the-vanity-regions-of-cdhubyml) does.

**`tag <tag>: release tags look like vX.Y.Z`**

The tag is not a version, or has build metadata, `+…`. Pass the released
tag in `tag`; empty means the latest stable release.

**`<repository> has no stable vX.Y.Z release to publish`** (or `to link`)

`tag` is empty and the repository has no GitHub release that is neither a
draft nor a prerelease. Create the release of the tag, or pass the tag.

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

**`cards/<name>/index.json: no link; vanity-action rewrite --hub . writes it, or publish <name> again`**, **`no packages; …`**, **`history/<name>/<tag>.json: no install; …`**

The catalog’s check (`vet`, and `cue vet` with `field is required but not
present` on `link`, `packages` or `install`) refuses a card or a version
file written by v0.2.1 or older: since v0.2.2 a card carries its own link
and its packages, and a version file the commands of its version. When the
catalog moved to v0.2.2, its owner runs `vanity-action rewrite --hub .` in
its checkout once, in the commit of the new pin; after that, a module whose
workflow still pins v0.2.1 writes a card the catalog refuses: move the pin
(run the skill again, or take Dependabot’s update) and publish again.

**`cards/<name>/index.json: link is not the one the rule of addresses gives for <module> at <tag>, …`**, **`packages are not the <n> of its entry …`**, **`install is not the commands of <module> at <tag>, …`**

The file was edited by hand, or written by another tool: the link, the
packages and the commands follow from the entry and the rule of addresses,
never from a hand. `vanity-action rewrite --hub .` writes them again.

**`no packages, and the card is behind its entry <version>; publish <name> <version> again`**

The card is of an older version than its entry, and the catalog holds the
packages of the entry’s version only. Publish the entry’s version again:
the `Hubs` workflow by hand with that tag. Do it before the catalog moves,
with the action the module still pins, then run `rewrite`; after the move
the catalog refuses a card of the older pin, and the module first moves its
pin to the new version.

**A catalog on v0.2.1 refuses a card with `field not allowed` on `link` or `packages`**

The catalog pins a check older than the module’s action. The catalog moves
first, then the modules: see [Move a catalog to a new form of the card](/card/#move-a-catalog-to-a-new-form-of-the-card).

**`main of octolab/vanity kept moving; 5 attempts failed, run it again`**

Other publications kept landing in between. Rerun the job.

**`<catalog>@<sha>: GitHub does not report the commit as verified; refusing to tag it`**

The entry is on `main`, but GitHub has not verified the commit yet, and the
catalog tag was not created. A repeat never tags the catalog: a catalog
maintainer checks the commit and creates the tag `<name>--<tag>` on it.

## Tokens and the API

**`<owner>/<name>: repository not found or not readable with the token`**

`github-token` can’t read the module’s repository. The workflow’s own token
can; a custom one needs read access.

**`octolab/vanity: no main branch, or the token can't read it`**, or a
`GET …: 403`, `POST …: 403` or `graphql: …` error

The catalog token can’t read or write the catalog. Mint it as the job does,
for `owner: octolab` and `repositories: vanity`, without `permission-*`
inputs, and check that the Releaser App is installed on the catalog.

**`publish needs the input(s): catalog-repository`**

Since v0.2.0 the workflow names its catalog: `catalog-repository:
octolab/vanity`.

**`go is not on PATH; set it up before the action`**

Add `actions/setup-go` before the action. Go 1.21 or later works, whatever
the module’s `go` directive says.
