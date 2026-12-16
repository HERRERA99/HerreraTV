<p align="center"><img src="assets/logo.svg" width="104" alt="HerreraTV"></p>

<h1 align="center">HerreraTV Desktop</h1>

<p align="center"><strong>An open-source Windows 11 player for live TV, movies and series from your own Xtream Codes, M3U and Stremio sources. No account, ads or telemetry.</strong></p>

<p align="center">
  <a href="https://github.com/HERRERA99/HerreraTV/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/HERRERA99/HerreraTV?sort=semver&color=e50914"></a>
  <a href="https://github.com/HERRERA99/HerreraTV/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/HERRERA99/HerreraTV/ci.yml?branch=main&label=CI"></a>
  <a href="LICENSE"><img alt="License: GPL-3.0-or-later" src="https://img.shields.io/github/license/HERRERA99/HerreraTV?color=blue"></a>
  <img alt="Platform: Windows 11 x64" src="https://img.shields.io/badge/platform-Windows%2011%20x64-0078d4">
  <a href="https://github.com/HERRERA99/HerreraTV/discussions"><img alt="Discussions" src="https://img.shields.io/github/discussions/HERRERA99/HerreraTV?color=8a2be2"></a>
</p>

<p align="center">
  <b>English</b> · <a href="README.es.md">Español</a> ·
  <a href="https://github.com/HERRERA99/HerreraTV/releases/latest">Download</a> ·
  <a href="docs/guide/README.md">User guide</a> ·
  <a href="docs/FEATURES.md">Feature status</a> ·
  <a href="docs/ROADMAP.md">Roadmap</a> ·
  <a href="CONTRIBUTING.md">Contributing</a>
</p>

<p align="center"><img src="assets/demo.en.gif" width="880" alt="HerreraTV in action: home, live channels, the player with its stream panel and sources, the programme guide, a movie page, search and the phone remote"></p>

Each device connects directly to your provider. Bring your own authorized sources: HerreraTV
includes no playlists or content.

Connect an Xtream Codes account or an M3U playlist (URL or file), browse channels, movies and series, and play them with libmpv. Favorites, history, progress and recommendations stay on the device. The interface is in Spanish.

The animation runs the real interface with an [invented catalog](apps/desktop/demo). Regenerate it with `node scripts/record-demo.mjs`.

## Highlights

- **Every source in one library.** Xtream Codes, M3U/M3U8 URLs and files, and Stremio add-ons, combined so each title appears once.
- **Live TV that keeps playing.** Channels grouped by country with what is on now, and an automatic change of source when one fails.
- **A real programme guide.** 36 hours ahead for every channel, with manual corrections that survive updates.
- **Movie and series pages.** Ratings, cast, languages with flags, trailers, similar titles and spoiler-free episodes.
- **Made for the sofa.** Keyboard, game controller and your phone as a remote. Send the screen to a DLNA TV.
- **Private by design.** Recommendations are computed locally, credentials are encrypted with Windows DPAPI and nothing is sent to us.

![HerreraTV on Windows](assets/desktop.jpg)

## Install and update

Download `HerreraTV_<version>_x64-setup.exe` from the latest release and open it. It installs
for your user, without administrator rights. The installer has no Windows certificate, so
SmartScreen may warn the first time. Check that the file comes from this repository before
choosing **More info → Run anyway**.

After that the app updates itself: every change to the project is published as a new version. It
looks for one on GitHub at start and every six hours, downloads it when nothing is playing and
installs it when you restart or close the app. Your library and settings are kept. **Ajustes →
Actualizaciones** shows the state and can turn it off. Versions built before the first published
release need one manual install. [How updates are verified](docs/adr/0009-updates.md).

The installer made by `pnpm build` also includes libmpv and FFmpeg (to send the screen to a TV). For development, fetch both with `./scripts/prepare-player.ps1`; without it HerreraTV looks for FFmpeg in `PATH`. To test without a real account, add `-WithFixture` (requires FFmpeg), start `node scripts/live-player.mjs` and connect through Xtream Codes to `http://127.0.0.1:18421` with `demo` as username and password.

## Stremio add-ons

Open **Ajustes → Añadir fuente → Addon de Stremio**, enter a manifest URL and review
the advertised capabilities before installation. The initial import reads the default
page of up to 24 compatible movie and series catalogs per add-on. Active metadata,
stream and subtitle add-ons can receive Stremio title or episode IDs. Press play on a movie or episode,
including IPTV entries, to see their links next to the versions of your accounts and playlists. Confirm a Cinemeta search result or enter the IMDb ID when
missing. Searches send the query to Cinemeta and the selection is remembered locally.
Select a direct HTTP(S) link (including add-on-resolved Debrid links) or a torrent.
Progress stays with the library entry. Torrent playback uses temporary disk space
and exposes your IP to peers. Use trusted providers and authorized content.

