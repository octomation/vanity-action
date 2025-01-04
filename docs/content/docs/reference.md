---
title: Inputs and outputs
description: Every input and output of the action, the commands check, link, publish and vet, the step summary and the exit codes.
---

# Inputs and outputs

```yaml
- uses: octomation/vanity-action@v0.5.0
  with:
    command: publish
    tag: ${{ needs.tag.outputs.tag }}
    links: ${{ needs.links.outputs.links }}
    token: ${{ steps.token.outputs.token }}
    catalog-repository: octolab/vanity
    packages: all
```

The skill writes the pin, the commit of the release tag with the version
in a comment. `octolab/vanity` is an example: the workflow names its own
showcase.

## Commands

| `command` | Where | What it does |
|:--|:--|:--|
| `check` | the module, in CI and before the tag | reads repository metadata from `event-file` or `repository-file` with zero network calls; prints the entry and a preview of the card of the working copy with its warnings; refuses what the release would publish wrong; writes nothing |
| `vet` | the showcase, before building its site | validates the records under `path` without publishing |
| `link` | the module, in the job `links` of `cd.hub.yml` | the ref of the module for the showcase in `catalog-repository`, `#VanityRef`, into `link-file`: the facts the other channels of the release carry |
| `publish`, the default | the module, on the tag | reads `hugs.json` of the showcase, then publishes the checked out release: the entry, the card, its version file and the catalog tag |

The showcase rewrites nothing on a schedule: to refresh a card without a
release, run the workflow `Hubs` by hand, and `publish` publishes the tag
again.

The inputs are what only a Go module has, `name` and `packages`, and where
the records go. There is no input for a text of the card: it comes from the
repository (see [the card](/card/)).

## Inputs

