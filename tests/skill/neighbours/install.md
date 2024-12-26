<!-- hub:install v2 -->
### Install script

The release publishes this project's `install.sh` to the install hub with `octomation/install-action`: the job `install` of `.github/workflows/cd.hub.yml` (`command: publish`), after the step `Link install` gave the other hubs the link of its card. The hub serves it as `curl -sSf <hub>/<name> | sh`.

- Keep `.goreleaser.yml` at `version: 2`, with one archive layout from release to release. The action makes the script from `.goreleaser.yml` at the tag and checks every archive against the assets and the checksums file of the published release: keep the checksums file in the release.
- Set inputs only when needed, the same in `check`, `link` and `publish`: `since` (the oldest release the script installs), `version-command` (one of the binaries and plain arguments that print the version, such as `<binary> version`), `notice` (one line the hub shows by the command).
- `check` runs in CI (`hub-check`). `version-command` is run only by a local check on a snapshot: `goreleaser release --snapshot --clean`, then `npx -y github:octomation/install-action#<version> preview --path . --dist dist` with the same inputs.
- Publishing a released tag again (the `Hubs` workflow by hand, with the tag) rewrites the record from the repository as it is now; an older tag adds its version to the hub's history and leaves the current script as it is.
- When `publish` is refused because the hub does not admit this repository, its message carries the command for an owner of the hub's organization (`PUB_INSTALL`, one key per repository, whatever installers it publishes). Once it has run, rerun the failed job. When it is refused because the installer name belongs to another repository in the hub, set the input `name` to another name.
<!-- /hub:install -->
