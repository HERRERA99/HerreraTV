# ADR-0002: libmpv for desktop playback

- **Status:** Accepted (pending Phase 0 spike results) — platform scope amended by [ADR-0006](0006-windows-only.md): the spike and fallback now target Windows/WebView2 only
- **Date:** 2026-12-09

## Context

Requirements: the least possible loss of image quality, support for virtually every
streaming format (HLS, MPEG-TS, DASH, RTMP, RTSP, MKV…), and the same behaviour on Windows,
macOS and Linux. Browser playback (hls.js / mpegts.js) is limited by CORS, by the codecs each
webview supports and by its scaling quality.

## Decision

Use **libmpv** for all desktop playback, embedded in the app window with the React UI drawn
on top (transparent webview over the native video surface).

## Alternatives considered

- **Web player (hls.js, mpegts.js):** simplest, but fails on CORS, RTMP/RTSP, some codecs,
  and offers worse scaling.
- **Hybrid web + external mpv:** good compatibility but a broken experience (separate window).
- **GStreamer:** capable, but heavier to bundle and with less consistent HLS behaviour.
- **libVLC:** comparable, but mpv offers better scaling filters, shaders and scripting.

## Consequences

- Best quality and compatibility; no CORS issues for desktop playback; timeshift, shaders,
  loudness normalization and screenshots come from mpv features.
- Embedding under a transparent webview is the main technical risk. Phase 0 includes a spike
  on all three OS. Fallback: libmpv render API (OpenGL) into a native child surface kept in
  sync with the UI layout.
- libmpv must be bundled per OS; GPL licensing applies (see ADR-0004).
