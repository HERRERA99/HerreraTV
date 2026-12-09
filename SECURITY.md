# Security Policy

## Supported versions

HerreraTV has not published a release yet. Once it does, only the latest release receives
security fixes.

| Version | Supported |
|---|---|
| latest release | ✅ |
| older releases | ❌ |

## Reporting a vulnerability

**Please do not open public issues for security problems.**

Report vulnerabilities privately through
[GitHub private vulnerability reporting](https://github.com/HERRERA99/HerreraTV/security/advisories/new).
Include:

- affected version and OS,
- steps to reproduce or a proof of concept,
- the impact you expect.

You will get an acknowledgement within **7 days**. We will keep you informed while we work
on a fix and credit you in the release notes unless you prefer to stay anonymous.

## Areas of special interest

- The local HTTP server (mobile remote, DLNA media server, remux proxy): exposure outside the
  LAN, authentication and pairing, SSRF through the proxy.
- Parsing of untrusted playlists, XMLTV and Xtream responses.
- Storage of credentials (OS keychain) and anything leaking secrets into logs.
- The auto-updater and the WASM plugin host.
