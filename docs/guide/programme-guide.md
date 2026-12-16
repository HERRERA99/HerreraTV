# Programme guide

[User guide](README.md) · Previous: [Live TV](live-tv.md) · Next: [Sports](sports.md)

![The guide grid](../../assets/guide.jpg)

**Guía** shows every channel by time, from three hours ago to 36 hours ahead, in the time zone
of this computer. A red line marks the current time.

## Where the guide comes from

- **Xtream Codes** accounts provide their own listings.
- **M3U playlists** provide one when they name an XMLTV address (`url-tvg`).

The guide downloads in the background when HerreraTV opens and every six hours. In
**Ajustes → Mis fuentes → Gestionar** you can see the date of the last one and press
**Actualizar guía**. A missing guide never stops a channel from playing.

## Using the grid

Select a programme to see its title, time and description at the top.

| Key | Action |
|---|---|
| ← / → | Previous or next programme |
| ↑ / ↓ | Previous or next channel |
| Page Up / Page Down | Move faster |
| Home | Back to now |
| Enter | Watch the channel (**Ver canal**) |
| C | Correct the guide of the channel (**Corregir guía**) |

Use **Todos los canales** to show one group and **Buscar canales** to find a channel. Gaps
without listings are shown as gaps. Only the part on screen is loaded, so the grid stays fast
with large catalogs.

## Correcting the guide of a channel

Sometimes a channel shows the listings of another one, or none at all. HerreraTV matches
channels by the provider's guide ID, and by name only when the country agrees or a single guide
channel has that name: a wrong programme is worse than none.

To fix one:

1. Select the channel in **Guía** and press **C** or **Corregir guía**.
2. Search among the guide channels of **every active source**, with what each one is airing now.
3. Choose the right one.

The correction is kept when guides and catalogs update. To undo it, open **Corregir guía**
again and press **Volver a la automática**.
