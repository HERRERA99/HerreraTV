# ADR-0001 · Desktop stack

Accepted · Revised 2026-12-13

Use Tauri 2 and WebView2 for the Windows shell. React, TypeScript and Vite handle
navigation, keyboard focus and browsing. Rust handles domain rules, persistence and
native integration. This keeps provider credentials and large catalog processing
out of the rendered UI. Send paged results across the [IPC boundary](0008-local-api.md).

The cost is maintaining two toolchains and validating composition of native video with
the WebView. [PLY-01](../features/PLY-01-windows-video.md) tests that risk first.
