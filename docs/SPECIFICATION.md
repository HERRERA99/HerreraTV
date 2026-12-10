# HerreraTV — Product & Technical Specification

| | |
|---|---|
| **Status** | Draft v2 — approved scope, pre-implementation |
| **Last updated** | 2026-12-10 |
| **Owner** | [@HERRERA99](https://github.com/HERRERA99) |
| **Feature tracker** | [FEATURES.md](FEATURES.md) |
| **Feature cards** | [features/](features/) |
| **Decisions** | [docs/adr](adr/) |

---

## 1. Vision

HerreraTV is an open-source **Windows** desktop application to watch live TV, movies and
series from **playlists the user controls** (M3U/M3U8 and, optionally, Xtream Codes). Its
goals:

- a **Netflix-style interface**;
- the **best image quality for the lowest resource use**;
- the ability to **send any stream to a Smart TV over DLNA**, including TVs with closed
  platforms such as VIDAA, Tizen or webOS, where installing third-party apps is not
  possible.

The product grows in this order:

1. **PC:** watch on the PC with the best picture.
2. **TV:** send to the TV with maximum stability and quality.
3. **Phone as a remote:** control the PC and the TV from the phone, on the local network.
4. **Away from home:** a home server and a Telegram bot to watch streams on the phone
   outside the house.
5. **Native mobile app:** only once the PC application is complete.

### 1.1 Principles

1. **Source-agnostic.** HerreraTV never depends on a specific repository or provider. Every
   source is just a URL, a file or hand-made entries, and a local copy is always kept.
2. **Quality first.** Video is never re-encoded unless strictly required.
   - Playback uses libmpv (hardware decoding, high-quality scaling, display sync).
   - DLNA uses remuxing (`-c copy`), not transcoding.
   - The only planned exception is a remote client whose bandwidth can't carry the
     original stream. That case uses hardware encoding and is always shown to the user
     ([ADR-0009](adr/0009-remote-access.md)).
3. **Light by default.** Every feature has a resource cost that is known and measured
   against the budgets in §8.1.
   - Costly features (previews, shaders, multiview) are opt-in or depend on the playback
     profile.
   - When the user isn't looking at the interface, it costs nothing.
4. **Local and private.** No accounts, no telemetry, no cloud. Recommendations, statistics
   and history are computed and stored on the user's machine. Optional online services
   (TMDB, logo databases) are opt-in.
5. **One API for every client.** The desktop UI, the phone remote, the Telegram bot and
   future apps use the same application API ([ADR-0008](adr/0008-local-api.md)).
6. **A solid base first.** A small, reliable MVP is built first; every other feature is
   added on top of it in phases, without rewriting the foundations.
7. **Open and portable data.** Everything can be exported as standard M3U / XMLTV / JSON.

### 1.2 Non-goals

- HerreraTV **does not host, provide or index any content or stream**. It is a player.
- No DRM circumvention, no scraping of paid services, no bundled lists of paid channels.
- **No macOS or Linux desktop builds** ([ADR-0006](adr/0006-windows-only.md)). The core
  crates stay portable so that a headless server or a mobile client can reuse them.
- No native Smart TV app (the TV is reached via DLNA).
- No redistribution of streams to third parties: remote access is for the owner's own
  devices.
- No social network features (watch parties, public sharing).

---

## 2. Glossary

| Term | Meaning |
|---|---|
| **Source** | Where channels come from: M3U URL, M3U file, manual entries, Xtream account. |
| **Snapshot** | Local copy of the last successfully fetched version of a source. |
| **Channel** | A live stream entry (name, logo, group, one or more stream URLs). |
| **Stream** | A concrete URL plus request options (User-Agent, Referer, headers). |
| **Upstream** | The provider's side of a stream: the connection HerreraTV opens to the source. |
| **Consumer** | Anything that reads a channel: PC player, TV, recorder, phone, preview. |
| **Hub** | The stream hub: opens one upstream connection and fans it out to consumers. |
| **VOD** | Video on demand: movies and series episodes. |
| **EPG** | Electronic Programme Guide, imported from XMLTV or Xtream. |
| **Renderer** | A DLNA Digital Media Renderer (e.g. the TV) that can play a URL we send. |
| **Remux** | Changing the container (e.g. HLS → MPEG-TS) without re-encoding audio/video. |
| **Playback profile** | Preset trading quality against resource use: Efficiency, Balanced, Max quality. |
| **Headless mode** | The core running without the UI, as a Windows service or from the tray. |
| **Profile** | A user of the app with their own favorites, history and settings (backlog). |

---

## 3. Target users & key scenarios

- **Desktop viewer**: watches on the PC with the best possible quality and a low resource
  footprint; zaps quickly, uses PiP or multiview while working.
- **Living-room viewer**: picks a channel and sends it to the TV, or browses channels
  directly from the TV's media player (DLNA server). Controls everything from the
  **phone** while sitting on the sofa.
- **On the move**: asks the Telegram bot for a channel, or opens the home server through
  the VPN, and watches on the phone away from home.
- **Tinkerer**: adds own playlists and EPGs, edits channels, builds smart lists.

---

## 4. Architecture

### 4.1 Overview

```
┌────────────────────────────── HerreraTV desktop (Tauri 2, Windows) ──────────────────────────────┐
│                                                                                                  │
│   React + TypeScript UI (Netflix-style, focus navigation, i18n) — WebView2                       │
│        │  Tauri IPC adapter (typed, generated client)                                            │
│        ▼                                                                                         │
│   htv-api  ── application layer: commands, queries, events (the only entry point for clients)   │
│        │                                                                                         │
│        ├── htv-core     sources, parsers, library, EPG, search, SQLite storage       [portable] │
│        ├── htv-hub      stream hub: one upstream per channel, fan-out, failover,     [portable] │
│        │                remux                                                                    │
│        ├── htv-player   libmpv wrapper (D3D11, HDR, tracks, OSD)                     [Windows]  │
│        ├── htv-cast     SSDP discovery, UPnP AVTransport, RenderingControl           [portable] │
│        └── htv-server   axum: /api/v1 (HTTP + WebSocket), hub outputs, DLNA media    [portable] │
│                         server, web remote & player                                             │
│                                                                                                  │
│   Bundled runtimes: libmpv, ffmpeg (sidecar)                                                     │
└──────────────────────────────────────────────────────────────────────────────────────────────────┘
        │ LAN (HTTP + SSDP/UPnP)          │ LAN / VPN (HTTP + WS)          │ Telegram Bot API
        ▼                                 ▼                                ▼ (long polling, outbound)
  Smart TV (DLNA renderer/client)    Phone (web remote, player,      Telegram bot (launcher,
                                     later native app)                optional Mini App)
```

### 4.2 Repository layout (target)

```
HerreraTV/
├── apps/
│   └── desktop/            # Tauri 2 app
│       ├── src/            # React + TypeScript UI
│       └── src-tauri/      # Rust app shell (IPC adapter, window, tray, updater) [Windows]
├── crates/
│   ├── htv-core/           # Domain + storage. No UI, no network servers.        [portable]
│   ├── htv-api/            # Application layer: commands, queries, events         [portable]
│   ├── htv-hub/            # Stream hub (upstream connections, fan-out, remux)    [portable]
│   ├── htv-player/         # libmpv integration                                   [Windows]
│   ├── htv-server/         # Local HTTP server (axum): API, hub outputs, DLNA     [portable]
│   ├── htv-cast/           # DLNA control point                                   [portable]
│   └── htv-telegram/       # Telegram bot (later phase)                           [portable]
├── web/
│   └── remote/             # Mobile web remote & player (React, shares UI tokens)
├── docs/                   # Specification, features, feature cards, ADRs, guides
└── .github/                # CI, templates
```

Rules:

- **`htv-core` must not depend on Tauri, libmpv or axum.** It is a plain Rust library with
  full unit-test coverage.
- **Portable crates** (marked above) contain no Windows-only code. CI builds and tests them
  on Linux, so headless mode and future clients can reuse them.
- **Every client goes through `htv-api`.** The UI never calls `htv-core`, `htv-hub` or
  `htv-player` directly ([ADR-0008](adr/0008-local-api.md)).

### 4.3 Main data flows

1. **Import:** Source → fetch (reqwest) → parse (M3U / Xtream) → normalize → snapshot +
   upsert channels in SQLite → UI refreshes via an `htv-api` event.
2. **Play on PC:**
   1. The UI sends `play(channel)` to `htv-api`.
   2. `htv-player` loads the stream URL, with its request options, in libmpv. By default
      libmpv connects directly; it goes through the hub when the source's connection
      budget would be exceeded or another consumer is already reading that channel
      ([ADR-0007](adr/0007-stream-hub.md)).
   3. libmpv renders through D3D11 beneath the transparent WebView2.
3. **Send to TV:**
   1. `htv-api` asks `htv-cast` for the renderer.
   2. `htv-hub` opens (or reuses) the upstream and exposes
      `http://<pc>:<port>/hub/<session>.ts`: continuous MPEG-TS, remuxed with
      `-c copy`.
   3. `SetAVTransportURI` + `Play` on the TV.
   4. If the upstream fails, the hub reconnects or switches to the next backup stream
      while keeping the TV's connection open.
4. **Browse from TV:** TV's media player → DLNA `ContentDirectory` of `htv-server` →
   folders (Favorites, Categories, Countries, Recordings…) → hub URLs as above.
5. **Phone remote:** phone browser → `htv-server` web app → `/api/v1` commands over HTTP
   and live state over WebSocket. The same API serves LAN playback on the phone (HLS
   produced by the hub).
6. **Away from home (later):**
   1. The phone connects to the home server through the VPN, or the Telegram bot replies
      with a link to it.
   2. The hub serves the original stream, or a hardware-transcoded HLS when bandwidth
      requires it ([ADR-0009](adr/0009-remote-access.md)).

### 4.4 Resource strategy

How "maximum quality" and "minimum resources" coexist:

- **Video never goes through the webview.** libmpv decodes on the GPU (`d3d11va`, no
  copies) and presents directly. The webview only draws the UI.
- **The UI sleeps while you watch.** In full-screen playback the UI hides, stops
  animations and polling, and only wakes for the OSD or input (UX-08).
- **No webview when nobody looks.** When the window is closed to the tray, the webview is
  **destroyed** (SYS-03). Only the Rust core (server, hub, DLNA, recordings) keeps running.
- **Quality costs are explicit.** Expensive scalers, shaders, interpolation and HDR tone
  mapping are tied to the playback profile (PLY-19), not always on.
- **One connection, one decode.** The hub avoids duplicate upstream connections. Previews
  and thumbnails are limited (at most one live preview at a time) and off in the
  Efficiency profile.
- **The UI is cheap to animate.** Only `transform` and `opacity` are animated, lists are
  virtualized, and images are resized and cached by the Rust side in the size the UI
  shows.

---

## 5. Technology stack

| Area | Choice | Notes |
|---|---|---|
| Core language | **Rust** (stable, edition 2024) | Cargo workspace |
| Platform | **Windows 11** (Windows 10 22H2 best effort) | See [ADR-0006](adr/0006-windows-only.md) |
| Desktop shell | **Tauri 2** with WebView2 | |
| UI | **React 19 + TypeScript + Vite** | |
| UI state / data | TanStack Query, Zustand | |
| Animations | Framer Motion (transform/opacity only) | respects reduced motion |
| Focus navigation | Spatial navigation library + Gamepad API | keyboard + Xbox/PlayStation pads |
| i18n | i18next | Spanish default, English included |
| Video playback | **libmpv** (`vo=gpu-next`, `hwdec=d3d11va`) | See [ADR-0002](adr/0002-libmpv-playback.md) |
| Remux / recording | **ffmpeg** (bundled sidecar) | `-c copy` by default |
| Remote transcoding | ffmpeg with NVENC / Quick Sync / AMF | remote clients only (later) |
| Application API | `htv-api` + Tauri IPC + axum `/api/v1` | OpenAPI and TS client generated from Rust types |
| Database | **SQLite** via `sqlx` | migrations, WAL mode, FTS5 |
| HTTP client | `reqwest` (rustls) | |
| Local server | `axum` + `tokio` | LAN (and VPN interface later) |
| DLNA | SSDP + UPnP SOAP (own implementation, `quick-xml`) | |
| EPG | XMLTV via `quick-xml`, gzip support | |
| Secrets | Windows Credential Manager via `keyring` | Xtream passwords, API keys, bot token |
| Logging | `tracing` | rotating log files |
| Package manager (JS) | pnpm | workspace |
| CI/CD | GitHub Actions + `tauri-action` | signed updater, GitHub Releases |
| Installer | NSIS (MSIX / winget optional) | |
| License | **GPL-3.0-or-later** | See [ADR-0004](adr/0004-license-gpl3.md) |

---

## 6. Functional specification

Each feature has a stable ID (`AREA-NN`) used in [FEATURES.md](FEATURES.md), issues and PRs.
The table below is the **summary**. Before a feature is implemented, it gets a **feature
card** in [docs/features/](features/) following [the template](features/_TEMPLATE.md). The
card holds:
- the detailed behaviour;
- error states;
- measurable acceptance criteria;
- dependencies;
- resource impact;
- what is out of scope.

The **Cost** column gives a feature's resource impact: `—` negligible, `L` low, `M` medium,
`H` high (opt-in or tied to a playback profile).

### 6.1 Sources (`SRC`)

| ID | Feature | Description | Cost |
|---|---|---|---|
| SRC-01 | M3U by URL | Add an M3U/M3U8 playlist from any URL. | — |
| SRC-02 | M3U from file | Import a local `.m3u`/`.m3u8` file. | — |
| SRC-03 | Manual channels | Create/edit channels by hand (name, URL, logo, group, number). | — |
| SRC-04 | Local snapshots | Every source keeps its last good copy; the app works if the origin disappears. | — |
| SRC-05 | Auto refresh | Per-source refresh interval; failed refreshes never delete data. | L |
| SRC-06 | Extended M3U | Parse `tvg-id`, `tvg-name`, `tvg-logo`, `tvg-chno`, `group-title`, `catchup*`, `#EXTVLCOPT` (user-agent, referrer), `#KODIPROP`, `#EXTGRP`, `x-tvg-url`. Tolerant of malformed lines. | — |
| SRC-07 | Xtream Codes | Optional source type: live, VOD, series and EPG via `player_api.php`. Reads `max_connections` into the source's connection budget (HUB-03). | — |
| SRC-08 | Secure credentials | Passwords and API keys stored in Windows Credential Manager, never in SQLite. | — |
| SRC-09 | Export | Export a source, favorites or everything as standard M3U. | — |
| SRC-10 | Presets | Removable suggested sources (e.g. iptv-org by language/country). | — |
| SRC-11 | Duplicates & backup streams | Detect the same channel across sources; merge into one channel with ordered backup streams. | L |
| SRC-12 | Channel editor | Rename, change logo, group and number, hide; edits survive refreshes. | — |
| SRC-13 | Smart lists | Rule-based virtual categories (e.g. `name contains "Sport" AND country = ES`). | — |
| SRC-14 | Auto logos & categories | Opt-in lookup of missing logos/categories in public databases. | L |

### 6.2 Library & browsing (`LIB`)

| ID | Feature | Description | Cost |
|---|---|---|---|
| LIB-01 | Netflix-style home | Hero (featured channel/title, static artwork by default) + horizontal rows. | L |
| LIB-02 | Rows | Continue watching, Favorites, by category, by country, Recently added. | — |
| LIB-03 | Live preview | Muted preview on hover/focus after a delay. **At most one** at a time, lowest HLS variant, uses the hub's connection budget at the lowest priority; off in the Efficiency profile. | H |
| LIB-04 | Search | Instant fuzzy search over channels, VOD and (later) EPG (FTS5). | — |
| LIB-05 | Filters | Country, language, category, source, quality. | — |
| LIB-06 | Favorites | Reorderable. | — |
| LIB-07 | History | Recently watched channels and titles. | — |
| LIB-08 | Channel numbers | Custom numbering; type digits (keyboard, phone remote) to jump to a channel. | — |
| LIB-09 | Quality badges | SD / HD / FHD / 4K / HDR detected by probing the stream (rate-limited, cached). | L |
| LIB-10 | Live thumbnails | Periodic snapshots used as card artwork. **Favorites only**, low frequency, off by default. | M |
| LIB-11 | "Starting now" row | Programmes starting now or soon (needs EPG). | — |
| LIB-12 | "Live sports" row | Sports events detected in the EPG. | — |
| LIB-13 | Recommendations | "Because you watched…", computed locally from history. | — |
| LIB-14 | Radio | Audio-only section with its own view and mini player. | — |
| LIB-15 | Movies | Grid/rows of VOD movies with artwork. | — |
| LIB-16 | Series | Series → seasons → episodes. | — |
| LIB-17 | TMDB metadata | Opt-in, user's own API key: posters, backdrops, synopsis, cast. | — |
| LIB-18 | Continue watching VOD | Resume position, progress bars, auto-play next episode. | — |

### 6.3 Player (`PLY`)

| ID | Feature | Description | Cost |
|---|---|---|---|
| PLY-01 | Embedded libmpv | Video rendered by libmpv (D3D11) inside the app window with the React UI on top. | — |
| PLY-02 | Quality pipeline | Hardware decoding without copies (`d3d11va`), `gpu-next`, high-quality scaling and display sync, set by the playback profile (PLY-19). | per profile |
| PLY-03 | Zapping | Next/previous channel, last channel toggle. | — |
| PLY-04 | Channel side list | Overlay list to switch channels without leaving the player. | — |
| PLY-05 | Tracks & variants | Audio, subtitle and HLS quality selection. | — |
| PLY-06 | Mini-guide OSD | Now/next information on channel change (needs EPG). | — |
| PLY-07 | Sleep timer | Stop playback after N minutes. | — |
| PLY-08 | Loudness normalization | Even volume across channels. | L |
| PLY-09 | Enhanced upscaling | Optional shaders (e.g. FSR) for low-resolution channels; only in Max quality or on demand. | H |
| PLY-10 | Per-channel settings | Zoom, aspect ratio, picture and audio delay remembered per channel. | — |
| PLY-11 | Screenshots & clips | Screenshot or save the last 30 s of a live stream. | L |
| PLY-12 | Automatic failover | Switch to the next backup stream when the current one fails (shared logic with HUB-02). | — |
| PLY-13 | Picture-in-Picture | Floating always-on-top mini player. | M |
| PLY-14 | Multiview | 2 or 4 channels at once, selectable audio. Uses one decoder per tile; warns about the source's connection budget. | H |
| PLY-15 | Timeshift | Pause and rewind live TV (libmpv disk cache). | L |
| PLY-16 | Cinema mode | Hide/dim all UI while watching. | — |
| PLY-17 | Refresh-rate switching | Switch the display to the content's frame rate (23.976/24/25/50/59.94/60 Hz) during full-screen playback and restore it afterwards. | — |
| PLY-18 | HDR | HDR10/HLG passthrough when Windows HDR is on; high-quality tone mapping to SDR otherwise. | M |
| PLY-19 | Playback profiles | **Efficiency / Balanced / Max quality** presets controlling scaler, shaders, interpolation, tone mapping, previews and thumbnails. Default: Balanced. Per-channel override via PLY-10. | — |
| PLY-20 | Media keys | Windows System Media Transport Controls: media keys, the media flyout and the lock screen show and control playback. | — |

### 6.4 Stream hub (`HUB`)

See [ADR-0007](adr/0007-stream-hub.md).

| ID | Feature | Description | Cost |
|---|---|---|---|
| HUB-01 | Shared upstream | One upstream connection per channel, fanned out to every local consumer (TV, recorder, phone, PC player when routed through the hub). | — |
| HUB-02 | Stable outputs | Each consumer reads a hub-owned HTTP output (continuous MPEG-TS, `-c copy`). Upstream drops are absorbed by reconnecting or switching to a backup stream without closing the consumer's connection; configurable buffer. | L |
| HUB-03 | Connection budget | Per-source maximum connections (auto from Xtream). The hub never exceeds it and lets higher-priority uses (TV, recording, PC playback) take over from previews and health checks. | — |
| HUB-04 | Hub status | Diagnostics view: open upstreams, consumers, bitrate, reconnections. | — |

### 6.5 TV & DLNA (`TV`)

| ID | Feature | Description | Cost |
|---|---|---|---|
| TV-01 | Renderer discovery | Find DLNA renderers on the LAN (SSDP), remember the default TV. | — |
| TV-02 | Send to TV | Play the current channel/title on the TV (AVTransport) through a hub output. | L |
| TV-03 | Remux proxy | Serve streams to the TV directly or remuxed with ffmpeg (`-c copy`) by the hub; transcode only as last resort. | L |
| TV-04 | TV control | Volume, mute, pause/stop from the app (RenderingControl/AVTransport). | — |
| TV-05 | DLNA media server | The TV can browse HerreraTV (Favorites, Categories, Countries, Recordings). | — |
| TV-06 | Renderer profiles | Per-TV compatibility settings, with a tested VIDAA profile. Covers: formats and containers; DLNA headers (`contentFeatures.dlna.org`, `transferMode.dlna.org`, `DLNA.ORG_OP/FLAGS`); chunked transfer; behaviour on timestamp discontinuity ("restart transport"). | — |
| TV-07 | TV session watchdog | Polls the renderer's transport state; if the TV stops unexpectedly, the app sends the stream again automatically (with a retry limit) and notifies the user. | — |

### 6.6 Application API & phone remote (`NET`)

See [ADR-0008](adr/0008-local-api.md).

| ID | Feature | Description | Cost |
|---|---|---|---|
| NET-01 | Application layer | `htv-api`: every action, query and event the clients use; the desktop UI uses it through Tauri IPC from Phase 1. | — |
| NET-02 | Local web server & API v1 | LAN-only HTTP server, off by default, configurable port. Serves `/api/v1` (HTTP + WebSocket events), with generated OpenAPI and TypeScript client. Adds a Windows Firewall rule on first enable. | L |
| NET-03 | Pairing | Pair a phone with a code/QR; tokens with scopes (`control`, `watch`, `admin`), listed and revocable. | — |
| NET-04 | Phone remote | Web remote: browse channels, play on PC or TV, zapping, number pad, volume, track selection, now playing. | — |
| NET-05 | Watch on phone (LAN) | Play channels in the phone browser via HLS produced by the hub (remux, no re-encoding). | L |
| NET-06 | Installable remote | The web remote is a PWA (home-screen icon, full screen, keeps the pairing). | — |

### 6.7 EPG (`EPG`)

| ID | Feature | Description | Cost |
|---|---|---|---|
| EPG-01 | XMLTV sources | URL or file, `.xml` / `.xml.gz`, `x-tvg-url` auto-detection, scheduled refresh. | L |
| EPG-02 | Channel matching | By `tvg-id`, then normalized name; manual override. | — |
| EPG-03 | Grid guide | Timeline grid with now line, keyboard/gamepad friendly, virtualized. | — |
| EPG-04 | Now/next on cards | Current programme and progress on channel cards. | — |
| EPG-05 | EPG search | Search programmes ("when is the match?"). | — |
| EPG-06 | Reminders | Notify when a programme starts; optionally switch to it (on PC or TV). | — |
| EPG-07 | Xtream EPG | Use EPG from Xtream sources. | — |

### 6.8 Recording (`REC`)

| ID | Feature | Description | Cost |
|---|---|---|---|
| REC-01 | Record now | Record the current channel with ffmpeg without re-encoding, through the hub. | L |
| REC-02 | Scheduled recording | Schedule from the EPG or by time range, with padding; runs in tray/headless mode. | L |
| REC-03 | Recordings manager | Calendar, list, play, rename, delete. | — |
| REC-04 | Retention & disk space | Auto-delete old recordings, low-space warnings. | — |
| REC-05 | Storage location | Configurable recordings folder and timeshift cache size. | — |

### 6.9 Health & diagnostics (`HLT`)

| ID | Feature | Description | Cost |
|---|---|---|---|
| HLT-01 | Channel checker | Background check of stream availability with rate limiting; respects the connection budget and pauses during playback. | L |
| HLT-02 | Health dashboard | Per source: working/failing channels, last check. | — |
| HLT-03 | Diagnostics | Human-readable reason for failures (404, geo-block, timeout, unsupported format). | — |
| HLT-04 | Resource monitor | In-app view of the app's RAM, CPU and GPU use and the active decoder (hardware or software), checked against the budgets in §8.1. Feeds the CI performance checks. | — |

### 6.10 UX & accessibility (`UX`)

| ID | Feature | Description | Cost |
|---|---|---|---|
| UX-01 | Keyboard navigation | Full spatial focus navigation and shortcuts. | — |
| UX-02 | Gamepad | Xbox/PlayStation controllers. | — |
| UX-03 | i18n | Spanish (default) and English; all strings in translation files. | — |
| UX-04 | Intro animation | Short animated HerreraTV logo on launch (skippable, can be disabled). | — |
| UX-05 | Ambient colors | Background tinted with colors extracted from the focused artwork (computed once in Rust, cached). | L |
| UX-06 | Accessibility | UI scale, subtitle style, reduced motion, screen-reader labels. | — |
| UX-07 | Notifications | Native Windows notifications for reminders, recordings, failures. | — |
| UX-08 | Idle UI | While playing full screen the UI stops animations, timers and polling; it wakes only for the OSD or input. | — |

### 6.11 System (`SYS`)

| ID | Feature | Description | Cost |
|---|---|---|---|
| SYS-01 | Storage | SQLite with migrations, WAL, integrity checks. | — |
| SYS-02 | Settings | Settings screen (playback, sources, network, appearance, language). | — |
| SYS-03 | Tray & background | Tray icon; closing the window **destroys the webview** while server, hub, DLNA and recordings keep running; autostart. | — |
| SYS-06 | Automatic backups | Periodic backups of database and sources; restore from UI. | — |
| SYS-07 | Auto-update | Signed updates from GitHub Releases. | — |
| SYS-08 | Logs | Rotating logs; "export diagnostics" bundle. | — |
| SYS-10 | Installer | CI-built Windows installer (NSIS; MSIX / winget optional), bundling libmpv and ffmpeg. | — |

### 6.12 Home server & remote access (`SRV`)

See [ADR-0009](adr/0009-remote-access.md). Planned after the PC application is complete.

| ID | Feature | Description | Cost |
|---|---|---|---|
| SRV-01 | Headless mode | Run the core without the UI as a Windows service (or tray-only), with the same API, hub, DLNA and recordings. | — |
| SRV-02 | Remote access via VPN | Listen on the VPN interface (Tailscale recommended, WireGuard supported); guided setup and connection test; never opens router ports. | — |
| SRV-03 | Adaptive remote quality | Hardware transcoding (NVENC / Quick Sync / AMF) to HLS at selectable quality levels for remote clients whose bandwidth can't carry the original; always visible to the user. | H |
| SRV-04 | Telegram bot | Long-polling bot (no inbound port) for an allowlist of Telegram user IDs. Covers: `/canal <name or number>`, `/buscar`, `/favoritos` returning player links reachable through the VPN; control of PC/TV (zap, volume, record). Token stored in Credential Manager. | — |
| SRV-05 | Telegram Mini App | Optional in-Telegram player; requires a public HTTPS tunnel, `initData` signature validation and short-lived tokens. Off by default. | M |

### 6.13 Backlog (unscheduled)

Kept in the specification so the data model and API stay ready, but not planned in a
phase:

| ID | Feature | Description |
|---|---|---|
| PRF-01 | Profile picker | "Who's watching?" screen with avatars. |
| PRF-02 | Per-profile data | Favorites, history, continue watching and settings per profile. |
| PRF-03 | Optional PIN | 4-digit PIN per profile (hashed with Argon2). |
| PRF-04 | Kids profile | Only allowed categories/sources visible; no settings access. |
| PRF-05 | Per-profile sources | Sources can be shared or private to a profile. |
| SYS-04 | Discord presence | Optional "Watching X on HerreraTV". |
| SYS-05 | Wrapped | Local yearly statistics summary. |
| SYS-09 | Plugins | WASM plugins for new source types and features. |
| MOB-01 | Native mobile app | Android (and possibly iOS) client using `/api/v1`. Technology to be decided: Tauri 2 mobile (reuses the React UI) or Kotlin + Media3 with `htv-core` through UniFFI (better native playback). Starts only after v1.0. |

> The database includes `profile_id` from the MVP, using a single default profile, so
> profiles can be enabled later without migrations of existing data.

---

## 7. Data model (initial)

```
profile(id, name, avatar, pin_hash?, is_kids, created_at)
source(id, profile_id?, kind[m3u_url|m3u_file|manual|xtream], name, url?, refresh_interval,
       last_refresh_at, last_status, enabled, max_connections?)
source_snapshot(source_id, fetched_at, content_hash, raw_blob)
channel(id, source_id, external_key, name, tvg_id?, logo_url?, group?, country?, language?,
        number?, is_radio, hidden, created_at, updated_at)
stream(id, channel_id, url, user_agent?, referrer?, headers_json?, priority, last_ok_at?,
       last_error?, video_codec?, height?, hdr?)
channel_override(channel_id, name?, logo_url?, group?, number?, hidden?, playback_json?)
favorite(profile_id, channel_id, position)
history(profile_id, item_kind, item_id, watched_at, position_s?, duration_s?)
vod_item(id, source_id, kind[movie|episode], series_id?, season?, episode?, title, url,
         poster?, tmdb_id?, metadata_json?)
epg_source(id, url, last_refresh_at) ; epg_channel(...) ; programme(channel_key, start, stop,
         title, desc, category, ...)
recording(id, channel_id, start, stop, path, status)
renderer(id, udn, name, profile_json, is_default)
device(id, name, token_hash, scopes, created_at, last_seen_at, revoked_at?)  -- paired clients
setting(profile_id?, key, value_json)
```

Identity rule: a channel's `external_key` is derived from `tvg-id` (or normalized name +
first URL) so refreshes update rows instead of duplicating them, and user overrides persist.

