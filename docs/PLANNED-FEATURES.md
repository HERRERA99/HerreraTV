# Planned desktop features

[Roadmap](ROADMAP.md) · [Feature status](FEATURES.md) · [Specification](SPECIFICATION.md)

Each section describes the scope and an acceptance scenario for one implementation PR.
Before development, use the [feature card](features/_TEMPLATE.md) to record the IPC,
failure cases and verification for that PR.

## Multiple active sources

In Settings, enable or disable each saved Xtream account or M3U playlist independently.
Allow several sources of the same kind. Keep refresh status and the last usable snapshot
per source, so a failed import leaves the rest of the catalog usable.

Show one entry per matching channel, movie and series in browse and search. Group matching
episodes under the unified series and retain playable variants with their source labels.
Reuse the existing within-source grouping. Across sources, use reliable shared identifiers
when available and require corroborating data for name matches. For channels, consider
guide IDs and regional variants. For films, distinguish editions and remakes when the
metadata supports it. For episodes, use the matched series and episode identifiers or
numbering. Keep ambiguous matches separate. Preserve favorites, watched state and progress
through refresh, disable and re-enable. The existing live failover can use variants from
other enabled sources.

**Acceptance.** Enable three M3U lists with overlapping channels, movies and series plus
an Xtream fixture. Verify one result per confirmed match, separate entries for ambiguous
matches, selectable variants and continued access through healthy sources during a failed
refresh. Check migration from the current single-selected-source setup and verify that
disabling and re-enabling a source preserves personal state.

## Name cleanup

Clean display names and search terms by separating recognized provider prefixes and
technical tags such as quality or codec. Retain the original name and keep meaningful
region, language and edition information available. Keep matching and personal state
independent of changes to the display name.

**Acceptance.** Verify that a title with provider tags stays searchable and that cleanup
preserves distinctions such as regional channels, remakes and extended editions.

## Stremio add-ons

Install an add-on from its manifest URL in a dedicated Settings section and show its
capabilities before enabling it. Enable, disable or remove add-ons independently.
The initial scope covers catalogs, metadata, subtitles and direct HTTP(S) playback
supported by HerreraTV. The [Stremio resource documentation](https://github.com/Stremio/stremio-addon-sdk/blob/master/docs/api/README.md)
and [stream response reference](https://github.com/Stremio/stremio-addon-sdk/blob/master/docs/api/responses/stream.md)
describe what add-ons can supply. Show a clear message for unsupported stream types.
Send only the data required by the add-on request and redact secrets in configured URLs.

**Acceptance.** Install a fixture add-on, browse its catalog, open a title and play a
direct stream with subtitles. Verify that an unavailable add-on or unsupported stream
leaves the other sources usable.

## Full programme guide

Implemented. See the [feature card](features/EPG-03-guide-grid.md).

Build on [the existing guide](features/EPG-01-guide.md) with a channel-by-time grid, a
current-time marker, keyboard navigation and a direct route to live playback. Display
one row per unified channel. Show gaps when listings are unavailable and allow a manual
mapping correction that survives refresh. Times use the device's time zone.

**Acceptance.** Navigate a mixed-source grid by keyboard, tune a channel, correct a mapping
and check those listings after refresh. Verify missing slots and a daylight-saving change.

## Timeshift

Pause supported live streams and resume, rewind or return to live within a bounded local
buffer. Show the available seek range and how far playback is behind live. Limit disk use,
release the buffer when the session ends and handle streams that cannot be buffered.

**Acceptance.** Use a rolling live fixture to pause, rewind and jump to live. Verify
the storage limit and clean recovery when switching channels or running out of space.

## Sports centre

Show live and upcoming sporting events for which the guide identifies an airing on an
active channel. Allow filtering by sport or competition when the guide provides that
information. Open the airing channel from the event. Apply the spoiler preference where
guide titles or descriptions reveal results.

**Acceptance.** A synthetic fixture with duplicate airings, missing competition metadata
and a rescheduled event shows the available channels and reflects the guide updates.

## Profiles and personal experience

Create and switch between local profiles. Each profile owns favorites, watched state,
progress, recommendations, custom lists when available and personal preferences. Keep
source configuration shared on the device. Include a guest session without persistent
history and migrate existing personal data to the default profile. Parental controls,
viewing statistics, import and export, encrypted backups and cross-device sync are
follow-up proposals with their own scope.

**Acceptance.** Upgrade an existing library, verify that its personal data appears in
the default profile, and confirm isolation between two profiles and a guest session.

## Hide spoilers

Offer a personal preference to conceal images and synopses for unwatched episodes.
Apply it consistently to episode lists, detail pages and upcoming content, with an
explicit reveal action. Use watched state from the active profile when profiles exist.

**Acceptance.** Confirm that an unwatched episode stays concealed across browsing views
until explicitly revealed, and that marking it watched updates those views.

## Custom lists

Create, rename, reorder and delete named lists. Add or remove movies and series from
their detail pages and open them from the library. Use unified title identities and
keep each list within its profile.

**Acceptance.** Put a film in two lists, reorder one, disable one of its sources and
verify that both lists still point to the same film.

## Integrated trailers

Implemented. See the [feature card](features/LIB-22-trailers.md).

Play a trailer from the title page through an explicit action. Use a supported trailer
link or embed when available. Restore the title view and its focus when the trailer
closes, and keep trailer playback out of viewing history.

**Acceptance.** Open and close an available trailer via keyboard and verify usable
feedback for a missing or unavailable video.

## Release calendar

Show dated movie releases and upcoming episodes of followed series when metadata is
available. Distinguish a release date from confirmed availability in an active source.
Keep date-only releases as calendar dates and label timed events in local time.

**Acceptance.** Verify an upcoming episode before and after it becomes available, and
check calendar ordering around midnight with both date-only and timed entries.

## Sagas and collections

Group related films into collection pages when reliable collection metadata is
available. Show their order when supplied and indicate which titles are playable
through the active sources.

**Acceptance.** A collection spanning two providers shows one card per film and stays
in order when one source is disabled.

## Animated startup

Implemented. See the [feature card](features/SYS-13-startup.md).

Use the HerreraTV mark during initialization and open the first usable screen as soon
as it is ready. Respect reduced motion and provide a clear loading or error state on
slow startup.

**Acceptance.** Compare fast and slow launches with reduced motion on and off. Verify
that animation completion never gates keyboard access to the first screen.

## Microanimations

Implemented. See the [feature card](features/SYS-12-microanimations.md).

Use short transitions for navigation and feedback such as saving a title or opening
a panel. Keep keyboard focus visible, respect reduced motion and avoid animations
that interrupt input, scrolling or video.

**Acceptance.** Check navigation and favorite actions with keyboard and pointer in
both motion settings. Verify focus restoration after closing animated panels.

## Phone remote

Implemented, with the check on a physical phone pending. See the
[feature card](features/PLY-13-phone-remote.md) and [ADR-0010](adr/0010-phone-remote.md).

Pair a phone browser with the running desktop app on the local network using a QR
code and an expiring pairing code. Provide play and pause, volume, channel changes
and available seek controls. Let the desktop revoke access and stop the local
listener when the feature is disabled. Pairing grants playback controls only.

**Acceptance.** Pair from a phone without installing an app, exercise the controls,
revoke the session and verify that its commands are rejected. Closing the phone
browser leaves desktop playback running.
