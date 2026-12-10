# ADR-0009: Remote access through a VPN, Telegram as a launcher

- **Status:** Proposed (future phase)
- **Date:** 2026-12-10

## Context

The long-term goal is to watch HerreraTV streams on the owner's phone away from home,
first through a home server or a Telegram bot, and later through a native mobile app.
Constraints:

- **Security:** opening router ports exposes the server and the playlists to the
  internet.
- **Telegram's limits:** the Bot API cannot relay a live stream inside a chat; it only
  sends files.
- **Upload bandwidth:** a home connection's upload speed and mobile data often cannot
  carry the original stream.
- **Personal use only:** HerreraTV does not redistribute content to third parties.

## Decision

1. **Headless mode.** The same core runs without the UI, as a Windows service or from the
   tray with the webview destroyed. It exposes the `/api/v1` API and the hub.
2. **Access from outside goes through a VPN** (Tailscale recommended; self-hosted WireGuard
   supported). No ports are opened on the router. The server listens on the LAN and on the
   VPN interface only.
3. **Adaptive transcoding for remote clients.** The "never re-encode" rule gets one
   explicit exception: a remote client whose bandwidth can't carry the original stream.
   - Transcoding uses the GPU's **hardware encoder** (NVENC, Quick Sync or AMF) to HLS at
     user-selectable quality levels.
   - The app always shows when transcoding is active.
4. **Telegram bot as a launcher.**
   - The bot uses long polling, so no inbound port is needed.
   - It only answers an allowlist of Telegram user IDs.
   - Commands such as `/canal La 1` return a link to the player on the home server,
     reachable through the VPN.
   - It can also control the PC or TV: zap, volume, record.
5. **Telegram Mini App (optional, off by default).** An in-Telegram player needs a public
   HTTPS URL (Cloudflare Tunnel or Tailscale Funnel), so:
   - it must validate Telegram's `initData` signature;
   - it must use short-lived tokens;
   - it is documented as the highest-risk mode.

## Alternatives considered

- **Port forwarding + HTTPS on the router:** simple, but it exposes the server to the
  internet.
- **Sending video files through the bot:** not live; limited by file size.
- **A cloud relay:** goes against the "local and private" principle and adds cost.

## Consequences

- Remote viewing works anywhere the phone has the VPN client, with no public attack
  surface in the default setup.
- The PC (or a home machine running headless mode) must be on.
- Hardware transcoding requires a supported GPU; without one, the remote client only gets
  the original stream.
