# ADR-0007: Stream hub with one shared upstream connection

- **Status:** Accepted (details to validate in Phase 2)
- **Date:** 2026-12-10

## Context

Several features read the same channel at the same time:
- PC playback;
- sending to the TV;
- recording;
- the LAN mobile player;
- previews.

If each opens its own connection:
- **Connection limits:** many IPTV providers, and Xtream accounts through
  `max_connections`, allow only one connection, so the second consumer fails or the
  account gets blocked.
- **Wasted resources:** bandwidth and CPU are spent several times over.
- **Fragile TV playback:** if the provider drops the stream, the TV loses its connection
  and DLNA renderers (especially VIDAA) often need a manual restart.

## Decision

Add a **stream hub** (`htv-hub`), used by `htv-server`:

1. **One upstream connection per channel.** The hub opens the provider's stream once and
   fans it out to every local consumer: TV, recorder, mobile, and the PC player when
   needed.
2. **Output separated from the provider.** Each consumer gets an HTTP output owned by the
   hub (continuous MPEG-TS, remuxed with ffmpeg `-c copy`). If the provider fails, the hub
   reconnects or switches to the next backup stream **without closing the consumer's
   connection**. A short buffer (a few seconds, configurable) absorbs the gap.
3. **Connection budget per source.** Each source has a "maximum connections" setting,
   filled in automatically from Xtream `max_connections`. The hub never goes over it:
   - lower-priority uses (previews, health checks) are refused or stopped first;
   - higher-priority uses (TV, recording, PC playback) wait or share an open connection.
4. **PC playback** goes **directly** from libmpv to the provider by default. This keeps
   adaptive HLS and the lowest latency. It goes through the hub when:
   - the source's connection budget would be exceeded; or
   - another consumer is already reading that channel.

## Alternatives considered

- **Independent connections (current spec):** simple, but breaks on single-connection
  providers and makes TV playback fragile.
- **Always route the PC player through the hub:** simplest model, but loses adaptive HLS
  in libmpv and adds latency in the most common case.

## Consequences

- Recording and watching, or watching on PC and TV at once, work on single-connection
  sources.
- TV playback survives provider drops. Whether a TV accepts a timestamp discontinuity
  inside an open MPEG-TS stream depends on the model. Renderer profiles (TV-06) can choose
  "restart the transport on discontinuity" (send `SetAVTransportURI` again) for TVs that
  don't.
- The hub is a long-running, stateful component: it needs careful tests for
  reconnection, back-pressure and slow consumers.
