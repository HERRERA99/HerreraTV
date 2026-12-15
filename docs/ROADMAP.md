# Desktop roadmap

[Specification](SPECIFICATION.md) · [Feature status](FEATURES.md) · [Decisions](adr/README.md)

Milestone numbers describe the original desktop plan. See the [feature status](FEATURES.md)
for the exact coverage of the 0.2.0 test build. Windows 11 is the only active product.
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

## Planned desktop work

Start with simultaneous sources and the unified catalog. The order below is proposed,
with no assigned release versions. Each linked feature gets its own implementation PR.
Before starting a feature, fill in its [feature card](features/_TEMPLATE.md) with the
desktop IPC and acceptance tests. Update the tracker only when the feature is complete.

| Area | Proposed sequence |
|---|---|
| Sources and catalog | [Multiple active sources](PLANNED-FEATURES.md#multiple-active-sources) → [Name cleanup](PLANNED-FEATURES.md#name-cleanup) → [Stremio add-ons](PLANNED-FEATURES.md#stremio-add-ons) |
| Live TV | [Full programme guide](PLANNED-FEATURES.md#full-programme-guide) → [Timeshift](PLANNED-FEATURES.md#timeshift) → [Sports centre](PLANNED-FEATURES.md#sports-centre) |
| Personal library | [Profiles](PLANNED-FEATURES.md#profiles-and-personal-experience) → [Hide spoilers](PLANNED-FEATURES.md#hide-spoilers) → [Custom lists](PLANNED-FEATURES.md#custom-lists) |
| Discovery | [Integrated trailers](PLANNED-FEATURES.md#integrated-trailers) → [Release calendar](PLANNED-FEATURES.md#release-calendar) → [Sagas and collections](PLANNED-FEATURES.md#sagas-and-collections) |
| Visual polish | [Animated startup](PLANNED-FEATURES.md#animated-startup) → [Microanimations](PLANNED-FEATURES.md#microanimations) |
| Control from the sofa | [Phone remote](PLANNED-FEATURES.md#phone-remote) |

## Platform plans after desktop 1.0

1. Google TV / Android TV. Test playback, remote focus, source storage and setup on a real device.
2. Android phones. Reuse Android playback with touch controls, portrait browsing and landscape video.

Both clients fetch streams directly. A future TV setup screen may offer a temporary local
form via QR or URL from a phone or PC. Validate secure pairing before sending credentials.
Playback must survive turning the configuring device off. Cross-device sync and recording
require separate proposals.
