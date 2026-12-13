<p align="center"><img src="assets/logo.svg" width="104" alt="HerreraTV"></p>

# HerreraTV Desktop

**English** · [Español](README.es.md) · [Roadmap](docs/ROADMAP.md) · [Feature status](docs/FEATURES.md)

An open-source Windows 11 player for **live TV, movies and series**. Each device will
connect directly to your provider. No HerreraTV account, ads or telemetry. Bring your own
authorized sources. HerreraTV includes no playlists or content.

**Current state · 0.0.0**. Connect an Xtream Codes account or an M3U playlist (URL or file), browse channels, movies and series, and play them with libmpv. Favorites, history and progress stay on the device. The TV guide is pending and there is no published release yet. The interface is in Spanish.

![HerreraTV on Windows](assets/desktop.jpg)

Before the first run, fetch the player with `./scripts/prepare-player.ps1`. To test without a real account, add `-WithFixture` (requires FFmpeg), start `node scripts/live-player.mjs` and connect through Xtream Codes to `http://127.0.0.1:18421` with `demo` as username and password.

## Planned experience

- **Live TV** from Xtream Codes, M3U URLs and local files with groups, quick switching and a guide.
- **Movies and series** with details, seasons, episodes, audio tracks and subtitles.
- **Local library** with favorites, search, history and playback progress.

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

[Specification](docs/SPECIFICATION.md) · [Design](docs/DESIGN.md) · [Architecture](docs/adr/README.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [GPL-3.0-or-later](LICENSE)
