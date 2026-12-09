# HerreraTV — Product & Technical Specification

| | |
|---|---|
| **Status** | Draft v1 — approved scope, pre-implementation |
| **Last updated** | 2026-12-09 |
| **Owner** | [@HERRERA99](https://github.com/HERRERA99) |
| **Feature tracker** | [FEATURES.md](FEATURES.md) |
| **Decisions** | [docs/adr](adr/) |

---

## 1. Vision

HerreraTV is an open-source, cross-platform desktop application to watch live TV, movies
and series from **playlists the user controls** (M3U/M3U8 and, optionally, Xtream Codes),
with a **Netflix-style interface**, **maximum image quality** and the ability to **send any
stream to a Smart TV over DLNA** — including TVs with closed platforms such as VIDAA,
Tizen or webOS, where installing third-party apps is not possible.

### 1.1 Principles

1. **Source-agnostic.** HerreraTV never depends on a specific repository or provider. Every
   source is just a URL, a file or hand-made entries, and a local copy is always kept.
2. **Quality first.** Video is never re-encoded unless strictly required. Playback uses
   libmpv (hardware decoding, high-quality scaling, display sync) and DLNA uses remuxing
   (`-c copy`), not transcoding.
3. **Local and private.** No accounts, no telemetry, no cloud. Recommendations, statistics
   and history are computed and stored on the user's machine. Optional online services
   (TMDB, logo databases) are opt-in.
4. **A solid base first.** A small, reliable MVP is built first; every other feature is
   added on top of it in phases, without rewriting the foundations.
5. **Open and portable data.** Everything can be exported as standard M3U / XMLTV / JSON.

### 1.2 Non-goals

- HerreraTV **does not host, provide or index any content or stream**. It is a player.
- No DRM circumvention, no scraping of paid services, no bundled lists of paid channels.
- No native Smart TV app in v1 (the TV is reached via DLNA). A future Android TV client may
  reuse the core (see §11).
- No social network features (watch parties, public sharing) in v1.

---

## 2. Glossary

| Term | Meaning |
|---|---|
| **Source** | Where channels come from: M3U URL, M3U file, manual entries, Xtream account. |
| **Snapshot** | Local copy of the last successfully fetched version of a source. |
| **Channel** | A live stream entry (name, logo, group, one or more stream URLs). |
| **Stream** | A concrete URL plus request options (User-Agent, Referer, headers). |
| **VOD** | Video on demand: movies and series episodes. |
| **EPG** | Electronic Programme Guide, imported from XMLTV or Xtream. |
| **Renderer** | A DLNA Digital Media Renderer (e.g. the TV) that can play a URL we send. |
| **Remux** | Changing the container (e.g. HLS → MPEG-TS) without re-encoding audio/video. |
| **Profile** | A user of the app with their own favorites, history and settings. |

---

## 3. Target users & key scenarios

- **Living-room viewer**: picks a channel on the PC and sends it to the TV, or browses
  channels directly from the TV's media player (DLNA server), using only the TV remote.
- **Desktop viewer**: watches on the PC with the best possible quality; zaps quickly,
  uses PiP or multiview while working.
- **Family**: several profiles, a PIN-protected adult profile and a kids profile.
- **Tinkerer**: adds own playlists and EPGs, edits channels, builds smart lists, writes
  plugins.

---

## 4. Architecture

### 4.1 Overview

```
┌──────────────────────────────── HerreraTV desktop (Tauri 2) ───────────────────────────────┐
│                                                                                             │
│   React + TypeScript UI (Netflix-style, focus navigation, i18n)                             │
│        │  Tauri commands / events (typed)                                                   │
│        ▼                                                                                    │
│   app (src-tauri) ── orchestrates ──┬── htv-core     sources, parsers, library, profiles,   │
│                                     │                 EPG, search, SQLite storage           │
│                                     ├── htv-player   libmpv wrapper (embed, tracks, OSD)    │
│                                     ├── htv-server   axum: remux proxy, DLNA media server,  │
│                                     │                 mobile web remote & player            │
│                                     ├── htv-cast     SSDP discovery, UPnP AVTransport,      │
│                                     │                 RenderingControl                      │
│                                     └── htv-plugins  WASM plugin host (later phase)         │
│                                                                                             │
│   Bundled runtimes: libmpv, ffmpeg (sidecar)                                                │
└─────────────────────────────────────────────────────────────────────────────────────────────┘
          │ LAN (HTTP + SSDP/UPnP)                         │ LAN (HTTP)
          ▼                                                ▼
   Smart TV (DLNA renderer / client)               Phone browser (remote + player)
```

### 4.2 Repository layout (target)

```
HerreraTV/
├── apps/
│   └── desktop/            # Tauri 2 app
│       ├── src/            # React + TypeScript UI
│       └── src-tauri/      # Rust app shell (commands, window, tray, updater)
├── crates/
│   ├── htv-core/           # Domain + storage. No UI, no network servers.
│   ├── htv-player/         # libmpv integration
│   ├── htv-server/         # Local HTTP server (axum)
│   ├── htv-cast/           # DLNA control point
│   └── htv-plugins/        # WASM plugin host (later)
├── web/
│   └── remote/             # Mobile web remote (React, shares UI tokens)
├── docs/                   # Specification, features, ADRs, guides
└── .github/                # CI, templates
```

Rule: **`htv-core` must not depend on Tauri, libmpv or axum.** It is a plain Rust library
with full unit-test coverage, so it can be reused (CLI, Android TV client, server).

### 4.3 Main data flows

1. **Import:** Source → fetch (reqwest) → parse (M3U / Xtream) → normalize → snapshot +
   upsert channels in SQLite → UI refreshes via event.
2. **Play on PC:** UI selects channel → `htv-player` loads stream URL with its request
   options in libmpv → libmpv renders into the native window beneath a transparent webview.
3. **Send to TV:** UI → `htv-cast` finds renderer → `htv-server` exposes
   `http://<pc>:<port>/stream/<id>` (direct, or remuxed with ffmpeg if the renderer can't
   play the original) → `SetAVTransportURI` + `Play` on the TV.
4. **Browse from TV:** TV's media player → DLNA `ContentDirectory` of `htv-server` →
   folders (Favorites, Categories, Countries, Recordings…) → stream URLs as above.
5. **Mobile:** phone browser → `htv-server` web app → remote-control commands over
   WebSocket, or HLS playback of a remuxed stream.

---

## 5. Technology stack

| Area | Choice | Notes |
|---|---|---|
| Core language | **Rust** (stable, edition 2024) | Cargo workspace |
| Desktop shell | **Tauri 2** | Windows, macOS, Linux |
| UI | **React 19 + TypeScript + Vite** | |
| UI state / data | TanStack Query, Zustand | |
| Animations | Framer Motion | |
| Focus navigation | Spatial navigation library + Gamepad API | keyboard + Xbox/PlayStation pads |
| i18n | i18next | Spanish default, English included |
| Video playback | **libmpv** | See [ADR-0002](adr/0002-libmpv-playback.md) |
| Remux / recording | **ffmpeg** (bundled sidecar) | `-c copy` by default |
| Database | **SQLite** via `sqlx` | migrations, WAL mode |
| HTTP client | `reqwest` (rustls) | |
| Local server | `axum` + `tokio` | LAN only |
| DLNA | SSDP + UPnP SOAP (own implementation, `quick-xml`) | |
| EPG | XMLTV via `quick-xml`, gzip support | |
| Secrets | OS keychain via `keyring` | Xtream passwords, TMDB key |
| Logging | `tracing` | rotating log files |
| Plugins | WebAssembly (`wasmtime`, WIT interfaces) | later phase |
| Package manager (JS) | pnpm | workspace |
| CI/CD | GitHub Actions + `tauri-action` | signed updater, GitHub Releases |
| License | **GPL-3.0-or-later** | See [ADR-0004](adr/0004-license-gpl3.md) |

---

## 6. Functional specification

Each feature has a stable ID (`AREA-NN`) used in [FEATURES.md](FEATURES.md), issues and PRs.

### 6.1 Sources (`SRC`)

| ID | Feature | Description |
|---|---|---|
| SRC-01 | M3U by URL | Add an M3U/M3U8 playlist from any URL. |
| SRC-02 | M3U from file | Import a local `.m3u`/`.m3u8` file. |
| SRC-03 | Manual channels | Create/edit channels by hand (name, URL, logo, group, number). |
| SRC-04 | Local snapshots | Every source keeps its last good copy; the app works if the origin disappears. |
| SRC-05 | Auto refresh | Per-source refresh interval; failed refreshes never delete data. |
| SRC-06 | Extended M3U | Parse `tvg-id`, `tvg-name`, `tvg-logo`, `tvg-chno`, `group-title`, `catchup*`, `#EXTVLCOPT` (user-agent, referrer), `#KODIPROP`, `#EXTGRP`, `x-tvg-url`. Tolerant of malformed lines. |
| SRC-07 | Xtream Codes | Optional source type: live, VOD, series and EPG via `player_api.php`. |
| SRC-08 | Keychain credentials | Passwords and API keys stored in the OS keychain, never in SQLite. |
| SRC-09 | Export | Export a source, favorites or everything as standard M3U. |
| SRC-10 | Presets | Removable suggested sources (e.g. iptv-org by language/country). |
| SRC-11 | Duplicates & backup streams | Detect the same channel across sources; merge into one channel with ordered backup streams. |
| SRC-12 | Channel editor | Rename, change logo, group and number, hide; edits survive refreshes. |
| SRC-13 | Smart lists | Rule-based virtual categories (e.g. `name contains "Sport" AND country = ES`). |
| SRC-14 | Auto logos & categories | Opt-in lookup of missing logos/categories in public databases. |

### 6.2 Library & browsing (`LIB`)

| ID | Feature | Description |
|---|---|---|
| LIB-01 | Netflix-style home | Hero (featured channel/title, muted live background) + horizontal rows. |
| LIB-02 | Rows | Continue watching, Favorites, by category, by country, Recently added. |
| LIB-03 | Live preview | Muted preview on hover/focus after a short delay. |
| LIB-04 | Search | Instant fuzzy search over channels, VOD and (later) EPG. |
| LIB-05 | Filters | Country, language, category, source, quality. |
| LIB-06 | Favorites | Per profile; reorderable. |
| LIB-07 | History | Recently watched channels and titles. |
| LIB-08 | Channel numbers | Custom numbering; type digits to jump to a channel. |
| LIB-09 | Quality badges | SD / HD / FHD / 4K detected by probing the stream. |
| LIB-10 | Live thumbnails | Periodic snapshots used as card artwork. |
| LIB-11 | "Starting now" row | Programmes starting now or soon (needs EPG). |
| LIB-12 | "Live sports" row | Sports events detected in the EPG. |
| LIB-13 | Recommendations | "Because you watched…", computed locally from history. |
| LIB-14 | Radio | Audio-only section with its own view and mini player. |
| LIB-15 | Movies | Grid/rows of VOD movies with artwork. |
| LIB-16 | Series | Series → seasons → episodes. |
| LIB-17 | TMDB metadata | Opt-in, user's own API key: posters, backdrops, synopsis, cast. |
| LIB-18 | Continue watching VOD | Resume position, progress bars, auto-play next episode. |

### 6.3 Player (`PLY`)

| ID | Feature | Description |
|---|---|---|
| PLY-01 | Embedded libmpv | Video rendered by libmpv inside the app window with the React UI on top. |
| PLY-02 | Quality pipeline | Hardware decoding, high-quality scaling, display-sync / refresh-rate matching. |
| PLY-03 | Zapping | Next/previous channel, last channel toggle. |
| PLY-04 | Channel side list | Overlay list to switch channels without leaving the player. |
| PLY-05 | Tracks & variants | Audio, subtitle and HLS quality selection. |
| PLY-06 | Mini-guide OSD | Now/next information on channel change (needs EPG). |
| PLY-07 | Sleep timer | Stop playback after N minutes. |
| PLY-08 | Loudness normalization | Even volume across channels. |
| PLY-09 | Enhanced upscaling | Optional shaders (e.g. FSR) for low-resolution channels. |
| PLY-10 | Per-channel settings | Zoom, aspect ratio, picture and audio delay remembered per channel. |
| PLY-11 | Screenshots & clips | Screenshot or save the last 30 s of a live stream. |
| PLY-12 | Automatic failover | Switch to the next backup stream when the current one fails. |
| PLY-13 | Picture-in-Picture | Floating always-on-top mini player. |
| PLY-14 | Multiview | 2 or 4 channels at once, selectable audio. |
| PLY-15 | Timeshift | Pause and rewind live TV (libmpv disk cache). |
| PLY-16 | Cinema mode | Hide/dim all UI while watching. |

### 6.4 TV & DLNA (`TV`)

| ID | Feature | Description |
|---|---|---|
| TV-01 | Renderer discovery | Find DLNA renderers on the LAN (SSDP), remember the default TV. |
| TV-02 | Send to TV | Play the current channel/title on the TV (AVTransport). |
| TV-03 | Remux proxy | Serve streams to the TV directly or remuxed with ffmpeg (`-c copy`); transcode only as last resort. |
| TV-04 | TV control | Volume, mute, pause/stop from the app (RenderingControl/AVTransport). |
| TV-05 | DLNA media server | The TV can browse HerreraTV (Favorites, Categories, Countries, Recordings). |
| TV-06 | Renderer profiles | Per-TV compatibility settings (formats, containers), with a VIDAA profile. |

### 6.5 EPG (`EPG`)

| ID | Feature | Description |
|---|---|---|
| EPG-01 | XMLTV sources | URL or file, `.xml` / `.xml.gz`, `x-tvg-url` auto-detection, scheduled refresh. |
| EPG-02 | Channel matching | By `tvg-id`, then normalized name; manual override. |
| EPG-03 | Grid guide | Timeline grid with now line, keyboard/gamepad friendly. |
| EPG-04 | Now/next on cards | Current programme and progress on channel cards. |
| EPG-05 | EPG search | Search programmes ("when is the match?"). |
| EPG-06 | Reminders | Notify when a programme starts; optionally switch to it. |
| EPG-07 | Xtream EPG | Use EPG from Xtream sources. |

### 6.6 Recording (`REC`)

| ID | Feature | Description |
|---|---|---|
| REC-01 | Record now | Record the current channel with ffmpeg without re-encoding. |
| REC-02 | Scheduled recording | Schedule from the EPG or by time range, with padding. |
| REC-03 | Recordings manager | Calendar, list, play, rename, delete. |
| REC-04 | Retention & disk space | Auto-delete old recordings, low-space warnings. |
| REC-05 | Storage location | Configurable recordings folder and timeshift cache size. |

### 6.7 Profiles (`PRF`)

| ID | Feature | Description |
|---|---|---|
| PRF-01 | Profile picker | "Who's watching?" screen with avatars. |
| PRF-02 | Per-profile data | Favorites, history, continue watching and settings per profile. |
| PRF-03 | Optional PIN | 4-digit PIN per profile (hashed with Argon2). |
| PRF-04 | Kids profile | Only allowed categories/sources visible; no settings access. |
| PRF-05 | Per-profile sources | Sources can be shared or private to a profile. |

> The database includes `profile_id` from the MVP, using a single default profile, so
> profiles can be enabled later without migrations of existing data.

### 6.8 Network: mobile & remote (`NET`)

| ID | Feature | Description |
|---|---|---|
| NET-01 | Local web server | LAN-only HTTP server, off by default, configurable port. |
| NET-02 | Pairing | Pair a phone with a code/QR; tokens can be revoked. |
| NET-03 | Mobile remote | Browse channels, play on PC or TV, volume, zapping. |
| NET-04 | Watch on mobile | Play channels in the phone browser via HLS remux. |

### 6.9 Health & diagnostics (`HLT`)

| ID | Feature | Description |
|---|---|---|
| HLT-01 | Channel checker | Background check of stream availability with rate limiting. |
| HLT-02 | Health dashboard | Per source: working/failing channels, last check. |
| HLT-03 | Diagnostics | Human-readable reason for failures (404, geo-block, timeout, unsupported format). |

### 6.10 UX & accessibility (`UX`)

| ID | Feature | Description |
|---|---|---|
| UX-01 | Keyboard navigation | Full spatial focus navigation and shortcuts. |
| UX-02 | Gamepad | Xbox/PlayStation controllers. |
| UX-03 | i18n | Spanish (default) and English; all strings in translation files. |
| UX-04 | Intro animation | Short animated HerreraTV logo on launch (skippable, can be disabled). |
| UX-05 | Ambient colors | Background tinted with colors extracted from the focused artwork. |
| UX-06 | Accessibility | UI scale, subtitle style, reduced motion, screen-reader labels. |
| UX-07 | Notifications | Native notifications for reminders, recordings, failures. |

### 6.11 System (`SYS`)

| ID | Feature | Description |
|---|---|---|
| SYS-01 | Storage | SQLite with migrations, WAL, integrity checks. |
| SYS-02 | Settings | Settings screen (playback, sources, network, appearance, language). |
| SYS-03 | Tray & background | Tray icon; server/DLNA keep running with the window closed; autostart. |
| SYS-04 | Discord presence | Optional "Watching X on HerreraTV". |
| SYS-05 | Wrapped | Local yearly statistics summary. |
| SYS-06 | Automatic backups | Periodic backups of database and sources; restore from UI. |
| SYS-07 | Auto-update | Signed updates from GitHub Releases. |
| SYS-08 | Logs | Rotating logs; "export diagnostics" bundle. |
| SYS-09 | Plugins | WASM plugins for new source types and features. |
| SYS-10 | Installers | CI-built installers for Windows, macOS and Linux. |

---

## 7. Data model (initial)

```
profile(id, name, avatar, pin_hash?, is_kids, created_at)
source(id, profile_id?, kind[m3u_url|m3u_file|manual|xtream], name, url?, refresh_interval,
       last_refresh_at, last_status, enabled)
source_snapshot(source_id, fetched_at, content_hash, raw_blob)
channel(id, source_id, external_key, name, tvg_id?, logo_url?, group?, country?, language?,
        number?, is_radio, hidden, created_at, updated_at)
stream(id, channel_id, url, user_agent?, referrer?, headers_json?, priority, last_ok_at?,
       last_error?)
channel_override(channel_id, name?, logo_url?, group?, number?, hidden?)  -- survives refresh
favorite(profile_id, channel_id, position)
history(profile_id, item_kind, item_id, watched_at, position_s?, duration_s?)
vod_item(id, source_id, kind[movie|episode], series_id?, season?, episode?, title, url,
         poster?, tmdb_id?, metadata_json?)
epg_source(id, url, last_refresh_at) ; epg_channel(...) ; programme(channel_key, start, stop,
         title, desc, category, ...)
recording(id, channel_id, start, stop, path, status)
renderer(id, udn, name, profile_json, is_default)
setting(profile_id?, key, value_json)
```

Identity rule: a channel's `external_key` is derived from `tvg-id` (or normalized name +
first URL) so refreshes update rows instead of duplicating them, and user overrides persist.

