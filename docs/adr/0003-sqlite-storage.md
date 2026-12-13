# ADR-0003: SQLite as local storage

- **Status:** Accepted
- **Date:** 2026-12-09

## Context

The app stores sources, snapshots, tens of thousands of channels, EPG programmes, movie and episode progress,
history and settings locally, needs fast search and must survive crashes.

## Decision

Use **SQLite** through `rusqlite` with versioned migrations and WAL mode. Search matches an
accent-folded title column, which is fast enough for 50,000 synthetic items without FTS5.

Provider addresses, usernames, passwords and playback URLs are stored only as ciphertext.
Each source has a random AES-256-GCM key. Windows DPAPI protects that key together with the
credentials for the current Windows user. Every playback URL is bound to its media ID.

## Alternatives considered

- **JSON files:** simple but slow at this scale, no transactions or search.
- **sled / redb (embedded KV):** fast, but no relational queries or full-text search.

## Consequences

- Use consistent snapshots for backups and keep credentials separate.
- Migrations must be written for every schema change and tested in CI.
