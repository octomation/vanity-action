---
title: Troubleshooting
description: What each warning, notice and error of the action means and how to fix it. The showcase and its hugs.json, credentials, the gate, the card, the neighbours, the release tag and its signature, the module path and major version, names, frozen releases and the rules of the showcase.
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

**`<module> is not a module of <host>, the site of <catalog>: nothing to publish. Remove the vanity job, or declare a <host> module path in go.mod.`**

`go.mod` declares a path outside the host of the showcase’s site, typically
in a project generated from a template, or the workflow names another
showcase than the one the module belongs to. Declare a path under that
host, name the right showcase in `catalog-repository`, or remove the vanity
job.

**`<module> belongs to <template>, the template this repository was generated from: nothing to publish.`**

The project still declares its template’s module path. Rename the module in
`go.mod`, or remove the vanity job.

**`<module> <tag> is older than <current>, and the module is <visibility>: no file of history`**

A tag older than the showcase’s current version of a module that is not
public: `history`, and nothing to write, since only a public module has
version files. Nothing to fix.

**`decision: unchanged`**

The tag was published again and nothing on GitHub changed since: no commit,
`catalog-commit` is empty. Change the description, topics or release
first, then run `Hubs` again.

## The showcase

`publish` reads `hugs.json` of the showcase before anything is written; a
refusal here writes nothing.

**`<catalog> has no hugs.json on main: it is not a showcase of the Hugs contract; its owner adds hugs.json with the type vanity and the site`**

