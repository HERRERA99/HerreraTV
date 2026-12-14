# EPG-01 · Programme guide

Implemented in 0.2.0. [Storage decision](../adr/0003-sqlite-storage.md)

## Behaviour

The channel list, channel cards and the player show the current programme, its progress and the
next one. G opens the schedule of the channel during playback. Times use the Windows time zone.

The guide comes from `xmltv.php` in Xtream Codes, or from the `url-tvg` address of an M3U
playlist. It is imported in the background when it is more than six hours old. **Actualizar
guía** in Settings does it at once. Without a full guide, playing an Xtream channel requests its
short listing.

The guide of all channels and the correction of wrong matches are in
[EPG-03](EPG-03-guide-grid.md).

Channels match by guide ID first, then by a simplified name. All sources of a channel share the
programmes of any of them.

## Limits and failures

- Downloads stop at 192 MB, 1.5 GB once decompressed or 400,000 programmes. The file is read as a
  stream and never kept in memory.
- Only programmes from 3 hours ago to 36 hours ahead are stored.
- An empty or damaged guide keeps the previous one. A provider without a guide is asked again
  hours later. Missing data never blocks the list or playback.
- The address of a playlist guide may contain credentials, so it is encrypted like a playback URL.

## Checks

- [x] Unit tests with compressed XMLTV, time zones, missing end times, other encodings and
  truncated files.
- [x] Storage tests of import, matching, shared sources and failed refresh.
- [x] App with the synthetic provider: list, cards, player and schedule.
- [x] Guide grid and manual correction of matches ([EPG-03](EPG-03-guide-grid.md)).
