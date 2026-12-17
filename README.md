<div align="center">

<img src="assets/logo.svg" width="112" alt="HerreraTV logo">

# HerreraTV

**An open-source Windows player for live TV, movies and series from your own sources.**

No HerreraTV account. No ads. No telemetry.

[![Latest release](https://img.shields.io/github/v/release/HERRERA99/HerreraTV?label=release&color=c8102e)](https://github.com/HERRERA99/HerreraTV/releases/latest)
[![CI](https://github.com/HERRERA99/HerreraTV/actions/workflows/ci.yml/badge.svg)](https://github.com/HERRERA99/HerreraTV/actions/workflows/ci.yml)
[![Platform: Windows 11](https://img.shields.io/badge/platform-Windows%2011%20x64-0078d4)](docs/adr/0006-platforms.md)
[![License: GPL-3.0-or-later](https://img.shields.io/badge/license-GPL--3.0--or--later-blue)](LICENSE)

**English** · [Español](README.es.md)

[**⬇ Download for Windows**](https://github.com/HERRERA99/HerreraTV/releases/latest) ·
[Features](#features) ·
[Getting started](#getting-started) ·
[Roadmap](docs/ROADMAP.md) ·
[Contributing](CONTRIBUTING.md)

<img src="assets/desktop.jpg" alt="HerreraTV home screen on Windows" width="900">

</div>

## About

HerreraTV connects to an **Xtream Codes** account, an **M3U playlist** (URL or file) or
**Stremio add-ons**, and turns them into one library of channels, movies and series played
with [libmpv](https://mpv.io/). Favorites, history, progress and recommendations are
computed and stored on your PC. Nothing is sent to a HerreraTV server, because there isn't one.

> [!IMPORTANT]
> HerreraTV includes **no playlists, channels or content**. Bring your own authorized sources.

> [!NOTE]
> The interface is in Spanish. Docs, issues and discussions are welcome in English or Spanish.

## Features

|  |  |
|---|---|
| [<img src="assets/channels.jpg" alt="Live TV">](assets/channels.jpg) **Live TV** with virtualized groups, country flags and what is on now. | [<img src="assets/guide.jpg" alt="Programme guide">](assets/guide.jpg) **Programme guide** from three hours ago to 36 hours ahead, with manual channel fixes. |
| [<img src="assets/movie.jpg" alt="Movie page">](assets/movie.jpg) **Movie pages** with ratings, people, languages, technical data and other versions. | [<img src="assets/series.jpg" alt="Series page">](assets/series.jpg) **Series pages** with seasons, episodes, resume and next episode. |

**Sources**

- 📡 **Xtream Codes, M3U and M3U8**, refreshed automatically every 24 hours.
- 🧩 **Stremio add-ons** for catalogs, metadata, direct links (Debrid included), torrents and subtitles.
- 🔀 **Combined library**: the same channel, movie or episode from several sources appears once and shares favorites and progress.
- 🧹 **Clean names**: provider tags such as `VOD:` or `[1080p HEVC]` are hidden but stay searchable.

**Playback**

- ▶️ **libmpv** with audio tracks, subtitles, seeking and hardware decoding.
- 🛟 **Automatic failover** to another source when a live stream stops or is about to.
- 🔎 **Source picker** that checks each link before you play it.
- 📊 **Stream panel** with speed, buffer, bitrate, frame rate, dropped frames and interruptions.
- 📺 **Send to a TV** on your network as a DLNA media server.

**Library and discovery**

- ⭐ Favorites, personal lists, history with partial erase, watched marks and continue watching.
- 🧭 Filters by genre, language, year, rating, quality and watched state, with six sort orders.
- 💡 Local recommendations, worked out from what you watch and save.
- ⚽ Live and upcoming sports found in your programme guides.
- 👥 Local profiles, guest sessions and hidden spoilers for unwatched episodes.
- 🎬 Trailers inside the title page, kept out of the history.

**Control**

- 📱 **Phone remote** in the browser of a phone on the same network, paired with a QR code. Off by default.
- ⌨️ Full keyboard, media keys and **game controller** navigation.

See the [feature tracker](docs/FEATURES.md) for the state of each feature.

## Getting started

### Install

1. Download `HerreraTV_<version>_x64-setup.exe` from the [latest release](https://github.com/HERRERA99/HerreraTV/releases/latest).
2. Open it. It installs for your user, without administrator rights.

> [!WARNING]
> The installer has no Windows code-signing certificate, so SmartScreen may warn the first
> time. Check that the file comes from this repository before choosing
> **More info → Run anyway**.

### Updates

The app updates itself. Every change to the project is published as a new signed version.
HerreraTV checks GitHub at start and every six hours, downloads an update when nothing is
playing and installs it when you restart or close the app. Your library and settings are kept.
**Ajustes → Actualizaciones** shows the state and can turn it off.
[How updates are verified](docs/adr/0009-updates.md).

### First use

1. In **Xtream Codes**, choose a local name and enter your provider's server (with protocol and
   port), username and password. With a full playlist link, choose **URL M3U**. You can also
   open an M3U or M3U8 file.
2. Press **Conectar y guardar**. In **En directo**, pick a group, search for a channel and press
   Enter. Enable several accounts and playlists in **Ajustes → Mis fuentes**.
3. In **Películas** and **Series**, filter and sort the catalog, then open a title.

### Stremio add-ons

Open **Ajustes → Añadir fuente → Addon de Stremio**, paste a `manifest.json` URL and review the
add-on's capabilities before installing it. HerreraTV imports the first page of up to 24
compatible catalogs per add-on. When you play a movie or episode, its add-on links appear next to
the versions from your accounts and playlists.

If a title has no IMDb ID, search for it in Cinemeta and confirm the match, or type the ID. The
search sends the query to Cinemeta and the choice is remembered on your PC.

> [!CAUTION]
> Torrent playback uses temporary disk space and **exposes your IP address to peers**. Use
> trusted add-ons and content you are allowed to play.

### Choosing a source

When a title can be played in several ways, **Reproducir** lists all of them with their state.
HerreraTV requests the start of each file and closes the connection, one link at a time per
account, to respect its connection limit. An answer does not guarantee the right content.

- Torrents show the seeds reported by the add-on, unchecked.
- Links prepared by the add-on itself, such as Debrid ones, are checked only with
  **Comprobar enlaces**, because opening them may add them to your account.
- If a link fails to play, **Elegir otra fuente** returns to the list with that link marked.

## Keyboard shortcuts

<details>
<summary><b>Player</b></summary>

| Key | Action |
|---|---|
| <kbd>Space</kbd> or <kbd>K</kbd> | Pause or continue |
| <kbd>←</kbd> / <kbd>→</kbd> | Change channel, or jump ten seconds |
| <kbd>↑</kbd> / <kbd>↓</kbd> or mouse wheel | Volume |
| <kbd>M</kbd> | Mute |
| <kbd>F</kbd> or double click | Fullscreen |
| <kbd>C</kbd> | Audio and subtitles |
| <kbd>I</kbd> | Stream panel |
| <kbd>S</kbd> | Sources of the channel |
| <kbd>G</kbd> | Schedule of the channel |
| <kbd>N</kbd> | Next episode or channel |
| <kbd>Backspace</kbd> | Previous channel |
| <kbd>Esc</kbd> | Close the panel, leave fullscreen or go back |

Keyboard media keys work too.

</details>

<details>
<summary><b>Guide</b></summary>

| Key | Action |
|---|---|
| <kbd>←</kbd> / <kbd>→</kbd> | Previous or next programme |
| <kbd>↑</kbd> / <kbd>↓</kbd> | Previous or next channel |
| <kbd>Page Up</kbd> / <kbd>Page Down</kbd> | Move faster |
| <kbd>Home</kbd> | Back to now |
| <kbd>Enter</kbd> | Watch the channel |
| <kbd>C</kbd> | Correct the guide of the channel |

</details>

<details>
<summary><b>Everywhere else</b></summary>

- Lists use <kbd>Tab</kbd>, the arrow keys, <kbd>Home</kbd>, <kbd>End</kbd> and <kbd>Enter</kbd>.
- Elsewhere the arrow keys move to the nearest control.
- A game controller does the same with its cross or left stick, **A** to accept and **B** to go back.
- <kbd>Esc</kbd> or <kbd>Alt</kbd> + <kbd>←</kbd> returns from a title to the filtered catalog.

</details>

## Privacy and data

- **No account, ads or telemetry.** HerreraTV talks only to your sources, the add-ons you
  install, Cinemeta when you search it, YouTube when you play a trailer and GitHub to check
  for updates.
- **Your library stays on your PC**, in
  `%LOCALAPPDATA%\io.github.herrera99.herreratv\library.sqlite3`.
- **Credentials and playback URLs** are protected by Windows. Titles, favorites and history are
  stored in plain text, so avoid sharing the database.
- **Upgrades are one-way**: a new version may convert the database to a format older versions
  cannot open.
- **The phone remote is not encrypted.** Use it only on a trusted network.

<div align="center">

<img src="assets/player.jpg" alt="Playback with the stream panel and the sources of a channel" width="900">

<sub>Screenshots use the synthetic test provider.</sub>

</div>

## Roadmap

Windows 11 comes first. Once the desktop app is stable, **Google TV** follows, then **Android
phones**. The TV will be set up from a phone or PC with a temporary QR code or URL, subject to
secure pairing on the target hardware, and playback will work with the PC switched off.

Follow the [roadmap](docs/ROADMAP.md), the [feature tracker](docs/FEATURES.md) and the
[planned features](docs/PLANNED-FEATURES.md).

## Development

### Built with

[Tauri 2](https://tauri.app/) · [React 19](https://react.dev/) · [Rust](https://www.rust-lang.org/) ·
[libmpv](https://mpv.io/) · [SQLite](https://sqlite.org/) · [FFmpeg](https://ffmpeg.org/)

The [architecture decision records](docs/adr/README.md) explain why.

### Repository layout

```text
apps/desktop/          Tauri app: React UI (src/) and Rust shell (src-tauri/)
crates/htv-core/       Domain model and storage: sources, parsers, library, guide, search
crates/htv-player/     libmpv playback, probing and failover
crates/htv-api/        Portable application commands and queries (local API)
scripts/               Setup, player bundle, test provider and release tooling
docs/                  Specification, design, roadmap, feature cards and ADRs
```

### Build from source

Requirements: Windows 11 x64, Git, Rust, Node.js 24+, pnpm, the Visual Studio C++ build tools
and WebView2. Review the [setup script](scripts/setup.ps1) first: it checks these and installs
what is missing.

```powershell
git clone https://github.com/HERRERA99/HerreraTV.git
cd HerreraTV
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
./scripts/prepare-player.ps1
pnpm dev
```

`prepare-player.ps1` fetches libmpv and FFmpeg. Without them HerreraTV looks for FFmpeg in
`PATH`. With the toolchain already installed, use `pnpm install --frozen-lockfile`.

| Command | What it does |
|---|---|
| `pnpm dev` | Run the app with hot reload |
| `pnpm check` | Format, lint, type-check and test TypeScript and Rust |
| `pnpm build:web` | Build the UI |
| `pnpm build` | Build the Windows installer with libmpv and FFmpeg |

### Test without a real account

```powershell
./scripts/prepare-player.ps1 -WithFixture   # requires FFmpeg
node scripts/live-player.mjs
```

Then connect through Xtream Codes to `http://127.0.0.1:18421` with `demo` as username and
password.

## Contributing

Contributions are welcome. Read the [contributing guide](CONTRIBUTING.md) before opening a pull
request: features start from a [feature card](docs/features/_TEMPLATE.md), commits follow
[Conventional Commits](https://www.conventionalcommits.org/) and this project follows a
[Code of Conduct](CODE_OF_CONDUCT.md).

- 🐛 [Report a bug](https://github.com/HERRERA99/HerreraTV/issues/new?template=bug_report.yml)
- 💡 [Request a feature](https://github.com/HERRERA99/HerreraTV/issues/new?template=feature_request.yml)
- 🔒 Report vulnerabilities privately, as described in the [security policy](SECURITY.md)

Please never share paid or pirated playlists, URLs or credentials in issues, pull requests or
fixtures.

## Acknowledgements

- [mpv](https://mpv.io/) for playback and [FFmpeg](https://ffmpeg.org/) for sending video to TVs.
- [Tauri](https://tauri.app/) for the desktop shell.
- Flags from [country-flag-icons](https://gitlab.com/catamphetamine/country-flag-icons) (MIT).

## License

HerreraTV is free software, released under the [GNU General Public License v3.0 or later](LICENSE).
See [why this license](docs/adr/0004-license-gpl3.md).
