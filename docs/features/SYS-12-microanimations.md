# SYS-12 — Microanimations

| | |
|---|---|
| **Phase** | Planned desktop work |
| **Status** | Done |
| **Cost** | — |
| **Crates / areas** | UI |
| **Depends on** | — |
| **Related ADRs** | |

## 1. Goal

Confirm navigation and actions with short movements that never make anyone wait.

## 2. Behaviour

| Where | Movement | Length |
|---|---|---|
| Sections and title pages | Fade and rise 7 px | 0.18 s |
| Navigation marker | Grows from the center | 0.18 s |
| My List, favorites and watched marks | The icon springs when saved and settles when removed | 0.26 s / 0.16 s |
| Player panels, dialogs and gallery | Enter and leave | 0.14–0.22 s |
| Buttons | Shrink slightly while pressed | 0.12 s |

`motion.css` holds the rules and loads last. Only `opacity` and `transform` move. Nothing
animates while scrolling and nothing covers the video.

`Presence` keeps a closing panel on screen for 160 ms. The panel is inert from the first moment
and the focus returns at once to the control that opened it, so the next key already works.
Saving no longer disables the button, which used to drop the focus. Confirmations in Settings
and in the history keep it too.

Reduced motion removes all of it. Panels close immediately. Loading indicators change their
opacity instead of turning.

## 3. API surface

None.

## 4. Error states

None of its own. Icons move only after a change, never when a page first appears.

## 5. Acceptance criteria

- [x] AC-1: Navigation and favorites with keyboard and pointer, in both motion settings. Real
  window, plus UI tests.
- [x] AC-2: The focus and its ring return after closing the audio and settings panels of the
  player, in both motion settings. Real window, plus UI tests.
- [x] AC-3: A key pressed while a panel closes reaches the player. Real window.

## 6. Resource impact

Compositor work for less than 0.3 s after each action.

## 7. Out of scope

Page transitions shared between elements, parallax and animated backgrounds.

## 8. Open questions

- None.
