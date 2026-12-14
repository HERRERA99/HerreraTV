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
a time. A movie that stops well before its end resumes at the same point, and reports an error
if it never started.

## Live sources

Rust resolves every source of a channel and the worker owns the list. `failover.rs` decides
when to leave a source and which one to try next. It has no I/O, so tests run it with a
simulated clock. A single source retries with backoff. [PLY-12](../features/PLY-12-failover.md)
lists the rules.

Two properties of mpv need care. `cache-speed` keeps its last value when a connection goes
silent, so the arrival of media is read from `demuxer-cache-time`. With the default
`rebase-start-time`, the position stays at zero when the broadcast clock starts over, which
looks like a freeze. Live sessions turn it off.

## Reading a file

`probe` opens a movie or episode without video or audio output to read its tracks, then
closes it. It shares the decoder lock, so it never runs next to playback, and yields as soon
as a session starts.

## Distribution

`scripts/prepare-player.ps1` pins a third-party x64 development archive and verifies its
SHA-256. `pnpm build` bundles that DLL in the installer, and so does a [release](0009-updates.md).
CI installers do not include it and cannot play. Before publishing a release, review the exact mpv and FFmpeg build
options, include notices and corresponding sources as required, and test the installer and
software fallback on a clean machine. See [ADR-0004](0004-license-gpl3.md).