`catalog-repository` names a repository without `hugs.json`: another
repository than the showcase, or a showcase that has not moved to the
contract yet. Its owner adds `{"schema": 1, "type": "vanity", "site":
"https://<host>"}` at the root; see
[Move a showcase to the contract of Hugs](/card/#move-a-showcase-to-the-contract-of-hugs).

**`<catalog> is a showcase of type "<type>", not vanity: name the vanity showcase in catalog-repository`**

The workflow names a showcase of another channel, such as the Homebrew tap.
Name the vanity showcase.

**`<catalog> accepts the contract <N>, this action writes the contract <M>: the showcase moves to a version of Hugs that accepts it first`**

The showcase takes an older contract than the action writes. Its owner moves
it first; until then keep the pin the showcase accepts.

**`<catalog>: hugs.json has no site of the form https://<host>`**, **`hugs.json is not JSON`**, and the like

The file is broken. Its owner fixes it.

**`<catalog>: the host of the site <site> has no dot: no Go module path lives under it`**

A Go module path starts with a host name with a dot. The owner names the
site the showcase serves the import paths on.

## The gate

The gate refuses before anything is written; after the fix, rerun the failed
job: `gh run rerun <run-id> --failed`.

**`<catalog> does not admit <repository> (repository <id>). The owner admits it: id="$(gh api repos/<repository> -q .id)" && … Then run the job again.`**

`PUB_VANITY` has no key for your repository’s id. An owner of the
showcase’s organization runs the printed command with their own `gh`: it
adds the pair of the id and `owner/repo` and reads the variable back. One
key admits every module of the repository.

**`<catalog> has no PUB_VANITY shared with it, so it admits no repository. The owner of <org> creates it with the first repository: …`**

The showcase has no gate yet. Its owner creates the variable with the printed
command.

**`<catalog> admits <repository> by its id, but the value of its key in PUB_VANITY does not name <repository>; the owner may bring it up to date: …`** (a warning titled `PUB_VANITY`)

The repository was renamed or moved since it was admitted. Nothing is
refused: the id decides. The owner may run the printed command, which
rewrites the value.

**`<module> is claimed by <repository URL>; a maintainer moves it to <repository URL>`**, **`name <name> is taken by both <module> and <module>`**

The module, or its name, belongs to another repository in the showcase.
The gate admits repositories, not names, so this is the showcase’s own
rule ([ownership.yml](#ownershipyml) below holds the names): set the `name` input to another name, or ask a maintainer of the
showcase to move the module, for example to a repository that replaced the
old one.

**`<catalog>: the token cannot read the organization variables shared with it (403); grant the App the repository permission Variables: read and mint the token without permission-* inputs, or wait out a rate limit, then run the job again`**

The catalog token can’t read the gate. Drop `permission-contents: write` and
any other `permission-*` input from the step that mints it, and check that
the App has Variables: read on the showcase.

**`<catalog>: the organization variables are not readable (404); install the App on it, then run the job again`**, **`<catalog>: the organization variables could not be read (<status>); run the job again`**

The App is not installed on the showcase, or the API didn’t answer. The gate
never publishes unchecked: fix the installation, or rerun the job.

**`<catalog>: PUB_VANITY: a key is not a repository id; the gate is {"<repository id>": "owner/repo"}; the owner fixes the variable`**, and the like

The variable is not of its form: broken, or of the earlier form, module
name to repository id, which v0.3.0 no longer reads. Its owner rewrites it
as a JSON object of repository id to `owner/repo`, one key per publishing
repository. The message is fixed: it never shows a key or a value of the
variable. The same for `PUB_VANITY is not valid JSON`, `is not a JSON
object` and `a value is not an owner/repo string`.

**`<repository> has id <id>, but the workflow runs in repository <other>`**

The `github-token` reads another repository than the one the workflow runs
in. Use the workflow’s own token.

## ownership.yml

[`ownership.yml`](/card/#ownershipyml) of the showcase says which
repository holds which name. `publish` reads it on the head it writes on;
a refusal here writes nothing.

**`<name> is held by <owner/repo> (repository <id>) in ownership.yml; choose another name, or a maintainer moves the line`**

Another repository holds the name, by its first publication or a
maintainer’s reservation. Set the `name` input to a free one, or ask a
maintainer of the showcase to move the line to your repository’s id. The
same in `check`: **`<name>: held by <owner/repo> (repository <id>)`**.

**`<catalog>: ownership.yml is missing; every showcase holds its names in it`**

The showcase has no `ownership.yml`. Its maintainer seeds it from the
records, a line per name, and commits it; then rerun the job. `vet` says
the same of the checkout.

**`<catalog>: ownership.yml:<n>: expected <name>: {"<repository id>": "owner/repo"}`**, **`ownership.yml:<n>: <name> is out of order; lines are sorted by name`**, **`ownership.yml:<n>: <name> appears twice`**

A hand edit broke the file at line `<n>`: a comment, a blank line, an
indent, quotes around the name, an id with a leading zero, an unsorted or
repeated name, a last line without its newline. The maintainer fixes the line; `vet` names it too.

**`<catalog>: ownership.yml is not a regular file; a maintainer repairs it`**

The file is a link or a directory. A maintainer replaces it with the file.

**`<catalog>: <path>: repository <id> does not hold <name>; ownership.yml gives it to <owner/repo> (<id>)`**

A card or a version file of the name carries another `repository_id` than
its line: the showcase is inconsistent. A maintainer decides whose the name
is and fixes the line or removes the stray records. `vet` names every such
record, a mark of a revoked module included.

**`<catalog>: <path> is of repository <id>, and ownership.yml has no line of <name>; the showcase is inconsistent, a maintainer fixes it`**

The name has no line, so the first publication would claim it, but a card
or a version file of it belongs to another repository. A maintainer adds
the line of the repository that holds the name.

**`history/<name>/<tag>.json names no repository_id of a repository; a maintainer repairs it`**

A version file of the name names no repository: whose it is can’t be told,
so nothing is written over it.

**`<name> has records but no line in ownership.yml`** (`vet`)

An entry, a card, a version file or a mark of the name is there, and the
file has no line of it: added by hand, or from before the file. The
maintainer adds the line of the repository that holds the name.

**`not checked: ownership.yml of <showcase> is not readable`** (a warning of `check`)

`check` read the file neither without a token nor through the API. Nothing
is refused; `publish` reads it with the catalog token.

**`<showcase>: ownership.yml is missing; every showcase holds its names in it`** (a warning of `check`)

The showcase is readable and has no file: `publish` would refuse. Its
maintainer adds it, an empty one when it holds no names yet.

**`ownership.yml:<n>: expected …; nothing is written`** and the other messages of the form (`describe`)

`describe` reads the file of the working copy before it decides anything.
Fix the file, then run it again. A working copy without the file gets one,
seeded from the `repository_id` of its cards, version files and marks; a
name whose records name two repositories stops it, **`ownership.yml is
missing, and the records of <name> name the repositories <a>, <b>: a
maintainer writes the line of <name>`**. A name another line holds fails
its module alone, with the message of `publish`.

**`<name> has records but no line in ownership.yml; the check of the showcase refuses it until a maintainer adds the line`** (a warning of `describe`)

`describe` wrote no line for the name: a private module, which gets no
card and whose repository it does not read, a revoked one, or a module
that failed. Everything else is written; the maintainer adds the line
before the showcase's check passes.

Notices, nothing to do: **`<name>: claimed in ownership.yml for <owner/repo> (repository <id>)`**, the first publication took the name in the same commit; **`<name>: the line of ownership.yml named <old>, now <owner/repo> (repository <id>); rewritten`**, the repository was renamed or moved.

Plain lines of `check`, nothing to do: **`ownership: <name>: yours`** and **`ownership: <name>: free, claimed by the first publication; a maintainer can reserve it now`**, the line of the name or none yet; **`ownership.yml is not checked: no catalog-repository`**, `check` ran without `--catalog-repository`: pass the showcase to see whose the name is.

## The card

A problem of a text of the card never stops `publish` or the initial fill: the
field is `null` and the log has one line per field and class,
`<name>: <field>: warning <code>` or `<name>: <field>: form error <code>`.
`check` refuses the form errors, so fix them before the tag.

**`thumb: warning no-file`**

The module has no picture. Add a PNG of 2400×1260 or 1200×630 at
`docs/public/thumb.png`.

**`project.series: invalid-declaration`**, **`project.guides: invalid-declaration`**

Check that a single `series--<slug>` has a single `family--<family>`.
For guides, check the HTTPS website and the [paths](/card/#series-and-guides)
in `.github/hugs.json` at the release commit. A malformed declaration
prevents that module’s card from being published.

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

**`the card does not pass #VanityRecord of the contract: …`**, **`history/<name>/<tag>.json does not pass #VanityVersion of the contract: …`**, **`the catalog with these cards does not pass vet; nothing is written: …`**

The card or the version file `publish` built, or the showcase the initial
fill built, fails the contract or the check, named below the line; nothing
was written. Report it: it is a bug of the action, or a showcase edited by
hand.

**`describe`: `<name>: <repository> has no tag <tag>, the version of the entry`**, **`repository <id> not found`**

The local initial fill of a showcase lists it as failed: the module’s card
stays as it is and the others are written. Restore the tag, or let a
maintainer fix the entry.

## The neighbours

The links of the other channels are checked against the contract before
anything is written. [The neighbours](/card/#the-neighbours) has the rules.

**`links: none given; the card has no neighbors`**

A warning: no channel gave a link, or the input is not
`${{ needs.links.outputs.links }}`. The card goes without neighbours.

**`links: not JSON; give the array the workflow collects with jq -s from .hub-links/*.json`**, **`links: not a JSON array; …`**

The input is not the array of refs. The step `Merge the links` of the
previous frame of `cd.hub.yml` merged an object by channel: run the skill
again, which replaces the step with the one of the contract.

**`links: a link of a form the contract does not know: …`**

A channel gave a ref that is not a `#Neighbor` of the contract, named below
the line by `cue vet`: typically an action of that channel on a version
before the contract. Move that channel’s pin, or leave its link out.

**`links[<i>]: a second link of type <type> to <showcase> (links[<j>] is the first); one channel per type and showcase`**

Two link steps write a ref of one type into one showcase. Keep one.

**`links[<i>]: the link to <showcase> itself; dropped`**

A notice: the vanity link of this release names this showcase, and a card
does not list itself.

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

```sh-template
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

The repository name is not a valid name in the showcase, such as one with
capitals or dots. Set the `name` input.

## The showcase’s rules

**`modules/<module path>.json does not pass #VanityEntry of the contract:`** and the lines of `cue`

The entry this release would write breaks the contract; nothing is written.
The lines name the field. Report it as a bug of the action, with the log.

**`<path>: schema <N>, not the contract 1 this vet reads; move the showcase's check to a version of the action that writes it`**

`vet` met a card written by a later version of the action. Move the pin of
the showcase's check to that version.

**`<path>: no record of the contract (a card catalog/<name>/index.json, its thumb.png, a file history/<name>/vX.Y.Z.json)`**

`vet` met a file under `catalog/` or `history/` that is no record: a draft,
a prerelease tag's file, a leftover. Remove it.

**`<name>--<tag> already exists on <sha> with another release of <module>; a published release is frozen, ship a new version`**

This version was published from another commit, scope or package list. A
published release never changes: release the next version.

**`<name>--<tag> already exists on <sha> for another module: the name <name> belongs to another module, set the name input`**

Another module took the name. Set the `name` input to a free one.

**`<module> is published under the name <old>, not <name>; set the name input to <old>, or a maintainer renames it`**

The module keeps the name it was published with. Set `name: <old>`, or ask
a maintainer of the showcase to rename it.

**`<module> is claimed by <repository>; a maintainer moves it to <yours>`**

The entry belongs to another repository, such as the one the module moved
from. A maintainer of the showcase moves it.

**`the catalog with this entry is invalid: …`**

The new entry would break an [invariant of the showcase](/entry/#the-catalog),
named after the colon:

- `package <path> is listed by both <a> and <b>`: two modules publish the
  same package; one of them has to give it up.
- `<a> renders <page>, which <b> publishes as a package`: a parent directory
  of your package is another module’s package.
- `<path>: <module> is not a module of <host>, the host of the site of the catalog`:
  an entry outside the host of `site`;
- `name <name> is taken by both <a> and <b>`: set another `name`.

**`cards/: the cards of the previous contract; the showcase holds them in catalog/<name>/index.json now, and a publication of this action writes them there`**

The showcase’s check, `vet` of v0.2.3, refuses a showcase that still has the
cards of the previous layout. There is no rewrite: see
[Move a showcase to the contract of Hugs](/card/#move-a-showcase-to-the-contract-of-hugs).

**`catalog/<name>/index.json: packages are not the <n> of its entry modules/<module>.json; publish <name> again`**, **`sha <sha> of <tag>, its entry holds <commit>`**, **`history/<name>/<tag>.json: differs from catalog/<name>/index.json in …`**

The records of the showcase do not agree: a file edited by hand, or written
by another tool. Publish the module again, with the `Hubs` workflow by hand
and the entry’s tag.

**`main of <catalog> kept moving; 5 attempts failed, run it again`**

Other publications kept landing in between. Rerun the job.

**`<catalog>@<sha>: GitHub does not report the commit as verified; refusing to tag it`**

The entry is on `main`, but GitHub has not verified the commit yet, and the
catalog tag was not created. A repeat never tags the showcase: a maintainer
of the showcase checks the commit and creates the tag `<name>--<tag>` on
it.

## Tokens and the API

**`<owner>/<name>: repository not found or not readable with the token`**

`github-token` can’t read the module’s repository. The workflow’s own token
can; a custom one needs read access.

**`<catalog>: no main branch, or the token can't read it`**, or a
`GET …: 403`, `POST …: 403` or `graphql: …` error

The catalog token can’t read or write the showcase. Mint it as the job
does, with the owner and the name of the showcase in `owner` and
`repositories`, without `permission-*` inputs, and check that the App is
installed on the showcase.

**`publish needs the input(s): catalog-repository`**, **`check needs the input catalog-repository`**, **`link needs the input catalog-repository: the showcase the channel publishes into`**

The workflow names its showcase in every region, `catalog-repository:
<owner/name>`; `link` needs it since v0.2.3. Run the skill again with
`--catalog-repository`.

**`go is not on PATH; set it up before the action`**

Add `actions/setup-go` before the action with `go-version: stable`, as the
workflows of the skill do. Go 1.21 or later works, whatever the module’s `go`
directive says.

**`<go version> is older than Go 1.17, which the packages helper needs: set up a newer Go before the action, such as actions/setup-go with go-version: stable`**

The runner’s `go` cannot build the helper that lists the packages. Up to
v0.4.0 the workflows of the skill set up Go with `go-version-file: go.mod`,
the Go of the published tag, so a tag whose `go.mod` names an old `go`
directive got an old Go. Run the skill again: its regions set up the latest
stable Go, `go-version: stable`, and the `go` directive decides nothing.