---

## 8. Non-functional requirements

| Area | Requirement |
|---|---|
| Performance | Cold start < 2 s on a mid-range PC. Lists of 50 000 channels import in < 5 s and scroll at 60 fps (virtualized lists). Channel switch < 1.5 s on a healthy stream. |
| Resources | Within the budgets in §8.1, checked in CI with the resource monitor (HLT-04). A feature that exceeds a budget is not done. |
| Quality | No re-encoding in any path unless the target can't decode the source or (remote only) the bandwidth can't carry it. Hardware decoding by default; software decoding is a visible fallback. |
| TV stability | A TV playback session survives upstream drops of up to 10 s without user action (HUB-02, TV-07). 4-hour TV soak test with no manual restart on the reference VIDAA TV. |
| Reliability | A failed refresh never deletes data; crashes in the player never corrupt the DB. |
| Security | Local server off by default, bound to LAN (and VPN interface when SRV-02 is on), paired tokens with scopes; no secrets in DB or logs. URLs from playlists are untrusted input: no `file://` and no SSRF to the local network through the proxy unless explicitly allowed. No public exposure except the opt-in Mini App (SRV-05). |
| Privacy | No telemetry. Network calls only to the user's sources, enabled services, update checks and (if enabled) Telegram. |
| Accessibility | Fully usable with keyboard or gamepad; WCAG AA contrast; reduced-motion support. |
| i18n | No hard-coded user-facing strings. |
| Platform | Windows 11 (x64); Windows 10 22H2 best effort. Portable crates build and pass tests on Linux. |
| Testing | `htv-core` ≥ 80 % line coverage; parser fuzzing; hub reconnection tests with a fake upstream; UI component tests; Windows smoke E2E in CI. |
| Code quality | `cargo fmt`, `clippy -D warnings`, ESLint, Prettier, TypeScript strict; Conventional Commits. |

