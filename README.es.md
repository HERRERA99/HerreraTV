<p align="center">
  <img src="assets/banner.svg" alt="HerreraTV" width="720">
</p>

<p align="center">
  <strong>Tus listas, tu tele, la mejor imagen.</strong><br>
  Reproductor IPTV de código abierto con estilo Netflix para Windows: la mejor imagen con el
  menor consumo, y capaz de enviar cualquier stream a tu Smart TV por DLNA.
</p>

<p align="center">
  <a href="LICENSE"><img alt="Licencia: GPL-3.0-or-later" src="https://img.shields.io/badge/licencia-GPL--3.0--or--later-blue"></a>
  <a href="https://github.com/HERRERA99/HerreraTV/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/HERRERA99/HerreraTV/actions/workflows/ci.yml/badge.svg"></a>
  <img alt="Estado: pre-alfa" src="https://img.shields.io/badge/estado-pre--alfa-orange">
  <img alt="Plataforma: Windows" src="https://img.shields.io/badge/plataforma-Windows-lightgrey">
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

- 📺 **Interfaz estilo Netflix**: portada destacada, filas horizontales y vistas previas en
  directo.
- 🎞️ **La mejor imagen posible**: reproducción con [libmpv](https://mpv.io), decodificación
  por hardware, HDR y escalado de alta calidad. Reproduce prácticamente cualquier formato:
  HLS, MPEG-TS, DASH, RTMP, RTSP…
- 🪶 **Ligera por defecto**: perfiles de reproducción (Eficiencia, Equilibrado, Máxima
  calidad), interfaz en reposo mientras ves la tele y modo bandeja sin interfaz cargada.
- 📡 **Enviar a la tele por DLNA**, sin instalar nada en ella. Funciona con sistemas
  cerrados como VIDAA, Tizen o webOS. Un concentrador de streams mantiene la reproducción
  en la tele aunque el proveedor se corte, y la tele también puede navegar por HerreraTV
  como servidor multimedia.
- 🗂️ **Tus fuentes, tus reglas**: M3U/M3U8 por URL, por archivo o con canales añadidos a
  mano, y Xtream Codes opcional. Siempre se guarda una copia local, así que nada se rompe
  si una lista desaparece.
- 🗓️ **Guía EPG**, recordatorios, grabación y timeshift.
- 🎬 **Películas y series**, con carátulas opcionales de TMDB.
- 📱 **El móvil como mando**, o para ver los canales en casa. Más adelante: servidor en
  casa y bot de Telegram para verlos fuera, a través de una VPN.
- ⌨️🎮 Se maneja entera con **teclado o mando**.
- 🔒 **Privada por diseño**: sin cuentas ni telemetría; todo se queda en tu equipo.

Todo el alcance está en la [especificación](docs/SPECIFICATION.md) (en inglés).

## 🗺️ Hoja de ruta

| Versión | Hito |
|---|---|
| v0.1 | **Base usable en el PC**: fuentes, biblioteca, búsqueda, favoritos, reproductor libmpv y perfiles de reproducción |
| v0.2 | Tele estable: concentrador de streams, enviar a la tele, servidor DLNA y modo bandeja |
| v0.3 | El móvil como mando (API local, emparejamiento, mando web, ver en el móvil en casa) |
| v0.4 | Guía EPG y recordatorios |
| v0.5 | Grabación y timeshift |
| v0.6 | Reproductor avanzado: PiP, multivista, fuentes de respaldo, HDR y cambio de frecuencia |
| v0.7 | Películas y series, Xtream Codes y TMDB |
| v0.8 | Filas inteligentes, salud de canales y pulido |
| v1.0 | App de PC completa y estable |
| v1.1 | Servidor en casa, acceso remoto por VPN y bot de Telegram |

## 🧱 Tecnologías

Rust · Tauri 2 · React + TypeScript · libmpv · ffmpeg · SQLite · axum · DLNA/UPnP

## 🛠️ Compilar desde el código

En Windows 11 (Windows 10 22H2 sin soporte garantizado), desde la raíz del repositorio:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1   # instala o comprueba los requisitos
pnpm dev                                                      # arranca la app con recarga en caliente
pnpm build                                                    # genera el instalador de Windows
```

El script se encarga de Rust, Node.js, pnpm, las herramientas de C++ de Visual Studio y
WebView2. Todos los comandos y el flujo de ramas están en la
[guía de contribución](CONTRIBUTING.md#development-setup) (en inglés).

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
