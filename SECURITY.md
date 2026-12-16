# Security Policy

## Supported versions

Only the [latest release](https://github.com/HERRERA99/HerreraTV/releases/latest) receives
security fixes. Installed copies update to it by themselves unless that is turned off.

| Version | Supported |
|---|---|
| latest release | ✅ |
| older releases | ❌ |

## Reporting a vulnerability

**Please do not open public issues for security problems.**

Report vulnerabilities privately through
[GitHub private vulnerability reporting](https://github.com/HERRERA99/HerreraTV/security/advisories/new).
Include:

- affected version and Windows version,
- steps to reproduce or a proof of concept,
- the impact you expect.

You will get an acknowledgement within **7 days**. We will keep you informed while we work
on a fix and credit you in the release notes unless you prefer to stay anonymous.

## Areas of special interest

- Tauri IPC permissions and untrusted data crossing into the WebView.
- Playback URLs, redirects and unexpected local file access.
- Parsing of untrusted playlists, XMLTV and Xtream responses.
- The phone remote: pairing, revocation and anything a paired phone can reach beyond playback.
- Storage of credentials (OS keychain) and anything leaking secrets into logs.
- The update channel: signature checks, the release workflow and its signing key
  ([ADR-0009](docs/adr/0009-updates.md)).
- Leakage via artwork caches, catalog snapshots, crash reports and diagnostics.

## Keeping secrets out of the repository

The repository must never hold provider addresses, credentials, playlists or signing keys.
Several layers check it:

- `.gitignore` excludes databases, `.env` files, keys and `.m3u`/`.m3u8` playlists.
- The **Secrets (gitleaks)** job of CI scans every pull request and push to `main`.
- GitHub secret scanning with push protection rejects pushes that contain known token formats.

If a secret reaches a commit anyway, even on a branch that was never merged:

1. **Revoke or rotate it first.** Change the provider password, revoke the token or replace the
   key. Deleting the commit does not help: forks, clones and caches may already have it.
2. Report it privately through a
   [security advisory](https://github.com/HERRERA99/HerreraTV/security/advisories/new) so a
   maintainer can remove it from the history and ask GitHub to purge cached views.
3. Never paste the secret itself in an issue, a discussion or a pull request.

The release signing key is special: if it leaks, installed copies could accept a malicious
update. Follow [ADR-0009](docs/adr/0009-updates.md) and tell the maintainers immediately.