---

## 8. Non-functional requirements

| Area | Requirement |
|---|---|
| Performance | Cold start < 2 s on a mid-range PC; lists of 50 000 channels import in < 5 s and scroll at 60 fps (virtualized lists); channel switch < 1.5 s on a healthy stream. |
| Quality | No re-encoding in any path unless the target can't decode the source. |
| Reliability | A failed refresh never deletes data; crashes in the player never corrupt the DB. |
| Security | Local server bound to LAN, off by default, paired tokens; no secrets in DB or logs; URLs from playlists are treated as untrusted input (no `file://` or local-network SSRF through the proxy unless explicitly allowed). |
| Privacy | No telemetry. Network calls only to the user's sources, enabled services and update checks. |
| Accessibility | Fully usable with keyboard or gamepad; WCAG AA contrast; reduced-motion support. |
| i18n | No hard-coded user-facing strings. |
| Portability | Windows 10+, macOS 12+, mainstream Linux (deb, rpm, AppImage). |
| Testing | `htv-core` ≥ 80 % line coverage; parser fuzzing; UI component tests; smoke E2E per OS in CI. |
| Code quality | `cargo fmt`, `clippy -D warnings`, ESLint, Prettier, TypeScript strict; Conventional Commits. |

---

## 9. Delivery plan

