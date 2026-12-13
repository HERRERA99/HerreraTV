# Desktop roadmap

[Specification](SPECIFICATION.md) · [Feature status](FEATURES.md) · [Decisions](adr/README.md)

Versions describe milestones, not release dates. Windows 11 is the only active product.
The 0.2.0 test build covers milestones 0.1 to 0.6 and 0.8, except the guide grid, manual
channel matching, hidden groups and the extended checks of PLY-01.
Ship each slice with keyboard access, Spanish and English copy, error handling and tests.

| Milestone | What a user can do | Exit check |
|---|---|---|
| 0.0 · Foundation | Launch the shell and verify the playback approach | Complete [PLY-01](features/PLY-01-windows-video.md) on real hardware |
| 0.1 · Live | Add Xtream or M3U, browse groups and play a channel | Reopen offline with the last catalog, reconnect and switch channels without overlapping streams |
| 0.2 · On demand | Browse movies and series, pick episodes, seek and select tracks | Play both kinds with incomplete metadata |
| 0.3 · Personal library | Save favorites, resume and continue a series | Retain progress after restart and catalog refresh |
| 0.4 · Guide | See what is on now and next from XMLTV or provider listings | Check now/next and the grid across a timezone change |
| 0.5 · Discovery | Search across catalogs, filter and hide groups | Search a large synthetic catalog with keyboard alone |
| 0.6 · Playback | Measure the stream, change source automatically and choose audio and subtitle languages | Profile idle, playback and repeated channel changes |
| 0.7 · Artwork | Browse cached posters and optional enriched details | Remain usable offline or when artwork fails |
| 0.8 · Sources | Manage several accounts, refreshes and available subscription details | Isolate accounts and their credentials |
| 0.9 · Validation | Install and upgrade a release candidate | Verify migrations, error recovery, accessibility and privacy |
| 1.0 · Desktop | Use a stable Windows build | Publish installer, user guide, notices and reproducible test results |

## After desktop 1.0

1. Google TV / Android TV. Test playback, remote focus, source storage and setup on a real device.
2. Android phones. Reuse Android playback with touch controls, portrait browsing and landscape video.

Both clients fetch streams directly. A future TV setup screen may offer a temporary local
form via QR or URL from a phone or PC. Validate secure pairing before sending credentials.
Playback must survive turning the configuring device off. Sync, profiles and recording
require separate proposals after these clients work.