### 8.1 Resource budgets

Reference machine: a mid-range PC (6-core CPU from 2020 or later, GPU with H.264/HEVC
hardware decoding, 16 GB RAM, 1080p display). These are **initial targets**; the Phase 0
spike measures a baseline and this table is updated with real numbers.

| State | RAM (whole app) | CPU | GPU |
|---|---|---|---|
| Tray / headless, idle | < 60 MB | ~0 % | 0 % |
| Tray, serving one stream to the TV (remux) | < 120 MB | < 3 % | 0 % |
| UI open, idle on the home screen | < 250 MB | < 1 % | ~0 % |
| Playing 1080p H.264/HEVC full screen, Balanced profile | < 350 MB | < 5 % | < 25 % |
| Playing 4K HEVC HDR full screen, Max quality profile | < 450 MB | < 8 % | < 60 % |

Playback profile defaults (PLY-19):

| Setting | Efficiency | Balanced (default) | Max quality |
|---|---|---|---|
| Upscaler | `bilinear` | `spline36` | `ewa_lanczossharp` |
| Shaders (PLY-09) | off | off | on demand |
| Interpolation / display-resample | off | `display-resample` | `display-resample` + interpolation |
| HDR tone mapping (SDR display) | fast | `bt.2390` | `bt.2390` + peak detection |
| Live preview (LIB-03) | off | on, 1 at a time | on, 1 at a time |
| Live thumbnails (LIB-10) | off | off | favorites only |

