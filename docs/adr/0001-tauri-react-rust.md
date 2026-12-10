# ADR-0001: Tauri 2 + React + Rust workspace

- **Status:** Accepted — platform scope amended by [ADR-0006](0006-windows-only.md) (Windows only)
- **Date:** 2026-12-09

## Context

HerreraTV needs a rich Netflix-style UI, must run on Windows, macOS and Linux, and its core
logic (parsing, storage, DLNA, servers) should be fast, safe and reusable by future clients
(CLI, Android TV). The mobile web remote should share UI code with the desktop app.

## Decision

- Core logic in a **Rust Cargo workspace** of focused crates (`htv-core`, `htv-player`,
  `htv-server`, `htv-cast`, `htv-plugins`). `htv-core` has no UI or server dependencies.
- Desktop shell with **Tauri 2**.
- UI in **React + TypeScript + Vite**, reused by the mobile web remote.

## Alternatives considered

- **egui / iced / Slint (pure Rust UI):** smaller ecosystem for carousels, animations and
  focus navigation; harder to reach a polished streaming-app look; no reuse on the web.
- **Electron:** larger bundles and memory use; core would still need Rust or native addons.
- **Svelte / Vue:** viable, but React has the largest ecosystem for this kind of UI.

## Consequences

- Clear boundary between UI (TypeScript) and logic (Rust) via typed Tauri commands.
- Three webview engines (WebView2, WKWebView, WebKitGTK) must be tested.
- Contributors need both Rust and Node toolchains.