Each phase ends with a tagged release. Phase 1 is the **usable base**; later phases only add
features on top of it.

| Phase | Version | Goal | Main features |
|---|---|---|---|
| 0 | — | Foundations | Repo, workspace, CI, **libmpv embedding spike on 3 OS** |
| 1 | **v0.1** | **Usable base (MVP)** | SRC-01–04, 06, 09 · LIB-01, 02, 04–07 · PLY-01–05 · UX-01, 03 · SYS-01, 02, 08, 10 · HLT-01 (basic) |
| 2 | v0.2 | TV | TV-01–06 · SYS-03 |
| 3 | v0.3 | Guide | EPG-01–06 · LIB-11 · PLY-06 |
| 4 | v0.4 | Family | PRF-01–05 · UX-02 · LIB-08 |
| 5 | v0.5 | Movies & series | SRC-07, 08 · LIB-15–18 · EPG-07 |
| 6 | v0.6 | Recording | REC-01–05 · PLY-15 · PLY-11 |
| 7 | v0.7 | Player+ | PLY-07–10, 12–14, 16 · SRC-11, 12 |
| 8 | v0.8 | Mobile | NET-01–04 |
| 9 | v0.9 | Smart & polish | SRC-05, 10, 13, 14 · LIB-03, 09, 10, 12–14 · HLT-02, 03 · UX-04–07 · SYS-04–07 |
| 10 | v1.0 | Extensible & stable | SYS-09 · hardening, docs, accessibility audit |