---

## 9. Delivery plan

Each phase ends with a tagged release. Phase 1 is the **usable base**; later phases only add
features on top of it. The order follows the product path in §1: PC → TV → phone remote →
complete PC app → away from home → mobile app.

| Phase | Version | Goal | Main features |
|---|---|---|---|
| 0 | — | Foundations | Repo, workspace, CI, **libmpv + WebView2 embedding spike**, resource baseline |
| 1 | **v0.1** | **Usable base on PC (MVP)** | SRC-01–04, 06, 09 · LIB-01, 02, 04–07 · PLY-01–05, 19 · NET-01 · UX-01, 03, 08 · SYS-01, 02, 08, 10 · HLT-01 (basic), 04 |
| 2 | v0.2 | TV, stable | HUB-01–04 · TV-01–07 · SYS-03 |
| 3 | v0.3 | Phone remote | NET-02–06 · LIB-08 |
| 4 | v0.4 | Guide | EPG-01–06 · LIB-11 · PLY-06 · UX-07 |
| 5 | v0.5 | Recording | REC-01–05 · PLY-15 · PLY-11 |
| 6 | v0.6 | Player+ | PLY-07–10, 12–14, 16–18, 20 · SRC-11, 12 |
| 7 | v0.7 | Movies & series | SRC-07, 08 · LIB-15–18 · EPG-07 |
| 8 | v0.8 | Smart & polish | SRC-05, 10, 13, 14 · LIB-03, 09, 10, 12–14 · HLT-02, 03 · UX-02, 04–06 · SYS-06, 07 |
| 9 | v1.0 | Complete & stable PC app | Hardening, security review of server and hub, accessibility audit, user guide |
| 10 | v1.1 | Home server & Telegram | SRV-01–04 (SRV-05 optional) |
| — | later | Native mobile app | MOB-01 (technology decided by ADR before starting) |

