# ADR-0008 · Local application layer

Accepted · Revised 2026-12-14

The desktop view invokes typed Tauri commands. The Windows shell delegates app metadata
to `htv-api`, imports to `htv-core::sources`, local snapshots to its SQLite adapter, and
playback to `htv-player`. The app listens on no network address by default. The optional
[phone remote](0010-phone-remote.md) opens one while it is on.

Account import sends credentials from the form to Rust. Browsing and playback use source,
kind and media IDs. The shell resolves the encrypted URL before opening the native player.
The playback session ID scopes status, commands and teardown. Keep errors and serialized
results free of provider secrets. The local fixture provider runs only when explicitly
started by a developer.

The `title_info` command reads the local title and its ordered episodes first. For an
uncached Xtream page or an explicit refresh, Rust requests `get_vod_info` with `vod_id`
or `get_series_info` with `series_id`. It selects display fields and validates artwork,
then writes the title and any episode index in one SQLite transaction. A failed
request leaves the cached page available. Refreshing a catalog replaces title rows,
so additional details load again on the next visit. M3U pages use local data only.

| Commands | Purpose |
|---|---|
| `accounts`, `connect`, `remove`, `pick_playlist`, `subscription` | Sources and the state of the subscription |
| `browse`, `facets`, `category_rows` | Pages of the catalog, values to filter by and rows by category |
| `title_info`, `similar`, `variants`, `recommend` | Title pages and recommendations |
| `refresh_guide`, `on_air`, `schedule` | Import the guide and read programmes |
| `favorite`, `progress`, `watched`, `dismiss`, `clear_history` | Personal state |
| `play`, `control`, `probe`, `save_tracks` | Playback, commands with status, and languages of a file |
| `open_link` | Trailer, IMDb or TMDB page in the browser |
| `app_info`, `update_status`, `check_update`, `automatic_updates`, `install_update`, `open_releases` | Version and [updates](0009-updates.md) |
| `remote_status`, `remote_start`, `remote_stop`, `remote_code`, `remote_revoke`, `remote_playing` | [Phone remote](0010-phone-remote.md) |

The table lists the original commands. [ARCHITECTURE.md](../ARCHITECTURE.md#ipc-reference) keeps
the complete, current list.

`play` returns the interchangeable sources of a channel, the chosen one first, so the page can
name them. `control` refers to them by position. `open_link` receives a media ID and a site.
Rust builds the address from validated identifiers, so the page cannot open arbitrary URLs.

Trailers play in a frame from `https://www.youtube-nocookie.com`, the only remote page that the
content security policy allows. Tauri rejects commands from that frame.

The first command that needs the library opens it outside the window thread and the others wait.
A failed attempt is not kept, so the page can try again.

Preferences such as the preferred language are kept in the page and sent with each request.