| Input | Commands | Default | |
|:------|:---------|:--------|:--|
| `command` | | `publish` | `check`, `link` or `publish`. Use `vet` to check a showcase checkout |
| `path` | | `.` | `vet` only. The root of the showcase to check. The check reads local records and writes nothing |
| `name` | all | repository name | short name in the showcase, kebab-case segments joined by `/` (`indexit`, `ecosystem/tablo`), unique; the catalog tag is `<name>--vX.Y.Z` |
| `packages` | all | `auto` | `all`, `root`, or `auto`: all in a public repository, the root only in a private or internal one |
| `event-file` | `check` | | path to a GitHub Actions event payload JSON file (for example `${{ github.event_path }}`), whose `.repository` object provides the repository metadata; mutually exclusive with `repository-file`, one required for `check` |
| `repository-file` | `check` | | path to a bare GitHub repository JSON file providing the repository metadata (or `-` for stdin in the CLI); mutually exclusive with `event-file`, one required for `check` |
| `catalog-repository` | `link`, `publish` | | the vanity showcase, `owner/name`, e.g. `octolab/vanity`: a repository with `hugs.json` of the type `vanity` at its root; required for `link` and `publish`, rejected by `check` |
| `token` | `publish` | | a token with contents write access to the showcase; it also reads `PUB_VANITY`, so mint it without `permission-*` inputs; rejected by `check` |
| `tag` | all | | the release tag, `vX.Y.Z`. `publish` and `link`: the released tag, checked out; empty means the tag of the latest stable GitHub release of the repository, neither a draft nor a prerelease, read from the API, never the ref the workflow runs on. `check`: the tag the release will get; empty means the patch after the latest local stable git tag, or the first release: `v0.1.0`, `vN.0.0` for a module path that ends in `/vN` |
| `links` | `publish` | | the refs of the other channels of the release, the JSON array the job `links` of `cd.hub.yml` merges from `.hub-links/*.json`, each a `#Neighbor` of the contract; empty, the card has no neighbours and a warning says so; a link of unknown form, or a second link of one type and showcase, refuses; see [the neighbours](/card/#the-neighbours) |
| `link-file` | `link` | | the file the link goes to, `.hub-links/vanity.json` in `cd.hub.yml`; no link, no file |
| `source-sha` | `publish` | | optional commit the workflow released; must be the checked out commit |
| `github-token` | `link`, `publish` | `github.token` | a token that reads the module’s repository and its release; ignored by `check`, which makes zero network calls |
| `dry-run` | `publish` | `false` | decide and log the records, write nothing |

There is no `kind`, `thumb` or `notes-url` input: the kind comes from a
`kind--…` topic, the picture from `docs/public/thumb.png`, and the card links
the GitHub release. The input `source-tag` of v0.1.0 is gone: a workflow
that still passes it gets the runner’s warning about an unexpected input,
and the action reads only `tag`.

## Outputs

| Output | Commands | |
|:-------|:---------|:--|
| `decision` | all | publish: `publish`, `unchanged`, `history` or `skip`; check: `pass` or `refuse`; link: `link` or `none` |
| `changed` | all | whether this run wrote a catalog commit; `false` for `check` and `link` |
| `catalog-commit` | `publish` | the catalog commit that holds this run’s records; empty when none |
| `catalog-tag` | `publish` | the catalog tag of the release, `<name>--vX.Y.Z`; empty when none |
| `history-path` | `publish` | `history/<name>/<tag>.json`, the version file this run wrote or kept; empty for a module that is not public |
| `link` | `link` | the ref of the module, one JSON object of `#VanityRef`; empty when there is none |
| `card-path` | `check`, `publish` | `catalog/<name>/index.json`, the card this run wrote or would write; empty for a module that is not public |
| `entry-path` | `check`, `publish` | `modules/<module path>.json` |
| `module` | all | the module path, e.g. `go.octolab.org/toolset/indexit` |
| `name` | `check`, `publish` | the short name in the showcase |

The decisions of `publish`:

| `decision` | Meaning | `changed` |
|:--|:--|:--|
| `publish` | a new version: the entry, the card, its version file and the catalog tag; or the current version published again whose card or version file changed, written without a catalog tag; in a dry run, would have | `true`, `false` in a dry run |
| `unchanged` | published again and nothing changed: no commit, `catalog-commit` empty | `false` |
| `history` | a tag older than the showcase’s current version: its version file only | `true` when it was written |
| `skip` | a prerelease, a release marked a draft or a prerelease, a module outside the host of the showcase’s site, or a template’s module in a project generated from it | `false` |

## check

`check` makes zero network calls. It reads the working copy as it is and the
repository’s metadata from an explicit local JSON input (`event-file` for a
GitHub Actions event payload such as `${{ github.event_path }}`, or
`repository-file` for a bare GitHub repository JSON object, with no implicit
fallback), lists Go packages offline (`GOPROXY=off`, `GOTOOLCHAIN=local`),
and prints:

- the entry, with the version of `tag` (or the next patch after the latest
  local stable git tag, `v0.1.0` / `vN.0.0` without one);
- the preview of the card: `repository_id`, `repository`, `project` with
  `name`, `thumb`, `module`, `main_packages` and `packages`, by the code
  `publish` writes them with. The fields a release fills (`profile`,
  `written_by`, `neighbors`, `tag`, `sha`, `published_at`, `slogan`,
  `links`) are not in it;
- one line per problem, `<name>: <field>: warning <code>` or
  `<name>: <field>: form error <code>`.

For public modules the preview includes any [series and guides](/card/#series-and-guides).
A malformed declaration is a form error.

It refuses on a form error, after counting the topics; on a repository
identity mismatch against `GITHUB_REPOSITORY` or `GITHUB_REPOSITORY_ID`; on
a tag that is not `vX.Y.Z`, is a prerelease or breaks the major version
rule; and on a module path that is not a Go module path with a host.
Foreign inputs (`catalog-repository`, `token`, `dry-run: true`, `links`,
`link-file`, `source-sha`) and missing or malformed JSON inputs are usage
errors (exit 2); `github-token` is ignored. `check` takes the host of
`go.mod` as it is: `publish` holds it to the site of the showcase, and
`PUB_VANITY` admission and [`ownership.yml`](/card/#ownershipyml) stay
enforced fail-closed by `publish` and `vet`. Warnings refuse nothing.

## link

`link` needs `catalog-repository`, the showcase the ref names. It gives
nothing, with a notice and `decision: none`, for a private or internal
repository, a prerelease tag, a tag whose GitHub release is marked a draft
or a prerelease, or a module path the contract does not read. It never
fails the release: the step in `cd.hub.yml` continues on error.

The link is the ref of the module, `#VanityRef` of the contract, with no
page and no command:

```json
{
  "type": "vanity",
  "showcase": "octolab/vanity",
  "name": "maintainer",
  "tag": "v0.6.2",
  "module": "go.octolab.org/toolset/maintainer",
  "main_packages": [
    "go.octolab.org/toolset/maintainer"
  ]
}
```

It reads neither the showcase nor any other repository, and takes the host
of `go.mod` as it is. The site of each showcase makes the page and the
commands from it.

On the command line, `vanity-action link --hub <showcase dir>
--catalog-repository OWNER/NAME` prints the refs of every public card of a
showcase checkout by repository id, for the initial fill of the other
channels. Several modules of one repository give one
link, the main module’s: the module whose name is the repository’s name
(ASCII case ignored), else the one with the newest tag, a tie by name; a
notice names the others. A card in the folder of another name gives no
link, with a notice.

## vet

On the command line only, for the owner of a showcase: `vanity-action vet
[<showcase dir>]` checks a showcase checkout, the current directory by
default. It reads `hugs.json`, refuses a showcase that still has `cards/`,
checks every record against the definition of its place in the contract,
the bytes and the pictures, the invariants of the entries and the agreement
of the entries, cards and version files, and `ownership.yml`, which holds
one module name to one `repository_id`; it reads no gate. It names a card of a
newer contract than the one it reads and a file under `catalog/` or
`history/` that is no record. It prints one line per
problem and exits 1, or `OK <N> records`; a card whose version has no file
of history is a warning. [What a showcase repository provides](/card/#what-a-showcase-repository-provides)
has the whole list.

## Skips and failures

A `skip` sets only some of them: a prerelease, and a release marked a draft
or a prerelease, set `decision`, `changed` and an empty `catalog-commit`;
the other skips add `module` and empty `entry-path`, `catalog-tag` and
`card-path`. A refusal of `check` sets `decision: refuse`
and the paths. Any other failure sets no outputs: the step fails, and an `::error::`
annotation names the reason. [Troubleshooting](/troubleshooting/) lists them.

Use the outputs in a later step:

```yaml
- name: Publish the module to the showcase
  id: vanity
  uses: octomation/vanity-action@v0.5.0
  with:
    command: publish
    tag: ${{ needs.tag.outputs.tag }}
    token: ${{ steps.token.outputs.token }}
    catalog-repository: octolab/vanity
- name: Announce the release
  if: steps.vanity.outputs.changed == 'true'
  env:
    TAG: ${{ steps.vanity.outputs.catalog-tag }}
  run: echo "published as ${TAG}"
```

## The step summary

Every warning of the run comes first, under `### Needs attention`, one
bullet each, a command the owner runs in a code span; the block is there
whenever the run warned, also when the step fails or has no table:

```markdown
### Needs attention

- **PUB_VANITY**: octolab/vanity admits octopot/indexit by its id, but the value of its key in PUB_VANITY does not name octopot/indexit; the owner may bring it up to date: `id="$(gh api repos/octopot/indexit -q .id)" && …`
```

Then every run that succeeds writes one table:

| Module | Decision | Scope | Packages | Catalog tag |
|:--|:--|:--|--:|:--|
| `go.octolab.org/toolset/indexit` v0.4.2 | publish | all | 3 | indexit--v0.4.2 |

A dry run says `publish (dry run)`. A publication adds a line below it: how
many modules of the showcase publish themselves, and which are still seeds;
and one more with the card it writes, `Card: catalog/indexit/index.json`.

## Where warnings show

A warning asks the owner or a maintainer to do something; a notice only
informs. Each warning is an annotation titled by its topic: `PUB_VANITY`
for the gate, `Vanity` for the rest. Annotations stand on the page of the
run, above the logs, and the warnings again in the `Needs attention` block
of the step summary. An agent reads them without the logs:
`gh run view <run-id>` lists the annotations of a run, and
`gh api repos/<owner>/<repo>/check-runs/<check-run-id>/annotations`
returns them as JSON.

## Exit codes

| Code | |
|:--|:--|
| 0 | done, or nothing to do |
| 1 | refused, or an API failure |
| 2 | a usage error: an input, `go` or `git` missing |
