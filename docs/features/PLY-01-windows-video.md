# PLY-01 · Embedded video on Windows

**Conditional go for desktop development** · 2026-12-13 · [Decision](../adr/0002-libmpv-playback.md)

## Repeat the checks

```powershell
./scripts/prepare-player.ps1 -WithFixture
cargo test -p htv-player -- --ignored
node scripts/live-player.mjs
```

Keep the last process running, start `pnpm dev` and connect through Xtream Codes to
`http://127.0.0.1:18421` with `demo` as username and password.

## Overlay player, 2026-12-13

Checked in the running app on the same machine, with the synthetic provider.

| Check | Result |
|---|---|
| Controls over video | Picture visible behind the page in the window and in 1920 × 1080 fullscreen. |
| Movie | Seek, pause, mute, audio and subtitle menus, hidden controls when idle, resume after restarting. |
| Series | Next episode prompt, countdown and automatic start. |
| Live | Channel list and 24 rapid channel changes. No player window left after closing. |
| Provider down | Three retries, then an error with a retry action. |
| HTTPS | Public HLS test stream played with certificate verification. |
| Release build | Played with the bundled DLL. The installer was built but not installed. |

## First experiment

The measurements below come from the earlier layout, with controls outside the picture.

Windows build 26300, NVIDIA GeForce RTX 3070, driver 32.0.16.1742, 1280 × 720 client
at effective 1×. Shinchiro x64 mpv-dev 20261210 git afd386480c. H.264 720p30, AAC
48 kHz, 30 s clip. HLS uses six one-second segments in a rolling window.

| Check | Result |
|---|---|
| MP4 | Embedded picture observed. Pause, resume via a new session, +10 s and stop worked. |
| HLS | Initial file playlist stalled. Loopback HTTP advanced beyond the 30 s wrap. |
| Renderer | D3D11VA active. Sampled zero dropped frames. A/V usually 0 ms, one −123 ms reading near a discontinuity. |
| Window | Fullscreen and return, minimize and restore kept controls usable. |
| Lifecycle | 20 alternating opens and stops completed. Video-ready observations ranged from 514 to 717 ms. |
| Interrupted input | Stopping the fixture server returned a source error and released controls. |
| Missing DLL | Temporarily renaming the DLL produced setup guidance. Restoring it allowed playback in the same process. |

The readiness timer includes IPC and polling until `vo-configured` and `time-pos` are
available. It approximates startup and does not measure first presentation at the display.
A one-second sample of the native process during HLS reported 0.78% normalized CPU,
166 MiB working set and 749 handles. During switching the observed working set reached
218 MiB. After settling it was 113 MiB with 445 handles and 0% sampled CPU. These samples
exclude WebView subprocesses. They cannot rule out slow leaks.

## Remaining qualification

- [ ] Repeat at 150% display scaling and across monitors. Validate focus after arbitrary resize.
- [ ] Check audible synchronization and overlapping audio independently of mpv counters.
- [ ] Measure GPU utilization, initial idle baseline and sustained memory across a longer run.
- [ ] Test software decoding, a second GPU and production packaging before shipping.
