# Desktop visual system

![Adding a source](../assets/desktop.jpg)

The welcome artwork is original. Posters and logos come from the provider, with an icon and
the title as fallback.

The [SVG master](../assets/logo.svg) combines a red H and a play cutout on a rounded black
tile. Keep the cutout clear at taskbar size. The shell and favicon use the same SVG.
The Windows installer and executable use the generated assets.

| CSS token | Color | Use |
|---|---|---|
| `--canvas` | #090909 | Main background and native window |
| `--surface` | #181818 | Menus and elevated panels |
| `--accent` | #F31224 | Mark, active indicators and progress |
| `--action` | #C9091B | Primary buttons with white labels |
| `--text` | #FAFAFA | Titles, text and focus rings |
| `--muted` | #B6B6B6 | Metadata and secondary labels |

Use Segoe UI Variable with system fallbacks. Keep red for emphasis. Pair selection with
shape, text or a marker. Keep focus visible independently of selection. Check the
960 × 540 minimum window and high DPI. Respect reduced motion.

Live browsing uses a channel list over the video. Movies and series use 2:3 artwork, a
readable detail view and a persistent resume action. No automatic stream previews.

The player draws over the picture between two dark gradients. Controls and cursor hide after
three seconds of playback. Every pointer action has a key: Space, arrows, F, M, C, N and
Escape. White marks the main action over video, red marks progress and the current choice.

## Regenerate Windows assets

From the repository root in PowerShell after editing the master:

```powershell
pnpm --filter @herreratv/desktop tauri icon ../../assets/logo.svg -o ../../target/brand
Get-ChildItem target/brand -File | Where-Object Extension -In '.ico','.png' | Copy-Item -Destination apps/desktop/src-tauri/icons
```

Inspect the 32 px image and the ICO before committing. Keep other platform outputs in target.
