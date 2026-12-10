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

HerreraTV targets **Windows only** ([ADR-0006](docs/adr/0006-windows-only.md)): Windows 11,
or Windows 10 22H2 as best effort.

### 1. Install everything

Clone the repository and run the setup script from its root:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
```

The script is safe to run again at any time. It checks or installs:

- **With winget, if missing:** Git, Rust (rustup) and Node.js LTS.
- **Checked only:** the Visual Studio C++ build tools ("Desktop development with C++"
  workload) and the WebView2 runtime. If one is missing, the script prints where to get it.
- **The pinned Rust toolchain** from `rust-toolchain.toml`.
- **pnpm**, at the version pinned in `package.json`.
- **cargo-deny and typos.** Skip them with `-SkipCargoTools`.
- **JavaScript dependencies and git hooks** (`pnpm install`).

libmpv and ffmpeg are not needed yet; they arrive with the Phase 0 spike.

### 2. Everyday commands

All commands run from the repository root.

| Command | What it does |
|---|---|
| `pnpm dev` | Starts the desktop app with hot reload (Vite + `tauri dev`). |
| `pnpm build` | Builds the Windows installer (`target/release/bundle/nsis/`). |
| `pnpm check` | Runs everything CI runs, except cargo-deny and the spell check. |
| `pnpm test` / `pnpm rust:test` | JavaScript tests (Vitest) / Rust tests. |
| `pnpm lint` / `pnpm rust:lint` | ESLint / Clippy (warnings are errors). |
| `pnpm format` / `cargo fmt --all` | Formats JavaScript, JSON, YAML and CSS / Rust. |
| `pnpm typecheck` | TypeScript in every package. |
| `pnpm rust:deny` | Licenses, security advisories and dependency sources (cargo-deny). |
| `pnpm spell` | Spell check (typos). |

### 3. Repository layout

| Path | Contents |
|---|---|
| `crates/htv-*` | Rust crates (see [SPECIFICATION.md §4.2](docs/SPECIFICATION.md#42-repository-layout-target)). |
| `apps/desktop` | Desktop UI (React + Vite). `apps/desktop/src-tauri` is the Tauri shell. |
| `web/remote` | Phone web remote (React + Vite). |
| `scripts/` | Developer scripts (setup). |
| `docs/` | Specification, feature tracker, feature cards and ADRs. |

### 4. Git hooks

`pnpm install` enables two git hooks:

- **pre-commit:** formats and lints the staged files (Prettier, ESLint, rustfmt).
- **commit-msg:** checks that the message follows Conventional Commits (commitlint).

## Workflow

`main` is protected: nobody pushes to it directly, not even maintainers. Every change goes
through a pull request that passes CI.

1. Create a branch from an up-to-date `main` (contributors without write access work on a
   fork). The prefix matches the kind of change:

   | Prefix | Use | Example |
   |---|---|---|
   | `feature/` | New feature (include its ID) | `feature/src-06-extvlcopt` |
   | `fix/` | Bug fix | `fix/player-crash-on-seek` |
   | `docs/` | Documentation only | `docs/epg-guide` |
   | `chore/` | Build, CI, dependencies, tooling | `chore/bump-tauri` |
   | `refactor/` | Code changes with no behaviour change | `refactor/hub-queues` |

2. Make focused commits following [Conventional Commits](https://www.conventionalcommits.org):

   ```
   feat(core): parse #EXTVLCOPT user-agent (SRC-06)
   fix(player): keep volume when switching channels
   docs: explain DLNA renderer profiles
   ```

   Types: `feat`, `fix`, `perf`, `refactor`, `test`, `docs`, `build`, `ci`, `chore`,
   `revert`. Scopes: `core`, `api`, `hub`, `player`, `server`, `cast`, `telegram`, `ui`,
   `remote`, `app`, `deps`.
3. Run `pnpm check` before pushing. CI runs the same checks, plus cargo-deny, the spell
   check, a Linux build of the portable crates and the Windows installer build.
4. Open a pull request using the template. The **PR title** must also follow Conventional
   Commits: PRs are **squash-merged**, and the title becomes the commit on `main`.
5. The PR can be merged when:
   - the **CI success** check is green;
   - the branch is up to date with `main`;
   - every review conversation is resolved.

   The branch is deleted automatically after the merge.
6. Tick the feature in [FEATURES.md](docs/FEATURES.md) in the PR that completes it.

## Code guidelines

- **Rust:** `htv-core` stays free of UI, Tauri, libmpv and server dependencies.
  - Windows-only code lives only in `htv-player` and the Tauri app shell. The portable
    crates (`htv-core`, `htv-api`, `htv-hub`, `htv-server`, `htv-cast`, `htv-telegram`)
    must build on Linux.
  - Clients never call the core directly: every action goes through `htv-api`.
  - No `unwrap()`/`expect()` outside tests; use typed errors (`thiserror`).
  - Public items are documented.
- **TypeScript:** strict mode (with `noUncheckedIndexedAccess` and
  `exactOptionalPropertyTypes`), functional components, no `any`. Every user-facing string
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
