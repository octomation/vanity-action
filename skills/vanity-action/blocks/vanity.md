<!-- hub:vanity v3 -->
### Go module catalog

`octomation/vanity-action` publishes this Go module to the module catalog behind `go.octolab.org` from `.github/workflows/cd.hub.yml`: the step `Link vanity` gives the other hubs the module's page and its `go install` commands, the job `vanity` publishes the stable tag. The catalog serves the import path and shows a card and a page per version.

- Keep `go.mod` at the repository root with a `go.octolab.org/...` module path, and tag releases `vX.Y.Z`, annotated and signed; from v2 on the module path ends in `/vN`. A prerelease tag, or a release marked a draft or a prerelease, is skipped.
- Set inputs only when needed, the same in the regions `hub:link:vanity`, `hub:publish:vanity` and `hub:check:vanity`: `name` (the module's name in the catalog when it is not the repository name: kebab-case segments joined by `/`, such as `ecosystem/tablo`) and `packages` (`all`, `root`, or `auto`: all in a public repository, the root only otherwise).
- A command lives in the module root or in `cmd/<name>`: the card lists those packages named `main`, and its link gives `go install <package>@<tag>` for each, or `go get <module>@<tag>` when there is none. The card also lists every package of the module, as the entry does.
- Before every tag, run `check` with that tag: `npx --yes github:octomation/vanity-action#v0.2.2 check --tag vX.Y.Z --packages all`. CI runs it on every pull request and push to `main` with the next patch; that run is in addition, not instead.
- To update the card without a release, run the `Hubs` workflow by hand: the same tag is published again, the card and its version file follow what GitHub tells now. An older tag adds or fixes the page of that version only.
- When `publish` is refused because the catalog does not admit the name, its message carries the command for an owner of the catalog's organization (`PUB_VANITY`). Once it has run, rerun the failed job.
<!-- /hub:vanity -->
