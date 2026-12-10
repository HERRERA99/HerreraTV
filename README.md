<p align="center">
  <img src="assets/banner.svg" alt="HerreraTV" width="720">
</p>

<p align="center">
  <strong>Your lists, your TV, the best picture.</strong><br>
  An open-source, Netflix-style IPTV player for Windows that gives the best picture with the
  lowest resource use, and can send any stream to your Smart TV over DLNA.
</p>

<p align="center">
  <a href="LICENSE"><img alt="License: GPL-3.0-or-later" src="https://img.shields.io/badge/license-GPL--3.0--or--later-blue"></a>
  <a href="https://github.com/HERRERA99/HerreraTV/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/HERRERA99/HerreraTV/actions/workflows/ci.yml/badge.svg"></a>
  <img alt="Status: pre-alpha" src="https://img.shields.io/badge/status-pre--alpha-orange">
  <img alt="Platform: Windows" src="https://img.shields.io/badge/platform-Windows-lightgrey">
</p>

<p align="center">
  <b>English</b> · <a href="README.es.md">Español</a>
</p>

---

> [!WARNING]
> HerreraTV is in **early development** (Phase 0). There is no release yet. Follow the
> [feature tracker](docs/FEATURES.md) to see progress.

## ✨ Highlights

- 📺 **Netflix-style interface**: hero banner, horizontal rows, live previews.
- 🎞️ **Best possible picture**: playback powered by [libmpv](https://mpv.io) with hardware
  decoding, HDR and high-quality scaling. Virtually every format plays: HLS, MPEG-TS, DASH,
  RTMP, RTSP and more.
- 🪶 **Light by default**: playback profiles (Efficiency, Balanced, Max quality), an idle UI
  while you watch, and a tray mode with no UI running at all.
- 📡 **Send to your TV over DLNA**, with no app needed on the TV. Works with closed platforms
  such as VIDAA, Tizen or webOS. A stream hub keeps TV playback running when the provider
  drops, and your TV can also browse HerreraTV as a media server.
- 🗂️ **Your sources, your rules**: M3U/M3U8 by URL, file or hand-made entries, plus optional
  Xtream Codes. A local copy is always kept, so nothing breaks if a list disappears.
- 🗓️ **EPG guide**, reminders, recording and timeshift.
- 🎬 **Movies & series** with optional TMDB artwork.
- 📱 **Phone as a remote**, or watch on your phone at home. Later: a home server and a
  Telegram bot to watch away from home over a VPN.
- ⌨️🎮 Fully usable with **keyboard or gamepad**.
- 🔒 **Private by design**: no accounts, no telemetry, everything stays on your machine.

See the full scope in the [specification](docs/SPECIFICATION.md).

## 🗺️ Roadmap

| Version | Milestone |
|---|---|
| v0.1 | **Usable base on PC**: sources, library, search, favorites, libmpv player, playback profiles |
| v0.2 | Stable TV: stream hub, send to TV, DLNA media server, tray mode |
| v0.3 | Phone remote (local API, pairing, web remote, watch on phone at home) |
| v0.4 | EPG guide & reminders |
| v0.5 | Recording & timeshift |
| v0.6 | Player+: PiP, multiview, failover, HDR, refresh-rate switching |
| v0.7 | Movies & series, Xtream Codes, TMDB |
| v0.8 | Smart rows, health checks, polish |
| v1.0 | Complete & stable PC app |
| v1.1 | Home server, remote access over VPN, Telegram bot |

Detailed status: [docs/FEATURES.md](docs/FEATURES.md).

## 🧱 Tech stack

Rust · Tauri 2 · React + TypeScript · libmpv · ffmpeg · SQLite · axum · DLNA/UPnP

Architecture and decisions: [specification §4](docs/SPECIFICATION.md#4-architecture) and
[ADRs](docs/adr/).

## 🛠️ Building from source

On Windows 11 (Windows 10 22H2 best effort), from the repository root:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1   # installs or checks every prerequisite
pnpm dev                                                      # runs the app with hot reload
pnpm build                                                    # builds the Windows installer
```

The setup script handles Rust, Node.js, pnpm, the Visual Studio C++ build tools check and
WebView2. Full details, every command and the branch workflow are in the
[contributing guide](CONTRIBUTING.md#development-setup).

## 🤝 Contributing

Contributions are welcome! Read the [contributing guide](CONTRIBUTING.md) and the
[code of conduct](CODE_OF_CONDUCT.md) first. Good starting points are issues labelled
`good first issue`.

## ⚖️ Legal notice

HerreraTV is **only a player**. It does not provide, host or index any channels, streams or
other content, and it ships no playlists of paid services. You are solely responsible for
the sources you add and for having the right to watch them in your country. Suggested
presets only point to publicly available, free-to-air sources.

## 📄 License

HerreraTV is free software licensed under the
[GNU General Public License v3.0 or later](LICENSE).

© 2026 Aitor Angulo ([@HERRERA99](https://github.com/HERRERA99)) and contributors.
