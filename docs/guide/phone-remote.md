# Phone remote

[User guide](README.md) · Previous: [Your library](library.md) · Next: [Send to TV](send-to-tv.md)

Use the browser of any phone on the same network as a remote. Nothing is installed on the phone.

## Pair a phone

1. Open **Ajustes → Mando desde el móvil** and switch on **Usar un móvil como mando**.
2. Scan the QR code with the camera of the phone. Or open the address shown, such as
   `http://192.168.1.20:8790`, and type the six-digit code.
3. The phone is paired and appears in the list with the time it was paired.

The code works once, for two minutes, and stops after five wrong attempts. If the computer has
several networks, choose the one the phone uses.

## What the phone can do

- Play, pause, mute, change the volume, jump ten seconds and move along the position bar.
- Change channel or episode, turn fullscreen on, choose the source and the audio and subtitle
  tracks.
- Move around every screen with arrows, **OK** and back, like the remote of a TV, and use the
  main actions of the screen (such as **Reproducir** or **Tráiler**) as buttons.
- Search channels, movies and series, choose an episode or a version and play it.
- Type with the phone keyboard into the focused text field, such as the search box.

Commands go through the same paths as the keyboard, so you see each one on the screen.

## Privacy and security

- The remote is **off every time HerreraTV starts**. Its port only exists while it is on.
- Press **Quitar acceso** to remove one phone. Turning the switch off, choosing another network
  or closing HerreraTV removes them all. Nothing about the phones is saved on the computer.
- A paired phone can only control playback and browse the catalog. It never sees addresses or
  credentials.
- The connection is **not encrypted**. Use it only on a network you trust, such as your home.

If the phone cannot open the page, see [Windows blocks the phone or the TV](troubleshooting.md#windows-blocks-the-phone-or-the-tv).

More detail: [ADR-0010](../adr/0010-phone-remote.md) and the
[feature card](../features/PLY-13-phone-remote.md).