Phase order may change; the tracker in [FEATURES.md](FEATURES.md) is the source of truth.

### 9.1 MVP definition of done (v0.1)

- Add sources by URL, file and manually; they survive restarts and upstream removal.
- Netflix-style home with Favorites and category/country rows; search and filters.
- Play any channel on Windows, macOS and Linux with libmpv; zapping and track selection.
- Fully usable with keyboard; Spanish and English UI.
- Installers for the three OS built by CI; no crash in a 2-hour playback soak test.

---

## 10. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Embedding libmpv under a transparent webview differs per OS (WebView2 / WKWebView / WebKitGTK) | High | Phase 0 spike on 3 OS; fallback: libmpv render API into a native child surface synced to the UI layout. |
| TV DLNA renderers reject HLS or some codecs | Medium | Remux to MPEG-TS; per-renderer profiles; transcode only as last resort. |
| Bundling libmpv/ffmpeg size and licensing | Medium | GPL-3.0 project; document build provenance; LGPL/GPL notices in `THIRD_PARTY.md`. |
| Large playlists (100k+ entries) | Medium | Streaming parser, batched inserts, FTS5 search, virtualized UI. |
| Dead or geo-blocked streams | Low | Health checks, failover, clear diagnostics. |
| Legal misuse of the app | Medium | No bundled content; clear disclaimer; presets only for public, legal sources. |

---

## 11. Future ideas (not scheduled)

- Android TV / Google TV client reusing `htv-core` (UniFFI) with Media3.
- Automation: scheduled rules, follow your team, local API/CLI, Home Assistant (undecided).
- "Surprise me" random zapping, screen-time limits for the kids profile.
- Sync settings between PCs, QR sharing, watch parties, Telegram bot, achievements.

---

## 12. Open questions

1. Default recordings folder and default timeshift cache size.
2. Default EPG sources offered as presets.
3. Automation features scope (§11).
4. Minimum supported Linux distributions and whether to ship Flatpak.
