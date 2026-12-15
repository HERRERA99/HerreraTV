# ADR-0010 · Phone remote on the local network

Accepted · 2026-12-14

## Context

A phone browser has to reach the running application without an app, an account or a server of
ours. Until now HerreraTV opened no port. A port on the local network is visible to everything
else on it, and a phone cannot verify a certificate issued by the computer.

## Decision

The Windows shell serves a small page and three endpoints with `axum`, already a dependency of
the torrent engine. The listener exists only while the viewer keeps the switch on, and the
switch starts off on every launch. It binds to one private IPv4 address, never to all of them.

- **Pairing.** Six random digits, valid once, for 120 seconds and five attempts. The QR code
  carries them in the fragment of the address.
- **Access.** Each phone gets a random 256-bit key and sends it as a bearer token. The shell
  keeps its SHA-256 digest in memory. Removing a phone, the switch or the application ends it.
- **Reach.** A key reads the title, position and volume, and sends eight actions checked against
  the current state. Paired phones can also search the active catalog and select a channel,
  movie, episode or IPTV version by a temporary token. The desktop resolves playback addresses locally.
- **Origin.** Requests must name the exact address as host, and changes must come from the page
  served there. This stops other sites and DNS rebinding. There are no cookies and no CORS.
- **Meaning.** The shell forwards a command as an event. The player page decides what it does,
  with the same functions as the keyboard.

The traffic is plain HTTP. Someone who can read the local network could capture a key and
control playback until it is removed. Settings says so and recommends a trusted network.

## Alternatives considered

- TLS with a self-signed certificate. Phones show a full-page warning, which teaches people to
  ignore it.
- A relay server. It adds an account, a cost and a third party to a local feature.
- WebSocket. Asking once per second is enough for a remote and recovers by itself when the
  phone wakes up.
- Keeping the phones between launches. It needs stored keys and a port that opens by itself.

## Consequences

Windows may ask whether to allow HerreraTV on private networks the first time. The application
does not change the firewall. Debug builds also offer the loopback address, to test without
opening a port. New actions need a rule in `check` and a handler in the player.
