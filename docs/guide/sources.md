# Sources

[User guide](README.md) · Previous: [Getting started](getting-started.md) · Next: [Choosing a source to play](choosing-a-source.md)

A source is where your channels, movies and series come from. HerreraTV connects to it
directly from this computer. It never ships content of its own.

## Kinds of source

### Xtream Codes

Enter the server **with protocol and port** (for example `http://example.com:8080`), your
username and your password. HerreraTV imports live channels, movies and series, reads title
details when you open them and shows the state of your subscription.

### M3U playlist (URL or file)

Choose **URL M3U** to paste the full link of a playlist, or **Archivo M3U** to open an `.m3u`
or `.m3u8` file. HerreraTV reads groups, logos and guide IDs. If the playlist names an XMLTV
guide (`url-tvg`), it downloads it too. A link to a single HLS stream is not a playlist:
HerreraTV tells you so.

### Stremio add-ons

1. Open **Ajustes → Añadir fuente → Addon de Stremio**.
2. Paste the link to `manifest.json` and press **Revisar addon**.
3. Check what it offers (**Catálogo**, **Fichas**, **Proveedor de streams**, **Subtítulos**)
   and press **Instalar addon**.

The first import reads the default page of up to 24 compatible movie and series catalogs per
add-on. You can also install an add-on that only provides streams: its links appear when you
play a movie or an episode from any source. See [choosing a source](choosing-a-source.md).

Active add-ons receive the ID of the title or episode you play. A search by name sends the
text to Cinemeta.

## Several sources at once

Open **Ajustes → Mis fuentes** and switch on every source you want to combine.

- Matching channels, movies, series and episodes appear **once**. Favorites and progress are
  shared between their versions.
- Each provider keeps its own versions. On live TV press **S** to choose one; movies and
  episodes ask when you press play.
- The name at the bottom of the menu shows how many sources are active.

Use **Filtrar fuentes** to find a source when the list is long.

## Managing a source

Press **Gestionar** next to a source to see its kind, last update and counts, and to:

| Action | What it does |
|---|---|
| **Actualizar** | Downloads the catalog again. If it fails, the last good catalog stays. |
| **Actualizar guía** | Downloads the programme guide again. |
| **Editar** | Changes the name, address or credentials. |
| **Eliminar** | Removes the source and its catalog after you confirm. Progress and favorites shared with other sources are kept. |

For Xtream Codes accounts it also shows the subscription: state, expiry date and connections
in use.

### Automatic refresh

When HerreraTV opens, it refreshes every active source that has not been updated for 24 hours,
one after another. Guides refresh by themselves every six hours when the provider offers one.
If a refresh fails you keep browsing the previous catalog.

## Clean names

Providers pack data into names, like `VOD: Movie (2019) [1080p HEVC]` or `ES: CHANNEL FHD`.
HerreraTV shows a clean title and uses the rest: the language or country becomes a flag, the
year and quality become filters. The original name stays searchable and appears when you
choose a version.

## Your credentials

- Credentials go from the form straight to the Rust side of the app. The page never sees them
  again.
- They are encrypted with Windows (DPAPI) for your user, together with every playback address.
- Error messages never repeat them.

Only add sources you are allowed to use.