Phase order may change; the tracker in [FEATURES.md](FEATURES.md) is the source of truth.

### 9.1 Phase 0 spike: success criteria

- libmpv renders under a transparent WebView2 with the React UI on top, at the display's
  refresh rate, with no tearing or flicker when overlays animate.
- Two approaches are tried and compared, and the result is recorded in an ADR:
  1. libmpv in a native window behind a transparent Tauri window, kept in sync;
  2. the libmpv render API (D3D11) composited under the webview.
- `hwdec=d3d11va` is confirmed active (no copies) for H.264, HEVC and HEVC 10-bit.
- A first RAM/CPU/GPU baseline exists for each state in §8.1.

### 9.2 MVP definition of done (v0.1)

- Add sources by URL, file and manually; they survive restarts and upstream removal.
- Netflix-style home with Favorites and category/country rows; search and filters.
- Play any channel on Windows with libmpv and hardware decoding; zapping and track
  selection; playback profiles.
- Every UI action goes through `htv-api` (NET-01).
- Fully usable with keyboard; Spanish and English UI.
- Within the resource budgets in §8.1 for the states the MVP covers.
- Windows installer built by CI; no crash in a 2-hour playback soak test.

---

## 10. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Embedding libmpv under a transparent WebView2 (child-window composition, flicker, input) | High | Phase 0 spike with two approaches (§9.1) before any UI work. |
| TV DLNA renderers reject HLS, some codecs or timestamp discontinuities | Medium | Hub outputs MPEG-TS; per-renderer profiles with DLNA headers and "restart on discontinuity"; watchdog (TV-07); transcode only as last resort. |
| Single-connection providers block the account | Medium | Stream hub with per-source connection budget (HUB-03). |
| Resource use creeps up as features are added | Medium | Budgets in §8.1, resource monitor (HLT-04), CI checks, cost column per feature. |
| WebView2 baseline memory | Medium | Webview destroyed in tray mode; UI idles during playback; budgets assume WebView2's fixed cost. |
| Bundling libmpv/ffmpeg size and licensing | Medium | GPL-3.0 project; document build provenance; LGPL/GPL notices in `THIRD_PARTY.md`. |
| Large playlists (100k+ entries) | Medium | Streaming parser, batched inserts, FTS5 search, virtualized UI. |
| Remote access exposes the home network | High (later) | VPN only by default; Mini App opt-in with signed `initData` and short-lived tokens; security review before v1.1. |
| Dead or geo-blocked streams | Low | Health checks, failover, clear diagnostics. |
| Legal misuse of the app | Medium | No bundled content; clear disclaimer; presets only for public, legal sources; remote access for the owner only. |

---

## 11. Future ideas (not scheduled)

- Android TV / Google TV client reusing the portable crates.
- Automation: scheduled rules, follow your team, Home Assistant integration through
  `/api/v1`.
- "Surprise me" random zapping.
- Sync settings between PCs, QR sharing, achievements.

---

## 12. Open questions

1. Default recordings folder and default timeshift cache size.
2. Default EPG sources offered as presets.
3. Automation features scope (§11).
4. VPN: recommend Tailscale only, or also document a self-hosted WireGuard setup?
5. Native mobile app technology (MOB-01): Tauri 2 mobile or Kotlin + Media3 with UniFFI.
6. Hub buffer default (seconds) for TV outputs, to be tuned on the reference VIDAA TV.
