# Troubleshooting

[User guide](README.md) · Previous: [Keyboard and controllers](keyboard-and-controllers.md) · [Support](../../SUPPORT.md)

Find the message HerreraTV showed you, or the problem you see. If nothing here helps, ask in
[Discussions → Q&A](https://github.com/HERRERA99/HerreraTV/discussions/categories/q-a) or
[report a bug](https://github.com/HERRERA99/HerreraTV/issues/new?template=bug_report.yml).
Never post your addresses or credentials.

## Installing and starting

**SmartScreen says Windows protected your PC.** The installer has no paid Windows
certificate. Check that you downloaded it from the
[releases of this repository](https://github.com/HERRERA99/HerreraTV/releases), then choose
**More info → Run anyway**.

**The installer refuses to continue.** It never replaces a newer version. Uninstall the newer
one first if you really want to go back, knowing that an older version may not open your library.

**«No se ha podido abrir o actualizar la biblioteca local.»** The library file could not be
opened. Close other copies of HerreraTV and check that the disk is not full. A library converted
by a newer version cannot be opened by an older one.

## Adding and refreshing sources

| Message | What to do |
|---|---|
| «Comprueba la dirección, el usuario y la contraseña.» | Write the server with protocol and port, such as `http://example.com:8080`. |
| «Acceso rechazado. Comprueba los datos y la vigencia de tu cuenta.» | The provider refused the credentials. Check them and that the subscription is active. |
| «No se pudo contactar con el proveedor…» | Check your connection and the address. Try the address in a browser. |
| «El proveedor ha tardado demasiado…» | The provider is slow or overloaded. Try again later. |
| «La respuesta supera el tamaño admitido.» | The playlist or guide is larger than HerreraTV accepts. Ask your provider for a smaller list or split it. |
| «El proveedor no ha devuelto un catálogo compatible.» | The address does not return an M3U playlist or an Xtream catalog. |
| «La fuente no contiene títulos reproducibles.» | The list is empty or has no HTTP(S) entries. |
| «Es una emisión HLS individual…» | You pasted the link of one stream. Use the link of the whole playlist. |
| «No se pudo leer el archivo…» | The M3U file moved or cannot be read. Open it again. |
| «Windows no ha podido proteger o descifrar los datos de esta cuenta.» | The encrypted data belongs to another Windows user or computer. Edit the source and enter the credentials again. |
| «El manifiesto o la respuesta del addon no es compatible.» | The link is not a Stremio `manifest.json`, or the add-on answered with something else. |
| «Hay otra operación en curso…» | Wait for the current refresh to finish. |

**A refresh failed and the catalog looks old.** HerreraTV keeps the last good catalog when a
refresh fails. Press **Ajustes → Mis fuentes → Gestionar → Actualizar** to try again.

## Playback

| Message | What to do |
|---|---|
| «La emisión no está disponible…» | The channel is down at the provider. Try another channel, another source (**S**) or refresh the source. |
| «Este enlace no se puede reproducir…» | Press **Elegir otra fuente** and choose another link. |
| «La fuente ha caducado o está desactivada…» | The source of that version was switched off or refreshed. Choose another source. |
| «Este elemento ya no está disponible…» | The provider removed it. Refresh the source. |
| «No se ha podido iniciar la reproducción.» | Try again. If it keeps failing, report it with your GPU and driver version. |
| «No se encuentra libmpv…» | Only when running from source: run `scripts/prepare-player.ps1`. Reinstall otherwise. |

**The picture stutters or stops.** Press **I** to open the [stream panel](player.md#stream-panel).

- **Descarga** below what the stream needs, or **Reserva** near zero: the connection or the
  provider is too slow. Try a lower-quality source with **S**.
- Many dropped frames with **Descodificación** not on the graphics card: update the GPU driver.
- Several **Cortes**: leave the [automatic change of source](live-tv.md#automatic-change-of-source)
  on, so HerreraTV moves to a healthier source.

**No sound or wrong language.** Press **C** and choose another audio track. Set your
**Idioma preferido** in [Settings](settings.md#preferences).

**Wrong programmes in the guide.** Correct the channel with
[Corregir guía](programme-guide.md#correcting-the-guide-of-a-channel).
**«Esta fuente no ofrece una guía de programación.»** means the source has none: playlists need an
XMLTV address (`url-tvg`).

### Torrents

| Message | What to do |
|---|---|
| «No se recibieron los datos del torrent a tiempo…» | Not enough peers. Choose a link with more seeds. |
| «No se pudo obtener la información del torrent…» | The torrent is not reachable. Try another source. |
| «No se pudo preparar la descarga temporal…» | Free disk space on the system drive. |
| «Los addons no ofrecen enlaces directos para esta acción…» | Choose the source when you press play. |

## Windows blocks the phone or the TV

The phone cannot open the remote, or the TV does not find HerreraTV, but both are on the same
network. Windows usually causes it in one of two ways, and neither shows an error on the other
side:

1. **The network is marked as public.** Windows then blocks incoming connections.
2. **A Windows Firewall rule blocks HerreraTV**, often because you pressed *Cancel* when Windows
   asked the first time.

**Mando desde el móvil** and **Enviar a la TV** detect both and show a warning:

- **¿Qué hago?** explains the manual steps.
- **Abrir configuración de red** opens the Windows page to mark the network as private.
- The fix button applies the changes in a PowerShell window that Windows asks you to confirm as
  administrator. Nothing changes until you press it and accept.

If you cancel the administrator prompt you will see «Has cancelado el permiso de
administrador. No se ha cambiado nada.».

Other causes: a guest Wi-Fi network that isolates devices, a VPN on the computer, or a phone on
mobile data instead of Wi-Fi.

**«No se encuentra FFmpeg…»** Reinstall HerreraTV: the installer includes FFmpeg.

## Updates

| Message | What to do |
|---|---|
| «No se pudo conectar con GitHub para buscar actualizaciones…» | Check your connection. HerreraTV tries again later by itself. |
| «Se ha descartado la actualización porque su firma no es válida…» | Nothing to do: the download was rejected and your version is intact. If it repeats, report it. |
| «Termina la reproducción antes de actualizar.» | Stop the video and try again. |
| «Cierra las demás ventanas de HerreraTV antes de actualizar.» | Close other copies of the app. |
| «Windows no ha permitido abrir el instalador…» | Download the new version from GitHub and install it by hand. |

## Reset HerreraTV

To start from scratch, close HerreraTV and delete
`%LOCALAPPDATA%\io.github.herrera99.herreratv`. **This erases your sources, favorites, lists
and history.**
