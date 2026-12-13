# PLY-12 · Reconnection, source changes and stream panel

Implemented in 0.2.0. [Player decision](../adr/0002-libmpv-playback.md)

## Behaviour

Providers often list a channel several times, such as `ES: LA 1 FHD` and `ES: LA 1 HD`. They
appear as one channel with several sources. Playing it sends all of them to the native player,
the chosen one first.

With **Cambiar de fuente automáticamente** on, which is the default, the player leaves a source
when any of these happens:

| Reason | Rule |
|---|---|
| Lost | The connection fails or ends |
| Stalled | Five seconds waiting for data, less if nothing arrives at all, or nine without any progress |
| Unstable | Three pauses in 75 seconds |
| Draining | No media arrives, less than 1.5 seconds remain and the silence is longer than usual for this source |

The first six seconds of playback do not count for the last two. The player learns the longest
silence each source recovers from, because segmented streams download in bursts.

It tries the source with the fewest failures, then the nearest in the list. A source that plays
for 45 seconds clears the count. After several failures, between four and ten depending on the
number of sources, the player shows an error. With a single source, or with the option off, it
retries the same one after 1, 2 and 4 seconds.

S opens the list of sources with the option to turn the change off. A notice explains each
change.

## Stream panel

I opens it. It shows download speed and buffer for the last minute, the rate the video needs,
resolution, frame rate, dropped frames, codecs, bitrate, decoder, audio delay, interruptions,
data received and source. The icon in the controls summarizes the state, also with the panel
closed. Measurements refresh about once per second and are not stored.

## Checks

- [x] Unit tests of the rules with a simulated clock: stall, repeated pauses, silent connection,
  segmented downloads, order of sources and backoff.
- [x] Real playback test: an invalid source gives way to a valid one.
- [x] UI tests of the notice, the source list, the panel and the health summary.
- [x] App with the synthetic provider. Source 1 of *La 1* goes silent after 14 seconds. The player
  moved to source 2 with about two seconds of video left, and kept playing across two restarts of
  the stream clock.
- [ ] Repeat with several real providers and slow connections.
