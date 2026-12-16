# Changelog

Every pull request merged into `main` that changes the app publishes a version. The notes of the
versions after 0.3.0 are in [Releases](https://github.com/HERRERA99/HerreraTV/releases), made
from the titles of those pull requests. This file keeps the notes of earlier versions and of
versions announced by hand.

## 0.3.0 · 2026-12-15

The first version published on GitHub. Earlier copies do not update themselves, so install this
one by hand over them. The library, the accounts and the settings are kept.

### Added

- Automatic updates. New versions are downloaded in the background, never during playback, and installed when you restart or close the application. **Ajustes → Actualizaciones** shows the state and can turn them off.
- **Guía** shows every channel by time, with a mark at the current time, full keyboard navigation and playback with Enter. Holes without listings are explicit and only the visible part is loaded.
- Correct the guide of a channel with **Corregir guía**, choosing among the guide channels of every active source. Corrections survive guide and catalog updates and can be undone. Guides are downloaded again at the first start to learn their channels.
- Enable several sources together in Settings. Matching channels, movies, series and episodes share one library entry and viewing state. Each provider keeps its own playback variants.
- Stremio add-ons. Review and install manifests, import movie and series catalogs and resolve metadata, direct HTTP(S) links and subtitles. Choose direct links or torrents from active add-ons for IPTV and Stremio titles, with optional Cinemeta matching and shared progress.
- Choose where to play from in a single place. Pressing play on a movie or episode lists the versions of every account, playlist and add-on together, replacing **Fuentes** and **Otras versiones**. Each link shows whether it answers, its size and whether it is slow, and torrents show the seeds reported by the add-on. After a failure the player offers another source and the list remembers which one failed.
- Use a phone as a remote. Turn on **Mando desde el móvil** in Settings and scan the QR code with a phone on the same network. It controls playback, volume, position, channels, fullscreen, the source and the audio and subtitle tracks, and nothing else. Remove a phone or turn the remote off at any time. The connection is not encrypted.
- See the screen on the TV. Turn on **Enviar a la TV** in Settings, open the Multimedia app of the TV and choose HerreraTV. The TV pulls the picture as a media server (DLNA), which also works on TVs with VIDAA that ignore videos pushed to them. Captures and encodes on an NVIDIA GPU when there is one. The installer includes FFmpeg 9.1.
- A warning in **Mando desde el móvil** and **Enviar a la TV** when Windows treats the network as public or its firewall blocks HerreraTV, with the steps to follow, a button to the network settings and an optional fix that Windows asks to confirm as administrator. Nothing changes until you press it.
- **Buscar** is a section like Movies and Series: results show their artwork in a row for movies, series and channels, **Ver todo** opens one kind with the same filters as its catalog, recent searches stay one click away, and the arrow keys move from the search box to the results.
- The phone remote shows the main actions of the screen, such as **Reproducir** and **Tráiler** on a title page, as buttons under the arrows.
- Write from the phone keyboard. When a text field such as the search box has the focus, the phone remote shows a field that sends what you type as you type it.
- Move around every screen with the arrow keys, Enter and Escape, or with a game controller (the cross or the left stick, A to accept and B to go back), as with the phone remote.
- Watch trailers inside the title page, with keyboard controls. They stay out of the history. A trailer that cannot play here opens in YouTube.
- The HerreraTV mark appears from the first moment of a launch. A slow launch explains what it is doing, and a failed one can be retried without closing the window.
- Short animations confirm navigation, saving and panels. The focus returns to where it was after closing a panel, and everything follows the reduced motion setting of Windows.

### Changed

- The launch animation shows only the H with its play sign, without the square and the red light behind it.
- The welcome picture is a WebP of 130 KB instead of a PNG of 2 MB, so the first screen opens sooner.
- Provider prefixes and grouped format labels are cleaned up. Original names stay searchable.
- Faster now and next listings in large libraries.
- The installer refuses to replace a newer version.
- Upgraded the local database to schema 7. Version 0.2.0 and earlier cannot open it afterwards.

## 0.2.0 · Local test build

### Added

- Automatic change of source. Channels repeated in several qualities appear once. When the current source stops, keeps buffering or is about to run out, playback moves to the next one. The player lists the sources and explains every change.
- Stream panel (I) with download speed, buffer, bitrate, frame rate, dropped frames, codecs, decoder and interruptions, plus a health indicator in the controls.
- TV guide from Xtream Codes or the XMLTV address of a playlist. Channels show what is on, its progress and what follows, with a schedule in the player (G).
- Filters by genre, language, year, rating, quality and watched state for movies and series, with six sort orders. My List and History can be filtered by type.
- Flags for the audio and subtitle languages of movies and series. They come from the provider, from the title name or from the file itself with **Comprobar idiomas**.
- Fuller title pages with original title, release date, people, studio, ratings, image gallery, technical sheet, season information, other versions, similar titles, trailer, IMDb and TMDB links.
- Recommendations computed on the device: for you, because you watched, best rated and a daily selection. **Sorpréndeme** picks a title at random.
- Watched marks for movies, episodes and seasons. Delete one item, one type or the whole history, and remove titles from Continue watching.
- Settings for preferred language, subtitles, source switching, channel grouping and adult content, plus subscription expiry and connections in use.
- Media keys, and Backspace to return to the previous channel.

### Changed

- A movie interrupted by the network resumes at the same point.
- The player remembers the audio and subtitle language until the application closes.
- Opening a related title keeps the previous pages, so Back returns through each of them.
- Upgraded the local database to schema 4. Version 0.1.2 and earlier cannot open it afterwards.

### Fixed

- Live streams whose clock starts over, usual around adverts, were treated as frozen and reconnected.

## 0.1.2 · Local test build

- Home, Movies and Series show rows by category, recent additions and Continue watching, with the next episode of each series.
- Upgraded the local database to schema 3 to store when each title was added.

## 0.1.1 · Local test build

- Replaced movie and series dialogs with full pages. Return from playback to the title, then back to the same catalog position.
- Added featured titles, on-demand Xtream credits, artwork, ratings, technical data and season selection with episode progress.
- Upgraded the local database to schema 2 to cache title metadata alongside existing accounts and activity.

## 0.1.0 · Local test build

### Added

- Windowed channel lists with category filtering and keyboard navigation in the library and playback drawer.
- Xtream Codes accounts and M3U playlists from a URL or a file, with encrypted local storage.
- Live TV, movies and series library with search, categories, favorites, history and resume.
- Embedded player with controls over the video, channel list, audio and subtitle selection,
  speed, picture fit, automatic reconnection and next episode.
- Synthetic Xtream provider and media fixtures for testing without a real account.
- Windows desktop shell with Tauri 2, React, TypeScript, Vite and Rust application metadata.
- Local development setup, tests, CI checks and Windows installer workflow.
- English and Spanish project guides, contribution and security policies, and GPL-3.0-or-later license.
- Red and black visual system, vector mark and generated Windows icons.
- Desktop milestones for live TV, movies and series, plus an embedded playback test plan.

### Changed

- Prioritized Xtream Codes and M3U for the first functional release.
- Defined independent playback on Windows and future Google TV and Android clients.

### Removed

- Phone remote prototype, relay and casting scaffolding, and their workspace and CI entries.
