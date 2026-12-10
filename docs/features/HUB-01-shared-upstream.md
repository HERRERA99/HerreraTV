# HUB-01 — Shared upstream

| | |
|---|---|
| **Phase** | 2 · v0.2 |
| **Status** | Draft |
| **Cost** | — (saves resources compared to one connection per consumer) |
| **Crates / areas** | `htv-hub`, `htv-server`, `htv-api` |
| **Depends on** | NET-01, SYS-01; works with HUB-02 (stable outputs) and HUB-03 (connection budget) |
| **Related ADRs** | [ADR-0007](../adr/0007-stream-hub.md) |

## 1. Goal

When several consumers read the same channel at the same time, open **one** connection
to the provider and share it. Consumers include the TV, a recording, the phone and the PC
player when it is routed through the hub. This makes single-connection providers usable
and avoids wasting bandwidth.

## 2. Behaviour

1. A consumer asks the hub for a channel through `htv-api`, with a priority: `tv`,
   `recording`, `pc`, `phone`, `preview` or `health`.
2. If the hub already has an open upstream for that channel, it attaches the consumer to it.
   Otherwise it opens the upstream:
   - it uses the channel's highest-priority working stream;
   - it sends that stream's request options (User-Agent, Referer, headers).
3. **Remux:** the upstream is remuxed once with ffmpeg (`-c copy`) to MPEG-TS. Packets go
   to every attached consumer through a bounded per-consumer queue.
4. **HLS upstreams:** the hub picks one variant (the highest one by default, or the one
   the renderer profile asks for), and all consumers share it.
5. **Closing:** when the last consumer detaches, the upstream closes after a short grace
   period (default 10 s), so zapping back and forth doesn't reconnect.
6. **Slow consumers:** a consumer that can't keep up has its queue trimmed (oldest packets
   dropped, up to a limit), and is then disconnected. It never slows down the other
   consumers.

## 3. API surface

| Kind | Name | Input | Output / payload |
|---|---|---|---|
| command | `hub.attach` | `{ channel_id, priority, output: "ts" \| "hls" }` | `{ session_id, url }` |
| command | `hub.detach` | `{ session_id }` | — |
| query | `hub.status` | — | list of upstreams with consumers, bitrate, uptime |
| event | `hub.upstream_opened` / `hub.upstream_closed` | — | `{ channel_id, stream_id, reason? }` |

## 4. Error states

| Situation | What the user sees | What the system does |
|---|---|---|
| The upstream can't be opened | The consumer's normal error (e.g. "Channel unavailable") with the reason from HLT-03 | Tries the channel's backup streams in order; reports the last error. |
| ffmpeg exits unexpectedly | Nothing if HUB-02 recovers in time | Restarts the remux; HUB-02 keeps consumer connections open. |
| A consumer is too slow | That consumer stalls or reconnects | Trims, then disconnects only that consumer; logs it. |

## 5. Acceptance criteria

- [ ] AC-1: Three consumers attached to one channel produce exactly one upstream
      connection (integration test with a fake upstream counting connections).
- [ ] AC-2: The output bytes are a valid MPEG-TS with the same video and audio codecs as
      the source, with no re-encoding (ffprobe check in tests).
- [ ] AC-3: Detaching the last consumer closes the upstream after the grace period, and
      reattaching within it reuses the upstream (integration test).
- [ ] AC-4: A consumer that stops reading doesn't increase the latency of the others by
      more than 100 ms (integration test).
- [ ] AC-5: On the reference PC, serving one 1080p channel to the TV in tray mode stays
      within the "Tray, serving one stream" budget of §8.1 (HLT-04).

## 6. Resource impact

- Per active upstream: one network connection and one ffmpeg remux process (low CPU,
  `-c copy`).
- Memory: per-consumer queues, bounded (default a few MB each).
- Nothing runs when no consumer is attached, apart from the grace period.

## 7. Out of scope

- Reconnecting and switching to backup streams without dropping consumers (HUB-02).
- Enforcing per-source connection limits and priorities (HUB-03).
- Transcoding (only for remote clients, SRV-03).

## 8. Open questions

- Default grace period and queue size, to be tuned on the reference VIDAA TV.
- Whether the PC player should share the hub's HLS variant or keep its own adaptive
  selection when both are watching the same channel.
