# EPG-03 · Guide grid and channel matches

| | |
|---|---|
| **Status** | Done |
| **Crates / areas** | `htv-core` (guide), desktop storage and IPC, UI |
| **Depends on** | EPG-01, SRC-11 |
| **Related ADRs** | [Storage](../adr/0003-sqlite-storage.md) |

## 1. Goal

See what every channel shows over the next hours, tune one without leaving the keyboard, and fix
the channels that received the wrong listings.

## 2. Behaviour

**Guía** in the sidebar opens a grid with one row per unified channel and half-hour columns.
It starts at the current time, marked with a vertical line. Category, favorites and search work
as in **En directo**. The bar above the grid describes the selected programme.

| Key | Action |
|---|---|
| ← / → | Previous or next programme |
| ↑ / ↓ | Previous or next channel, at the same time |
| Page Up / Page Down | One screen of channels |
| Home / End | Now / end of the guide |
| Ctrl + Home / Ctrl + End | First / last channel |
| Enter or Space | Play the channel |
| C | Correct the guide of the channel |

The grid is a single tab stop. Enter on a later programme also plays the channel live. The
player receives the same filtered list, so its channel keys keep working. Closing it returns
to the selected cell.

Periods without listings appear as **Sin programación**, in steps of about two hours so the
keys can cross them. Pauses under five minutes between programmes are left blank.

Times use the Windows time zone. Positions come from UTC instants, so a day with a clock change
has 23 or 25 hours. The hour that repeats in autumn is marked **bis**.

### Correcting a match

**Corregir guía** lists the guide channels of every active source. Choosing one links it to the
unified channel. **Volver a la automática** removes the link. If its programmes are not stored
yet, the guide of that source is downloaded right away.

The link replaces the automatic match everywhere the guide is shown: grid, channel list, cards
and player. It never changes the identity of the channel or the identifiers sent by the provider.

### Persistence

SQLite schema 7 adds two tables. `guide_channels` holds the channels announced by the guide of
each source and is replaced by every import. `guide_links` holds the corrections, keyed by the
unified channel, so replacing a guide or a catalog does not touch them. Imports always read the
linked channels. Upgrading marks the stored guides as old, which fills `guide_channels` at the
next start.

## 3. API surface

Desktop IPC. `id` is the library, zero for the unified one.

| Kind | Name | Input | Output |
|---|---|---|---|
| query | `timetable` | `id`, up to 120 channels, `from`, `to` | Programmes and match of each channel, also when empty |
| query | `guide_channels` | `query` | Up to 60 guide channels of active sources |
| command | `link_guide` | `id`, `media`, optional `target` | Whether its programmes are stored |
| command | `refresh_guide` | `id`, `wait` | As before. `wait` queues behind a running import |

## 4. Error states

| Situation | What the user sees | What the system does |
|---|---|---|
| Channel without listings | **Sin programación** across its row | Enter still plays it |
| No guide channels stored | Hint to update the guide in Settings | Keeps automatic matches |
| Download fails after linking | The error, and that the correction is saved | Keeps the link, retried by the next import |
| Source of a link disabled | Gaps, and the reason in the dialog | Keeps the link, which works again when enabled |
| Source of a link deleted | Automatic match | Deletes its links |
| Catalog query fails | Error with **Reintentar** | Keeps the section open |

## 5. Acceptance criteria

- [x] AC-1: Navigate a grid that mixes sources, tune a channel and return to it by keyboard (UI
  test and app).
- [x] AC-2: Rows without listings, and holes between programmes, are explicit (unit and UI tests).
- [x] AC-3: Both days with a clock change keep durations and labels correct (unit tests, Rust and
  TypeScript).
- [x] AC-4: A correction survives guide and catalog refreshes, disabling its source and reopening
  the database. Undoing it restores the automatic match (storage test and app).
- [x] AC-5: Schema 6 upgrades without losing programmes or activity (storage test).
- [x] AC-6: 50,000 channels mount fewer than 40 rows and only the programmes near the viewport (UI
  test).

## 6. Resource impact

- Only rows and programmes near the viewport are mounted and only their listings are read. Rows
  off screen are dropped from memory.
- With 30,000 synthetic channels, a debug build reads 80 rows in 30 ms and scrolls both axes at
  about 7 ms per frame.
- Nothing new runs in the background. The clock moves every 30 seconds while the grid is open.
- `guide_channels` stores up to 50,000 names per source, without programmes.
- Linking an unmatched channel downloads that source's guide once.

## 7. Out of scope

- A longer time range. EPG-01 stores from 3 hours ago to 36 hours ahead.
- Separating channels that share a provider guide identifier. SRC-11 joins them in one row, so a
  correction applies to all of them.
- Hiding the guide of a channel, or shifting its times.
- Reminders, recording and catch-up.

## 8. Open questions

None. To repeat the app checks, run `node scripts/live-player.mjs 18421 30000` and add both the
Xtream account and `http://127.0.0.1:18421/demo.m3u`. **COCINA** comes with a wrong guide and
**NORTH ONE** without any. A build with another Tauri `identifier` keeps its own library.