## Choosing a source

When a title can be played in several ways, play lists all of them with their state. The
app requests the start of each file and closes the connection, one at a time per account.
An answer does not guarantee the right content. Torrents show the seeds reported by the
add-on. Links prepared by the add-on itself, such as Debrid ones, are only checked with
**Comprobar enlaces**, because opening them may add them to your account. If a link fails
to play, **Elegir otra fuente** returns to the list with that link marked.

## Library and playback

- **Display names.** Provider tags such as `VOD:` and `[1080p HEVC]` are cleaned up. Original names remain searchable and appear in the variant picker.
- **Combined library.** Enable several accounts or playlists in **Ajustes → Mis fuentes**. Matching channels, movies, series and episodes share favorites and progress. Use **S** to change the source of a live stream. Movies and episodes ask for it on play. Upgrades keep the previously selected account active.

- **[Live TV](assets/channels.jpg)** with virtualized groups, country flags and what is on now. Sources of the same channel are grouped, and playback moves to another one when the current source stops or is about to.
- **[Guide](assets/guide.jpg)** with every channel by time, from three hours ago to 36 hours ahead in your time zone. Press Enter to watch. When a channel shows the listings of another one, **Corregir guía** links the right ones. The correction survives updates and can be undone.
- **[Movie](assets/movie.jpg) and [series](assets/series.jpg) pages** with ratings, people, images, languages, technical data, other versions and similar titles. Xtream details are fetched on demand and cached.
- **Discovery** with local recommendations, filters by genre, language, year, rating, quality and watched state, and six sort orders.
- **Local library** with favorites, search, playback progress, watched marks and a history you can erase in whole or in part.
- **Phone remote** in the browser of a phone on the same network, paired with a QR code and off by default.
- **Trailers** inside the title page, kept out of the history.
- **Stream panel** with speed, buffer, bitrate, frame rate, dropped frames and interruptions.

Screenshots use the test provider.

![Playback with the stream panel and the sources of a channel](assets/player.jpg)

| Key | Action |
|---|---|
| Space or K | Pause or continue |
| ← / → | Change channel, or jump ten seconds |
| ↑ / ↓ or mouse wheel | Volume |
| M | Mute |
| F or double click | Fullscreen |
| C | Audio and subtitles |
| I | Stream panel |
| S | Sources of the channel |
| G | Schedule of the channel |
| N | Next episode or channel |
| Backspace | Previous channel |
| Esc | Close the panel, leave fullscreen or go back |

In **Guía**, use ← / → for programmes, ↑ / ↓ for channels, Page Up and Page Down to move faster, Home for now, Enter to watch and C to correct the guide of the channel.

Keyboard media keys work too. Lists use Tab, the arrow keys, Home, End and Enter. Elsewhere the arrow keys move to the nearest control, and a game controller does the same with its cross or left stick, A to accept and B to go back. Escape or Alt + Left returns from a title to the filtered catalog.

After desktop stabilizes, Google TV comes first, then Android phones. The proposed TV
setup uses a temporary QR code or URL from a phone or PC, subject to secure pairing on
the target hardware. Playback will work with the PC switched off.

## Develop on Windows 11 x64

Review the [setup script](scripts/setup.ps1) before running it from the repository root.
It may install missing tools. Check Visual Studio C++ build tools and WebView2 as well.

```powershell
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
./scripts/prepare-player.ps1
pnpm dev
```

With the toolchain already installed, use `pnpm install --frozen-lockfile`.
Run `pnpm check` for local checks, `pnpm build:web` for the UI and `pnpm build` for the
Windows installer.

Flags come from [country-flag-icons](https://gitlab.com/catamphetamine/country-flag-icons) (MIT).

## Documentation and community

- [User guide](docs/guide/README.md): every feature, step by step, plus troubleshooting.
- [Architecture](docs/ARCHITECTURE.md), [specification](docs/SPECIFICATION.md), [design](docs/DESIGN.md) and [decisions](docs/adr/README.md).
- Questions and ideas go to [Discussions](https://github.com/HERRERA99/HerreraTV/discussions). Bugs go to [Issues](https://github.com/HERRERA99/HerreraTV/issues/new/choose). See [Support](SUPPORT.md).
- Want to help? Read [Contributing](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md). Report vulnerabilities privately as described in [Security](SECURITY.md).

Licensed under [GPL-3.0-or-later](LICENSE).
