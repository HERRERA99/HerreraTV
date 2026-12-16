# Contributing to HerreraTV

Thanks for your interest in HerreraTV! This guide explains how to propose changes.
Issues and discussions are welcome in **English or Spanish**; code, commits and docs are
written in English.

## Ground rules

- Be respectful: this project follows the [Code of Conduct](CODE_OF_CONDUCT.md).
- **No content or playlists of paid or pirated services** in issues, PRs, tests or fixtures.
  Use synthetic fixtures and invented URLs (`example.com`).
- Security problems are reported privately: see [SECURITY.md](SECURITY.md).

## Before you start

1. Check the [feature tracker](docs/FEATURES.md) and open issues.
2. For anything bigger than a small fix, **open an issue first** and reference the feature ID
   (e.g. `SRC-01`) so we can agree on the approach.
3. Every feature needs a **feature card** in [docs/features/](docs/features/) (from
   [the template](docs/features/_TEMPLATE.md)) before implementation starts. It defines the
   behaviour, the API, the error states, the acceptance criteria and the resource impact.
4. Significant technical decisions need an [ADR](docs/adr/).

## Development setup

The active target is Windows 11 x64. See the [platform plan](docs/adr/0006-platforms.md).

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

Playback and `pnpm build` need libmpv. Fetch the pinned copy once with `./scripts/prepare-player.ps1`.
Add `-WithFixture` for the synthetic media used by `scripts/live-player.mjs` and the ignored Rust player test.

### 2. Everyday commands

All commands run from the repository root.

