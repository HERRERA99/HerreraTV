# ADR-0005: DLNA to reach the TV

- **Status:** Accepted
- **Date:** 2026-12-09

## Context

The primary TV is a Toshiba with **VIDAA OS**, which has no open way to install third-party
apps. Other target TVs (Samsung Tizen, LG webOS) have similar restrictions. The TV and the
PC are on the same wired LAN. Image quality must be preserved.

## Decision

Reach TVs through **DLNA/UPnP**:

1. **Control point** (`htv-cast`): discover renderers via SSDP and push streams with
   AVTransport ("Send to TV").
2. **Media server** (`htv-server`): expose a ContentDirectory so the TV can browse channels.
3. Streams are passed through or **remuxed with ffmpeg (`-c copy`)** to a container the TV
   accepts (typically MPEG-TS). Transcoding only as a last resort.

## Alternatives considered

- **Native VIDAA app:** no official sideloading; unofficial methods are fragile.
- **TV browser + web app:** not available on all VIDAA models; weaker player.
- **Screen mirroring (Miracast):** re-encodes the screen; worst quality; not over Ethernet.
- **Chromecast:** not supported by VIDAA TVs.

## Consequences

- No install on the TV, TV decodes the original stream natively, playback at native frame rate.
- Renderer quirks must be handled via per-renderer profiles (TV-06).
- The PC must be on for the TV to play.
