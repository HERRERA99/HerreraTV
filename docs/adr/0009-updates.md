# ADR-0009: Releases on GitHub and signed updates

- **Status:** Accepted
- **Date:** 2026-12-14, revised 2026-12-16 to publish every merge

## Context

Installed copies should update themselves. There is no server and no budget for one, the
repository is public, and the installer is not signed with a Windows certificate. SQLite
migrations only go forward and an older version refuses a newer library, so an update must
never install an older build. Playback must not be interrupted.

## Decision

Publish each version as a **GitHub Release** and update with **tauri-plugin-updater**.

### Version

Every pull request merged into `main` that changes the app publishes the next version. Pull
requests are squash-merged with a [Conventional Commits](https://www.conventionalcommits.org)
title, so the titles merged since the highest `v*` tag choose it:

| Titles merged since the last version | Next version |
|---|---|
| Any type with `!`, such as `feat!:` | Major, or minor before 1.0.0 |
| `feat:` | Minor |
| `fix:`, `perf:`, `refactor:`, `build:`, `revert:` or a title of another kind | Patch |
| Only `docs:`, `test:`, `ci:` and `chore:` | None: nothing reaches the app |

`[workspace.package] version` in `Cargo.toml` is the only version in the repository. Tauri reads
it because `tauri.conf.json` has no `version`, and the crates inherit it. `package.json` has none.
The first release publishes it. Afterwards it is a floor that only counts when it is higher than
the last tag: `pnpm release 1.0.0` raises it, and the merge of that change publishes 1.0.0.

The workflow writes the version it publishes into its own checkout before building, and tags the
merged commit. It never commits the version, because `main` only accepts pull requests.

### Publishing

Every push to `main` starts `release.yml`. Runs wait for each other, so each one sees the tag of
the one before. A merge that arrives while another waits takes its place, and its version
includes both. Four jobs share the work:

1. **Version** chooses the version from the history. Nothing else runs when there is none.
2. **Preflight** checks the public key and that the signing secrets exist, in seconds.
3. **Build** runs thousands of lines of third-party build scripts, so it has no secrets and a
   read-only token. It produces the same installer as `pnpm build`, with libmpv and FFmpeg.
4. **Publish** signs that installer, checks the signature against the public key of the app,
   writes `latest.json` and uploads everything to a draft that is published at the end. Clients
   never see half a release.

The notes are the section of `CHANGELOG.md` for that version when a maintainer wrote one, and
otherwise the titles of the merged pull requests that reach the app, grouped by type.

Running the workflow by hand builds and signs the next version without publishing it, and the
signed files stay attached to the run. With **publish** ticked on `main`, it also publishes a
version when only documentation, tests, CI or chores changed.

### Client

The plugin reads `releases/latest/download/latest.json`. Only Rust uses it: the page has no
permission for the plugin and calls three small commands instead. Drafts and pre-releases are
never offered.

The installer is downloaded in the background and kept in memory, where nothing can replace it
between its verification and its use. Playback cancels a download, which starts again later.
The update is installed when the viewer asks for it or closes the app, never by surprise.
Installing closes every copy of the app, so it does not start while another one is open.

### Keys

Updates carry a minisign signature. The public key is in `tauri.conf.json` and the private key
exists in two places: a backup kept by the maintainer and the secrets of the `release`
environment, which only runs for `main`. The signature includes the version
(`requireSignedVersion`), so an altered manifest cannot present an old installer as a new one.
The installer also refuses to downgrade.

## Alternatives considered

- **Ask before downloading.** One more question without a benefit: nothing changes until the
  restart, and automatic updates can be turned off.
- **Install silently at start.** Delays opening the app just when someone wants to watch.
- **A tag per version, pushed by a maintainer.** The first process. Nothing reached users until
  somebody chose to, but every version waited for a manual step. Every merge already passes CI,
  and a broken version is replaced by the next merge.
- **Commit the version to `main`.** Keeps `Cargo.toml` in step with the releases, but needs a
  token that bypasses the protection of `main`, and every release would add a commit.
- **Publish documentation and CI changes too.** Every copy would download and install an
  identical build.
- **`tauri-action`.** Builds with the signing key in the environment and publishes in one step.
- **Microsoft Store, winget.** Possible later. They do not replace updates for this installer.

## Consequences

- **Losing the private key leaves every installed copy without updates.** A new key needs a
  manual install. Leaking it allows signing an update, but not publishing it without access to
  the repository.
- **Every merged pull request that changes the app reaches every installed copy within
  hours.** A published version cannot be withdrawn from the computers that installed it. Fix it
  with the next merge.
- Pull request titles are the release notes, so they are written for the people who use the app.
- `Cargo.toml` keeps the floor, not the last published version, so local builds show the floor.
  The published version is the highest `v*` tag.
- This signature is not Authenticode. Windows may warn about the first manual install, and Smart
  App Control may block the app. That needs a code-signing certificate.
- Copies older than the first release with updates need one manual install.
- A check sends the IP address and `tauri-plugin-updater` as user agent to GitHub. Nothing else.
- A release needs the pinned libmpv archive, which its author deletes after about two months.
  Renew it then, or keep a mirror.
