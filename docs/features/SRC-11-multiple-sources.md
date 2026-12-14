# SRC-11 · Multiple active sources

Settings lists one switch per provider. New sources start enabled. On upgrade, the first
accounts query passes the previous selection to initialize the switches once. Disabling
all sources leaves Settings accessible. Each active source refreshes independently.

## Catalog and playback

The desktop uses account zero for the combined library. SQLite schema 5 reserves that ID
for shared activity. Each real source keeps its own credentials, media IDs and encrypted
URLs. A connection-local view picks the first active variant in account and provider order
before paging. Browse and search can also match another variant's category or text.

Channel names use the existing regional normalization. Guide identifiers can join aliases.
Movies and series use normalized names, years when supplied and shared TMDB or IMDb
identifiers. Missing metadata can leave ambiguous names or translations. Episodes match
within a series by season and episode number. M3U on-demand files with an explicit
`S01E02` label contribute to the episode index. Xtream indexes load on demand.

The `activate` command takes a source ID and a boolean and returns the saved accounts.
`variants` lists provider choices for a unified ID. The optional `variant` on `play` and
`save_tracks` selects an active provider file. Progress always uses the unified ID.
Live playback resolves the active alternatives together and can fail over between them.

## Checks

- [x] Upgrade existing activity, retain favorites and the latest checkpoint.
- [x] Combine three providers, keep remakes separate and resume after switching sources.
- [x] Reopen with a playlist disabled, then re-enable it and resume a numbered episode.
- [x] Search aliases and a synthetic catalog of 50,000 channels.
- [x] Exercise the Settings switch and movie variant selector in desktop UI tests.
- [ ] Verify playback and automatic failover with multiple real providers on Windows.
