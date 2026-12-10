# Contributing to HerreraTV

Thanks for your interest in HerreraTV! This guide explains how to propose changes.
Issues and discussions are welcome in **English or Spanish**; code, commits and docs are
written in English.

## Ground rules

- Be respectful: this project follows the [Code of Conduct](CODE_OF_CONDUCT.md).
- **No content or playlists of paid or pirated services** in issues, PRs, tests or fixtures.
  Use the public test fixtures in the repository or invent your own URLs (`example.com`).
- Security problems are reported privately: see [SECURITY.md](SECURITY.md).

## Before you start

1. Check the [feature tracker](docs/FEATURES.md) and open issues.
2. For anything bigger than a small fix, **open an issue first** and reference the feature ID
   (e.g. `SRC-06`) so we can agree on the approach.
3. Every feature needs a **feature card** in [docs/features/](docs/features/) (from
   [the template](docs/features/_TEMPLATE.md)) before implementation starts. It defines the
   behaviour, the API, the error states, the acceptance criteria and the resource impact.
4. Significant technical decisions need an [ADR](docs/adr/).

## Development setup

HerreraTV targets **Windows only** ([ADR-0006](docs/adr/0006-windows-only.md)).
Requirements: Windows 11 (Windows 10 22H2 best effort), Rust stable (MSVC), Node.js 22+,
pnpm, the [Tauri 2 prerequisites for Windows](https://v2.tauri.app/start/prerequisites/),
libmpv and ffmpeg.
Detailed setup instructions will be added with the workspace skeleton.

## Workflow

1. Fork and create a branch from `main`:
   `feat/src-06-extvlcopt`, `fix/player-crash-on-seek`, `docs/epg-guide`…
2. Make focused commits following [Conventional Commits](https://www.conventionalcommits.org):

   ```
   feat(core): parse #EXTVLCOPT user-agent (SRC-06)
   fix(player): keep volume when switching channels
   docs: explain DLNA renderer profiles
   ```

   Types: `feat`, `fix`, `perf`, `refactor`, `test`, `docs`, `build`, `ci`, `chore`.
   Scopes: `core`, `api`, `hub`, `player`, `server`, `cast`, `telegram`, `ui`, `remote`,
   `app`, `deps`.
3. Run the checks locally (all must pass):

   ```sh
   cargo fmt --all --check
   cargo clippy --workspace --all-targets -- -D warnings
   cargo test --workspace
   pnpm lint && pnpm typecheck && pnpm test
   ```

4. Open a pull request using the template. Tick the feature in
   [FEATURES.md](docs/FEATURES.md) if your PR completes it.

## Code guidelines

- **Rust:** `htv-core` stays free of UI, Tauri, libmpv and server dependencies.
  - Windows-only code lives only in `htv-player` and the Tauri app shell. The portable
    crates (`htv-core`, `htv-api`, `htv-hub`, `htv-server`, `htv-cast`, `htv-telegram`)
    must build on Linux.
  - Clients never call the core directly: every action goes through `htv-api`.
  - No `unwrap()`/`expect()` outside tests; use typed errors (`thiserror`).
  - Public items are documented.
- **TypeScript:** strict mode, functional components, no `any`. Every user-facing string
  goes through i18n, with Spanish and English translations.
- **UI:** every screen must be usable with keyboard (and gamepad once UX-02 lands). Animate
  only `transform` and `opacity`, virtualize long lists, and stop timers and animations
  while the UI is hidden.
- **Resources:** a feature is done only if it stays within the budgets in
  [SPECIFICATION.md §8.1](docs/SPECIFICATION.md#81-resource-budgets).
- **Tests:** new logic comes with tests; parser changes come with fixtures.
- **License headers:** new source files may start with
  `// SPDX-License-Identifier: GPL-3.0-or-later`.

## License of contributions

By contributing, you agree that your contributions are licensed under the project's
[GPL-3.0-or-later](LICENSE) license.
