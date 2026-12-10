# ADR-0008: One application API for every client

- **Status:** Accepted
- **Date:** 2026-12-10

## Context

HerreraTV will be controlled from several clients, in this order:
1. the desktop UI;
2. a phone browser (remote control);
3. a Telegram bot;
4. a headless home server;
5. later, a native mobile app.

If each client calls internal functions in its own way, every new client means rewriting
logic and the behaviour drifts between them.

## Decision

- All actions and queries are defined once in an **application layer** (`htv-api`). It
  covers play, zap, send to TV, volume, search, favorites, sources and recordings. It is
  made of:
  - typed commands;
  - typed queries;
  - an event stream (player state, current channel, TV state, recordings).
- Two adapters expose the same layer:
  - **Tauri IPC** for the desktop UI;
  - **HTTP + WebSocket**, versioned under `/api/v1`, served by `htv-server` for every
    other client.
- The HTTP API is described with OpenAPI, generated from the Rust types. The TypeScript
  client used by the desktop UI and the web remote is generated from the same types, so
  both stay in sync.
- Authentication: paired device tokens with scopes (`control`, `watch`, `admin`), which can
  be revoked. The desktop UI over IPC is trusted.

## Alternatives considered

- **Tauri commands only, with a separate remote API later:** faster at first, but it
  duplicates the logic as soon as the phone remote arrives (Phase 3).
- **gRPC:** strongly typed, but awkward from a browser and from a Telegram Mini App.

## Consequences

- Phase 1 builds the application layer even though only the desktop uses it.
- New clients (Telegram, native mobile) only need a new front end, not new back-end logic.
- Breaking changes require `/api/v2`; `/api/v1` stays until every client has moved.
