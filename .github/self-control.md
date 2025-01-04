# Self-control

Open checks that outlive a working session: things to look at later, decisions
that are waiting, and follow-ups that still need an issue. Each item says when
to look, what proves it and what to do if it fails. An item is removed once it
is proven or moved into an issue.

## Watch

### Dependabot updates of Hugs

- [ ] **On the first reader-only Hugs PR** for [HUGS-99](https://github.com/octolab/hugs/issues/99), verify that CI builds the replayed showcase with the proposed reader. Expect an open PR with just the bot commit, with `main` unchanged. Investigate any ref write before accepting the PR.
- [ ] **On the first package-changing Dependabot PR under `attach`** for [HUGS-99](https://github.com/octolab/hugs/issues/99), verify the signed child, lock and bundles, vet with the pin from octolab/vanity, CI on the child SHA and removal of the temporary branch. Confirm the PR stays open with the signed child on its branch and `main` stays unchanged. Inspect failures before retrying and rebase the PR if main moved.
- [ ] **When adopting a Hugs release with the new wiring check** for [HUGS-99](https://github.com/octolab/hugs/issues/99), remove the disabled `advance` job and run `attach` through the released wrapper. Review the workflow, action pin, npm pin, lockfile and rebuilt distribution together. Run actionlint and the wiring test. If either fails, fix the paired migration before landing it.

### Dependencies of the site

- [ ] **On the first Nextra release after 4.6.1** (shuding/nextra#4990): move
  the `nextra-theme-docs` override in `docs/package.json` to zod 4.6.6 or
  later, or drop it, and drop the katex and minimatch overrides its own
  ranges cover. Proven when `npm audit` in `docs/` is clean and the site
  builds.

Overrides in `docs/package.json`:

| Package | Override | Why |
| --- | --- | --- |
| katex | `^0.18.2` | advisories below 0.18.2; Nextra and mermaid ask for 0.16 |
| minimatch | `^11.0.1` | advisories below 11.0.1; Nextra → ts-morph asks for 10 |
| zod | `4.1.12` under `nextra-theme-docs` | **kept vulnerable on purpose**: newer zod breaks Nextra 4.6.1 (shuding/nextra#5036). It validates the repository's own config at build time only; the alert (GHSA-mrhx-c7xc-m3w5) is dismissed as a tolerable risk |
| @xmldom/xmldom | `^0.9.12` under `speech-rule-engine@4.1.4` | advisories of the version speech-rule-engine asks for |

### The announcement in the hub workflow

- [ ] **When octolab/hugs#100 and octomation/changelog-action#11 are
  released**: run connect of the changelog skill here. Until then the job
  `changelog` of `cd.hub.yml`, the region `hub:publish:changelog`, is kept
  by hand, and the skill of v0.4.1 refuses to connect a project whose hub
  workflow holds it. Proven when connect leaves the region as it is or
  rewrites it, and the workflow `Hubs` run by hand from `main` for the
  newest tag announces nothing new.

### The Go of the packages helper

- [ ] **After v0.4.1 is released** ([VNT-5](issues/VNT-5.md)): connect
  octomation/go-module again with the skill of v0.4.1 (its `cd.hub.yml`
  still sets up Go with `go-version-file: go.mod` and pins an earlier
  release), then run its `Hubs` by hand for v1.0.0, whose `go.mod` names
  `go 1.11`. Proven when the step `Link vanity` succeeds by itself (it is
  `continue-on-error`, so a green run proves nothing) and prints a
  `#VanityRef` with the main packages, and `publish` ends with the decision
  `history` or `unchanged`; then close #12. If `link` or `publish` fails,
  read its message: a refusal that names Go 1.17 means the region still sets
  up the module's Go; anything else goes into #12 with the log.

## Checks by occasion

Not open work: what to check each time the occasion comes.

### After Dependabot fails or a security alert opens

A security update of a transitive dependency of `docs/` fails with
`security_update_not_possible` when its parent pins an older range.

- [ ] **Lift it with `overrides`** in `docs/package.json`, then `npm install`
  and `npm audit` in `docs/`, and build the site. Proven when `npm ls <name>`
  shows the patched version and the site builds; add a row to the table of
  overrides above.
- [ ] **When an override cannot be lifted** (the site breaks), dismiss the
  alert as a tolerable risk with the reason and the upstream issue, and say
  so in the table.
