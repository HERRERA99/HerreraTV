# The player

[User guide](README.md) · Previous: [Movies and series](movies-and-series.md) · Next: [Your library](library.md)

![The player with the stream panel and the sources of a channel](../../assets/player.jpg)

HerreraTV plays with **libmpv**, the engine of the mpv player, using the graphics card to
decode video. The controls hide after three seconds of playback and come back when you move the
mouse or press a key.

## Controls

| Key | Action |
|---|---|
| Space or K | Pause or continue |
| ← / → | Previous or next channel, or jump ten seconds back or forward |
| ↑ / ↓ or mouse wheel | Volume |
| M | Mute or unmute |
| F or double click | Fullscreen |
| C | Audio and subtitles |
| I | Stream panel |
| S | Sources of the channel |
| G | Schedule of the channel |
| N | Next episode or channel |
| Backspace | Previous channel |
| Esc | Close the panel, leave fullscreen or go back |

Media keys (play, pause, next, previous) work too. The bottom bar has a button for every key.
Movies and episodes show a seek bar; live channels show the progress of the current programme
and what comes next.

## Audio and subtitles

Press **C** to choose the audio track and subtitles among those of the file. HerreraTV:

- starts with your **Idioma preferido** and your **Subtítulos** choice from
  [Settings](settings.md#preferences),
- remembers the tracks you choose for each title,
- keeps the language you chose until the app closes.

## Stream panel

Press **I** to see how the stream is doing. The panel stays open while the controls hide.

| Item | Meaning |
|---|---|
| Health icon | Green: stable. Amber: tight. Red: failing. The title says why, such as *Reserva casi vacía*. |
| **Descarga** | Download speed over the last minute, and the speed the stream needs. |
| **Reserva** | Seconds of video already downloaded, over the last minute. |
| **Imagen**, **Fluidez** | Resolution and frames shown and dropped. |
| **Vídeo**, **Audio** | Codecs and bitrates. |
| **Descodificación** | Whether the graphics card decodes the video. |
| **Sincronía**, **Cortes** | Audio/video sync and interruptions. |
| **Recibido**, **Fuente** | Data received, uptime and the source in use. |
| **Cambios de fuente** | How many times the [automatic change of source](live-tv.md#automatic-change-of-source) acted. |

The coverage icon in the bottom bar summarizes the same health at a glance.

## Progress

Progress is saved regularly and when you pause, stop or close the app. Closing credits count as
watched. A movie interrupted by the network resumes at the same point.
