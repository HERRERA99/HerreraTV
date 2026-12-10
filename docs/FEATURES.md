# HerreraTV — Feature Tracker

Source of truth for what is done. Feature IDs and descriptions are defined in
[SPECIFICATION.md §6](SPECIFICATION.md#6-functional-specification).

**How to use**

- Before starting a feature, write its **feature card** in [features/](features/) from
  [the template](features/_TEMPLATE.md), and link it next to the feature below.
- Tick a box (`- [x]`) in the same PR that completes the feature, and link the PR.
- Reference the ID in commits and PRs, e.g. `feat(core): parse #EXTVLCOPT options (SRC-06)`.
- A feature is done only when:
  - it is implemented, tested, documented and translated;
  - it meets its card's acceptance criteria;
  - it stays within the resource budgets
    ([SPECIFICATION.md §8.1](SPECIFICATION.md#81-resource-budgets)).

**Legend:** `- [ ]` not started · `- [ ] 🚧` in progress · `- [x]` done · 📄 card written

---

## Progress

| Phase | Version | Goal | Done |
|---|---|---|---|
| 0 | — | Foundations | 3 / 6 |
| 1 | v0.1 | Usable base on PC (MVP) | 0 / 28 |
| 2 | v0.2 | TV, stable | 0 / 12 |
| 3 | v0.3 | Phone remote | 0 / 6 |
| 4 | v0.4 | Guide | 0 / 9 |
| 5 | v0.5 | Recording | 0 / 7 |
| 6 | v0.6 | Player+ | 0 / 13 |
| 7 | v0.7 | Movies & series | 0 / 7 |
| 8 | v0.8 | Smart & polish | 0 / 18 |
| 9 | v1.0 | Complete & stable PC app | 0 / 4 |
| 10 | v1.1 | Home server & Telegram | 0 / 5 |

---

## Phase 0 — Foundations

- [x] Repository setup: license, docs, templates, community files
- [x] Cargo + pnpm workspace skeleton (`crates/*`, `apps/desktop`, `web/remote`)
- [x] CI: fmt, clippy, tests, lint, typecheck on Windows; portable crates checked on Linux
- [ ] **Spike A:** libmpv in a native window behind a transparent Tauri (WebView2) window
- [ ] **Spike B:** libmpv render API (D3D11) composited under the webview; pick one and
      record it in an ADR
- [ ] Resource baseline measured for every state in the budget table (§8.1)

## Phase 1 — Usable base on PC (v0.1) · MVP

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
- [ ] PLY-02 — Quality pipeline (d3d11va, gpu-next, scaling, display sync)
- [ ] PLY-03 — Zapping
- [ ] PLY-04 — Channel side list
- [ ] PLY-05 — Tracks & variants
- [ ] PLY-19 — Playback profiles (Efficiency / Balanced / Max quality) 📄 [card](features/PLY-19-playback-profiles.md)

**API / UX / System / Health**
- [ ] NET-01 — Application layer (`htv-api`, Tauri IPC adapter)
- [ ] UX-01 — Keyboard navigation
- [ ] UX-03 — i18n (es, en)
- [ ] UX-08 — Idle UI during full-screen playback
- [ ] SYS-01 — SQLite storage & migrations
- [ ] SYS-02 — Settings screen
- [ ] SYS-08 — Logs & diagnostics export
- [ ] SYS-10 — Windows installer
- [ ] HLT-01 — Channel checker (basic)
- [ ] HLT-04 — Resource monitor

## Phase 2 — TV, stable (v0.2)

- [ ] HUB-01 — Shared upstream 📄 [card](features/HUB-01-shared-upstream.md)
- [ ] HUB-02 — Stable outputs (reconnect/failover without dropping consumers)
- [ ] HUB-03 — Connection budget per source
- [ ] HUB-04 — Hub status
- [ ] TV-01 — Renderer discovery
- [ ] TV-02 — Send to TV
- [ ] TV-03 — Remux proxy
- [ ] TV-04 — TV control (volume, pause)
- [ ] TV-05 — DLNA media server
- [ ] TV-06 — Renderer profiles (VIDAA, DLNA headers)
- [ ] TV-07 — TV session watchdog
- [ ] SYS-03 — Tray & background mode (webview destroyed)

## Phase 3 — Phone remote (v0.3)

- [ ] NET-02 — Local web server & API v1
- [ ] NET-03 — Pairing with scoped tokens
- [ ] NET-04 — Phone remote
- [ ] NET-05 — Watch on phone (LAN)
- [ ] NET-06 — Installable remote (PWA)
- [ ] LIB-08 — Channel numbers

## Phase 4 — Guide (v0.4)

- [ ] EPG-01 — XMLTV sources
- [ ] EPG-02 — Channel matching
- [ ] EPG-03 — Grid guide
- [ ] EPG-04 — Now/next on cards
- [ ] EPG-05 — EPG search
- [ ] EPG-06 — Reminders
- [ ] LIB-11 — "Starting now" row
- [ ] PLY-06 — Mini-guide OSD
- [ ] UX-07 — Notifications

## Phase 5 — Recording (v0.5)

- [ ] REC-01 — Record now
- [ ] REC-02 — Scheduled recording
- [ ] REC-03 — Recordings manager
- [ ] REC-04 — Retention & disk space
- [ ] REC-05 — Storage location
- [ ] PLY-15 — Timeshift
- [ ] PLY-11 — Screenshots & clips

## Phase 6 — Player+ (v0.6)

- [ ] PLY-07 — Sleep timer
- [ ] PLY-08 — Loudness normalization
- [ ] PLY-09 — Enhanced upscaling
- [ ] PLY-10 — Per-channel settings
- [ ] PLY-12 — Automatic failover
- [ ] PLY-13 — Picture-in-Picture
- [ ] PLY-14 — Multiview
- [ ] PLY-16 — Cinema mode
- [ ] PLY-17 — Refresh-rate switching
- [ ] PLY-18 — HDR
- [ ] PLY-20 — Media keys (SMTC)
- [ ] SRC-11 — Duplicates & backup streams
- [ ] SRC-12 — Channel editor

## Phase 7 — Movies & series (v0.7)

- [ ] SRC-07 — Xtream Codes
- [ ] SRC-08 — Secure credentials (Credential Manager)
- [ ] LIB-15 — Movies
- [ ] LIB-16 — Series
- [ ] LIB-17 — TMDB metadata
- [ ] LIB-18 — Continue watching VOD & next episode
- [ ] EPG-07 — Xtream EPG

## Phase 8 — Smart & polish (v0.8)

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
- [ ] UX-02 — Gamepad
- [ ] UX-04 — Intro animation
- [ ] UX-05 — Ambient colors
- [ ] UX-06 — Accessibility
- [ ] SYS-06 — Automatic backups
- [ ] SYS-07 — Auto-update

## Phase 9 — Complete & stable PC app (v1.0)

- [ ] Security review of the local server, API and hub
- [ ] Resource budgets verified on the reference PC for every state
- [ ] Accessibility audit
- [ ] User guide

## Phase 10 — Home server & Telegram (v1.1)

- [ ] SRV-01 — Headless mode (Windows service)
- [ ] SRV-02 — Remote access via VPN
- [ ] SRV-03 — Adaptive remote quality (hardware transcoding)
- [ ] SRV-04 — Telegram bot
- [ ] SRV-05 — Telegram Mini App (optional)

## Backlog (unscheduled)

- [ ] PRF-01 — Profile picker
- [ ] PRF-02 — Per-profile data
- [ ] PRF-03 — Optional PIN
- [ ] PRF-04 — Kids profile
- [ ] PRF-05 — Per-profile sources
- [ ] SYS-04 — Discord presence
- [ ] SYS-05 — Wrapped
- [ ] SYS-09 — WASM plugins
- [ ] MOB-01 — Native mobile app (after v1.0; technology decided by ADR)
