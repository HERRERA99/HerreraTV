# ADR-0009: Releases on GitHub and signed updates

- **Status:** Accepted
- **Date:** 2026-12-14

## Context

Installed copies should update themselves. There is no server and no budget for one, the
repository is public, and the installer is not signed with a Windows certificate. SQLite
migrations only go forward and an older version refuses a newer library, so an update must
never install an older build. Playback must not be interrupted.

## Decision

Publish each version as a **GitHub Release** and update with **tauri-plugin-updater**.

### Version

`[workspace.package] version` in `Cargo.toml` is the only version. Tauri reads it because
`tauri.conf.json` has no `version`, and the crates inherit it. `package.json` has none.
`pnpm release <version>` changes it and turns the `Unreleased` section of the changelog into the
release notes.

### Publishing

Pushing the tag `v<version>` starts `release.yml`. It refuses a tag that does not match
`Cargo.toml` or a commit outside `main`. Two jobs share the work:

1. **Build** runs thousands of lines of third-party build scripts, so it has no secrets and a
   read-only token. It produces the same installer as `pnpm build`, with libmpv.
2. **Publish** signs that installer, checks the signature against the public key of the app,
   writes `latest.json` and uploads everything to a draft that is published at the end. Clients
   never see half a release.

Running the workflow by hand does everything except publishing. The signed files stay attached
to the run.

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
environment, which only runs for version tags and `main`. The signature includes the version
(`requireSignedVersion`), so an altered manifest cannot present an old installer as a new one.
The installer also refuses to downgrade.

## Alternatives considered

- **Ask before downloading.** One more question without a benefit: nothing changes until the
  restart, and automatic updates can be turned off.
- **Install silently at start.** Delays opening the app just when someone wants to watch.
- **Release on every merge.** Simpler, but a merge would reach every user with no way back.
- **`tauri-action`.** Builds with the signing key in the environment and publishes in one step.
- **Microsoft Store, winget.** Possible later. They do not replace updates for this installer.

## Consequences

- **Losing the private key leaves every installed copy without updates.** A new key needs a
  manual install. Leaking it allows signing an update, but not publishing it without access to
  the repository.
- A published version cannot be withdrawn from the computers that installed it. Fix it with a
  higher version.
- This signature is not Authenticode. Windows may warn about the first manual install, and Smart
  App Control may block the app. That needs a code-signing certificate.
- Copies older than the first release with updates need one manual install.
- A check sends the IP address and `tauri-plugin-updater` as user agent to GitHub. Nothing else.
- A release needs the pinned libmpv archive, which its author deletes after about two months.
  Renew it then, or keep a mirror.
