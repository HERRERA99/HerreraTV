# Demo catalog

Runs the desktop interface in an ordinary browser, without Tauri, Windows or a provider. Every
command is answered by [`mock.ts`](mock.ts) through Tauri's `mockIPC`, the same mechanism the UI
tests use. All titles, channels, programmes and pictures are invented: the artwork in `art/` is
generated, and the picture behind the player stands in for the video that libmpv draws in the
real app.

Use it to take screenshots and to record the README animation:

```sh
pnpm --filter @herreratv/desktop dev       # then open http://localhost:1420/demo/
node scripts/record-demo.mjs               # writes assets/demo.en.gif and assets/demo.es.gif
```

Recording needs Playwright with Chromium, FFmpeg and, to keep the files small, gifsicle. Stop
`pnpm dev` before recording: Vite runs one dev server per project. When a screen changes, update
the answers in `mock.ts` and the steps in `scripts/record-demo.mjs`, then record again.

The demo is not part of the application: `vite build` only bundles `index.html` at the root.
