---
name: vanity-action
description: Connect a Go module's repository to the OctoLab module catalog behind go.octolab.org with octomation/vanity-action. Inserts the hubs' common block and the vanity channel block into AGENTS.md, puts the vanity regions into .github/workflows/cd.hub.yml, the job hub into the release workflow and the vanity check into CI, names what the catalog owner and the maintainer still have to do, and runs check to show what the card is missing. Use when a Go module should appear on go.octolab.org, when AGENTS.md lacks the hub:vanity block, or to see what the module's card would show before a release.
metadata:
  tool: "vanity-action"
  version: "0.2.2"
  tool-version-range: ">=0.2.2 <0.3.0"
  summary: "Connects a Go module to go.octolab.org: AGENTS.md blocks, the hub workflows and a check of the card."
  platforms: "macos linux windows"
---

# Connect a Go module to go.octolab.org

The catalog [octolab/vanity](https://github.com/octolab/vanity) serves the import paths `go.octolab.org/...` and shows a card and a page per version for each module. The module's own workflow writes them through `octomation/vanity-action`; nothing in the catalog is written by hand.

## Steps

1. From the root of the module's repository, run the script of this skill:

   ```sh
   node <skill-dir>/scripts/connect.mjs            # --dry-run to see the plan, --no-workflow to keep the workflows as they are
   ```

   It changes these files, and only inside the markers of the hubs:

   - `AGENTS.md`: the common block `hub:presentation` and the block `hub:vanity`, in the section about releases. The text is [blocks/presentation.md](blocks/presentation.md) and [blocks/vanity.md](blocks/vanity.md), verbatim. The blocks of other hubs (`brew`, `install`, `skills`) stay where they are, and the order is the same whichever skill runs first. A second run changes nothing. A block edited by hand is replaced, and the script shows the diff. A newer block is left alone and named. Outside the blocks, fenced code included, `og.png` becomes `thumb.png`, with the diff; a size or a check of the picture's geometry that contradicts it is named, not edited.
   - `.github/workflows/cd.hub.yml`, the workflow of all hubs, from the frame [templates/cd.hub.yml](templates/cd.hub.yml) when there is none: the step `Link vanity` ([templates/link.vanity.yml](templates/link.vanity.yml)) and the job `vanity` ([templates/publish.vanity.yml](templates/publish.vanity.yml)), each between its markers, in the order of the channels.
   - The release workflow, the one that runs on tags and has a job that releases (GoReleaser or a GitHub release): the job `hub` after it ([templates/hub.job.yml](templates/hub.job.yml)). No release workflow: the minimal `.github/workflows/cd.yml` ([templates/cd.yml](templates/cd.yml)): the job `release` creates the GitHub release of the tag from its annotation, then the job `hub` runs. When the release job is not clear, the script names the text to add and changes nothing.
   - CI, the workflow that runs on pull requests: the job `hub-check` ([templates/hub-check.job.yml](templates/hub-check.job.yml)) and the step `Check vanity` ([templates/check.vanity.yml](templates/check.vanity.yml)). No CI: [templates/ci.hub.yml](templates/ci.hub.yml).

   An unclosed pair of markers or a region met twice refuses, and that file stays as it is. A job that calls `octomation/vanity-action` outside the regions, and `vars.PUB_VANITY` passed to a step, are named: remove them, `cd.hub.yml` publishes now.

   The templates and the block hold the version of the action only; the script resolves it to the commit of its tag at GitHub (`git ls-remote`, an annotated tag dereferenced) and pins the action and its `npx` commands to that commit, with the version in a comment (`@<sha> # vX.Y.Z`, `#<sha> … # vX.Y.Z`). Without the network or before the tag exists it pins by the tag, marked on the same line (`octomation/vanity-action@vX.Y.Z # pin: sha after release`), and says so; run it again later with the network to pin the SHA. A SHA already pinned for the same version is kept offline.

   In the action's own repository (`action.yml` at the root, origin `octomation/vanity-action`) the vanity regions call the action by path, `uses: ./`: a commit cannot pin its own SHA, and `./` is the code of the release commit. The regions of other channels keep their pins. Without `go.mod` at the root the script says so: the channel publishes Go modules, and `check` refuses there.

2. Set the inputs that apply, the same in the regions `link`, `publish` and `check`: `name` when the catalog name is not the repository name (kebab-case segments joined by `/`), and `packages` (`all`, `root` or `auto`). Every other text on the card comes from the repository, so the action has no inputs for them.

3. Tell the people what only they can do; the script prints this list:
   - the secrets `OCTOLAB_RELEASER_CLIENT_ID` and `OCTOLAB_RELEASER_KEY` of the GitHub App that writes to the catalog;
   - the admission of the name in the organization variable `PUB_VANITY`, by an owner of `octolab`. The refusal of the first `publish`, or of `check` with the catalog token, prints the command to run.

4. Run `check` with the tag the next release will get, read its warnings, and fix what it refuses; run it again before every tag:

   ```sh
   npx --yes github:octomation/vanity-action#v0.2.2 check --tag vX.Y.Z --packages all
   ```

   It prints the module's entry and a preview of its card: everything except the fields of the release. Warnings name a field and a problem, for example `project.kind: warning no-declaration` (no `kind--<kind>` topic) or `thumb: warning no-file` (no `docs/public/thumb.png`). A form error is a refusal; `check` counts the topics before it refuses. `check` writes nothing. Without a catalog token it says the admission was not checked. CI runs it too, with the patch after the latest stable tag, or with the first release (`v0.1.0`, `vN.0.0` for a `/vN` module) when there is none.

## What publish does

On a stable tag, `publish` writes the entry, the card, the version file `history/<name>/<tag>.json` and the catalog tag `<name>--vX.Y.Z`, in one commit (`decision: publish`). The card carries the module's packages and its own link: the page `https://<module path>/` and `go install <package>@<tag>` of each command, or `go get <module>@<tag>` for a library, the same link `Link vanity` gives the other hubs; the version file carries the commands of its version.

Between releases the catalog does not follow the repository. To bring the card up to date without a release (a new description, topics, website, or the neighbours), run the `Hubs` workflow (`cd.hub.yml`) by hand with the tag, or with an empty tag for the latest stable release. The same tag published again rewrites the card and its version file from what GitHub tells now, where the data changed (`decision: publish`, no new catalog tag); a run with nothing new writes nothing (`decision: unchanged`). A tag older than the catalog's current version writes only its version file (`decision: history`). A prerelease tag, or a tag whose GitHub release is a draft or a prerelease: `publish` ends with `decision: skip`, a notice and a green step, nothing written, and `link` gives no link (`decision: none`).

It fails only on identity, admission, signature and the artifact:

- the repository id is not the workflow's;
- `PUB_VANITY` does not admit the name, or the module is revoked in the catalog;
- the tag is not annotated, signed and verified;
- the module breaks the major version rule, or overlaps another module's packages.

A module outside `go.octolab.org`, and a template's module in a project generated from it, are skipped: the run stays green with a warning.

A problem of a text — description, topics, homepage, README, picture or the name of the release — leaves that field `null` and becomes a warning. The links of the other hubs that cannot be read are dropped with a warning. The release goes out anyway.

## Promises and trade-offs

Say them to the user when they matter:

1. The catalog does not follow the repository: a change of the description, topics, website, archived flag, name or release text reaches the card only when the project publishes again (the `Hubs` workflow by hand, an empty tag for the latest stable release).
2. What the card says about the neighbours is what the publisher passed at the time of publishing; it may differ from the neighbour's catalog (a publish failed there, the neighbour was revoked). Publishing again fixes it.
3. No data about a neighbour, no neighbour block: a missing link is not an error for the card, the build or the publish.
4. A revoked module disappears from the catalog: its card and version files go, and the site shows no page for it. The entry stays, so the import path keeps resolving for those who already depend on the module; what was already spread is revoked by Go's own means (a `retract` directive in `go.mod` of a new version).
5. The App token of the publish step is minted without `permission-*` and gets all the permissions of the App installation: it needs them to read the admission variable `PUB_VANITY`. The risk is accepted: every publisher is in the owner's own organizations.

## Move the catalog to a new card

For an owner of the catalog, when a version of the action changes the form of the card: the catalog's check (`vet`) names the fix. From v0.2.2 a card carries `packages` and `link`, and a version file `install`; the check of v0.2.2 refuses the cards of v0.2.1, and the check of v0.2.1 refuses the new fields. In a clone of the catalog, rewrite the cards and the version files in place, without the network, then check, and hand the change to the owner as one commit with the new pin of the catalog's check and its copy of `schema/vanity.cue`:

```sh
npx --yes github:octomation/vanity-action#v0.2.2 rewrite --hub .
npx --yes github:octomation/vanity-action#v0.2.2 vet .
```

The entries keep their bytes. A card behind its entry is left and named: it has no packages to take, so before the catalog moves, publish that module's current version again with the action it still pins (its `Hubs` workflow by hand with the entry's tag), then rewrite. The modules move to v0.2.2 before their next publication: run connect in each, or take Dependabot's update.

## Revoke

Only when the owner asks. Under the owner's `gh` login (writing organization variables needs `admin:org`):

```sh
node <skill>/scripts/revoke.mjs <name>... --reason <text> [--hub <dir>] [--dry-run] [--no-push]
```

The names are positional, at least one; `--reason` is required, one line. `--hub` is a local clone of the catalog `octolab/vanity`; without it the script clones the catalog into a temporary directory. `--dry-run` prints the plan (the change of `PUB_VANITY`, the files removed, the commit message) and writes nothing; without it the script acts. `--no-push` commits locally and does not push; a later run without it pushes the commit.

The catalog's own option: `--check <cmd>`, the check of the catalog that runs before the commit; by default the one the catalog's build runs, `vanity-action vet` of this version, pinned by the commit of its tag.

In this order, each step skipped when it is done already, so a second run finishes an interrupted one: the names leave `PUB_VANITY`; in the clone one commit deletes `cards/<name>/` and `history/<name>/` and writes the mark `revoked/<name>.json` with the reason, while the entry `modules/<module path>.json` stays for the import path; the check of the catalog runs, then the push. The message names what is revoked and why: the commit is the audit. `publish` refuses a revoked name. Neighbours' records keep their links to it until their next publication.
