<p align="center">
  <img src="assets/banner.svg" alt="HerreraTV" width="720">
</p>

<p align="center">
  <strong>Tus listas, tu tele, la mejor imagen.</strong><br>
  Reproductor IPTV de código abierto con estilo Netflix para Windows, macOS y Linux, capaz
  de enviar cualquier stream a tu Smart TV por DLNA.
</p>

<p align="center">
  <a href="LICENSE"><img alt="Licencia: GPL-3.0-or-later" src="https://img.shields.io/badge/licencia-GPL--3.0--or--later-blue"></a>
  <a href="https://github.com/HERRERA99/HerreraTV/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/HERRERA99/HerreraTV/actions/workflows/ci.yml/badge.svg"></a>
  <img alt="Estado: pre-alfa" src="https://img.shields.io/badge/estado-pre--alfa-orange">
  <img alt="Plataformas" src="https://img.shields.io/badge/plataformas-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey">
</p>

<p align="center">
  <a href="README.md">English</a> · <b>Español</b>
</p>

---

> [!WARNING]
> HerreraTV está en **desarrollo inicial** (fase 0). Todavía no hay ninguna versión
> publicada. Puedes seguir el progreso en el [registro de funcionalidades](docs/FEATURES.md)
> (en inglés).

## ✨ Características

- 📺 **Interfaz estilo Netflix**: portada destacada, filas horizontales, vistas previas en
  directo y perfiles.
- 🎞️ **La mejor imagen posible**: reproducción con [libmpv](https://mpv.io), decodificación
  por hardware y escalado de alta calidad. Reproduce prácticamente cualquier formato: HLS,
  MPEG-TS, DASH, RTMP, RTSP…
- 📡 **Enviar a la tele por DLNA**, sin instalar nada en ella. Funciona con sistemas
  cerrados como VIDAA, Tizen o webOS. La tele también puede navegar por HerreraTV como
  servidor multimedia.
- 🗂️ **Tus fuentes, tus reglas**: M3U/M3U8 por URL, por archivo o con canales añadidos a
  mano, y Xtream Codes opcional. Siempre se guarda una copia local, así que nada se rompe
  si una lista desaparece.
- 🗓️ **Guía EPG**, recordatorios, grabación y timeshift.
- 🎬 **Películas y series**, con carátulas opcionales de TMDB.
- 👨‍👩‍👧 **Perfiles** con PIN opcional y modo infantil.
- 📱 **El móvil como mando**, o para ver los canales en casa.
- ⌨️🎮 Se maneja entera con **teclado o mando**.
- 🔒 **Privada por diseño**: sin cuentas ni telemetría; todo se queda en tu equipo.

Todo el alcance está en la [especificación](docs/SPECIFICATION.md) (en inglés).

## 🗺️ Hoja de ruta

| Versión | Hito |
|---|---|
| v0.1 | **Base usable**: fuentes, biblioteca, búsqueda, favoritos y reproductor libmpv |
| v0.2 | Enviar a la tele y servidor DLNA |
| v0.3 | Guía EPG y recordatorios |
| v0.4 | Perfiles, PIN, modo infantil y mando de consola |
| v0.5 | Películas y series, Xtream Codes y TMDB |
| v0.6 | Grabación y timeshift |
| v0.7 | PiP, multivista, fuentes de respaldo y ajustes por canal |
| v0.8 | Mando y reproducción en el móvil |
| v0.9 | Filas inteligentes, salud de canales y pulido |
| v1.0 | Plugins y versión estable |

## 🧱 Tecnologías

Rust · Tauri 2 · React + TypeScript · libmpv · ffmpeg · SQLite · axum · DLNA/UPnP

## 🤝 Contribuir

¡Las contribuciones son bienvenidas! Lee antes la [guía de contribución](CONTRIBUTING.md)
y el [código de conducta](CODE_OF_CONDUCT.md). Puedes abrir issues en español o en inglés.

## ⚖️ Aviso legal

HerreraTV es **solo un reproductor**. No ofrece, aloja ni indexa canales, streams ni ningún
otro contenido, y no incluye listas de servicios de pago. Eres el único responsable de las
fuentes que añadas y de tener derecho a verlas en tu país. Las listas sugeridas solo apuntan
a emisiones públicas y gratuitas.

## 📄 Licencia

HerreraTV es software libre bajo la
[Licencia Pública General de GNU v3.0 o posterior](LICENSE).

© 2026 Aitor Angulo ([@HERRERA99](https://github.com/HERRERA99)) y colaboradores.
