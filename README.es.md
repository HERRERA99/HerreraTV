<p align="center"><img src="assets/logo.svg" width="104" alt="HerreraTV"></p>

# HerreraTV Desktop

[English](README.md) · **Español** · [Plan de desarrollo](docs/ROADMAP.md) · [Estado de las funciones](docs/FEATURES.md)

Reproductor de código abierto para **televisión en directo, películas y series** en Windows 11.
Cada dispositivo se conectará directamente a tu proveedor. Sin cuenta de HerreraTV,
publicidad ni telemetría. Tendrás que aportar tus propias fuentes autorizadas.

**Estado actual · 0.0.0**. Conecta una cuenta Xtream Codes o una lista M3U (URL o archivo), explora canales, películas y series, y reprodúcelos con libmpv. Guarda favoritos, historial y progreso en tu equipo. La guía EPG sigue pendiente y aún no hay una versión publicada.

![Inicio de HerreraTV en Windows](assets/desktop.jpg)

Antes de la primera ejecución, descarga el reproductor con `./scripts/prepare-player.ps1`. Para probar sin una cuenta real, añade `-WithFixture` (requiere FFmpeg), inicia `node scripts/live-player.mjs` y conecta por Xtream Codes a `http://127.0.0.1:18421` con usuario y contraseña `demo`.

## Qué vamos a construir

- **Directo** con Xtream Codes, URL M3U o archivo local, categorías, cambio de canal y guía.
- **Películas y series** con fichas, temporadas, episodios, pistas de audio y subtítulos.
- **Biblioteca local** con favoritos, búsqueda, historial y progreso al reanudar.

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

[Especificación](docs/SPECIFICATION.md) · [Diseño](docs/DESIGN.md) · [Arquitectura](docs/adr/README.md) · [Contribuir](CONTRIBUTING.md) · [Seguridad](SECURITY.md) · [GPL-3.0-or-later](LICENSE)
