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
- [ ] LIB-02 · Virtualized groups and channels with keyboard navigation · Paged, 48 per page, for now
- [x] PLY-03 · Single active stream, channel changes, volume and fullscreen
- [x] PLY-12 · Bounded reconnect, cancellation and retry

## 0.2–0.3 · Movies, series and personal library

- [x] LIB-15 · Movie catalog, details and playback
- [x] LIB-16 · Series, seasons and episode selection
- [x] PLY-05 · Seek, audio tracks and subtitles
- [x] LIB-06 · Channel favorites and My List
- [ ] LIB-07 · History and watched state · History done, explicit watched state pending
- [x] LIB-18 · Resume, continue watching and next episode

## 0.4–0.5 · Guide and discovery

- [ ] EPG-01 · XMLTV and provider guide data
- [ ] EPG-03 · Channel mapping, grid and now/next
- [x] LIB-04 · Cross-catalog search
- [ ] LIB-05 · Filters, category order and visibility

## 0.6–1.0 · Desktop release

- [ ] PLY-10 · Playback preferences and performance measurements
- [ ] LIB-17 · Artwork cache and opt-in metadata enrichment
- [ ] SRC-10 · Multiple accounts and subscription information · Accounts done, expiry and connection limits pending
- [ ] SYS-08 · Sanitized diagnostics and regression testing
- [ ] SYS-10 · Verified installer, upgrades, licensing and release guide
