# ADR-0006: Windows-only desktop target

- **Status:** Accepted
- **Date:** 2026-12-10
- **Amends:** [ADR-0001](0001-tauri-react-rust.md), [ADR-0002](0002-libmpv-playback.md)

## Context

HerreraTV was specified as a Windows, macOS and Linux application. The owner uses it on a
Windows PC, and the three-OS goal is its biggest technical risk: embedding libmpv under a
transparent webview works differently with WebView2, WKWebView and WebKitGTK, and every
OS multiplies CI, packaging and testing work. The project's priorities are the lowest
possible resource use, the best picture and a polished interface, not reach.

## Decision

- The desktop application targets **Windows only**: Windows 11, with Windows 10 22H2 as
  best effort.
- We use Windows-specific capabilities where they improve quality or efficiency:
  - D3D11 hardware decoding without copies (`hwdec=d3d11va`) and `vo=gpu-next`;
  - HDR output;
  - switching the display refresh rate;
  - System Media Transport Controls (media keys);
  - native notifications, Credential Manager, a firewall rule for the LAN server, and NSIS
    or MSIX installers.
- **Portability boundary:** `htv-core`, `htv-api`, `htv-hub` and `htv-server` stay free of
  Windows-only code. They are the base of the future headless server and mobile clients,
  and CI checks that they build on Linux. Windows-specific code may only live in
  `htv-player` and in the Tauri app shell (`apps/desktop/src-tauri`).

## Alternatives considered

- **Keep three OS:** triples the embedding spike, CI time and packaging work for no benefit
  to the project's current users.
- **Native Windows UI (WinUI 3 / C#):** better OS integration, but it loses the web UI that
  the mobile remote, the Telegram Mini App and a possible Tauri mobile app can reuse, and
  it moves the core away from Rust.

## Consequences

- Phase 0 has a single webview engine (WebView2) to validate.
- CI runs the desktop build and tests on `windows-latest` only, plus a Linux check of the
  portable crates.
- macOS and Linux users are not supported. A port stays possible later, because the core is
  portable and only `htv-player` and the app shell would need new work.
