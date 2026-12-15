# LIB-22 — Integrated trailers

| | |
|---|---|
| **Phase** | Planned desktop work |
| **Status** | Done |
| **Cost** | — until opened, M while playing |
| **Crates / areas** | Title page, content security policy |
| **Depends on** | LIB-15, LIB-16 |
| **Related ADRs** | [0008](../adr/0008-local-api.md) |

## 1. Goal

Watch the trailer of a movie or series without leaving its page.

## 2. Behaviour

**Tráiler** appears when the provider supplies a YouTube identifier. It opens a dialog with the
YouTube player in its privacy-enhanced domain. Nothing loads from YouTube before that.

The controls above the video have the focus: pause (K), mute (M) and close (Escape). The arrow
keys jump ten seconds. The menus and the fullscreen button of YouTube work with the pointer.
The keyboard always returns to the controls of the application.

The dialog closes at the end of the video. Closing it returns to the title and to the
**Tráiler** button. A trailer never reaches the history, the progress or the recommendations.

## 3. API surface

No new commands. `open_link` still opens the trailer in the browser when it cannot play here.
The content security policy allows frames from `https://www.youtube-nocookie.com` only. The
page exchanges messages with that frame and runs no script from YouTube.

## 4. Error states

| Situation | What the user sees | What the system does |
|---|---|---|
| Invalid identifier | "Este tráiler ya no existe o es privado" | Loads nothing |
| Removed, private or not embeddable | The reason and **Abrir en YouTube** | Removes the frame |
| No connection or no answer | The reason, **Reintentar** and **Abrir en YouTube** | Gives up 5 s after the frame loads, or after 12 s |

YouTube reports the same code for a video that is gone and for one that cannot be embedded, so
one message covers both.

## 5. Acceptance criteria

- [x] AC-1: Open, pause, jump, mute and close with the keyboard. UI test and real window, with a
  real video.
- [x] AC-2: The focus returns to **Tráiler**. UI test and real window.
- [x] AC-3: A missing video and a lost connection offer a way forward. UI test and real window.
- [x] AC-4: No playback, progress or watched command is sent. UI test, and the history of the
  real window stays without the title.

## 6. Resource impact

The frame exists only while the dialog is open. It uses the network and memory of a YouTube page.

## 7. Out of scope

Automatic previews, other video sites, looking for a trailer that the provider does not supply.

## 8. Open questions

- None.
