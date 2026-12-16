# Architecture

[Documentation](README.md) · [Specification](SPECIFICATION.md) · [Decisions](adr/README.md) · [Contributing](../CONTRIBUTING.md)

This document explains how HerreraTV Desktop is put together: the layers, how data moves
between them, where it is stored and which rules keep each part honest. It describes the code
as it is. The [specification](SPECIFICATION.md) describes what the product must do and the
[architecture decision records](adr/README.md) explain why each choice was made.

## At a glance

HerreraTV is a [Tauri 2](https://v2.tauri.app) application for Windows 11. A React page draws
the interface. Rust owns everything that touches a provider, a secret, the disk, the network or
the video: the page only sees display data and opaque identifiers.

```mermaid
flowchart LR
    subgraph Page["WebView2 · React + TypeScript (apps/desktop/src)"]
        UI[Screens and components]
        API[api.ts · typed invoke wrappers]
    end
    subgraph Shell["Tauri shell · Rust (apps/desktop/src-tauri)"]
        CMD[Commands<br/>catalog · player · remote · cast · update · firewall]
        DB[(SQLite library<br/>+ DPAPI vault)]
        TOR[Torrent engine<br/>librqbit]
        HTTP[Phone remote<br/>axum, opt-in]
        DLNA[DLNA media server<br/>SSDP + FFmpeg, opt-in]
    end
    subgraph Crates["Portable crates (crates/)"]
        CORE[htv-core<br/>sources · guide · naming · dlna]
        APIC[htv-api<br/>app queries]
    end
    PLAYER[htv-player<br/>libmpv on a native surface]
    PROV[(Providers<br/>Xtream · M3U · XMLTV · Stremio)]

    UI --> API -- "IPC (invoke / events)" --> CMD
    CMD --> CORE & APIC
    CMD --> DB
    CMD --> PLAYER
    CMD --> TOR
    CMD --> HTTP & DLNA
    CORE -- "HTTPS (ureq)" --> PROV
    PLAYER -- "stream URLs resolved in Rust" --> PROV
```

There is no HerreraTV server. Each copy talks only to the providers its user configured, to
Cinemeta when the user searches for a Stremio title, to YouTube for an opened trailer and to
GitHub Releases for updates.

## Repository layout

| Path | Contents |
|---|---|
| `apps/desktop/src/` | The React page: screens, player controls, keyboard and controller navigation. |
| `apps/desktop/src-tauri/` | The Tauri shell: commands, SQLite storage, remote, TV server, updates. |
| `apps/desktop/src-tauri/src/remote/` | The phone remote page, served to phones by the shell. |
| `apps/desktop/demo/` | Invented catalog that answers the commands in a plain browser, for screenshots and the README animation. |
| `crates/htv-core/` | Portable domain code: source import, guide parsing, name cleanup, DLNA messages. |
| `crates/htv-api/` | Portable application queries shared by future clients ([ADR-0008](adr/0008-local-api.md)). |
| `crates/htv-player/` | Windows playback with libmpv, failover rules and file probing ([ADR-0002](adr/0002-libmpv-playback.md)). |
| `compat/ringbuf/` | A patched dependency used by the torrent engine. |
| `scripts/` | Setup, native runtimes, synthetic provider, release and demo recording scripts. |
| `docs/` | Specification, architecture, feature cards, ADRs and the [user guide](guide/README.md). |

## Layers and their rules

### `htv-core` — portable domain

No UI, no Tauri, no native code and no network listeners. It must build and pass its tests on
Linux, which CI checks on every pull request.

| Module | Responsibility |
|---|---|
| `sources` | `Source` (Xtream Codes, playlist URL, local file, Stremio add-on), import of M3U/M3U8 playlists and Xtream catalogs, typed import errors with stable codes. |
| `sources::metadata` | Title page details from Xtream `get_vod_info` / `get_series_info`. |
| `sources::stremio` | Stremio manifests, catalogs, metadata, streams and subtitles over HTTP. |
| `sources::reach` | Tells whether a playback link answers with media without playing it. |
| `guide` | XMLTV files (plain or gzip) and Xtream short listings. |
| `naming` | Readable titles, languages, genres and channel identities from provider labels such as `ES: LA 1 FHD`. |
| `dlna` | Text of the UPnP/DLNA messages of the TV server. The shell owns the sockets. |

### `htv-api` — application layer

Portable commands and queries that every client calls instead of the core
([ADR-0008](adr/0008-local-api.md)). Today it holds `app_info`; more moves here as other
clients appear.

### `htv-player` — Windows playback

Loads `libmpv-2.dll` at run time and draws video on a native child surface behind the
transparent WebView ([ADR-0002](adr/0002-libmpv-playback.md)). All native handles live on one
worker thread. `failover` decides when a live source is failing and which one comes next, with
no I/O so its rules are tested with a simulated clock. `probe` reads the tracks of a file
without playing it.

### Tauri shell — `apps/desktop/src-tauri`

Wires the Windows adapters and exposes the commands listed [below](#ipc-reference). Every
module except `app_info` is compiled only on Windows.

| Module | Responsibility |
|---|---|
| `catalog` | Sources, catalog pages, title pages, guide, personal state and `play`. Runs blocking work off the window thread. |
| `catalog::streams` | Every way to play a title: account variants, Stremio add-on links and torrents, link checks, Cinemeta search. |
| `storage` | SQLite snapshots, unified catalog, filters, recommendations, guide and personal state. |
| `storage::vault` | Encryption of credentials and playback URLs (see [Data and secrets](#data-and-secrets)). |
| `player` | The playback session and the `control` command. |
| `torrent` | One temporary torrent per playback with `librqbit`. Only the selected file is served to mpv. Uploading is disabled. |
| `remote` | Optional phone remote over HTTP on the local network ([ADR-0010](adr/0010-phone-remote.md)). |
| `cast` | Optional DLNA media server that lets a TV pull the screen ([ADR-0011](adr/0011-tv-media-server.md)). |
| `firewall` | Reads why phones and TVs may not reach the app and applies fixes only after an elevated confirmation. |
| `update` | Signed updates from GitHub Releases ([ADR-0009](adr/0009-updates.md)). |

### React page — `apps/desktop/src`

Function components, strict TypeScript and no state library: each screen loads what it shows
through `api.ts`. The page never builds a provider URL.

| File | Role |
|---|---|
| `App.tsx` | Start-up, source list, profiles and the switch between welcome, settings and library. |
| `Library.tsx`, `Browse.tsx`, `Rails.tsx`, `discovery.ts` | Sections, catalog grids, home rows and recommendations. |
| `Channels.tsx`, `directory.ts` | Virtualized live channel directory. |
| `GuideGrid.tsx`, `timeline.ts`, `guide.ts`, `MatchDialog.tsx` | Programme guide grid, now/next and manual guide matches. |
| `TitlePage.tsx`, `TitleExtras.tsx`, `Episodes.tsx`, `Trailer.tsx`, `facts.ts` | Movie and series pages. |
| `Streams.tsx`, `links.ts` | Source picker for movies and episodes and the state of each link. |
| `Player.tsx`, `LivePanels.tsx`, `StreamStats.tsx`, `stream.ts`, `controls.tsx` | Player controls, panels and stream health. |
| `SearchPage.tsx`, `Refine.tsx` | Search section, filters and sort orders. |
| `Sports.tsx`, `CustomLists.tsx`, `Profiles.tsx` | Sports centre, named lists and local profiles. |
| `Settings.tsx`, `PhoneRemote.tsx`, `TvCast.tsx`, `NetworkCheck.tsx`, `UpdatePanel.tsx` | Settings sections. |
| `navigation.ts`, `steer.ts`, `pads.ts`, `remote.ts` | Spatial navigation shared by arrow keys, game controllers and the phone remote. |
| `preferences.ts` | Per-profile preferences in local storage (session storage for the guest). |
| `motion.ts`, `motion.css` | Microanimations that respect reduced motion. |

## Main flows

### Adding a source

```mermaid
sequenceDiagram
    participant P as Page (Welcome.tsx)
    participant S as Shell (catalog::connect)
    participant C as htv-core::sources
    participant D as SQLite
    P->>S: connect(name, source)
    S->>C: import(source)
    C->>C: fetch and parse playlist or Xtream catalog
    C-->>S: items or typed error ("unauthorized", "network"…)
    S->>D: one transaction: account + vault + media rows
    S-->>P: Account (counts, no secrets)
```

Credentials travel once, from the form to Rust. The returned `Account` carries counts and
dates only. A failed refresh keeps the previous snapshot. Sources older than 24 hours are
refreshed at launch, one at a time.

### Browsing

The page asks for pages (`browse`), filter values (`facets`), home rows (`category_rows`,
`recommend`) and title pages (`title_info`). Several active sources are merged by a read-only
SQL view that picks one row per *unified* identity, so a channel, film or episode present in two
providers appears once and shares favorites and progress. Lists are virtualized and paged, and
were checked against 50,000 synthetic channels.

### Playing

```mermaid
sequenceDiagram
    participant P as Page (Player.tsx)
    participant S as Shell (catalog::play / player::control)
    participant V as Vault
    participant M as htv-player (libmpv)
    P->>S: play({ kind, media, session, start, … })
    S->>V: decrypt the playback URL of the chosen variant
    S->>M: open(url) on the native surface
    S-->>P: sources of the channel (labels only)
    loop every 250 ms while playing
        P->>S: control(session, "status")
        S-->>P: Status (position, tracks, stats, source)
    end
    P->>S: control(session, "pause" | "seek" | "source"…)
```

The session ID scopes every command, so a late answer from an old channel cannot affect the
new one. Live channels with several sources move to the next one when `failover` says the
current one stopped, keeps buffering or is about to run dry. Progress is saved periodically and
on pause, stop and exit.

### Programme guide

Guides come from Xtream short listings or the XMLTV address of a playlist. They are imported in
the background and kept from three hours ago to 36 hours ahead. Channels match by the
provider's guide ID first. A match by name is accepted only when the country agrees or a single
guide channel has that name, because a wrong programme is worse than none. A manual correction
(`link_guide`) survives later imports.

## Data and secrets

The library is `%LOCALAPPDATA%\io.github.herrera99.herreratv\library.sqlite3`
([ADR-0003](adr/0003-sqlite-storage.md)).

| Table | Contents |
|---|---|
| `accounts` | Name, kind, refresh time, active flag and the encrypted vault of each source. |
| `media` | Catalog snapshot per source: titles, categories, artwork, derived columns (language, year, quality, genres) and the encrypted playback location. |
| `activity`, `activity_<profile>` | Favorites, progress, watched and hidden state per profile. The guest uses an in-memory database. |
| `programmes`, `guide_channels`, `guide_links` | Guide listings, guide channels and manual matches. |

Each source has a random 32-byte key protected once with Windows DPAPI for the current user.
That key encrypts every playback URL with AES-256-GCM (`ring`), using the media ID as
associated data, so a URL cannot be moved to another row. Credentials and keys are zeroized
after use. Titles, favorites and history are stored in clear.

Migrations are numbered SQL files in `storage/` applied in order through `PRAGMA user_version`.
A newer version may convert the file to a format earlier versions cannot open, so downgrades
are not supported.

What the page keeps in local storage: the selected source, the list of profiles, preferences,
named lists and recent searches. None of it is secret.

## Security boundaries

- **Content security policy.** The page loads only its own files and images, talks only to IPC
  and frames only `https://www.youtube-nocookie.com`. Tauri rejects commands from that frame.
- **Capabilities.** The main window has `core:default` permissions only. Every feature goes
  through the explicit commands below.
- **No URLs from the page.** Commands receive source, kind and media IDs. `open_link` receives a
  site name and Rust builds the address from validated identifiers.
- **No listeners by default.** The phone remote and the TV server open ports only while their
  switch is on, and stop when the app closes.
- **Signed updates.** Installers are accepted only with a valid minisign signature from the
  release key ([ADR-0009](adr/0009-updates.md)).
- **Errors are codes.** Commands reject with stable strings such as `unauthorized` that the page
  translates in `api.ts`, never with provider messages that could echo a secret.

See [SECURITY.md](../SECURITY.md) to report a problem.

## IPC reference

Commands are declared in `apps/desktop/src-tauri/src/lib.rs` and wrapped in
`apps/desktop/src/api.ts`. They reject with the error codes listed in `api.ts`.

| Area | Commands |
|---|---|
| App and updates | `app_info`, `update_status`, `check_update`, `automatic_updates`, `install_update`, `open_releases` |
| Sources | `accounts`, `activate`, `connect`, `remove`, `pick_playlist`, `subscription`, `inspect_addon` |
| Catalog | `browse`, `facets`, `category_rows`, `title_info`, `similar`, `variants`, `recommend`, `list_titles` |
| Ways to play | `addon_choices`, `check_link`, `search_cinemeta` |
| Guide | `refresh_guide`, `on_air`, `schedule`, `timetable`, `guide_channels`, `link_guide` |
| Personal state | `select_profile`, `favorite`, `progress`, `watched`, `dismiss`, `clear_history`, `save_tracks` |
| Playback | `play`, `control`, `probe`, `open_link` |
| Phone remote | `remote_status`, `remote_start`, `remote_stop`, `remote_code`, `remote_revoke`, `remote_playing`, `remote_results`, `remote_screen` |
| TV | `cast_status`, `cast_start`, `cast_stop`, `cast_quality` |
| Network | `network_health`, `network_fix`, `open_network_settings` |

Events from Rust to the page: `update` (download progress), `remote` (commands from a paired
phone) and `cast` (TV server state).

## Testing

| Level | Where | Run |
|---|---|---|
| Rust unit tests | Next to the code, plus `storage/tests.rs` | `pnpm rust:test` |
| Portable crates on Linux | `htv-core`, `htv-api` | CI job *Portable crates* |
| UI tests | `apps/desktop/src/*.test.ts(x)` with Vitest, Testing Library and `mockIPC` | `pnpm test` |
| Script tests | `scripts/*.test.mjs` with `node --test` | `pnpm test` |
| Real playback | `scripts/live-player.mjs` synthetic Xtream provider with HLS, MP4 and MKV fixtures | see [Contributing](../CONTRIBUTING.md) |

UI tests answer commands with `mockIPC`, the same mechanism `apps/desktop/demo` uses to run the
interface in a browser.

## Build and release

`pnpm build` runs Vite and `tauri build` with `tauri.mpv.conf.json`, which bundles libmpv and
FFmpeg into an NSIS installer for the current user. Every pull request merged into `main` that
changes the app publishes a signed version chosen from the PR titles. See
[Releases](../CONTRIBUTING.md#releases) and [ADR-0009](adr/0009-updates.md).
