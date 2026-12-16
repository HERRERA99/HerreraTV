# Contributing to HerreraTV

Thanks for your interest in HerreraTV! This guide explains how to propose changes.
Issues and discussions are welcome in **English or Spanish**; code, commits and docs are
written in English. The interface itself is in Spanish.

**Contents:** [Ways to contribute](#ways-to-contribute) · [Ground rules](#ground-rules) ·
[Before you start](#before-you-start) · [Development setup](#development-setup) ·
[Workflow](#workflow) · [Releases](#releases) · [Code guidelines](#code-guidelines) ·
[Documentation](#documentation) · [License](#license-of-contributions)

## Ways to contribute

You do not need to write code to help:

- **Report bugs** with the [bug report form](https://github.com/HERRERA99/HerreraTV/issues/new?template=bug_report.yml).
  Clear steps and the stream panel (press **I** in the player) make a fix much faster.
- **Answer questions** in [Discussions](https://github.com/HERRERA99/HerreraTV/discussions).
- **Test on real hardware.** Some checks are still pending in the [feature tracker](docs/FEATURES.md):
  the phone remote on a physical phone, sending the screen to real TVs, playback on different
  GPUs. Tell us what works in a discussion or an issue.
- **Improve the documentation.** The [user guide](docs/guide/README.md) and the
  [architecture](docs/ARCHITECTURE.md) are Markdown files: fix them straight in a pull request.
- **Write code.** Look for issues labelled
  [`good first issue`](https://github.com/HERRERA99/HerreraTV/labels/good%20first%20issue) or
  [`help wanted`](https://github.com/HERRERA99/HerreraTV/labels/help%20wanted), or pick an
  unchecked item of the [feature tracker](docs/FEATURES.md) after agreeing on it in an issue.

### Your first pull request

1. Comment on the issue you want to work on, so nobody else starts the same thing.
2. Fork the repository and follow the [development setup](#development-setup).
3. Read [the architecture](docs/ARCHITECTURE.md): it explains where each kind of change goes.
4. Keep the pull request small and focused. A reviewer reads a 100-line change today and a
   1,000-line one next month.
5. Open it as a draft early if you want feedback on the direction.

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
You need **Node.js 24** or later (`.node-version`) and the Rust toolchain pinned in
`rust-toolchain.toml`.

On Linux or macOS you can still work on the portable crates (`cargo test -p htv-core -p htv-api`)
and on the interface: `pnpm --filter @herreratv/desktop dev` serves the page, and
`http://localhost:1420/demo/` runs it with the [invented demo catalog](apps/desktop/demo)
instead of the Windows shell.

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
| `node scripts/live-player.mjs` | Synthetic Xtream provider at `http://127.0.0.1:18421` (user and password `demo`). |
| `node scripts/record-demo.mjs` | Records the README animations from the [demo catalog](apps/desktop/demo). |

### 3. Repository layout

| Path | Contents |
|---|---|
| `crates/htv-*` | Domain, application commands and Windows playback adapter. |
| `apps/desktop` | Desktop UI (React + Vite). `apps/desktop/src-tauri` is the Tauri shell. |
| `apps/desktop/demo` | Invented catalog to run the UI in a browser, for screenshots and the README animation. |
| `assets/` | Logo (source of the [desktop identity](docs/DESIGN.md)), screenshots, animations and the social preview. |
| `scripts/` | Developer, release and demo scripts. |
| `docs/` | [Documentation index](docs/README.md): user guide, architecture, specification, feature cards and ADRs. |

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains how these parts talk to each other.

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

## Documentation

Update the documentation in the same pull request as the change it describes:

| Change | Update |
|---|---|
| Something a viewer can see or do | The page of the [user guide](docs/guide/README.md) and, for big changes, both READMEs |
| A new screen or a visible redesign | The screenshots in `assets/` and, if it appears there, the [demo](apps/desktop/demo) and its animation |
| A new command, table or module | [ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| A new error code | `api.ts` and [troubleshooting](docs/guide/troubleshooting.md) |
| A significant technical decision | A new [ADR](docs/adr/README.md) |
| A finished feature | [FEATURES.md](docs/FEATURES.md) |

Screenshots and recordings must use the synthetic provider or the demo catalog, never a real
provider. Write for people who use the app: short sentences, the Spanish labels of the
interface in bold, and keys as they appear on the keyboard.

## License of contributions

By contributing, you agree that your contributions are licensed under the project's
[GPL-3.0-or-later](LICENSE) license.
