# Send to TV

[User guide](README.md) · Previous: [Phone remote](phone-remote.md) · Next: [Settings](settings.md)

Watch the screen of HerreraTV on a TV of the same network. HerreraTV appears on the network as
a **media server (DLNA)** and the TV opens the picture from its own media app. This also works
on TVs, such as those with VIDAA, that ignore videos *pushed* to them.

## Start

1. Open **Ajustes → Enviar a la TV** and switch on **Ver esta pantalla en la TV**.
2. On the TV, open the **Multimedia** app. On VIDAA, press Home and choose Multimedia, or change
   the source to «Media».
3. Choose the name of your computer among the devices.
4. Open **Pantalla de HerreraTV**. The TV shows the same as the monitor: put the video in
   fullscreen.

Settings shows whether the TV is watching. If the TV tried but the capture did not start, open it
again on the TV.

## Quality

Choose **Calidad** in Settings: 1080p (8 Mbit/s), 720p (4.5 Mbit/s) or 540p (2.5 Mbit/s). It
applies the next time the TV opens the screen. Lower it if the picture stutters on Wi-Fi.

HerreraTV captures the screen with FFmpeg, which the installer includes, using an NVIDIA graphics
card when there is one. The sound comes from a loopback device such as «Mezcla estéreo»; without
one the TV gets silence.

## Good to know

- The TV shows the screen live with a short delay. Pause and seek from the computer, not from the TV.
- The stream has **no password**: anyone on your network can watch the screen while the switch is
  on. It is off every time HerreraTV starts.
- If the TV does not find HerreraTV, see
  [Windows blocks the phone or the TV](troubleshooting.md#windows-blocks-the-phone-or-the-tv).

More detail: [ADR-0011](../adr/0011-tv-media-server.md).
