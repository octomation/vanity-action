---
name: vanity-action
description: Connect a Go module's repository to the OctoLab module catalog behind go.octolab.org with octomation/vanity-action. Inserts the hubs' common block and the vanity channel block into AGENTS.md, puts the vanity regions into .github/workflows/cd.hub.yml, the job hub into the release workflow and the vanity check into CI, names what the catalog owner and the maintainer still have to do, and runs check to show what the card is missing. Use when a Go module should appear on go.octolab.org, when AGENTS.md lacks the hub:vanity block, or to see what the module's card would show before a release.
metadata:
  tool: "vanity-action"
  version: "0.2.0"
  tool-version-range: ">=0.2.0 <0.3.0"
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

   The templates and the block hold the version of the action only; the script resolves it to the commit of its tag at GitHub (`git ls-remote`, an annotated tag dereferenced) and writes `octomation/vanity-action@<sha> # vX.Y.Z` and `npx …#<sha> … # vX.Y.Z`. Without the network or before the tag exists it pins by the tag and says so; run it again later to pin the SHA. A SHA already pinned for the same version is kept offline.

   In the action's own repository (`action.yml` at the root, origin `octomation/vanity-action`) the vanity regions call the action by path, `uses: ./`: a commit cannot pin its own SHA, and `./` is the code of the release commit. The regions of other channels keep their pins. Without `go.mod` at the root the script says so: the channel publishes Go modules, and `check` refuses there.

2. Set the inputs that apply, the same in the regions `link`, `publish` and `check`: `name` when the catalog name is not the repository name (kebab-case segments joined by `/`), and `packages` (`all`, `root` or `auto`). Every other text on the card comes from the repository, so the action has no inputs for them.

3. Tell the people what only they can do; the script prints this list:
   - the secrets `OCTOLAB_RELEASER_CLIENT_ID` and `OCTOLAB_RELEASER_KEY` of the GitHub App that writes to the catalog;
   - the admission of the name in the organization variable `PUB_VANITY`, by an owner of `octolab`. The refusal of the first `publish`, or of `check` with the catalog token, prints the command to run.

4. Run `check` with the tag the next release will get, read its warnings, and fix what it refuses; run it again before every tag:

   ```sh
   npx --yes github:octomation/vanity-action#v0.2.0 check --tag vX.Y.Z --packages all
   ```

   It prints the module's entry and a preview of its card: everything except the fields of the release. Warnings name a field and a problem, for example `project.kind: warning no-declaration` (no `kind--<kind>` topic) or `thumb: warning no-file` (no `docs/public/thumb.png`). A form error is a refusal; `check` counts the topics before it refuses. `check` writes nothing. Without a catalog token it says the admission was not checked. CI runs it too, with the patch after the latest stable tag, or with the first release (`v0.1.0`, `vN.0.0` for a `/vN` module) when there is none.

## What publish does

On a stable tag, `publish` writes the entry, the card, the version file `history/<name>/<tag>.json` and the catalog tag `<name>--vX.Y.Z`, in one commit. On the same tag again, run by hand from the workflow `Hubs`, it rewrites the card and the version file from what GitHub tells now; on an older tag, only that version's file. A prerelease tag is skipped: a notice, and the step stays green.

It fails only on identity, admission, signature and the artifact:

- the repository id is not the workflow's;
- `PUB_VANITY` does not admit the name, or the module is revoked in the catalog;
- the tag is not annotated, signed and verified;
- the module breaks the major version rule, or overlaps another module's packages.

A module outside `go.octolab.org`, and a template's module in a project generated from it, are skipped: the run stays green with a warning.

A problem of a text — description, topics, homepage, README, picture or the name of the release — leaves that field `null` and becomes a warning. The links of the other hubs that cannot be read are dropped with a warning. The release goes out anyway.
