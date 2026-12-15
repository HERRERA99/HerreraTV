# ADR-0011 · The screen on the TV as a media server

Accepted · 2026-12-15

## Context

Some TVs, such as Toshiba and Hisense sets with VIDAA, accept videos pushed to their DLNA
renderer and then play nothing, not even a public test video. Their media app does play what it
opens itself from a media server on the network. HerreraTV plays through libmpv into a native
surface, so the only thing that reaches every TV the same way is the picture of the screen.

## Decision

While the viewer keeps **Enviar a la TV** on, the Windows shell announces itself as a
UPnP MediaServer and the TV pulls the picture.

- **Discovery.** SSDP on 239.255.255.250:1900 from one private IPv4 address. The listening socket
  shares the port with the SSDP service of Windows. It answers searches for the root device, the
  device, ContentDirectory and ConnectionManager, announces itself every minute and says goodbye
  when it stops. The UUID is kept in the data folder so the TV keeps recognizing the computer.
- **Contents.** ContentDirectory has one folder with one video, «Pantalla de HerreraTV». Other
  actions answer with UPnP error 401; event subscriptions are accepted and never sent.
- **Stream.** `GET /screen.ts` starts FFmpeg and sends its output. A `HEAD` only answers the
  headers. H.264 Main without B-frames and AAC stereo at 48 kHz in an MPEG transport stream of
  188-byte packets, described as `AVC_TS_MP_HD_AAC_MULT5_ISO` with `DLNA.ORG_OP=00` (no seeking)
  and `DLNA.ORG_FLAGS=01700000…` (streaming, DLNA 1.5). A new request ends the previous one.
- **Capture.** The best of three pipelines, tried once with a one-second encode: Desktop
  Duplication scaled with CUDA and encoded with NVENC; Desktop Duplication scaled by the processor
  and encoded with NVENC; GDI capture and x264. If a stream ends before sending anything, the next
  one tries again. The sound comes from a loopback device such as «Mezcla estéreo»; without one
  the TV gets silence, because some players refuse a video without audio.
- **FFmpeg.** The installer includes FFmpeg 9.1, the essentials build of gyan.dev, which has
  `ddagrab`, CUDA, NVENC, x264, GDI and DirectShow. `scripts/prepare-player.ps1` downloads it
  during the build, checks its SHA-256 and extracts `ffmpeg.exe` and its licence to
  `vendor/ffmpeg`, which is never committed. The app uses that copy and falls back to `PATH`.
- **Quality.** 1080p at 8 Mbit/s, 720p at 4.5 Mbit/s or 540p at 2.5 Mbit/s, chosen in Settings.
- **Origin.** Requests must name this address as host, as with the phone remote.

The stream is plain HTTP without a key: TVs cannot pair. Anyone on the local network can watch the
screen while the switch is on. Settings says so, and the switch starts off on every launch.

## Alternatives considered

- Pushing to the renderer (AVTransport). It is what fails on these TVs.
- HLS. Many TV media apps do not open playlists from a media server, and it adds seconds of delay.
- Serving the file or link being played instead of the screen. Provider links need headers and
  tokens the TV does not send, and torrents and add-ons have no single file.
- Capturing in Rust with Windows.Graphics.Capture and Media Foundation. More code to keep than a
  process that already does it, for the same result.
