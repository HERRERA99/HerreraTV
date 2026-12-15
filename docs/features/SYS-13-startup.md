# SYS-13 — Animated startup

| | |
|---|---|
| **Phase** | Planned desktop work |
| **Status** | Done |
| **Cost** | — |
| **Crates / areas** | UI shell, local store |
| **Depends on** | SYS-01 |
| **Related ADRs** | [0003](../adr/0003-sqlite-storage.md) |

## 1. Goal

Show HerreraTV from the first frame and explain a slow or failed launch.

## 2. Behaviour

The mark is part of `index.html`, so it appears before any script runs. It scales in once. As
soon as the accounts load, the first screen is drawn below it and the mark fades in 0.18 s. The
mark lets clicks and keys through and never takes the focus.

A launch longer than 1.8 s adds "Abriendo tu biblioteca…". After 10 s it explains that a large
library may take minutes after an update. A failure shows the reason with **Reintentar**
focused. Trying again keeps the window open. A downloaded [update](SYS-11-updates.md) is
offered there too, because it may be what fixes the launch.

The library now opens outside the window thread. The window stays responsive during a
migration, and a failed attempt can be repeated.

With reduced motion the mark appears and disappears without moving, and the line that marks
progress is hidden. The texts stay.

## 3. API surface

No new commands. The first command that needs the library opens it and the others wait.

## 4. Error states

| Situation | What the user sees | What the system does |
|---|---|---|
| Library locked, damaged or full disk | The reason and **Reintentar** | Forgets the failure and opens it again on request |

## 5. Acceptance criteria

- [x] AC-1: Fast launch, about half a second to the first screen. Measured in the Windows debug
  build with reduced motion on and off.
- [x] AC-2: Slow launch with a locked library, with reduced motion on and off.
- [x] AC-3: Tab reaches the first screen while the mark still fades, at the same moment as with
  reduced motion. Measured in the real window, plus a UI test.
- [x] AC-4: A failed launch recovers with **Reintentar**. Rust test, UI test and real window.

## 6. Resource impact

None after the first screen. The mark leaves the document.

## 7. Out of scope

A separate splash window, sound and a minimum display time.

## 8. Open questions

- None.
