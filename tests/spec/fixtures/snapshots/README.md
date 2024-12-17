# Snapshots of repositories

Taken on 2026-12-05 (the time of each is `taken_at` in `files.json`): the main snapshots at 16:11–16:16 UTC, the `head/` variants at 16:55–16:59 UTC, the `tags/<tag>/` variants at 17:01 UTC. They were taken once through `gh api`, with GET requests only, and are never updated: they are fixed input data against which implementations of the core of a record are compared. Taking them again overwrites nothing; a new edition is taken on purpose, and then every `expected.json` is built again.

The set is `repos.txt`: the 24 public repositories of the vanity hub and the 11 repositories of the Homebrew tap without duplicates, 29 in all. No private repository is in the set; a repository with `private: true` is refused.

## Three kinds of snapshot

A snapshot is one of three states of the release fields, and each repository has two or three of them in the set:

| Directory | State | Where the files come from | Name of the block |
| --- | --- | --- | --- |
| `<owner>__<name>/` | the main snapshot: a tag with a GitHub release for 18 repositories; no version for the 11 that have no release | the tag of the latest stable release; without releases, the default branch | `<owner>__<name>` |
| `<owner>__<name>/head/` | no version: `release.json` is `null` | the default branch; its commit is `ref_sha` in `files.json` | `<owner>__<name>--head` |
| `<owner>__<name>/tags/<tag>/` | a snapshot at the named tag; in the set, a tag without a GitHub release for four repositories | the named tag | `<owner>__<name>--<tag>` |

Every one of the 29 repositories has the `head/` variant; the tag variant is there for octolab/pkg (`v0.12.2`), octolab/cli (`v0.6.4`), octolab/config (`v0.0.5`) and octolab/protocol (`v0.1.0`). Each variant is a whole snapshot with its own `repo.json` and is read like a main one. The API's answer about the repository was taken again for the variants and matched the main snapshot byte for byte for all 29, so the fields of the description, the site, the license and the axes are the same in all blocks of one repository.

The README on the default branch differs from the README at the release tag for six repositories: octolab/try, octomation/go-module, octomation/go-service, octopot/forma, octopot/guard, octopot/passport; `title` and `description` are not affected. For octolab/protocol the heading at the tag `v0.1.0` differs from the one on the branch: `title` is `toolkit/protocol` against `protocol 🛰`.

## What a snapshot directory holds

| File | What it is |
| --- | --- |
| `repo.json` | a subset of the answer of `GET /repos/{owner}/{repo}`: `id`, `full_name`, `description`, `homepage`, `topics`, `is_template`, `archived`, `fork`, `parent.full_name`, `license.spdx_id`, `default_branch`, `private` |
| `release.json` | the release: `tag_name`, `name`, `published_at`, `prerelease`, `sha` (the commit of the tag, peeled), `tag_object` (`annotated` or `lightweight`), `selection` (how the release was chosen). No version: `null`. For a tag without a GitHub release `name`, `published_at` and `prerelease` are `null`, while `tag_name` and `sha` are set |
| `tags.json` | the names of the repository's tags, the first page of the API (up to 100): to see tags without a release and tags without `v`. Main snapshots only |
| `README.md` | the file `README.md` at the root at the snapshot's ref, the bytes as in the repository |
| `files.json` | `ref` and `ref_kind`, the ref the files were read at (`tag` or `default_branch`), plus `ref_sha` for a `head/` variant; `taken_at`; whether `README.md`, `docs/public/thumb.png`, `docs/public/og.png` and `docs/public/icon.svg` exist and their sizes; the width and height of a PNG |
| `thumb.png`, `og.png`, `icon.svg` | the files themselves, when the ref has them |
| `expected.json` | not part of the snapshot: the expected core (`core`) and the list of warnings and form errors (`diagnostics`) the reference implementation builds from the snapshot |

## How the release of a main snapshot is chosen

Of the published releases (drafts do not count), the stable one with the latest `published_at` is taken. When there is no stable release but there are prereleases, the latest prerelease is taken, with `"prerelease": true` in `release.json`. `selection.github_latest` holds the tag `GET /repos/{owner}/{repo}/releases/latest` gives: for all 17 projects with a stable release it is the one chosen.

## What is in the set

| What | How many | Repositories |
| --- | --- | --- |
| A stable release | 17 | the rest |
| Only a prerelease | 1 | octomation/go-service (`v1.0.0-rc1`) |
| No releases, tags | 4 | octolab/pkg (59 tags, the latest `v0.12.2`), octolab/cli (28, `v0.6.4`), octolab/protocol (24, `v0.1.0`), octolab/config (5, `v0.0.5`) |
| Neither releases nor tags | 7 | octolab/breakit, octolab/parallel, octolab/propaganda, octomation/go-tool, octomation/tuna, octopot/fiddle, octopot/telemost |
| A release tag without `v` | 4 | octopot/forma (`2.2.3`), octopot/guard (`1.3.2`), octopot/passport (`1.1.0`), octolab/try (`4.0.2`) |
| A lightweight release tag, not annotated | 6 | octolab/testit, octolab/try, octopot/forma, octopot/guard, octopot/passport, octopot/tablo |
| A release name of the form `<tag> — <slogan>.` | 6 | lifeosm/harness, octomation/maintainer, octomation/pulse, octopot/indexit, octopot/sushi, tact-app/reminders |
| `docs/public/thumb.png` | 1 | lifeosm/harness (1200×630) |
| `docs/public/og.png` | 5 | octomation/maintainer, octomation/pulse, octopot/indexit, octopot/sushi (1733×908); tact-app/reminders (1200×630) |
| `docs/public/icon.svg` | 5 | lifeosm/harness, octomation/maintainer, octomation/pulse, octopot/indexit, octopot/sushi |
| A fork | 3 | kamilsk/godownloader, kamilsk/go-tools, kamilsk/golangci-lint; the default branch of each is `extended` |
| A template (`is_template`) | 3 | octomation/go-module, octomation/go-service, octomation/go-tool |

For the 11 repositories without a release the main snapshot is taken from the default branch, and the core holds `null` in `tag`, `sha`, `published_at`, `slogan` and `links.release`. Four of them have version tags: their core at the latest tag is a separate variant `tags/<tag>/`, in the state "a tag without a release".
