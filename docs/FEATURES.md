# HerreraTV — Feature Tracker

Source of truth for what is done. Feature IDs and descriptions are defined in
[SPECIFICATION.md §6](SPECIFICATION.md#6-functional-specification).

**How to use**

- Tick a box (`- [x]`) in the same PR that completes the feature, and link the PR.
- Reference the ID in commits and PRs, e.g. `feat(core): parse #EXTVLCOPT options (SRC-06)`.
- A feature is done only when it is implemented, tested, documented and translated.

**Legend:** `- [ ]` not started · `- [ ] 🚧` in progress · `- [x]` done

---

## Progress

| Phase | Version | Goal | Done |
|---|---|---|---|
| 0 | — | Foundations | 1 / 6 |
| 1 | v0.1 | Usable base (MVP) | 0 / 24 |
| 2 | v0.2 | TV | 0 / 7 |
| 3 | v0.3 | Guide | 0 / 8 |
| 4 | v0.4 | Family | 0 / 7 |
| 5 | v0.5 | Movies & series | 0 / 7 |
| 6 | v0.6 | Recording | 0 / 7 |
| 7 | v0.7 | Player+ | 0 / 10 |
| 8 | v0.8 | Mobile | 0 / 4 |
| 9 | v0.9 | Smart & polish | 0 / 20 |
| 10 | v1.0 | Extensible & stable | 0 / 4 |

---

## Phase 0 — Foundations

- [x] Repository setup: license, docs, templates, community files
- [ ] Cargo + pnpm workspace skeleton (`crates/*`, `apps/desktop`)
- [ ] CI: fmt, clippy, tests, lint, typecheck on Windows/macOS/Linux
- [ ] **Spike:** libmpv embedded under a transparent Tauri webview on Windows
- [ ] **Spike:** same on macOS and Linux (or validated fallback)
- [ ] ADR updated with spike results

## Phase 1 — Usable base (v0.1) · MVP

**Sources**
- [ ] SRC-01 — M3U by URL
- [ ] SRC-02 — M3U from file
- [ ] SRC-03 — Manual channels
- [ ] SRC-04 — Local snapshots
- [ ] SRC-06 — Extended M3U attributes
- [ ] SRC-09 — Export M3U

**Library**
- [ ] LIB-01 — Netflix-style home
- [ ] LIB-02 — Rows (favorites, categories, countries)
- [ ] LIB-04 — Search
- [ ] LIB-05 — Filters
- [ ] LIB-06 — Favorites
- [ ] LIB-07 — History

**Player**
- [ ] PLY-01 — Embedded libmpv
- [ ] PLY-02 — Quality pipeline (hwdec, scaling, display sync)
- [ ] PLY-03 — Zapping
- [ ] PLY-04 — Channel side list
- [ ] PLY-05 — Tracks & variants

**UX / System / Health**
- [ ] UX-01 — Keyboard navigation
- [ ] UX-03 — i18n (es, en)
- [ ] SYS-01 — SQLite storage & migrations
- [ ] SYS-02 — Settings screen
- [ ] SYS-08 — Logs & diagnostics export
- [ ] SYS-10 — Installers for Windows, macOS, Linux
- [ ] HLT-01 — Channel checker (basic)

## Phase 2 — TV (v0.2)

- [ ] TV-01 — Renderer discovery
- [ ] TV-02 — Send to TV
- [ ] TV-03 — Remux proxy
- [ ] TV-04 — TV control (volume, pause)
- [ ] TV-05 — DLNA media server
- [ ] TV-06 — Renderer profiles (VIDAA)
- [ ] SYS-03 — Tray & background mode

## Phase 3 — Guide (v0.3)

- [ ] EPG-01 — XMLTV sources
- [ ] EPG-02 — Channel matching
- [ ] EPG-03 — Grid guide
- [ ] EPG-04 — Now/next on cards
- [ ] EPG-05 — EPG search
- [ ] EPG-06 — Reminders
- [ ] LIB-11 — "Starting now" row
- [ ] PLY-06 — Mini-guide OSD

## Phase 4 — Family (v0.4)

- [ ] PRF-01 — Profile picker
- [ ] PRF-02 — Per-profile data
- [ ] PRF-03 — Optional PIN
- [ ] PRF-04 — Kids profile
- [ ] PRF-05 — Per-profile sources
- [ ] UX-02 — Gamepad
- [ ] LIB-08 — Channel numbers

## Phase 5 — Movies & series (v0.5)

- [ ] SRC-07 — Xtream Codes
- [ ] SRC-08 — Keychain credentials
- [ ] LIB-15 — Movies
- [ ] LIB-16 — Series
- [ ] LIB-17 — TMDB metadata
- [ ] LIB-18 — Continue watching VOD & next episode
- [ ] EPG-07 — Xtream EPG

## Phase 6 — Recording (v0.6)

- [ ] REC-01 — Record now
- [ ] REC-02 — Scheduled recording
- [ ] REC-03 — Recordings manager
- [ ] REC-04 — Retention & disk space
- [ ] REC-05 — Storage location
- [ ] PLY-15 — Timeshift
- [ ] PLY-11 — Screenshots & clips

## Phase 7 — Player+ (v0.7)

- [ ] PLY-07 — Sleep timer
- [ ] PLY-08 — Loudness normalization
- [ ] PLY-09 — Enhanced upscaling
- [ ] PLY-10 — Per-channel settings
- [ ] PLY-12 — Automatic failover
- [ ] PLY-13 — Picture-in-Picture
- [ ] PLY-14 — Multiview
- [ ] PLY-16 — Cinema mode
- [ ] SRC-11 — Duplicates & backup streams
- [ ] SRC-12 — Channel editor

## Phase 8 — Mobile (v0.8)

- [ ] NET-01 — Local web server
- [ ] NET-02 — Pairing
- [ ] NET-03 — Mobile remote
- [ ] NET-04 — Watch on mobile

## Phase 9 — Smart & polish (v0.9)

- [ ] SRC-05 — Auto refresh
- [ ] SRC-10 — Presets
- [ ] SRC-13 — Smart lists
- [ ] SRC-14 — Auto logos & categories
- [ ] LIB-03 — Live preview
- [ ] LIB-09 — Quality badges
- [ ] LIB-10 — Live thumbnails
- [ ] LIB-12 — "Live sports" row
- [ ] LIB-13 — Recommendations
- [ ] LIB-14 — Radio
- [ ] HLT-02 — Health dashboard
- [ ] HLT-03 — Diagnostics
- [ ] UX-04 — Intro animation
- [ ] UX-05 — Ambient colors
- [ ] UX-06 — Accessibility
- [ ] UX-07 — Notifications
- [ ] SYS-04 — Discord presence
- [ ] SYS-05 — Wrapped
- [ ] SYS-06 — Automatic backups
- [ ] SYS-07 — Auto-update

## Phase 10 — Extensible & stable (v1.0)

- [ ] SYS-09 — WASM plugins
- [ ] Security review of local server and proxy
- [ ] Accessibility audit
- [ ] User guide and plugin developer guide
