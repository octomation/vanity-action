<!-- hub:brew v2 -->
### Homebrew tap

`cd.hub.yml` publishes this project's Formula or Cask to the Homebrew tap with `octomation/brew-action` (`command: publish`) after the release is built, on stable tags only; on a prerelease tag it does nothing. The tap serves it as `brew install <owner>/tap/<name>`, and its card is `https://brew.octolab.org/<name>/`.

- GoReleaser writes the package file: `brews` (or `homebrew_casks`) with `skip_upload: true`. The release job keeps `dist/homebrew` as the artifact `homebrew`; the `brew` job of `cd.hub.yml` downloads it and passes the file as the `formula` (or `cask`) input. Every `url` downloads an asset of the tag's GitHub release, and its `sha256` is that asset's checksum.
- A service: the Formula's `service do` block (from `service:` of the `brews` entry), with its address `http://<name>.localhost:<port>/` in `caveats`, or the `service-url` input. Set `service-open` only when the address alone shows nothing (such as `<binary> service open`).
- The axes must agree with the package: `kind--service` for a Formula with a `service do` block, `kind--app` for a Cask with an `app`. `check` refuses a mismatch.
- The `link` step tells the other hubs where the card is, the `brew` command and the service, read from `.goreleaser.yml` at the tag; `publish` keeps what the other hubs' `link` steps give about this project as its neighbours. Nothing to set by hand.
- To publish again without a release (a new description, topics, neighbours), run the `Hubs` workflow by hand with the tag, or empty for the latest: the run has no artifact, and `publish` takes the package file of that version from the tap. An older tag writes only its entry in the tap's history.
- When `publish` is refused because the tap does not admit this repository, its message carries the command for an owner of the tap's organization (`PUB_BREW`, keyed by the repository id). Once it has run, rerun the failed job. A name another repository holds in the tap is refused by the tap itself: choose another name.
<!-- /hub:brew -->
