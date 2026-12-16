# Getting started

[User guide](README.md) · Next: [Sources](sources.md)

## Install

1. Download `HerreraTV_<version>_x64-setup.exe` from the
   [latest release](https://github.com/HERRERA99/HerreraTV/releases/latest).
2. Open it. HerreraTV installs for your Windows user only and does not need administrator
   rights. The installer already includes the video engine (libmpv) and FFmpeg.
3. The installer has no Windows certificate, so SmartScreen may warn the first time. Check that
   the file comes from this repository, then choose **More info → Run anyway**.

Requirements: Windows 11 x64 with the WebView2 runtime, which Windows 11 includes.

### Updates

HerreraTV updates itself. It looks for a new version on GitHub when it starts and every six
hours, downloads it while nothing is playing and installs it when you restart or close the
app. Your library and settings are kept. See [Settings → Updates](settings.md#updates).

Every installer is signed: a copy only accepts a version signed with the project's key, so
nobody else can push an update to you.

## Add your first source

The first time, HerreraTV asks for a source:

| Option | Use it when you have |
|---|---|
| **Xtream Codes** | A server address with port, a username and a password from your provider |
| **URL M3U** | A full link to a playlist (`.m3u` or `.m3u8`) |
| **Archivo M3U** | A playlist file on this computer with HTTP or HTTPS channels |
| **Addon de Stremio** | The link to the `manifest.json` of a Stremio add-on |

1. Choose a local name, such as *Salón*. It is only shown to you.
2. Fill in the fields and press **Conectar y guardar**.
3. HerreraTV checks the source before saving it and tells you what went wrong if it cannot:
   wrong credentials, no network, an unsupported format or an empty catalog. Your entries stay
   in the form so you can correct them.

Details for each kind are in [Sources](sources.md).

## The screens

The side menu holds every section. Move with the mouse, the arrow keys or a game controller.

| Section | What you find |
|---|---|
| **Inicio** | Featured titles, continue watching, recommendations, your channels and new additions. [More](home-and-discovery.md) |
| **En directo** | Live channels by group, with what is on now. [More](live-tv.md) |
| **Guía** | Every channel by time, three hours back and 36 hours ahead. [More](programme-guide.md) |
| **Películas** and **Series** | Catalogs with filters, sort orders and title pages. [More](movies-and-series.md) |
| **Deportes** | Live and upcoming sports found in the guides. [More](sports.md) |
| **Mis listas** | Favorites and your own lists. [More](library.md) |
| **Historial** | What you watched, to resume or erase. [More](library.md#history) |
| **Buscar** | One search for channels, movies and series. [More](home-and-discovery.md#search) |
| **Ajustes** | Sources, profiles, preferences, phone remote, TV and updates. [More](settings.md) |

The name at the bottom of the menu is the active profile. Press it, or **Gestionar fuentes**,
to manage your sources.

## Where your data lives

Everything is stored in `%LOCALAPPDATA%\io.github.herrera99.herreratv\library.sqlite3`.

- Credentials and playback addresses are encrypted with Windows (DPAPI) for your user.
- Titles, favorites and history are stored in clear. Avoid sharing the file.
- A new version may convert the file to a format older versions cannot open, so going back to
  an older version is not supported.

Uninstalling from Windows Settings removes the application. Delete the folder above to remove
your library too.

## Try it without an account

Developers can run a synthetic provider: see
[Contributing](../../CONTRIBUTING.md#development-setup).
