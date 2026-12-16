# Desktop visual system

![The home screen](../assets/desktop.jpg)

The welcome artwork is original. Posters and logos come from the provider, with an icon and
the title as fallback.

The [SVG master](../assets/logo.svg) combines a red H and a play cutout on a rounded black
tile. Keep the cutout clear at taskbar size. The shell and favicon use the same SVG.
The Windows installer and executable use the generated assets.

| CSS token | Color | Use |
|---|---|---|
| `--canvas` | #232323 | Main background |
| `--surface` | #2D2D2D | Menus and elevated panels |
| `--accent` | #E50914 | Active indicators and progress |
| `--action` | `var(--accent)` | Primary buttons with white labels (#C60811 on hover) |
| `--text` | #FFFFFF | Titles, text and focus rings |
| `--muted` | #C4C4C4 | Metadata and secondary labels |

The tokens live in `apps/desktop/src/styles.css`. The native window starts at #090909
(`tauri.conf.json`) and turns transparent so the video can show behind the page. The mark in
`assets/logo.svg` uses #F31224 on #090909.

Use Segoe UI Variable with system fallbacks. Keep red for emphasis. Pair selection with
shape, text or a marker. Keep focus visible independently of selection. Check the
960 × 540 minimum window and high DPI. Respect reduced motion.

Live browsing uses a channel list over the video. Movies and series use 2:3 artwork, a
readable detail view and a persistent resume action. No automatic stream previews.

The player draws over the picture between two dark gradients. Controls and cursor hide after
three seconds of playback. Every pointer action has a key: Space, arrows, F, M, C, I, S, G, N,
Backspace and Escape. White marks the main action over video, red marks progress and the
current choice.

The stream panel stays open while the controls hide. It uses two blue area charts of the last
minute with a shared time axis and separate scales. Its icon changes shape as well as color:
green for a stable stream, amber for a tight one, red for one that is failing.

Flags are SVG files, because Windows does not draw flag emoji. Always pair them with the
language name, visible or as a tooltip. A flag stands for a language in movies and series and
for a country in channels. Basque, Catalan and Galician have their own.

The [startup animation](features/SYS-13-startup.md) uses the HerreraTV mark while the app
initializes and hands off as soon as the first screen is usable.
[Microanimations](features/SYS-12-microanimations.md) reinforce navigation and feedback while
preserving focus, reading order and response times. Both follow the system's reduced-motion
preference. Move only `opacity` and `transform`, stay under 0.3 s and keep the rules in
`motion.css`, which loads last.

## Screenshots, animation and social preview

Screenshots in `assets/` use the synthetic provider of `scripts/live-player.mjs`. The README
animations (`assets/demo.en.gif`, `assets/demo.es.gif`) come from the
[demo catalog](../apps/desktop/demo/README.md) with `node scripts/record-demo.mjs`.

`assets/social-preview.png` (1280 × 640) is the image shown when the repository is shared. Upload
it in **Settings → General → Social preview** on GitHub after changing it.

## Regenerate Windows assets

From the repository root in PowerShell after editing the master:

```powershell
pnpm --filter @herreratv/desktop tauri icon ../../assets/logo.svg -o ../../target/brand
Get-ChildItem target/brand -File | Where-Object Extension -In '.ico','.png' | Copy-Item -Destination apps/desktop/src-tauri/icons
```

Inspect the 32 px image and the ICO before committing. Keep other platform outputs in target.
