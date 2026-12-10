# PLY-19 — Playback profiles

| | |
|---|---|
| **Phase** | 1 · v0.1 |
| **Status** | Draft |
| **Cost** | — (the profile itself is free; it controls costly features) |
| **Crates / areas** | `htv-player`, `htv-api`, `htv-core` (settings), UI (Settings, player menu) |
| **Depends on** | PLY-01, PLY-02, SYS-01, SYS-02, NET-01 |
| **Related ADRs** | [ADR-0002](../adr/0002-libmpv-playback.md), [ADR-0006](../adr/0006-windows-only.md) |

## 1. Goal

Let the user choose, with a single setting, how to trade image quality against resource
use. "Maximum quality" and "minimum resources" stop being in conflict: the user decides,
and every costly feature follows the profile.

## 2. Behaviour

- There are three profiles: **Efficiency**, **Balanced** (default) and **Max quality**.
- Each profile is a fixed set of libmpv options and app behaviours, defined in
  [SPECIFICATION.md §8.1](../SPECIFICATION.md#81-resource-budgets):
  - upscaler;
  - shaders;
  - interpolation / display-resample;
  - HDR tone mapping;
  - live preview;
  - live thumbnails.
- All profiles use hardware decoding (`hwdec=d3d11va`) and `vo=gpu-next`. The profile never
  switches to software decoding.
- **Where it is set:**
  - Settings → Playback (global default);
  - the player menu (changes the global profile, applied live without restarting the
    stream);
  - per channel, via PLY-10, once that feature exists.
- **Live switching:** the player reapplies the libmpv properties that can change at
  runtime. If an option can only be set at load time, the stream reloads at the current
  position (live: at the live edge), and the user sees a short "Applying profile…" OSD.
- **Persistence:** the selected global profile is stored in `setting`
  (`playback.profile`).

## 3. API surface

| Kind | Name | Input | Output / payload |
|---|---|---|---|
| query | `playback.get_profile` | — | `{ profile: "efficiency" \| "balanced" \| "max_quality" }` |
| command | `playback.set_profile` | `{ profile }` | `{ applied: bool, reloaded: bool }` |
| event | `playback.profile_changed` | — | `{ profile, source: "settings" \| "player" \| "api" }` |

## 4. Error states

| Situation | What the user sees | What the system does |
|---|---|---|
| The GPU can't sustain the profile: dropped frames above 1 % for 10 s | OSD hint: "This profile is too demanding for this video. Switch to Balanced?" | Logs the dropped-frame rate; never switches automatically. |
| A libmpv option is rejected (driver or version) | No visible error | Logs a warning, falls back to that option's Balanced value, keeps playing. |
| Hardware decoding unavailable for the codec | Badge "Software decoding" in the player info | Plays with software decoding; the profile still applies its other settings. |

## 5. Acceptance criteria

- [ ] AC-1: With each profile, the libmpv properties read back from the player match the
      table in §8.1 (integration test against libmpv).
- [ ] AC-2: Changing the profile during live playback takes less than 2 s, and the stream
      keeps playing (E2E on Windows).
- [ ] AC-3: The selected profile survives an app restart (unit test on settings).
- [ ] AC-4: On the reference PC, a 1080p H.264 stream in Balanced stays within the "Playing
      1080p" budget of §8.1 (measurement with HLT-04).
- [ ] AC-5: In Efficiency, no live preview or thumbnail decoder is ever started (unit test
      on the preview scheduler + HLT-04 check).
- [ ] AC-6: The setting is reachable and changeable with the keyboard only (UX-01).

## 6. Resource impact

- The profile itself adds nothing; it decides the cost of PLY-02, PLY-09, PLY-18, LIB-03 and
  LIB-10.
- Efficiency is the reference for the lowest consumption, Max quality for the highest
  (budgets in §8.1).
- No background work.

## 7. Out of scope

- User-defined custom profiles (possible later as "Custom", built on the same options).
- Automatic switching based on load or battery.
- Per-channel profiles (PLY-10).

## 8. Open questions

- Should a laptop on battery suggest Efficiency?
