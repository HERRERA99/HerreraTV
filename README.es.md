<div align="center">

<img src="assets/logo.svg" width="112" alt="Logotipo de HerreraTV">

# HerreraTV

**Reproductor de código abierto para Windows: televisión en directo, películas y series de tus propias fuentes.**

Sin cuenta de HerreraTV. Sin publicidad. Sin telemetría.

[![Última versión](https://img.shields.io/github/v/release/HERRERA99/HerreraTV?label=versi%C3%B3n&color=c8102e)](https://github.com/HERRERA99/HerreraTV/releases/latest)
[![CI](https://github.com/HERRERA99/HerreraTV/actions/workflows/ci.yml/badge.svg)](https://github.com/HERRERA99/HerreraTV/actions/workflows/ci.yml)
[![Plataforma: Windows 11](https://img.shields.io/badge/plataforma-Windows%2011%20x64-0078d4)](docs/adr/0006-platforms.md)
[![Licencia: GPL-3.0-or-later](https://img.shields.io/badge/licencia-GPL--3.0--or--later-blue)](LICENSE)

[English](README.md) · **Español**

[**⬇ Descargar para Windows**](https://github.com/HERRERA99/HerreraTV/releases/latest) ·
[Funciones](#funciones) ·
[Primeros pasos](#primeros-pasos) ·
[Plan de desarrollo](docs/ROADMAP.md) ·
[Contribuir](CONTRIBUTING.md)

<img src="assets/desktop.jpg" alt="Inicio de HerreraTV en Windows" width="900">

</div>

## Qué es

HerreraTV se conecta a una cuenta **Xtream Codes**, a una **lista M3U** (URL o archivo) o a
**addons de Stremio** y los convierte en una sola biblioteca de canales, películas y series que
se reproducen con [libmpv](https://mpv.io/). Los favoritos, el historial, el progreso y las
recomendaciones se calculan y se guardan en tu equipo. No se envía nada a un servidor de
HerreraTV, porque no existe.

> [!IMPORTANT]
> HerreraTV **no incluye listas, canales ni contenido**. Tendrás que aportar tus propias fuentes autorizadas.

## Funciones

|  |  |
|---|---|
| [<img src="assets/channels.jpg" alt="En directo">](assets/channels.jpg) **En directo**, con grupos, banderas por país y lo que se emite ahora. | [<img src="assets/guide.jpg" alt="Guía de programación">](assets/guide.jpg) **Guía** desde hace tres horas hasta las próximas 36, con corrección manual de canales. |
| [<img src="assets/movie.jpg" alt="Ficha de película">](assets/movie.jpg) **Fichas de películas** con valoración, reparto, idiomas, datos técnicos y otras versiones. | [<img src="assets/series.jpg" alt="Ficha de serie">](assets/series.jpg) **Fichas de series** con temporadas, episodios, reanudación y siguiente episodio. |

**Fuentes**

- 📡 **Xtream Codes, M3U y M3U8**, que se actualizan solas cada 24 horas.
- 🧩 **Addons de Stremio** para catálogos, fichas, enlaces directos (también Debrid), torrents y subtítulos.
- 🔀 **Biblioteca conjunta**: el mismo canal, película o episodio de varias fuentes aparece una vez y comparte favoritos y progreso.
- 🧹 **Nombres limpios**: se ocultan etiquetas como `VOD:` o `[1080p HEVC]`, pero se pueden seguir buscando.

**Reproducción**

- ▶️ **libmpv** con pistas de audio, subtítulos, saltos y decodificación por hardware.
- 🛟 **Cambio automático de fuente** si una emisión en directo se corta o está a punto de hacerlo.
- 🔎 **Selector de fuente** que comprueba cada enlace antes de reproducirlo.
- 📊 **Estado de la emisión** con velocidad, reserva, bitrate, imágenes por segundo, imágenes perdidas y cortes.
- 📺 **Enviar a la TV** de tu red como servidor multimedia DLNA.

**Biblioteca y descubrimiento**

- ⭐ Favoritos, listas personales, historial con borrado parcial, vistos y Continuar viendo.
- 🧭 Filtros por género, idioma, año, nota, calidad y estado, con seis órdenes.
- 💡 Recomendaciones calculadas en tu equipo a partir de lo que ves y guardas.
- ⚽ Deportes en directo y próximos, sacados de tus guías de programación.
- 👥 Perfiles locales, modo invitado y episodios sin spoilers hasta que los veas.
- 🎬 Tráileres dentro de la ficha, que no cuentan en el historial.

**Control**

- 📱 **Mando desde el móvil**, en el navegador de un móvil de la misma red y vinculado con un código QR. Desactivado por defecto.
- ⌨️ Navegación completa con teclado, teclas multimedia y **mando de juegos**.

Consulta el [estado de las funciones](docs/FEATURES.md) para ver en qué punto está cada una.

## Primeros pasos

### Instalar

1. Descarga `HerreraTV_<versión>_x64-setup.exe` de la [última versión](https://github.com/HERRERA99/HerreraTV/releases/latest).
2. Ábrelo. Se instala solo para tu usuario, sin permisos de administrador.

> [!WARNING]
> El instalador no lleva un certificado de firma de Windows, así que SmartScreen puede avisar
> la primera vez. Comprueba que el archivo viene de este repositorio antes de pulsar
> **Más información → Ejecutar de todas formas**.

### Actualizaciones

La aplicación se actualiza sola. Cada cambio del proyecto se publica como una versión firmada
nueva. HerreraTV consulta GitHub al abrirse y cada seis horas, descarga la actualización cuando
no estás reproduciendo nada y la instala al reiniciar o cerrar. Se conservan la biblioteca y los
ajustes. En **Ajustes → Actualizaciones** puedes ver el estado o desactivarlo.
[Cómo se verifican las actualizaciones](docs/adr/0009-updates.md).

### Primer uso

1. En **Xtream Codes**, elige un nombre local e introduce el servidor con protocolo y puerto, el
   usuario y la contraseña de tu proveedor. Si tienes un enlace completo de lista, selecciona
   **URL M3U**. También puedes abrir un archivo M3U o M3U8 con canales HTTP o HTTPS.
2. Pulsa **Conectar y guardar**. En **En directo**, elige una categoría, busca un canal y pulsa
   Intro. En **Ajustes → Mis fuentes** puedes activar varias listas y cuentas a la vez.
3. En **Películas** y **Series**, filtra y ordena el catálogo y pulsa una portada para abrir su ficha.
4. En una serie, elige la temporada y pulsa un episodio. Pulsa **Volver**, Esc o Alt + ← para
   recuperar la búsqueda y la posición en el catálogo.

### Addons de Stremio

Desde **Ajustes → Añadir fuente → Addon de Stremio**, pega el enlace a `manifest.json`, pulsa
**Revisar addon** y comprueba sus funciones antes de instalarlo. Se importa la página inicial de
hasta 24 catálogos compatibles por addon. Al reproducir una película o un episodio, sus enlaces
aparecen junto a las versiones de tus cuentas y listas.

Si falta el ID de IMDb, busca el título en Cinemeta y confirma la coincidencia o escribe el ID
(por ejemplo, `tt0944947`). La búsqueda envía el texto a Cinemeta y la elección se guarda en tu
equipo.

> [!CAUTION]
> Los torrents se descargan en una carpeta temporal y **exponen tu IP a otros participantes**.
> Usa addons de confianza y comprueba que tienes permiso para reproducir el contenido.

### Elegir fuente

Si hay más de una forma de reproducir un título, al pulsar **Reproducir** eliges entre todas.
Junto a cada enlace verás su estado: **Disponible**, **Lento**, **No responde**, **Enlace caído**,
**Acceso rechazado** o **No es un vídeo**. La aplicación pide el principio del archivo y cierra la
conexión, de una en una por cuenta para respetar su límite. Que responda no garantiza que el
contenido sea el correcto.

- Los torrents muestran las **semillas** según el addon, sin comprobar.
- Los enlaces que prepara el propio addon, como los de Debrid, se comprueban solo con
  **Comprobar enlaces**, porque abrirlos puede añadirlos a tu cuenta.
- Si un enlace falla al reproducir, **Elegir otra fuente** vuelve a la lista con ese enlace marcado.

## Atajos de teclado

<details>
<summary><b>Reproductor</b></summary>

| Tecla | Acción |
|---|---|
| <kbd>Espacio</kbd> o <kbd>K</kbd> | Pausar o continuar |
| <kbd>←</kbd> / <kbd>→</kbd> | Cambiar de canal o saltar diez segundos |
| <kbd>↑</kbd> / <kbd>↓</kbd> o rueda del ratón | Ajustar volumen |
| <kbd>M</kbd> | Silenciar o recuperar sonido |
| <kbd>F</kbd> o doble clic | Alternar pantalla completa |
| <kbd>C</kbd> | Audio y subtítulos |
| <kbd>I</kbd> | Estado de la emisión |
| <kbd>S</kbd> | Fuentes del canal |
| <kbd>G</kbd> | Programación del canal |
| <kbd>N</kbd> | Siguiente episodio o canal |
| <kbd>Retroceso</kbd> | Volver al canal anterior |
| <kbd>Esc</kbd> | Cerrar el panel, salir de pantalla completa o volver |

También funcionan las teclas multimedia del teclado.

</details>

<details>
<summary><b>Guía</b></summary>

| Tecla | Acción |
|---|---|
| <kbd>←</kbd> / <kbd>→</kbd> | Programa anterior o siguiente |
| <kbd>↑</kbd> / <kbd>↓</kbd> | Canal anterior o siguiente |
| <kbd>Re Pág</kbd> / <kbd>Av Pág</kbd> | Avanzar más rápido |
| <kbd>Inicio</kbd> | Volver a ahora |
| <kbd>Intro</kbd> | Ver el canal |
| <kbd>C</kbd> | Corregir la guía del canal |

</details>

<details>
<summary><b>Resto de pantallas</b></summary>

- En las listas usa <kbd>Tab</kbd> para cambiar de columna, las flechas para moverte,
  <kbd>Inicio</kbd> y <kbd>Fin</kbd> para saltar a los extremos e <kbd>Intro</kbd> para elegir.
- En el resto de pantallas las flechas llevan al control más cercano.
- Un mando de juegos hace lo mismo con la cruceta o la palanca izquierda, **A** para aceptar y **B** para volver.
- <kbd>Esc</kbd> o <kbd>Alt</kbd> + <kbd>←</kbd> vuelve de una ficha al catálogo filtrado.

</details>

## Privacidad y datos

- **Sin cuenta, publicidad ni telemetría.** HerreraTV solo se conecta a tus fuentes, a los
  addons que instales, a Cinemeta cuando buscas en él, a YouTube cuando ves un tráiler y a
  GitHub para buscar actualizaciones.
- **Tu biblioteca se queda en tu equipo**, en
  `%LOCALAPPDATA%\io.github.herrera99.herreratv\library.sqlite3`.
- **Windows protege las credenciales y las URL de reproducción.** Los títulos, favoritos e
  historial se guardan en claro, así que evita compartir la base de datos.
- **No se puede volver atrás**: cada versión puede convertir la base de datos a un formato que
  las anteriores no pueden abrir.
- **El mando del móvil no va cifrado.** Úsalo solo en una red de confianza.

<div align="center">

<img src="assets/player.jpg" alt="Reproductor con el estado de la emisión y las fuentes del canal" width="900">

<sub>Las capturas usan el proveedor de prueba.</sub>

</div>

## Plan de desarrollo

Primero va Windows 11. Cuando el escritorio sea estable, llegará **Google TV** y después
**Android móvil**. La TV podrá configurarse desde el navegador del móvil o del PC con un QR
temporal, si el dispositivo permite una vinculación segura, y el PC podrá apagarse al terminar.

Sigue el [plan de desarrollo](docs/ROADMAP.md), el [estado de las funciones](docs/FEATURES.md)
y las [funciones previstas](docs/PLANNED-FEATURES.md).

## Desarrollo

### Tecnologías

[Tauri 2](https://tauri.app/) · [React 19](https://react.dev/) · [Rust](https://www.rust-lang.org/) ·
[libmpv](https://mpv.io/) · [SQLite](https://sqlite.org/) · [FFmpeg](https://ffmpeg.org/)

Los [registros de decisiones de arquitectura](docs/adr/README.md) explican por qué.

### Estructura del repositorio

```text
apps/desktop/          Aplicación Tauri: interfaz React (src/) y núcleo Rust (src-tauri/)
crates/htv-core/       Modelo y almacenamiento: fuentes, analizadores, biblioteca, guía, búsqueda
crates/htv-player/     Reproducción con libmpv, sondeo y cambio de fuente
crates/htv-api/        Órdenes y consultas portables de la aplicación (API local)
scripts/               Preparación, reproductor, proveedor de prueba y publicación
docs/                  Especificación, diseño, plan, fichas de funciones y ADR
```

### Compilar desde el código

Necesitas Windows 11 x64, Git, Rust, Node.js 24 o posterior, pnpm, las herramientas de C++ de
Visual Studio y WebView2. Revisa antes [el script de preparación](scripts/setup.ps1): comprueba
todo esto e instala lo que falte.

```powershell
git clone https://github.com/HERRERA99/HerreraTV.git
cd HerreraTV
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
./scripts/prepare-player.ps1
pnpm dev
```

`prepare-player.ps1` descarga libmpv y FFmpeg. Sin ellos, HerreraTV busca FFmpeg en el `PATH`.
Si ya tienes el entorno preparado, instala las dependencias con `pnpm install --frozen-lockfile`.

| Orden | Qué hace |
|---|---|
| `pnpm dev` | Abre la aplicación con recarga en caliente |
| `pnpm check` | Formato, lint, tipos y pruebas de TypeScript y Rust |
| `pnpm build:web` | Compila la interfaz |
| `pnpm build` | Genera el instalador de Windows con libmpv y FFmpeg |

### Probar sin una cuenta real

```powershell
./scripts/prepare-player.ps1 -WithFixture   # requiere FFmpeg
node scripts/live-player.mjs
```

Después conecta por Xtream Codes a `http://127.0.0.1:18421` con usuario y contraseña `demo`.

## Contribuir

Las contribuciones son bienvenidas, en español o en inglés. Lee la [guía para
contribuir](CONTRIBUTING.md) antes de abrir una pull request: cada función parte de una
[ficha](docs/features/_TEMPLATE.md), los commits siguen
[Conventional Commits](https://www.conventionalcommits.org/) y el proyecto sigue un
[código de conducta](CODE_OF_CONDUCT.md).

- 🐛 [Informar de un error](https://github.com/HERRERA99/HerreraTV/issues/new?template=bug_report.yml)
- 💡 [Proponer una función](https://github.com/HERRERA99/HerreraTV/issues/new?template=feature_request.yml)
- 🔒 Informa de vulnerabilidades en privado, como indica la [política de seguridad](SECURITY.md)

No compartas nunca listas, URL ni credenciales de servicios de pago o piratas en issues, pull
requests o datos de prueba.

## Agradecimientos

- [mpv](https://mpv.io/) para la reproducción y [FFmpeg](https://ffmpeg.org/) para enviar vídeo a la TV.
- [Tauri](https://tauri.app/) para la aplicación de escritorio.
- Banderas de [country-flag-icons](https://gitlab.com/catamphetamine/country-flag-icons) (MIT).

## Licencia

HerreraTV es software libre, publicado bajo la [Licencia Pública General de GNU v3.0 o
posterior](LICENSE). Consulta [por qué esta licencia](docs/adr/0004-license-gpl3.md).
