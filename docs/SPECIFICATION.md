# HerreraTV Desktop specification

[Roadmap](ROADMAP.md) · [Implementation status](FEATURES.md) · [Planned features](PLANNED-FEATURES.md) · [Architecture](ARCHITECTURE.md) · [Decisions](adr/README.md) · [User guide](guide/README.md)

## Product

A local player for authorized live channels, movies and series on Windows 11 x64.
The user supplies their content. No HerreraTV account, advertising, bundled catalog,
analytics or always-on backend. Each device contacts its own provider. Simultaneous
viewing depends on the subscription. See [feature status](FEATURES.md) for what works today.

## First use and refresh

1. Offer Xtream Codes (server, username, password), a playlist URL or a local M3U/M3U8 file.
   Validate the source before saving. Distinguish invalid credentials, network failure,
   unsupported format and an empty catalog. Allow correction without echoing secrets.
2. Fetch categories and live channels first. Load movies and series independently as those
   views become available. Hide unsupported sections for sources without that data.
   An HLS manifest describes a stream, not a catalog of channels.
3. Persist a successful snapshot. Refresh on demand and when stale on launch.
   Show last update and retry on failure. Keep the previous snapshot on interrupted imports.
   Show unavailable saved items separately until they can be matched again.
4. On removal, identify affected local data and ask before deleting the source and its
   credentials. Preserve personal state for shared titles and unavailable saved items.
   Other sources must remain intact.
5. In the planned [multi-source catalog](PLANNED-FEATURES.md#multiple-active-sources),
   Settings controls which saved sources are active. Each source refreshes independently.
   Browsing, search and the guide show the active union. A single entry exposes the
   available playback variants of a matched channel, movie or episode.

## Viewing

- **Home** shows continue watching, recommendations, the viewer's channels and new additions.
  Compute recommendations on the device and explain them when they come from one title.
  Never suggest adult content. Omit empty rows. Opening a title never starts a preview.
- **Live TV** keeps categories and a channel list accessible during playback. Stop the
  previous session before opening another. Cancel stale retries when switching. Surface
  an actionable error after bounded backoff. Never probe every channel on import.
  Group the sources of a channel. Leave a failing source for another one, say why, and let
  the viewer choose or turn the change off.
- **Guide** prefers stable channel IDs, offers manual correction for ambiguous matches and
  renders UTC instants in local time. Missing guide data must never block playback.
- **Movies** show available artwork, synopsis, year and duration with a fallback title.
  Show languages only when the provider, the name or the file states them. Open a file to
  read its tracks only when asked.
  **Series** group episodes by season and preserve provider order where numbering is absent.
  Offer resume or restart, explicit watched state and the next available episode.
- **Library** separates favorite channels from saved movies and shows. Search across
  visible groups and content types. Keep filters and selection when returning from details.
  Offer only the filter values present in the catalog. Ask before deleting history and keep
  favorites.
- **Player** supports keyboard and pointer, fullscreen, volume, mute and available tracks.
  Offer seek only for seekable media. Save progress periodically and on pause, stop or
  orderly exit. Never resume live content at an old timestamp. Show measurements of the
  stream on request, with a plain summary of its health.

## Data boundaries

| Entity | Identity and ownership |
|---|---|
| Source | Local ID, kind, label, credential reference, refresh state |
| Category | Source, media kind, provider group ID or normalized group name |
| Media | Source + kind + provider ID. Kinds include channel, movie, series and episode |
| Episode | Media ID, parent series, season and ordering data |
| Programme | Guide channel ID, UTC interval, title and description. Kept from 3 hours ago to 36 hours ahead |
| Personal state | Media ID, favorite or saved flag, watched state, progress, duration and last play time |

Use stable local keys across refreshes. For M3U prefer a unique guide ID within a source,
then a stable non-secret identifier. Leave ambiguous matches unresolved. Never use a
rotating signed URL or display title alone to associate progress. Store secrets, including
credential-bearing URLs, outside plain SQLite. Resolve playback locations in Rust.
See [storage](adr/0003-sqlite-storage.md) and [security](../SECURITY.md).

The planned unified catalog adds a source-independent identity for each matched channel,
movie, series and episode. Source records keep provider IDs, refresh state, credentials
and playable variants. Personal state and list entries attach to the unified identity so
they survive source changes. The profiles feature then scopes personal state to a local
profile. On upgrade, migrate existing personal data into the default profile.

## Desktop implementation

React → Tauri IPC → `htv-api` → `htv-core`. The shell wires Windows adapters, including
`htv-player`. [ARCHITECTURE.md](ARCHITECTURE.md) describes the result in detail. Keep parsing and domain rules portable. Extract source, guide or storage
crates when their first implementations need a boundary. No Android build is required.
[Platform plan](adr/0006-platforms.md) · [Visual system](DESIGN.md).

## Validation

- Use synthetic fixtures with duplicates, invalid entries, changing URLs, missing metadata
  and overlapping provider IDs. Exercise offline restart, migration and failed refresh.
- Page large queries and virtualize results. Check scrolling and search against at least
  50,000 synthetic items. Bound artwork cache and concurrent downloads.
- Record hardware, driver, build, input and measured startup, memory, CPU/GPU, dropped
  frames and switch latency. Compare idle, browsing, playback and post-stop states against
  the first measured baseline. Investigate sustained growth across repeated sessions.
- Test keyboard-only navigation, focus restoration, scaling and Spanish/English strings.
  Release checks include installation, upgrade, secret redaction and dependency notices.
