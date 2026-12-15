# HerreraTV feature tracker

Only checked items are implemented. Use a [feature card](features/_TEMPLATE.md) to define
acceptance tests before starting a feature. Update this list in the completing PR.
See [milestones](ROADMAP.md) for order and [product constraints](SPECIFICATION.md) for scope.

## 0.0 · Foundation

- [x] Windows Tauri shell, React view and `app_info` IPC
- [x] Desktop workspace, portable Rust checks, Windows installer workflow
- [x] Red and black visual foundation and Windows icons
- [x] Synthetic Xtream provider, MP4, MKV and rolling HLS fixtures
- [ ] PLY-01 · [Validate embedded libmpv](features/PLY-01-windows-video.md) · Initial go, extended checks pending

## 0.1 · Live TV

- [x] SYS-01 · SQLite migrations and transactional catalog snapshots
- [x] SRC-08 · OS credential store and redacted errors
- [x] SRC-07 · Xtream sign-in and live catalog
- [x] SRC-01 · M3U URL import
- [x] SRC-02 · Local M3U / M3U8 import with groups, logos and guide IDs
- [x] SRC-05 · Manual and automatic refresh with last good snapshot
- [x] LIB-02 · [Virtualized channel groups, directory and playback drawer](features/LIB-02-channels.md)
- [x] PLY-03 · Single active stream, channel changes, volume and fullscreen
- [x] PLY-12 · [Reconnection and automatic change of source](features/PLY-12-failover.md)

## 0.2–0.3 · Movies, series and personal library

- [x] LIB-15 · Movie catalog, dedicated pages, Xtream metadata and playback
- [x] LIB-16 · Series pages with season selection, episode metadata and resume
- [x] PLY-05 · Seek, audio tracks and subtitles
- [x] LIB-06 · Channel favorites and My List
- [x] LIB-07 · [History, watched state and deletion](features/LIB-05-discovery.md)
- [x] LIB-18 · Resume, continue watching and next episode

## 0.4–0.5 · Guide and discovery

- [x] EPG-01 · [XMLTV and provider guide data](features/EPG-01-guide.md)
- [x] EPG-03 · [Guide grid and manual channel matches](features/EPG-03-guide-grid.md)
- [x] LIB-04 · Cross-catalog search
- [ ] LIB-05 · [Filters, order](features/LIB-05-discovery.md) and category visibility · Filters and order done, hiding categories pending
- [x] LIB-19 · [Local recommendations](features/LIB-05-discovery.md)
- [x] LIB-20 · [Audio and subtitle languages with flags](features/LIB-05-discovery.md)

## 0.6–1.0 · Desktop release

- [x] PLY-10 · Playback preferences and [stream measurements](features/PLY-12-failover.md)
- [ ] LIB-17 · Artwork cache and opt-in metadata enrichment
- [x] SRC-10 · Multiple accounts and subscription information
- [x] SRC-11 · [Multiple active sources and unified library](features/SRC-11-multiple-sources.md)
- [x] LIB-21 · Provider prefix and technical label cleanup with original-name search
- [ ] SRC-12 · Stremio add-ons · Manifest preview, default catalog pages, metadata, direct streams and subtitles implemented. Real-provider verification pending.
- [ ] SYS-08 · Sanitized diagnostics and regression testing
- [ ] SYS-10 · Verified installer, upgrades, licensing and release guide
- [ ] SYS-11 · [Releases and automatic updates](features/SYS-11-updates.md) · Implemented. The first release on GitHub is pending.

## Planned desktop expansions

The [planned features](PLANNED-FEATURES.md) describe the scope of each one.

- [ ] [Timeshift](PLANNED-FEATURES.md#timeshift)
- [ ] [Sports centre](PLANNED-FEATURES.md#sports-centre)
- [ ] [Profiles and personal experience](PLANNED-FEATURES.md#profiles-and-personal-experience)
- [ ] [Hide spoilers](PLANNED-FEATURES.md#hide-spoilers)
- [ ] [Custom lists](PLANNED-FEATURES.md#custom-lists)
- [x] LIB-22 · [Integrated trailers](features/LIB-22-trailers.md)
- [ ] [Release calendar](PLANNED-FEATURES.md#release-calendar)
- [ ] [Sagas and collections](PLANNED-FEATURES.md#sagas-and-collections)
- [x] SYS-13 · [Animated startup](features/SYS-13-startup.md)
- [x] SYS-12 · [Microanimations](features/SYS-12-microanimations.md)
- [ ] PLY-13 · [Phone remote](features/PLY-13-phone-remote.md) · Implemented and checked with an emulated phone. Physical phone check pending.
