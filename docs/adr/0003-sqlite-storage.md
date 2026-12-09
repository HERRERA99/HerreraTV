# ADR-0003: SQLite as local storage

- **Status:** Accepted
- **Date:** 2026-12-09

## Context

The app stores sources, snapshots, tens of thousands of channels, EPG programmes, history,
profiles and settings locally, needs fast search and must survive crashes.

## Decision

Use **SQLite** through `sqlx` with versioned migrations, WAL mode and FTS5 for search.
Secrets (Xtream passwords, API keys) are **not** stored in SQLite but in the OS keychain.

## Alternatives considered

- **JSON files:** simple but slow at this scale, no transactions or search.
- **sled / redb (embedded KV):** fast, but no relational queries or full-text search.

## Consequences

- Single portable file, easy backups (SYS-06) and exports.
- Migrations must be written for every schema change and tested in CI.
