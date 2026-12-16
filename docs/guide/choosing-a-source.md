# Choosing a source to play

[User guide](README.md) · Previous: [Sources](sources.md) · Next: [Home and discovery](home-and-discovery.md)

When a movie or an episode can be played in several ways, pressing **Reproducir** lists all of
them in one place: the versions of each account and playlist, and the links of every active
Stremio add-on.

## Link states

HerreraTV asks each link for the start of the file and closes the connection, one at a time
per account so it respects your connection limit.

| State | Meaning |
|---|---|
| **Disponible** | The link answered with media. The size is shown when known. |
| **Lento** | It answered, but slowly. |
| **No responde** | No answer in time. |
| **Enlace caído** | The address no longer exists. |
| **Acceso rechazado** | The provider refused the request. Check your account. |
| **No es un vídeo** | It answered with something else, such as a web page. |
| **Semillas** | For torrents: the seeds reported by the add-on. Not checked. |
| **Sin comprobar** | Links that the add-on prepares when opened, such as Debrid ones. Opening them may add them to your account, so they are only checked when you press **Comprobar enlaces**. |

An answer does not guarantee that the content is the right one.

## When a link fails

If a link fails to play, the player offers **Elegir otra fuente**. You return to the list with
the failed link marked, so you can pick another one.

## Matching with Stremio

Add-ons need the IMDb ID of a title. When HerreraTV does not know it:

1. It searches the title in Cinemeta and asks you to confirm the match, or
2. you type the ID yourself, such as `tt0944947`.

The choice is saved on this computer. You can change it, and adjust the season and episode,
before choosing a source. Progress is shared with the IPTV version of the same title.

## Torrents

Torrent links play while they download to a temporary folder that is removed afterwards. Only
the file you chose is downloaded and nothing is uploaded, but your IP address is visible to the
other peers. Availability depends on them. Use trusted providers and authorized content only.
