---
name: vanity-action
description: Connect a Go module's repository to a vanity showcase of Hugs, such as octolab/vanity behind go.octolab.org, with octomation/vanity-action. Inserts the hubs' common block and the vanity channel block into AGENTS.md, puts the vanity regions into .github/workflows/cd.hub.yml, the job hub into the release workflow and the vanity check into CI, names what the showcase owner and the maintainer still have to do, and runs check to show what the card is missing. Use when a Go module should appear on the site of a vanity showcase, when AGENTS.md lacks the hub:vanity block, or to see what the module's card would show before a release.
metadata:
  tool: "vanity-action"
  version: "0.5.0"
  tool-version-range: ">=0.5.0 <0.6.0"
  summary: "Connects a Go module to a vanity showcase of Hugs: AGENTS.md blocks, the hub workflows and a check of the card."
  platforms: "macos linux windows"
---

# Connect a Go module to a vanity showcase

A vanity showcase is a repository with `hugs.json` of the type `vanity` at its root, such as [octolab/vanity](https://github.com/octolab/vanity): its site, `site` in `hugs.json` (`https://go.octolab.org` there), serves the import paths of its host and shows a card and a page per version for each module. The module's own workflow writes the facts of the module through `octomation/vanity-action`, by the contract of Hugs; the site makes the pages and the commands from them. Nothing in the showcase is written by hand.

## Steps

1. From the root of the module's repository, run the script of this skill:

   ```sh
   node <skill-dir>/scripts/connect.mjs --catalog-repository <owner/name>   # --dry-run to see the plan, --no-workflow to keep the workflows as they are
   ```

   `--catalog-repository` names the vanity showcase, and is required: the skill knows none of its own. It goes into the `link` and `publish` regions (`catalog-repository`), the App token of the job `vanity` (its owner and name) and the block `hub:vanity`.

   It changes these files, and only inside the markers of the hubs:

   - `AGENTS.md`: the common block `hub:presentation` and the block `hub:vanity`, in the section about releases. The text is [blocks/presentation.md](blocks/presentation.md) and [blocks/vanity.md](blocks/vanity.md), verbatim, with the showcase named. The blocks of other hubs (`brew`, `install`, `skills`) stay where they are, and the order is the same whichever skill runs first. A second run changes nothing. A block edited by hand is replaced, and the script shows the diff. The markers start again at `v1` with the contract of Hugs: a block of any other version, lower or higher, is replaced and named. Outside the blocks, fenced code included, `og.png` becomes `thumb.png`, with the diff; a size or a check of the picture's geometry that contradicts it is named, not edited.
   - `.github/workflows/cd.hub.yml`, the workflow of all hubs, from the frame [templates/cd.hub.yml](templates/cd.hub.yml) when there is none: the step `Link vanity` ([templates/link.vanity.yml](templates/link.vanity.yml)) and the job `vanity` ([templates/publish.vanity.yml](templates/publish.vanity.yml)), each between its markers, in the order of the channels. Each link step writes one object into `.hub-links/<channel>.json`; the step `Merge the links` of the frame gives every `publish` the array of them. The step of the previous frame, which merged them into an object by channel, is replaced with it and its diff shown; a step of another form refuses, with its line.
   - The release workflow, the one that runs on tags and has a job that releases (GoReleaser or a GitHub release): the job `hub` after it ([templates/hub.job.yml](templates/hub.job.yml)). No release workflow: the minimal `.github/workflows/cd.yml` ([templates/cd.yml](templates/cd.yml)): the job `release` creates the GitHub release of the tag from its annotation, then the job `hub` runs. When the release job is not clear, the script names the text to add and changes nothing.
   - CI, the workflow that runs on pull requests: the job `hub-check` ([templates/hub-check.job.yml](templates/hub-check.job.yml)) and the step `Check vanity` ([templates/check.vanity.yml](templates/check.vanity.yml)). No CI: [templates/ci.hub.yml](templates/ci.hub.yml).

   An unclosed pair of markers or a region met twice refuses, and that file stays as it is. A job that calls `octomation/vanity-action` outside the regions, and `vars.PUB_VANITY` passed to a step, are named: remove them, `cd.hub.yml` publishes now.

   The templates and the block hold the version of the action only; the script resolves it to the commit of its tag at GitHub (`git ls-remote`, an annotated tag dereferenced) and pins the action and its `npx` commands to that commit, with the version in a comment (`@<sha> # vX.Y.Z`, `#<sha> … # vX.Y.Z`). Without the network or before the tag exists it pins by the tag, marked on the same line (`octomation/vanity-action@vX.Y.Z # pin: sha after release`), and says so; run it again later with the network to pin the SHA. A SHA already pinned for the same version is kept offline.

   In the action's own repository (`action.yml` at the root, origin `octomation/vanity-action`) the vanity regions call the action by path, `uses: ./`: a commit cannot pin its own SHA, and `./` is the code of the release commit. The regions of other channels keep their pins. Without `go.mod` at the root the script says so: the channel publishes Go modules, and `check` refuses there.

2. Set the inputs that apply, the same in the regions `link`, `publish` and `check`: `name` when the catalog name is not the repository name (kebab-case segments joined by `/`), and `packages` (`all`, `root` or `auto`). Every other text on the card comes from the repository, so the action has no inputs for them.

3. Tell the people what only they can do; the script prints this list:
   - the secrets `OCTOLAB_RELEASER_CLIENT_ID` and `OCTOLAB_RELEASER_KEY` of the GitHub App that writes to the showcase;
   - the admission of the repository in the organization variable `PUB_VANITY`, by an owner of the showcase's organization: one key per repository, its id, with `owner/repo` as the value for the reader, whatever modules it publishes. The refusal of the first `publish` prints the command to run.

4. Run `check` with the tag the next release will get, read its warnings, and fix what it refuses; run it again before every tag:

   ```sh
   gh api repos/<owner>/<repo> | npx --yes github:octomation/vanity-action#v0.5.0 check --repository-file - --tag vX.Y.Z --packages all
   ```

   `check` makes zero network calls: it reads repository metadata from `--repository-file` (or `--event-file` in CI, where `hub-check` passes `event-file: ${{ github.event_path }}`), lists local Go packages offline (`GOPROXY=off`, `GOTOOLCHAIN=local`), and prints the module's entry and a preview of its card: everything except the fields of the release. Warnings name a field and a problem, for example `project.kind: warning no-declaration` (no `kind--<kind>` topic) or `thumb: warning no-file` (no `docs/public/thumb.png`). A form error or a repository identity mismatch against `GITHUB_REPOSITORY` / `GITHUB_REPOSITORY_ID` is a refusal; `check` counts the topics before it refuses. `check` takes neither `catalog-repository` nor `token` and writes nothing; `PUB_VANITY` admission and `ownership.yml` stay enforced by `publish` and `vet`. CI runs `check` on every pull request and push to `main` with `event-file: ${{ github.event_path }}` and the patch after the latest local stable tag, or with the first release (`v0.1.0`, `vN.0.0` for a `/vN` module) when there is none.

## What publish does

Before anything is written, `publish` reads `hugs.json` of the showcase: no file, another type than `vanity`, or a contract older than the action's refuses; a module outside the host of `site` is skipped with a warning.

On a stable tag, `publish` writes the entry `modules/<module path>.json`, the card `catalog/<name>/index.json`, the version file `history/<name>/<tag>.json` and the catalog tag `<name>--vX.Y.Z`, in one commit (`decision: publish`). The card carries `type: vanity`, `written_by` (the action and its version), the module's packages main and all its packages, and `neighbors`: the facts the other channels of the release gave, from the input `links`. It carries no page and no command: the site of the showcase makes them. `Link vanity` gives the other channels the facts of this module (`#VanityRef`: the showcase, the name, the tag, the module path and its packages main).

Between releases the catalog does not follow the repository. To bring the card up to date without a release (a new description, topics, website, or the neighbours), run the `Hubs` workflow (`cd.hub.yml`) by hand with the tag, or with an empty tag for the latest stable release. The same tag published again rewrites the card and its version file from what GitHub tells now, where the data changed (`decision: publish`, no new catalog tag); a run with nothing new writes nothing (`decision: unchanged`). A tag older than the catalog's current version writes only its version file (`decision: history`). A prerelease tag, or a tag whose GitHub release is a draft or a prerelease: `publish` ends with `decision: skip`, a notice and a green step, nothing written, and `link` gives no link (`decision: none`).

It fails only on identity, admission, signature and the artifact:

- the repository id is not the workflow's;
- `PUB_VANITY` does not admit the repository (its id is no key), or the module is revoked in the catalog;
- the name's line of `ownership.yml` in the showcase is another repository's, or the showcase has no `ownership.yml` (the first publication of a free name claims its line in the same commit);
- the module, or its name, belongs to another repository in the showcase: the gate admits repositories, and the showcase holds a name for one;
- the tag is not annotated, signed and verified;
- the module breaks the major version rule, or overlaps another module's packages.

- the showcase has no `hugs.json`, is of another type, or accepts an older contract;
- a link of the input `links` has a form the contract does not know, or two links have the same type and showcase.

A module outside the host of the showcase's site, and a template's module in a project generated from it, are skipped: the run stays green with a warning.

A problem of a text — description, topics, homepage, README, picture or the name of the release — leaves that field `null` and becomes a warning. The link to this showcase itself is dropped with a notice. The release goes out anyway.

## Promises and trade-offs

Say them to the user when they matter:

1. The catalog does not follow the repository: a change of the description, topics, website, archived flag, name or release text reaches the card only when the project publishes again (the `Hubs` workflow by hand, an empty tag for the latest stable release).
2. What the card says about the neighbours is what the publisher passed at the time of publishing; it may differ from the neighbour's catalog (a publish failed there, the neighbour was revoked). Publishing again fixes it.
3. No data about a neighbour, no neighbour block: a missing link is not an error for the card, the build or the publish.
4. A revoked module disappears from the catalog: its card and version files go, and the site shows no page for it. The entry stays, so the import path keeps resolving for those who already depend on the module; what was already spread is revoked by Go's own means (a `retract` directive in `go.mod` of a new version).
5. The App token of the publish step is minted without `permission-*` and gets all the permissions of the App installation: it needs them to read the admission variable `PUB_VANITY`. The risk is accepted: every publisher is in the owner's own organizations.

## Move the showcase to the contract of Hugs

For an owner of the showcase, when it moves to v0.2.3: the showcase's check (`vet`) names the fix. From v0.2.3 the cards live in `catalog/<name>/index.json` instead of `cards/`, carry `type` and `written_by` instead of `publisher`, `neighbors` as an array of facts, and neither a link nor commands; a version file carries no commands either; the root holds `hugs.json` (`{"schema": 1, "type": "vanity", "site": "https://<host>"}`). `vet` refuses a showcase with `cards/`. There is no rewrite: each module publishes its current version again on v0.2.3 (its `Hubs` workflow by hand), which writes the new card and version file. The check:

```sh
npx --yes github:octomation/vanity-action#v0.5.0 vet .
```

`vet` reads no gate: it holds one module name to one `repository_id` on the records of the showcase. From v0.3.0 `PUB_VANITY` is `{"<repository id>": "owner/repo"}`, read only by `publish`; the earlier form, module name to id, is refused with a fixed message, so the owner rewrites the variable together with moving the publishers to v0.3.0.

## Revoke

Only when the owner asks. Under the owner's `gh` login and git:

```sh
node <skill>/scripts/revoke.mjs <name>... --catalog <owner/name> --reason <text> [--hub <dir>] [--dry-run] [--no-push]
```

The names are positional, at least one; `--catalog` names the showcase and is required, the script knows none of its own; `--reason` is required, one line. `--hub` is a local clone of the showcase; without it the script clones it into a temporary directory. `--dry-run` prints the plan (the files removed, the commit message) and writes nothing; without it the script acts. `--no-push` commits locally and does not push; a later run without it pushes the commit.

The catalog's own option: `--check <cmd>`, the check of the catalog that runs before the commit; by default the one the catalog's build runs, `vanity-action vet` of this version, pinned by the commit of its tag.

In this order, each step skipped when it is done already, so a second run finishes an interrupted one: in the clone one commit deletes `catalog/<name>/` (the card and its picture) and `history/<name>/` and writes the mark `revoked/<name>.json` with the reason, while the entry `modules/<module path>.json` stays for the import path; the check of the catalog runs, then the push. The message names what is revoked and why: the commit is the audit. `publish` refuses a revoked name. Neighbours' records keep their links to it until their next publication. The mark carries the module's `repository_id`: its card's, or, for a private module, the id GitHub gives the repository of its entry.

`PUB_VANITY` is not touched: it admits repositories, not modules. Whether the publisher stays admitted is the owner's separate decision. The script prints the command that removes the repository's key; do not run it unless the owner asks, and say that it stops every module of that repository, not only the revoked ones. While the repository stays admitted, the mark keeps the module out all the same: `publish` refuses a revoked name, and `vet` refuses a card next to a mark.

`ownership.yml` is not touched either: a revocation does not free the name, its line stays. Removing the line frees the name; it is a maintainer's commit of its own, not part of revoke.
