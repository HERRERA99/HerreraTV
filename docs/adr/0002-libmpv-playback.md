# ADR-0002 · Windows playback

Accepted for the prototype · 2026-12-13

Proceed with libmpv for the first desktop source flows. [PLY-01](../features/PLY-01-windows-video.md)
demonstrated both local MP4 and live HLS inside the Tauri window on Windows 11.

## Boundary

A worker thread in `htv-player` owns a disabled Win32 child surface, the mpv client and their
teardown. It passes the HWND to mpv through `wid` and selects gpu-next, D3D11 and automatic
safe hardware decoding. Frame data and media URLs never cross IPC.

The surface fills the window **behind** a transparent WebView2, so React draws every control
over the picture and receives all pointer and keyboard input. It must not use
`WS_CLIPSIBLINGS`, which clips the video away under the webview. The worker follows the
parent's client size itself, so the page never sends coordinates.

Each session has an ID, and late commands from an older one are ignored. One decoder lives at
a time. Live sources retry three times with backoff. A movie that stops well before its
end reports an error instead of counting as watched.

## Distribution

`scripts/prepare-player.ps1` pins a third-party x64 development archive and verifies its
SHA-256. `pnpm build` bundles that DLL in the local installer. CI installers do not include
it and cannot play. Before publishing a release, review the exact mpv and FFmpeg build
options, include notices and corresponding sources as required, and test the installer and
software fallback on a clean machine. See [ADR-0004](0004-license-gpl3.md).
