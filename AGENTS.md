# Agent guide

This repository is the writer of the vanity channel of Hugs: the action
that a Go module's release workflow calls to write the module's facts into
the vanity showcase the workflow names, such as
[octolab/vanity](https://github.com/octolab/vanity) behind
`go.octolab.org` (`check` before the tag, `link` for the other channels of
the release, `publish` on it), and the command line that prints an entry or
a card's preview for maintainers and checks a showcase (`vet`). It writes by
contract 1 of Hugs: `dist/schema/hugs/` is a copy of the package of the contract,
never edited here, and the action knows no showcase, host, page or command
of its own. The showcase names its site in `hugs.json`; Hugs makes the
pages and the commands from the facts. The local `describe` of the command
line fills a showcase once, when it is prepared; nothing rewrites the cards
on a schedule. It follows the model of
[octomation/changelog-action](https://github.com/octomation/changelog-action):
one organization variable as the gate, which admits publishers by their
repository id and nothing else, the showcase passed in the call.
Read this before changing anything.

## Layout

```text
action.yml               node24 action: command check, link or publish
scripts/action.mjs       the action's entry point: inputs, outputs, step summary
bin/vanity-action.mjs    the command line for maintainers (npx): check, link, describe, core, vet, entry
scripts/cli.mjs          the entry command: flags and repository metadata
scripts/entry.mjs        the entry: canonical bytes, rules, catalog invariants, versions
scripts/go.mjs           git and go: the commit's tree, the module path, the packages
scripts/packages.go      the package lister, run with the runner's go
scripts/github.mjs       REST and GraphQL on fetch
scripts/publish.mjs      the publication through the GitHub API: gate, entry, card, history, commit, tag
scripts/showcase.mjs     hugs.json of the showcase: the gate before any write, the host of its site
scripts/link.mjs         link: the module's #VanityRef for the other channels; link --hub; the neighbors of a card
scripts/history.mjs      the version file history/<name>/<tag>.json of a card
scripts/gate.mjs         PUB_VANITY, repository id to owner/repo: parsing, the decision, the commands that admit and remove a repository
scripts/ownership.mjs    ownership.yml, the names a showcase holds: the grammar, the writer, the claim, the invariant, the early check; the same file in every hub action
scripts/core.mjs         the core of a card: pure functions of a snapshot, the hubs' shared rules (tests/spec/)
scripts/snapshot.mjs     the snapshot: the repository, the release and the files, by API, working copy or clone
scripts/card.mjs         the card: its path, its profiles, the preview, its canonical bytes
scripts/check.mjs        check: the entry and the card's preview of a working copy, before the tag
scripts/describe.mjs     describe: the initial fill of a catalog, derived cards and version files
scripts/fill.mjs         describe on a working copy of a catalog, run once and locally; writes files, never commits
scripts/bytes.mjs        what cue cannot see: canonical bytes, thumb.png next to a card, the agreement of the files, the records against ownership.yml
scripts/vet.mjs          vet: the check of a showcase for its CI, by the package and by code
scripts/note.mjs         what a project provides, a port of changelog-action's note.mjs
scripts/schema.mjs       dist/schema/hugs/: the definition of each path, the vet of records and of a showcase
scripts/release-note.mjs cd's check of this repository's own note and picture
dist/schema/hugs/             the package of contract 1 of Hugs, a copy as it is: the records of every type
skills/vanity-action/    the connection skill: AGENTS.md blocks, the workflows, check, revoke
tests/                   unit and end-to-end tests on a fake GitHub
tests/fixtures/module/   a module with every kind of directory the lister meets
tests/spec/              data of the shared specification (REVISION); VANITY_SPEC points elsewhere
tests/fixtures/showcase/ the made-up showcase example/vanity of the package's examples, with a root module
tests/e2e/               offline end to end: showcase stubs (VANITY_HUB), artifacts, run.mjs
docs/                    the site at vanity-action.octolab.org: Nextra, see docs/README.md
docs/content/changelog/  the release notes, also the bodies of the GitHub releases and the announcements
docs/public/thumb.png    the picture of the project, rendered from docs/scripts/thumb.html
.github/scripts/pages.mjs  the Pages guardrails of cd.docs and doctor
.github/settings.json    the Pages domain, with HTTPS enforced; SHA pins required for Actions
```

The runner and CLI use committed Node.js 24 bundles in `dist/`. Run
`npm ci` for development and `npm run build` after changing sources,
the version or the Hugs pin. Commit the whole output, including the Go
helper and schema. CI verifies it with `npm run check:dist`. Node 22 or later and Go
1.21 or later locally, with cue v0.18.0 on `PATH` (or `CUE_BIN` naming it); if it is missing,
the tests download it like the action does. `scripts/packages.go` imports the
standard library only and runs in GOPATH mode, so it needs no `go.mod`.
`package.json` ships `bin/` and `dist/`: `npx` runs the entry
command from them, and a showcase runs `vet` of one commit of a tag, pinned
by SHA with the version in a comment.

The entry format and the catalog invariants are defined twice, here in
`scripts/entry.mjs` and in the catalog's `bin/catalog.py`; a change of one is
a change of both, and must keep reading the entries already published.

## The card and the gate

`dist/schema/hugs/` is the contract with every showcase and every module: the
package of Hugs, copied without a change; a new version of it comes from
Hugs, never from an edit here. The action writes `#VanityRecord`
(`catalog/<name>/index.json`), `#VanityVersion` (`history/<name>/<tag>.json`),
`#VanityEntry` (`modules/<module path>.json`), `#VanityRevoked` and, from
`link`, `#VanityRef`; `publish` vets the card, the version file and the
entry against the package before it writes, and `vet` every record of a
showcase.
What the package cannot see is code here: canonical bytes, the agreement
of the entries, cards and version files, and their agreement with
`ownership.yml`, so one module name to one `repository_id`
(`scripts/bytes.mjs`, `scripts/ownership.mjs`),
the root module and the host of the site (`scripts/entry.mjs`), the link to
the own showcase and a second link of one type and showcase
(`scripts/link.mjs`). Never write a page address, a host or a command: the
site of the showcase makes them. Before anything is written, `publish`
reads `hugs.json` of the showcase (`scripts/showcase.mjs`). A change a
showcase must follow is a breaking release, a new minor before 1.0 (see
Versions). README's "The card", "The gate" and "What a
showcase repository provides" describe both sides; change them together
with the code. The card's bytes are canonical: two runs of one release
write the same bytes, which a test keeps.

Read the project declaration through `@octolab/hugs/project`. For public cards, `check` reads `.github/hugs.json` in the
working copy, `publish` at the release commit and `describe` at the resolved
artifact commit. Invalid guides or a series without a family stop the
affected module. Update the showcase’s Hugs and `vet` pins before using
these optional fields of contract 1.

`scripts/note.mjs` is a port of changelog-action's `scripts/note.mjs`: a
module gives one description and one picture to both actions, and this
repository's own note and picture pass the announcement's rules. Keep it in
step with the version of changelog-action that `cd` pins.

The gate, `PUB_VANITY`, is `{"<repository id>": "owner/repo"}`: a
repository is admitted when its id is a key, and one key admits all its
modules. The value is for people and decides nothing; a value that does
not name the caller is a warning titled `PUB_VANITY`. It fails closed: a variable that is not
of that form, the earlier form of module name to id included, refuses with
a fixed message. It is read only where a publication is judged: `publish`,
and `check` with the catalog token; `vet`, `describe` and `revoke` never
read it. That a module name belongs to one repository is the rule of the
showcase, written in its `ownership.yml` and held by `vet` on its records
and by `publish` on the showcase it is about to write; never move that rule
into the gate, and never let the gate read the file.

`ownership.yml` at the root of a showcase is one line per name,
`<name>: {"<repository id>": "owner/repo"}`, the module name as in
`catalog/<name>/`, sorted bytewise, nothing else; `scripts/ownership.mjs`
parses and writes it without a YAML dependency, and is the same file in
every hub action. The first publication of a name claims its line in the
commit of its records; a line of another id refuses; a stale label is
rewritten. A maintainer reserves a name by adding a line, and only removing
the line frees it: `revoke` never touches the file. `vet` refuses a name
with records (an entry, a card, a version file, a mark) and no line, and a
record whose `repository_id` is not the line's; a line without records is a
reservation. `check` reads the showcase's file before the tag: the raw file
of a public showcase without a token, else the contents API.

The gate's messages are fixed strings: the log of the caller's job never
carries a key or a value of the gate, only the decision and the command
that admits.

## A catalog refused the publication

The message ends with the command that admits the repository to
`PUB_VANITY`, by its id.
It needs an owner of the catalog's organization, using their own `gh`.
Print it, and run it only with the owner's OK in the conversation. Then
rerun the failed job and nothing else: `gh run rerun <run-id> --failed`.

## Checks

```sh
npm test
actionlint
(cd docs && npm ci && TARGET=static SITE_URL=https://vanity-action.octolab.org/ npm run build)
```

The tests need `go` and `git` on `PATH`; they run git with no user
configuration and the action against a fake GitHub, in process and over
HTTP. `ci` runs actionlint, the tests and the action itself (`command:
check` on the fixture, then the command line's `entry`), and builds the
packages helper on Go 1.17.13 and on stable (the job `helper`) on every push and
pull request, and monthly. `cd`
publishes the release of a version tag; see Releasing. Its job `hub` then calls
`cd.hub.yml`, which publishes this repository's own skill to the skills hub
(block `hub:skills` below) and announces the release with changelog-action,
with the links of the other channels; `ci` checks it in the job `hub-check`. `cd.docs` builds the
site on every change to `docs/`, and on `main` deploys it to GitHub Pages at
`vanity-action.octolab.org`: before the build it checks that Pages serves the
domain of `.github/settings.json` with Enforce HTTPS on, after the deploy that
the site serves its pages and assets and that `http://` and the default
`octomation.github.io/vanity-action/` redirect to it. `doctor` repeats both
checks daily, since a change in Settings → Pages triggers nothing.

Maintenance runs on schedule: `cleanup.stale` marks and closes inactive
issues and pull requests daily (`status: pending` exempts one), and
`cleanup.runs` deletes completed workflow runs monthly. Every workflow
reports to Slack through `.github/actions/notify` with the organization
secret `SLACK_WEBHOOK`, except `ci` and `cd.docs` on pull requests; an empty
secret skips the message. Dependabot proposes updates of the actions and of
the site's npm packages in `docs/` weekly, on Monday.

Workflow rules: `permissions: contents: read` at the top, wider only on the
job that needs it; Node.js and Go pinned to exact patch versions, with one
exception: the regions of the skill set up `go-version: stable` in a module,
since nothing moves a pin there and the module's own Go must not decide, and
the job `helper` of `ci` builds the packages helper on that `stable` and on
Go 1.17.13, the oldest it builds with;
`persist-credentials: false` on every checkout; no `${{ }}` inside `run:`,
values reach the shell through `env:`.

Every `uses:` in the workflows and templates is pinned to a full commit SHA
with the version in a comment (`@<sha> # vX.Y.Z`); `npx
github:owner/repo#<sha>` likewise. Dependabot moves the `uses:` pins; the
connection skill writes the publisher's pins on the action itself.
`.github/settings.json` requires SHA pins for the repository's Actions.

## Versions

A release is a signed tag `vX.Y.Z`, never moved or deleted. Consumers pin
the commit of the tag by SHA, with the version in a comment: the skill
writes that pin when it connects a project, and Dependabot proposes the
next one. Tag every change that consumers should get, and only those. No
floating major tag: nothing pins it.

The version describes the contract for the workflows that call the action:
its inputs, outputs, the entry it writes and what it accepts. The series
starts at `v0.1.0`: the contract is not stable until it has been proven in
practice, and 1.0.0 is a separate decision.

| Change | Before 1.0 | After 1.0 | Examples |
|:-------|:----------|:----------|:---------|
| a fix inside; callers change nothing | patch | patch | retry logic, an error message, a dependency bump of a step |
| something new; existing calls work as before | patch | minor | a new optional input or output |
| callers must change their workflow, or a release that passed before is now refused | minor, named as breaking | major | an input renamed, removed or made required, a new token permission, a stricter tag rule, another package list for the same tree, a schema a catalog must follow |

Before 1.0 a breaking change opens a new minor: v0.3.0, the gate of
repositories, follows the v0.2 line, whose patches broke the contract while
it settled. The release note and the tag message name each breaking part
plainly, `breaking:` first. 1.0.0 is a separate decision, taken when the
contract holds.

### The markers of the skill

The hub skills keep their text in a project between markers: a block of
`AGENTS.md`, `<!-- hub:<name> v1 -->` to `<!-- /hub:<name> -->`, and a
region of a workflow, `# hub:<name> v1` to `# /hub:<name>`. The number in a
marker is v1 and stays v1. This is a hard rule:

- Never raise the number because the text, the form or a pin between the
  markers changed. A skill tells an outdated block or region by what it
  holds and rewrites it, and a project connected earlier follows by running
  the skill again; the release note says so.
- The number moves only when nothing else can keep an earlier release of a
  skill from touching what a later one wrote. That is the maintainer's
  decision: ask before the change and wait for the answer in words. It is
  never the choice of whoever writes the code, and never a way to make a
  migration easier.
- The commit that raises a number says why nothing else would do. A review
  refuses a marker above v1 that comes without that decision, and a release
  does not go out with one.

## Releasing

<!-- hub:presentation v1 -->
### How the hubs present this project

The OctoLab hubs (Go modules, skills, the Homebrew tap, install scripts) build this project's card from what this repository publishes. Nothing is written by hand in the hubs, so keep these in order.

Once:

- **Repository description** — one line, `<emoji> <what it is>.` Every hub shows it.
- **Website** — the https address of the project's site, if it has one.
- **Topics** — declare the axes with topics of the form `<axis>--<value>`: one `kind--<kind>` (a template repository needs none: the Template flag says it), one `theme--<theme>`, at most one `family--<family>`, optionally one `series--<slug>` within that family, and `status--<status>` when the project is not active. An archived project is declared by the Archived flag. The prefixes `kind--`, `theme--`, `family--`, `series--`, `status--` are reserved. Values are open; the ones in use today are:
  - kinds: `cli`, `app`, `action`, `service`, `library`, `research`, `catalog`, `template`, `site`
  - themes: `agents`, `dev-workflow`, `knowledge`, `productivity`, `go-toolkit`, `platform`
  - families: `octolab`, `tact`, `sparkle`, `hugs`, `lifeos`
  - statuses: `experimental`, `legacy`
- **Project guides** — `.github/hugs.json` may hold `{"guides":{"human":"docs/","agent":"docs/agents/"}}`. Supply either path or both, relative to the HTTPS website. Remove or adapt this file when creating a project from a template. Activate guides or series only once every target showcase accepts them.
- **README** — open it with `# Name` and a paragraph about the project before the first subheading. The hubs take the title from that heading and the description from that paragraph. For them to get both: the heading is a `#` line, not `<h1>` and not an underlined title, and not a generic word (`Tool`, `Service`, `Module`, `Library`, `Template`, `Project`); the paragraph stands outside a quote, is not set wholly in bold or italics, and is at most 400 characters. A quote, badges and a bold line in the header are fine, but none of them becomes the description.
- **`docs/public/thumb.png`** — PNG, 2400×1260 or 1200×630, at most 2 MiB. Use the same file as the site's `og:image`.
- **`docs/public/icon.svg`** — a square mark, at most 64 KiB, no scripts and no external references.

For every release:

- If the project publishes a GitHub release, title it `<tag> — Slogan.` with a slogan of at most 48 characters, the same as the heading of the release note. The hubs show the slogan as "what is new". A project released by a tag alone needs nothing here.
- Before creating the tag, run `command: check` of every hub action this repository uses and fix what it refuses; read its warnings.
- The release publishes to every hub this repository uses in one run: `cd.yml` calls `.github/workflows/cd.hub.yml` after the release is built. The `check` steps run in CI on every pull request and push to `main`.

Between releases the hubs do not follow this repository: a change of the description, website or topics reaches them only when the project publishes again. To update the cards without a new release, run the `Hubs` workflow (`.github/workflows/cd.hub.yml`) by hand; an empty tag means the latest stable release.
<!-- /hub:presentation -->

<!-- hub:skills v1 -->
### Agent skills

This project's agent skills are published to the skills hub with `octomation/skills-action`: the `skills` job of `.github/workflows/cd.hub.yml` publishes the released tag, the step `Link skills` there tells the other channels of the release what this one publishes, and the `Check skills` step of the CI job `hub-check` checks every pull request. The hub shows a card per tool. Install its native Antigravity plugin directly with `agy plugin install https://github.com/<owner>/<showcase>/tree/main/plugins/<tool>`. Reinstall to update. Codex, Claude Code and `npx skills` use the same skills.

- Keep each skill in `skills/<name>/SKILL.md`. Its `name` matches the folder and `metadata.tool` names the plugin. List all names in `skills`, primary first, or omit it for one same-name skill. The field `metadata.version` equals the release tag without `v`, and `metadata.tool-version-range` names the tool versions the skill works with.
- Keep the body of every `SKILL.md` within 24,000 UTF-8 bytes after frontmatter and trimming outer whitespace. Move details into linked references. Both `check` and `publish` enforce the limit.
- Give every skill `metadata.summary`: one line of at most 160 characters for people, next to the description for agents; and `metadata.platforms` (`macos linux windows`, separated by spaces): the tool's platforms for the main skill, the same or fewer for an extra skill.
- Keep `skills`, `platforms`, `embedded`, `binary`, `binary-agents`, `mcp` and `guide` in sync in `Check skills` and the `skills` job. Keep `skills` in sync in `Link skills` too. `catalog-repository` names the hub in `Link skills` and the `skills` job; `Check skills` takes `event-file: ${{ github.event_path }}` and makes zero network calls; `publish` writes only to a hub whose `hugs.json` is of the type `skills`.
- Only with `embedded: true`, list the agents the binary actually supports in `binary-agents` (space-separated `antigravity`, `codex`, `claude-code`). Omit it when unknown or until the publisher and showcase both read `surface.agents`.
- A release that was published keeps its skills: to change them, release a new version. Running `Hubs` by hand with the tag of the version the hub holds writes its card again from the repository and the release and keeps the published skills; with an older tag the hub published, it writes that version's file in the history of the hub and leaves the card and the skills, and an older version the hub never published is refused. Either run may also write this repository's line for the plugin name in the hub's `ownership.yml`.
- When `publish` is refused because the hub does not admit this repository, its message carries the command for an owner of the hub's organization (`PUB_SKILLS`, one key per repository, whatever tools and skills it publishes). Once it has run, rerun the failed job. When it is refused because the plugin name, the tool, is held by another repository in the hub's `ownership.yml`, name the tool otherwise, or ask the hub's maintainer to move the line; the first publication claims a free name. An extra skill may share its name with a skill of another plugin.
<!-- /hub:skills -->

Immutable releases are on for the repository: while a published release
exists its tag can't be moved or deleted, and it gets a release attestation
from GitHub. Deleting the release unlocks the tag, but its name can never be
used again; our own rule is stricter: releases and tags stay. Even before
the release, nobody but the repository admin can move or delete a `v*` tag:
the ruleset `release tags` refuses it from the moment the tag is pushed. On
`main`, the ruleset `main` requires signed commits and linear history and
refuses deletion and force pushes. The repository admin bypasses both
rulesets, so the maintainer can reword a pushed commit or fix anything by
hand.

1. `ci` is green on `main`.
2. Write `docs/content/changelog/vX.Y.Z.md`: a heading `# vX.Y.Z — Slogan.`
   with a slogan of at most 48 characters, and what changes for the
   workflows that call the action. Front matter is optional; a
   `description` there is one line of at most 400 characters and becomes the
   description of the announcement. The body after the heading becomes the
   release body, and Dependabot quotes it in its pull requests. Set `version`
   in `package.json` to `X.Y.Z`. Bring the site along: the
   label of `docs/public/thumb.png` (see `docs/README.md`), and every pin of
   the previous version; only old notes may keep it:

   ```sh
   grep -rnE 'vX\.Y\.W|-X\.Y\.W/' README.md docs/README.md docs/site.config.mjs docs/content/docs docs/landing docs/scripts skills
   ```

   Pages that describe a changed input, output, decision or message change
   with it. Commit it, run the Checks above on this commit, the docs build
   included, and keep the commit local until step 4: on `main`,
   `cd.docs` deploys the site, which would advertise a tag that doesn't exist.
3. Write the tag annotation to a file outside the repository, following the
   previous tag (`git tag -l --format='%(contents)' vX.Y.W`): the heading,
   one or two sentences, lowercase imperative bullets, and
   `Release notes: docs/content/changelog/vX.Y.Z.md`.
4. Tag, and push the note's commit together with the tag; `cd` checks the
   tag (signed and verified by GitHub, on `main`, `package.json` at its
   version, the note and the picture passing changelog-action's rules with
   `scripts/release-note.mjs`), runs the tests and publishes the release,
   with the note's heading as the title and the rest as the body:

   ```sh
   git tag -s vX.Y.Z -F "$annotation"
   git tag -v vX.Y.Z
   git push --atomic origin main vX.Y.Z
   ```

   After a failed run: `gh workflow run cd.yml -f tag=vX.Y.Z`. It takes
   tags from v0.2.0 on: `cd` checks a tag with its own `package.json` and
   `scripts/release-note.mjs`.
5. `cd` is green: the release job checks that the release is immutable and
   `gh release verify vX.Y.Z` passes, and the job `changelog` of
   `cd.hub.yml`, `hub / Changelog (<owner>/<repo>)` in the run, announces it
   with octomation/changelog-action: a record of the release, with
   `docs/public/thumb.png` and the links of the other channels of the
   release, in each changelog repository of its list. If the announcement
   fails after the release is out, rerun that job alone
   (`gh run rerun <run-id> --failed`), or run the workflow `Hubs` from
   `main` for the tag (`gh workflow run cd.hub.yml --ref main -f tag=vX.Y.Z`):
   a tag announced already keeps its announcement.
   Read changelog-action's "A changelog repository refused the
   announcement" for a refusal.
6. Move the SHA pin in the modules' workflows (the skill run again, or
   Dependabot). A release that changes the form of the card moves the
   showcase first: the pin of its check, `vet`, and what the release note
   names; then the modules, which publish again on the new pin.

Until `cd` publishes the release, the tag is not locked: if `cd` fails, fix
the cause and dispatch it again, or delete the tag before anyone pins it.

## Updating Hugs

The [shared update procedure](https://github.com/octolab/hugs/blob/main/hub/README.md#updating-a-publisher) uses the one Hugs pin in `.github/actions/hugs/action.yml`. Check uncommitted bundles with `npm run check:dist -- --working-tree`. CI also compares the committed tree.
