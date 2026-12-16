<p align="center"><img src="assets/logo.svg" width="104" alt="HerreraTV"></p>

# HerreraTV Desktop

[English](README.md) · **Español** · [Plan de desarrollo](docs/ROADMAP.md) · [Estado de las funciones](docs/FEATURES.md)

Reproductor de código abierto para **televisión en directo, películas y series** en Windows 11.
Cada dispositivo se conectará directamente a tu proveedor. Sin cuenta de HerreraTV,
publicidad ni telemetría. Tendrás que aportar tus propias fuentes autorizadas.

[Descargar la última versión](https://github.com/HERRERA99/HerreraTV/releases/latest) · [Cambios](https://github.com/HERRERA99/HerreraTV/releases)

Conecta una cuenta Xtream Codes o una lista M3U (URL o archivo), explora canales, películas y series, y reprodúcelos con libmpv. Los favoritos, el historial, el progreso y las recomendaciones se quedan en tu equipo.

![Inicio de HerreraTV en Windows](assets/desktop.jpg)

## Instalar y actualizar

Descarga `HerreraTV_<versión>_x64-setup.exe` de la última versión y ábrelo. Se instala solo para
tu usuario, sin permisos de administrador. El instalador no lleva un certificado de Windows, así
que SmartScreen puede avisar la primera vez. Comprueba que el archivo viene de este repositorio
antes de pulsar **Más información → Ejecutar de todas formas**.

A partir de ahí la aplicación se actualiza sola: cada cambio del proyecto se publica como una
versión nueva. Busca versiones nuevas en GitHub al abrirse y cada seis horas, las descarga cuando
no estás reproduciendo nada y las instala al reiniciar o cerrar. Se conservan la biblioteca y los
ajustes. En **Ajustes → Actualizaciones** puedes ver el estado o desactivarlo. Si tienes una copia
anterior a la primera versión publicada, instala esta a mano una vez. [Cómo se verifican las
actualizaciones](docs/adr/0009-updates.md).

El instalador generado con `pnpm build` también incluye libmpv y FFmpeg (para enviar la pantalla a la TV). Si vas a ejecutar el proyecto desde el código fuente, descarga ambos con `./scripts/prepare-player.ps1`; sin ellos, HerreraTV busca FFmpeg en el `PATH`. Para probar sin una cuenta real, añade `-WithFixture` (requiere FFmpeg), inicia `node scripts/live-player.mjs` y conecta por Xtream Codes a `http://127.0.0.1:18421` con usuario y contraseña `demo`.

## Primer uso

1. En **Xtream Codes**, elige un nombre local e introduce el servidor con protocolo y puerto, el usuario y la contraseña de tu proveedor. Si tienes un enlace completo de lista, selecciona **URL M3U**. También puedes abrir un archivo M3U o M3U8 con canales HTTP o HTTPS.
2. Pulsa **Conectar y guardar**. En **En directo**, elige una categoría, busca un canal y pulsa Intro. En **Ajustes → Mis fuentes** puedes activar varias listas y cuentas a la vez. Al iniciar se actualiza cada fuente activa que lleve 24 horas sin actualizarse.
3. En **Películas** y **Series**, filtra por género, idioma, año, nota, calidad o estado y elige el orden. Pulsa una portada para abrir su ficha.
4. En una serie, elige la temporada y pulsa un episodio. Al salir del reproductor vuelves a la ficha. Pulsa **Volver**, Esc o Alt + ← para recuperar la búsqueda y la posición en el catálogo.

## Addons de Stremio

Desde **Ajustes → Añadir fuente → Addon de Stremio**, pega el enlace a `manifest.json`,
pulsa **Revisar addon** y comprueba sus funciones antes de instalarlo. Puedes activar
varios addons para combinar catálogos, fichas, reproducción y subtítulos.

Se importa la página inicial de hasta 24 catálogos compatibles por addon. También
puedes instalar un proveedor que solo ofrezca streams. Al reproducir una película o
un episodio, sus enlaces aparecen junto a las versiones de tus cuentas y listas.
Si falta el ID de IMDb, busca el título en Cinemeta y confirma la coincidencia o
escribe el ID (por ejemplo, `tt0944947`). La elección se guarda en el dispositivo.
Puedes cambiarla y ajustar la temporada y el episodio antes de elegir fuente.

Los addons activos reciben el identificador de la película o episodio. La búsqueda
por nombre envía el texto a Cinemeta. Elige un enlace HTTP(S) directo (incluidos
los que resuelva tu addon con Debrid) o un torrent. El progreso se comparte con
la versión IPTV. Los torrents se descargan en una carpeta temporal y exponen tu IP
a otros participantes. La disponibilidad depende de los pares conectados. Usa
fuentes de confianza y comprueba que tienes permiso para reproducir el contenido.

## Elegir fuente

Si hay más de una forma de reproducir un título, al pulsar **Reproducir** eliges entre
todas. Junto a cada enlace verás su estado:

- **Disponible**, **Lento**, **No responde**, **Enlace caído**, **Acceso rechazado** o **No es un vídeo**. La aplicación pide el principio del archivo y cierra la conexión. Que responda no garantiza que el contenido sea el correcto.
- **Semillas** en los torrents, según los datos del addon. No se comprueban.
- **Sin comprobar** en los enlaces que prepara el propio addon, como los de Debrid, porque abrirlos puede añadirlos a tu cuenta. Pulsa **Comprobar enlaces** si quieres hacerlo.

Cada cuenta se comprueba de una en una para respetar su límite de conexiones. Si un
enlace falla al reproducir, pulsa **Elegir otra fuente**. El que ha fallado queda marcado.

## Qué puedes hacer

- **Nombres.** Se limpian prefijos como `VOD:` y etiquetas como `[1080p HEVC]`. El nombre original sigue disponible en la búsqueda y al elegir la versión.
- **Biblioteca conjunta.** Cada canal, película, serie o episodio coincidente aparece una vez. Pulsa **S** en directo para cambiar de fuente. En películas y episodios se elige al reproducir. El progreso y los favoritos se comparten entre versiones. Al actualizar se mantiene activa la última cuenta seleccionada.

- **[Canales](assets/channels.jpg).** Cada canal aparece una sola vez aunque la lista lo repita en varias calidades. Verás su país, el programa que se emite ahora, cuánto le queda y el siguiente. La guía se actualiza sola cada seis horas si tu proveedor la ofrece.
- **[Guía](assets/guide.jpg).** Todos los canales por horas, desde hace tres horas hasta las próximas 36, con tu hora local. Pulsa Intro para ver el canal. Si un canal muestra los programas de otro, pulsa **Corregir guía** y elige el correcto. El cambio se conserva al actualizar las fuentes y puedes deshacerlo.
- **Cambio automático de fuente.** Si una fuente se corta, se para o está a punto de quedarse sin datos, la reproducción sigue con otra. Pulsa S para elegirla tú o para desactivar el cambio.
- **Estado de la emisión.** Pulsa I para ver la velocidad de descarga, la reserva, el bitrate, las imágenes perdidas, los códecs y los cortes. El icono de cobertura resume el estado.
- **Fichas de [película](assets/movie.jpg) y [serie](assets/series.jpg).** Reúnen valoración, reparto, imágenes, datos técnicos, otras versiones, títulos parecidos y enlaces a IMDb y TMDB. El tráiler se ve sin salir de la ficha y no cuenta en el historial. Pulsa un nombre para buscar más títulos suyos.
- **Mando desde el móvil.** Actívalo en Ajustes y escanea el código QR con un móvil de la misma red, sin instalar nada. Busca canales, películas o series, elige un episodio o una versión IPTV y controla la reproducción y el volumen. Puedes quitar el acceso cuando quieras, y al cerrar HerreraTV se apaga. La conexión no va cifrada, así que úsalo solo en una red de confianza.
- **Idiomas con bandera.** Salen de los datos del proveedor o del nombre del título. **Comprobar idiomas** abre el archivo un momento y lee sus pistas reales de audio y subtítulos.
- **Recomendaciones.** Se calculan en tu equipo a partir de lo que ves y guardas. No se envía nada.
- **Historial.** Borra un título, un tipo de contenido o todo. También puedes quitar un título de Continuar viendo o marcarlo como visto.

Las capturas usan el proveedor de prueba.

![Reproductor con el estado de la emisión y las fuentes del canal](assets/player.jpg)

| Tecla | Acción |
|---|---|
| Espacio o K | Pausar o continuar |
| ← / → | Cambiar de canal o saltar diez segundos |
| ↑ / ↓ o rueda del ratón | Ajustar volumen |
| M | Silenciar o recuperar sonido |
| F o doble clic | Alternar pantalla completa |
| C | Audio y subtítulos |
| I | Estado de la emisión |
| S | Fuentes del canal |
| G | Programación del canal |
| N | Siguiente episodio o canal |
| Retroceso | Volver al canal anterior |
| Esc | Cerrar el panel, salir de pantalla completa o volver |

En la **Guía**, usa ← / → para cambiar de programa, ↑ / ↓ para cambiar de canal, Re Pág y Av Pág para avanzar más rápido, Inicio para volver a ahora, Intro para ver el canal y C para corregir su guía.

También funcionan las teclas multimedia del teclado. En las listas usa Tab para cambiar de columna, las flechas para moverte, Inicio y Fin para saltar a los extremos e Intro para elegir. En el resto de pantallas las flechas llevan al control más cercano, y un mando de juegos hace lo mismo con la cruceta o la palanca izquierda, A para aceptar y B para volver. Los datos se guardan en `%LOCALAPPDATA%\io.github.herrera99.herreratv\library.sqlite3`. Windows protege las credenciales y las URL de reproducción. Los títulos, favoritos e historial se guardan en claro. Evita compartir la base de datos. Cada versión puede convertirla a un formato que las anteriores no pueden abrir, así que no se puede volver atrás.

Después de estabilizar escritorio, abordaremos Google TV y después Android móvil.
La TV podrá configurarse desde el navegador del móvil o PC mediante un QR temporal,
si el dispositivo permite una vinculación segura. El PC podrá apagarse al terminar.

## Desarrollo en Windows 11 x64

Desde la raíz, revisa [el script de preparación](scripts/setup.ps1) antes de ejecutarlo.
Puede instalar herramientas que falten. Comprueba también las herramientas de C++ de Visual Studio y WebView2.

```powershell
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
./scripts/prepare-player.ps1
pnpm dev
```

Si ya tienes el entorno preparado, instala las dependencias con `pnpm install --frozen-lockfile`.
Usa `pnpm check` para las comprobaciones locales, `pnpm build:web` para la interfaz
y `pnpm build` para el instalador de Windows.

Las banderas son de [country-flag-icons](https://gitlab.com/catamphetamine/country-flag-icons) (MIT).

[Especificación](docs/SPECIFICATION.md) · [Diseño](docs/DESIGN.md) · [Arquitectura](docs/adr/README.md) · [Contribuir](CONTRIBUTING.md) · [Seguridad](SECURITY.md) · [GPL-3.0-or-later](LICENSE)
