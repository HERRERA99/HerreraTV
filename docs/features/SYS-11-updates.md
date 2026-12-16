# SYS-11 · Releases and automatic updates

| | |
|---|---|
| **Status** | In progress |
| **Crates / areas** | Desktop shell, UI, `scripts/release.mjs`, `release.yml` |
| **Depends on** | Windows installer |
| **Related ADRs** | [Updates](../adr/0009-updates.md), [Storage](../adr/0003-sqlite-storage.md) |

## 1. Goal

Publish versions on GitHub and keep installed copies up to date without asking people to look
for installers, and without ever getting in the way of what they are watching.

## 2. Behaviour

At start, and every six hours while open, the app looks for a newer version and downloads it in
the background. When it is ready, a notice offers **Reiniciar y actualizar** or **Más tarde**.
Without an answer, the update is installed when the app closes, and the next start uses it.

| Situation | Result |
|---|---|
| Something is playing | No notice. A download stops and starts again after playback |
| Another copy of the app is open | Nothing is installed, because the installer would close it |
| The check fails | The app works as usual. The reason is only shown in Settings |

**Ajustes → Actualizaciones** shows the current version, the state with the download progress,
**Buscar actualizaciones** and the release notes on GitHub. **Actualizar automáticamente** is on
by default. Turned off, nothing is checked, downloaded or installed until asked for.

Installing shows a progress bar, needs no administrator and keeps the library and the settings.
The choice is stored with the other preferences of the device.

Copies that do not come from the published installer (`pnpm dev`, a plain executable or a build
without a public key) never check.

### Publishing a version

Every pull request merged into `main` that changes the app builds, signs and publishes the next
version, chosen from the titles merged since the last one. Merges of documentation, tests, CI or
chores publish nothing. [CONTRIBUTING.md](../../CONTRIBUTING.md#releases) has the details.

## 3. API surface

Desktop IPC.

| Kind | Name | Input | Output |
|---|---|---|---|
| query | `update_status` | | Update state |
| command | `check_update` | | Checks and downloads. The result arrives as events |
| command | `automatic_updates` | `enabled` | Stores the choice for this session and checks if enabled |
| command | `install_update` | | Closes the app, installs and opens it again |
| command | `open_releases` | | Opens the releases page in the browser |
| event | `update` | | Update state after every change |

States: `idle`, `unsupported`, `checking`, `current`, `waiting`, `downloading`, `ready`, `failed`.

## 4. Error states

| Situation | What the user sees | What the system does |
|---|---|---|
| Offline or GitHub unreachable | Settings ask to check the connection | Tries again in six hours or at the next start |
| No release, or an unreadable manifest | Settings say the versions could not be read | Same |
| Wrong signature, or signed for another version | Settings say the download was rejected | Discards it |
| Playback starts during the download | Nothing | Cancels it and starts again afterwards |
| Another copy is open | Settings or the notice ask to close it | Keeps the download |
| Windows blocks the installer | Settings or the notice explain it | Shows the window again and keeps working |

## 5. Acceptance criteria

- [x] AC-1: An installed build finds, downloads and installs a newer one, and opens it (app).
- [x] AC-2: Library, encrypted accounts and settings survive the update (app).
- [x] AC-3: A wrong signature, or one for another version, is never installed (Rust test and app).
- [x] AC-4: Up to date, offline and failed checks leave the app working (Rust and UI tests).
- [x] AC-5: Playback delays the download and the notice, and blocks the installation (Rust and UI
  tests).
- [x] AC-6: Closing the app installs a downloaded update, only with automatic updates on (app).
- [x] AC-7: An older version is never installed over a newer one (Rust test and app).
- [x] AC-8: The release script refuses a wrong version and a signature that the app would reject
  (script tests).
- [x] AC-10: Each merge publishes the next version from its title, and merges that do not change
  the app publish nothing (script tests).
- [ ] AC-9: The release workflow builds, signs and publishes a version, and an installed copy
  finds it on GitHub.

## 6. Resource impact

- One request of about 1 KB at start and every six hours.
- The installer takes about 40 MB of memory from the download until the restart.
- The updater leaves the installer it ran in the Windows temporary folder.

## 7. Out of scope

- Windows code signing, differential updates and beta channels.
- Release notes inside the app. They are in English and the interface is in Spanish.
- Going back to an earlier version.

## 8. Open questions

- The updater public key is set. Builds made before it report `unsupported` and need one manual
  install.
- The steps of `release.yml` were rehearsed locally with a throwaway key. It has not run on
  GitHub yet.

To repeat the app checks, build two versions with another `productName`, `mainBinaryName` and
`identifier`, a throwaway key and a local endpoint with `dangerousInsecureTransportProtocol`, all
through `--config`. The three names matter: the installer closes programs and replaces folders by
name, so a test build that shares them would touch the real installation.