| Command | What it does |
|---|---|
| `pnpm dev` | Starts the desktop app with hot reload (Vite + `tauri dev`). |
| `pnpm build` | Builds the Windows installer (`target/release/bundle/nsis/`). |
| `pnpm check` | Runs formatting, lint, type checks and tests for the UI and Rust. |
| `pnpm test` / `pnpm rust:test` | JavaScript tests (Vitest) / Rust tests. |
| `pnpm lint` / `pnpm rust:lint` | ESLint / Clippy (warnings are errors). |
| `pnpm format` / `cargo fmt --all` | Formats JavaScript, JSON, YAML and CSS / Rust. |
| `pnpm typecheck` | TypeScript in every package. |
| `pnpm rust:deny` | Licenses, security advisories and dependency sources (cargo-deny). |
| `pnpm spell` | Spell check (typos). |
| `pnpm release <version>` | Raises the next published version, such as `1.0.0`. See [Releases](#releases). |
| `pnpm release key <file.pub>` | Sets the updater public key, once. |

### 3. Repository layout

| Path | Contents |
|---|---|
| `crates/htv-*` | Domain, application commands and Windows playback adapter. |
| `apps/desktop` | Desktop UI (React + Vite). `apps/desktop/src-tauri` is the Tauri shell. |
| `assets/logo.svg` | Source for the [desktop identity](docs/DESIGN.md). |
| `scripts/` | Developer and release scripts. |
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
   | `feature/` | New feature (include its ID) | `feature/src-01-m3u` |
   | `fix/` | Bug fix | `fix/player-crash-on-seek` |
   | `docs/` | Documentation only | `docs/epg-guide` |
   | `chore/` | Build, CI, dependencies, tooling | `chore/bump-tauri` |
   | `refactor/` | Code changes with no behaviour change | `refactor/catalog-index` |

2. Make focused commits following [Conventional Commits](https://www.conventionalcommits.org):

   ```
   feat(core): parse playlist URLs (SRC-01)
   fix(player): keep volume when switching channels
   docs: explain episode progress
   ```

   Types: `feat`, `fix`, `perf`, `refactor`, `test`, `docs`, `build`, `ci`, `chore`,
   `revert`. Scopes include `core`, `api`, `player`, `ui`, `app` and `deps`.
3. Run `pnpm check` before pushing. CI runs the same checks, plus cargo-deny, the spell
   check, a Linux build of the portable crates and the Windows installer build.
4. Open a pull request using the template. The **PR title** must also follow Conventional
   Commits: PRs are **squash-merged**, and the title becomes the commit on `main`.
5. The PR can be merged when:
   - the **CI success** check is green;
   - the branch is up to date with `main`;
   - every review conversation is resolved.

   The branch is deleted automatically after the merge.
6. Write the PR title for the people who use HerreraTV: merging the PR publishes a version, and
   its title is a line of the release notes. Mark a breaking change with `!` (`feat!: …`). PRs
   of type `docs`, `test`, `ci` or `chore` publish nothing. See [Releases](#releases).
7. Tick the feature in [FEATURES.md](docs/FEATURES.md) in the PR that completes it.

## Releases

[ADR-0009](docs/adr/0009-updates.md) explains the reasons. **Every pull request merged into
`main` that changes the app publishes a version.** It reaches every installed copy within hours
and cannot be withdrawn, only replaced by a higher one.

### Once: the signing key

Installed copies accept only installers signed with one private key. **If it is lost, they can
never update again. If it leaks, somebody else could sign an update.** Keep it out of the
repository, chats and logs.

1. Generate the pair outside the repository, with a long password from your password manager:

   ```powershell
   pnpm --filter @herreratv/desktop tauri signer generate -w "$HOME\.tauri\herreratv.key"
   ```

2. Back up `herreratv.key` **and** its password in two places, at least one off this computer.
3. In **Settings → Environments** on GitHub, create `release`. Under **Deployment branches and
   tags** allow only the branch `main`.
4. Store both secrets in that environment. The second command asks for the password:

   ```powershell
   Get-Content -Raw "$HOME\.tauri\herreratv.key" | gh secret set TAURI_SIGNING_PRIVATE_KEY --env release
   gh secret set TAURI_SIGNING_PRIVATE_KEY_PASSWORD --env release
   ```

5. Put the public key in `apps/desktop/src-tauri/tauri.conf.json` and merge it through a pull
   request. This one is public. The command checks that it is the `.pub` file and refuses to
   replace another key. Until it is merged, every release run stops at its first check:

   ```powershell
   pnpm release key "$HOME\.tauri\herreratv.key.pub"
   ```

Never change the public key after the first release. Copies with the old one would reject every
update.

### Every version

Merge the pull request. The **Release** workflow starts on every push to `main`:

1. It chooses the version from the PR titles merged since the highest `v*` tag:

   | Titles merged since the last version | Next version |
   |---|---|
   | Any type with `!`, such as `feat!:` | Major, or minor before 1.0.0 |
   | `feat:` | Minor |
   | `fix:`, `perf:`, `refactor:`, `build:`, `revert:` | Patch |
   | Only `docs:`, `test:`, `ci:` and `chore:` | None, and the run ends there |

   With no tag yet, it publishes the version in `Cargo.toml`.
2. It checks the public key and that both secrets exist, and stops within a minute when
   something is missing.
3. It builds the installer with that version, signs it, checks the signature and publishes
   `v<version>` on the merged commit, with the installer, its `.sig` and the `latest.json` that
   installed copies read. The run summary shows the notes.

The notes are the merged PR titles, grouped by type. For a version you announce, such as one
raised with `pnpm release`, write them yourself in a `## <version> · <date>` section of
[CHANGELOG.md](CHANGELOG.md) in the same PR.

- **A bigger jump**, such as `1.0.0`: run `pnpm release 1.0.0` on a branch and merge it. It
  changes `Cargo.toml`, the only place with the version, which counts only when it is higher than
  the last tag. The repository never stores the published version: tags do.
- **A rehearsal**: run **Release** by hand. It builds and signs the next version without
  publishing it, and the files stay attached to the run. Ticking **publish** on `main` also
  publishes a version when only documentation, tests, CI or chores changed.
- **A failed run**: fix the cause and merge the fix, or run the failed jobs again. The next run
  includes every change since the last tag.
- **A broken version**: merge a fix. The next version replaces it.

The build downloads the libmpv and FFmpeg archives named in `scripts/prepare-player.ps1` and
checks their SHA-256. The author of the libmpv builds keeps about two months of them, so renew
the address and the checksum when it disappears.

## Code guidelines

- **Rust:** `htv-core` stays free of UI, Tauri, libmpv and server dependencies.
  - Windows-only code lives only in `htv-player` and the Tauri app shell. The portable
    crates (`htv-core` and `htv-api`)
    must build on Linux.
  - Clients never call the core directly: every action goes through `htv-api`.
  - No `unwrap()`/`expect()` outside tests; use typed errors (`thiserror`).
  - Public items are documented.
- **TypeScript:** strict mode (with `noUncheckedIndexedAccess` and
  `exactOptionalPropertyTypes`), functional components, no `any`. Every user-facing string
  goes through i18n, with Spanish and English translations.
- **UI:** every screen must be usable with keyboard. Animate
  only `transform` and `opacity`, virtualize long lists, and stop timers and animations
  while the UI is hidden.
- **Resources:** report changes using the [validation plan](docs/SPECIFICATION.md#validation).
- **Tests:** new logic comes with tests; parser changes come with fixtures.
- **License headers:** new source files may start with
  `// SPDX-License-Identifier: GPL-3.0-or-later`.

## License of contributions

By contributing, you agree that your contributions are licensed under the project's
[GPL-3.0-or-later](LICENSE) license.
