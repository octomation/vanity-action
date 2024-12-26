<!-- hub:vanity v1 -->
### Go module showcase

`octomation/vanity-action` publishes this Go module to the vanity showcase `<catalog-repository>` from `.github/workflows/cd.hub.yml`: the step `Link vanity` gives the other channels of the release the module's facts (its path and its packages main), the job `vanity` publishes the stable tag with the facts of the other channels. The showcase serves the import path on its site and shows a card and a page per version.

- Keep `go.mod` at the repository root with a module path under the host of the showcase's site, and tag releases `vX.Y.Z`, annotated and signed; from v2 on the module path ends in `/vN`. A prerelease tag, or a release marked a draft or a prerelease, is skipped. A module outside that host is skipped with a warning.
- Set inputs only when needed, the same in the regions `hub:link:vanity`, `hub:publish:vanity` and `hub:check:vanity`: `name` (the module's name in the showcase when it is not the repository name: kebab-case segments joined by `/`, such as `ecosystem/tablo`) and `packages` (`all`, `root`, or `auto`: all in a public repository, the root only otherwise).
- A command lives in the module root or in `cmd/<name>`: the card lists those packages named `main`, and every package of the module, as the entry does. The site of the showcase makes the page and the commands from them.
- Before every tag, run `check` with that tag: `npx --yes github:octomation/vanity-action#v0.3.0 check --tag vX.Y.Z --packages all`. CI runs it on every pull request and push to `main` with the next patch; that run is in addition, not instead.
- To update the card without a release, run the `Hubs` workflow by hand: the same tag is published again, the card and its version file follow what GitHub tells now. An older tag adds or fixes the file of that version only.
- When `publish` is refused because the showcase does not admit this repository, its message carries the command for an owner of the showcase's organization (`PUB_VANITY`, one key per repository, whatever modules it publishes). Once it has run, rerun the failed job. When it is refused because the module name belongs to another repository in the showcase, set the input `name` to another name.
<!-- /hub:vanity -->
